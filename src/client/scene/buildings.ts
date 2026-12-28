// Draws what stands still: buildings in every state, and what villagers gather from.

import * as THREE from 'three';
import feel from '../../../data/town_feel.json';
import { balance } from '../../sim/balance';
import { type Age, type Building, BUILDING_KINDS, type BuildingKind, type EntityId, type GameEvent, type Vec } from '../../sim/types';
import type { PlayerView } from '../../sim/vision';
import catalog from '../../../data/model_catalog.json';
import type { Assets } from '../assets';
import type { Growth } from './growth';
import { Batch } from './batch';
import { dress, NOBODY, PLAYER_FLAGS } from './paint';
import { FLAG_KINDS, flagShape } from './flags';
import { speck } from './terrain';
import { houseAt, treeAt } from './variety';
import { FLAME_AT, firstFarm, flameShape, padShape, standardShape, torches, trimShape } from './trim';

const FALL = 1.1; // seconds a building takes to come down
const FLASH = 0.16; // seconds a struck building shines
/** How tall the flag before each kind of building is; those not here have none. */
const FLAGS: Partial<Record<BuildingKind, number>> = { townCenter: 1.15, barracks: 0.85, castle: 1.3 };

/** The middle of a building on the ground. */
export function center(b: Pick<Building, 'kind' | 'at'>): Vec { const h = balance.buildings[b.kind].size / 2; return { x: b.at.x + h, y: b.at.y + h }; }

/** The buildings and resources of one match. */
export interface Buildings {
  /** `close` when the small pieces of each age are worth drawing: near enough, and no crowd. */
  draw(now: PlayerView, seconds: number, onScreen: (v: Vec) => boolean, close: boolean, growth: Growth): void;
  /** Those brought down fall before they are gone. */
  hear(events: readonly GameEvent[], seconds: number): void;
  /** Shows where a building would go, or nothing. */
  ghost(g: { kind: BuildingKind; at: Vec; ok: boolean } | null): void;
  dispose(): void;
}

/** Makes the batches; `yaw` is the camera's, so that fronts face the player. */
export function createBuildings(parent: THREE.Object3D, a: Assets, theme: PlayerView['theme'], yaw: number, material: THREE.Material, me: number): Buildings {
  const front = Math.round((yaw + Math.PI / 4) / (Math.PI / 2)) * (Math.PI / 2);
  const make = (g: THREE.BufferGeometry): Batch => new Batch(parent, g, material, { shadow: true });
  // Wheat throws no shadow: it would cost as much as thirty trees and hardly show.
  const kinds = Object.fromEntries(BUILDING_KINDS.map(k => [k, k === 'farm' ? new Batch(parent, a.buildings.farm, material, { flat: true }) : make(a.buildings[k])])) as Record<BuildingKind, Batch>;
  const houses = a.houses.map((g, i) => i ? make(g) : kinds.house), kindOf = (b: { kind: BuildingKind; at: Vec }): Batch => b.kind === 'house' ? houses[houseAt(b.at)] : kinds[b.kind];
  const stages = ['building_stage_A', 'building_stage_B', 'building_scaffolding'].map(n => ({ batch: make(a.prop(n)), span: spanOf(a.prop(n)) }));
  const breeze = dress(new THREE.MeshLambertMaterial({ vertexColors: true }), undefined, 'crown'), cloth = dress(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), undefined, 'cloth');
  const flags = Object.fromEntries(FLAG_KINDS.map(k => [k, new Batch(parent, flagShape(k), cloth, { shadow: true })])), strokes = new Map<EntityId, { hp: number; at: number }>();
  let falls: { kind: BuildingKind; batch: Batch; at: Vec; owner: number; born: number }[] = [];
  breeze.shadowSide = THREE.DoubleSide; // the branches are open below, and their shadow must not be
  const trees = catalog.trees.map((_, k) => new Batch(parent, a.tree(theme, k), breeze, { shadow: true })), bush = make(a.bush), mine = make(a.mine);
  const trims = Object.fromEntries(BUILDING_KINDS.map(k => [k, ([0, 1, 2] as const).map(age => { const g = trimShape(k, age); return g && make(g); })])) as Record<BuildingKind, (Batch | null)[]>;
  const pads = (['earth', 'stone'] as const).map(k => new Batch(parent, padShape(k), material, { flat: true })), standard = make(standardShape()), well = make(a.prop('building_well')), mill = make(a.mill.body), sails = make(a.mill.sails);
  const flames = new Batch(parent, flameShape(), new THREE.MeshBasicMaterial({ vertexColors: true }));
  const later = [...Object.values(trims).flat().filter(x => x !== null), ...pads, standard, well, mill, sails, flames];
  const all = [...later, ...Object.values(kinds), ...houses.slice(1), ...stages.map(s => s.batch), ...trees, bush, mine, ...Object.values(flags)];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), scale = new THREE.Vector3(), tilt = new THREE.Euler();
  const put = (b: Batch, at: Vec, turn: number, across: number, tall = across, owner = NOBODY, glow = 0): void => {
    b.add(m.compose(pos.set(at.x, 0, at.y), q.setFromAxisAngle(up, turn), scale.set(across, tall, across)), owner, glow);
  };
  /** A place given in a building's own directions, on the map. */
  const beside = (at: Vec, x: number, z: number): Vec => ({ x: at.x + x * Math.cos(front) + z * Math.sin(front), y: at.y - x * Math.sin(front) + z * Math.cos(front) });
  /** What the age of its owner adds to a finished building. */
  const grow = (b: Pick<Building, 'kind' | 'owner'>, at: Vec, age: Age, seconds: number, close: boolean, stretch: number): void => {
    const size = balance.buildings[b.kind].size, pole = feel.standard;
    put(pads[age ? 1 : 0], at, front, size, 1, b.owner);
    if (age >= 2) {
      // Where a flag already flies in front, the standard takes the other corner.
      const p = beside(at, -size * pole.share, size * (FLAGS[b.kind] ? -pole.by_flag : pole.share)), tall = size > 3 ? pole.tall.great : pole.tall.small;
      put(standard, p, yaw, tall, tall, b.owner);
    }
    if (!close) return;
    const extra = trims[b.kind][age]; if (extra) put(extra, at, front, 1, stretch, b.owner);
    if (b.kind === 'townCenter' && age >= 1) put(well, beside(at, feel.well.at[0] * size, feel.well.at[1] * size), front, feel.well.scale, feel.well.scale, b.owner);
    if (age >= 2) for (const [i, [x, z]] of torches(b.kind).entries()) {
      const p = beside(at, x, z), s = feel.flame.size * (1 + 0.18 * Math.sin(seconds * feel.flame.flicker + i * 2 + at.x) + 0.1 * Math.sin(seconds * feel.flame.flicker * 2.3 + i));
      flames.add(m.compose(pos.set(p.x, FLAME_AT + s, p.y), q.setFromAxisAngle(up, yaw), scale.set(feel.flame.size, s, feel.flame.size)));
    }
  };
  const plan = dress(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false }));
  const ghost = new THREE.Group(); parent.add(ghost); ghost.visible = false;
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false }));
  ghost.add(pad);
  let shape: Batch | null = null, shown: THREE.BufferGeometry | null = null;

  return {
    draw(now, seconds, onScreen, close, growth) {
      const ageOf = (owner: number): Age => owner === now.me.id ? now.me.age : now.others.find(o => o.id === owner)?.age ?? 0;
      for (const b of all) b.begin();
      for (const b of now.buildings) {
        const at = center(b);
        if (!onScreen(at)) continue;
        if (b.progress >= 1) {
          const was = strokes.get(b.id), stroke = was && b.hp < was.hp - 0.5 ? seconds : was?.at ?? -9; strokes.set(b.id, { hp: b.hp, at: stroke });
          const { age, hop } = growth.of(b, seconds), stretch = 1 + hop * feel.growth.stretch;
          put(kindOf(b), at, front, 1, stretch, b.owner, Math.max(0, 1 - Math.abs(seconds - stroke) / FLASH) * 0.45);
          if (b.kind !== 'farm') grow(b, at, age, seconds, close, stretch);
          const tall = FLAGS[b.kind], half = balance.buildings[b.kind].size * 0.46;
          // At the corner nearest to the player, clear of the walls.
          if (tall) put(flags[PLAYER_FLAGS[b.owner]] ?? flags.plain, { x: at.x + Math.sin(yaw) * half * 1.05 + Math.cos(yaw) * half * 0.75, y: at.y + Math.cos(yaw) * half * 1.05 - Math.sin(yaw) * half * 0.75 }, yaw, tall, tall, b.owner);
          continue;
        }
        const size = balance.buildings[b.kind].size;
        if (b.kind === 'farm') { put(kinds.farm, at, front, 1, 0.15 + b.progress * 0.85, b.owner); continue; }
        const stage = b.progress < 0.3 ? stages[0] : b.progress < 0.6 ? stages[1] : stages[2];
        put(stage.batch, at, front, size * 0.85 / stage.span);
        if (b.progress >= 0.6) put(kindOf(b), at, front, 0.9, 0.35 + (b.progress - 0.6) * 1.5, b.owner);
      }
      if (close) for (const owner of [now.me.id, ...now.others.map(o => o.id)]) {
        const farm = ageOf(owner) >= 1 ? firstFarm(now.buildings, owner) : null; if (!farm) continue;
        const n = balance.buildings.farm.size, p = beside({ x: farm.at.x + n / 2, y: farm.at.y + n / 2 }, feel.mill.at[0] * n, feel.mill.at[1] * n), k = feel.mill.scale; if (!onScreen(p)) continue;
        put(mill, p, front, k, k, owner);
        const [x, y, z] = a.mill.hub, hub = beside(p, x * k, z * k);
        sails.add(m.compose(pos.set(hub.x, y * k, hub.y), q.setFromEuler(tilt.set(0, front, seconds * feel.mill.turn, 'YXZ')), scale.setScalar(k)), owner);
      }
      for (const n of now.nodes) {
        const at = { x: n.at.x + 0.5, y: n.at.y + 0.5 };
        if (!onScreen(at)) continue;
        const r = speck(n.at.x, n.at.y), turn = r * 6.3;
        if (n.kind === 'tree') put(trees[treeAt(n.at)], { x: at.x + (r - 0.5) * 0.3, y: at.y + (speck(n.at.x, n.at.y, 9) - 0.5) * 0.3 }, turn, 0.95 + speck(n.at.x, n.at.y, 7) * 0.4);
        else if (n.kind === 'bush') put(bush, at, turn, 0.75 + 0.45 * n.left / balance.nodes.bush);
        else put(mine, at, turn, 0.75 + 0.45 * Math.min(1, n.left / balance.nodes.baseMine));
      }
      falls = falls.filter(f => seconds - f.born < FALL && seconds >= f.born);
      for (const f of falls) {
        // Down and to one side, faster and faster, shaking.
        const t = (seconds - f.born) / FALL, deep = t * t, tall = balance.buildings[f.kind].size;
        f.batch.add(m.compose(pos.set(f.at.x + Math.sin(seconds * 55) * 0.05, -deep * tall * 0.95, f.at.y), q.setFromEuler(tilt.set(deep * 0.35, front, deep * 0.22)), scale.setScalar(1)), f.owner, -0.15 * t);
      }
      for (const b of all) b.end();
    },
    hear(events, seconds) { for (const e of events) if (e.t === 'collapse' && e.kind !== 'farm') { const kind = e.kind as BuildingKind, h = balance.buildings[kind].size / 2; falls.push({ kind, batch: kindOf({ kind, at: { x: Math.round(e.at.x - h), y: Math.round(e.at.y - h) } }), at: { ...e.at }, owner: e.player ?? NOBODY, born: seconds }); strokes.delete(e.entity!); } },
    ghost(g) {
      ghost.visible = g !== null;
      if (!g) return;
      const look = g.kind === 'house' ? a.houses[houseAt(g.at)] : a.buildings[g.kind];
      if (shown !== look) { shape?.dispose(); shape = new Batch(ghost, look, plan, { order: 5 }); shown = look; }
      const at = center(g), size = balance.buildings[g.kind].size;
      pad.position.set(at.x, 0.04, at.y); pad.scale.set(size, 1, size);
      (pad.material as THREE.MeshBasicMaterial).color.set(g.ok ? '#4be36b' : '#ff4a3a');
      shape!.begin(); shape!.add(m.compose(pos.set(at.x, 0, at.y), q.setFromAxisAngle(up, front), scale.setScalar(1)), me, g.ok ? 0.2 : -0.35); shape!.end();
    },
    dispose() { for (const b of all) b.dispose(); (flames.mesh.material as THREE.Material).dispose(); shape?.dispose(); parent.remove(ghost); plan.dispose(); breeze.dispose(); cloth.dispose(); pad.geometry.dispose(); (pad.material as THREE.Material).dispose(); },
  };
}

function spanOf(g: THREE.BufferGeometry): number { g.computeBoundingBox(); const b = g.boundingBox!; return Math.max(b.max.x - b.min.x, b.max.z - b.min.z); }
