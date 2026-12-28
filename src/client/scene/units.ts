// Draws the people and engines: where they are between two steps, which way they face, and
// what their bodies are doing, all worked out from the view alone.

import * as THREE from 'three';
import { balance, TICK } from '../../sim/balance';
import type { Civ, EntityId, GameEvent, NodeKind, Unit, UnitKind, Vec } from '../../sim/types';
import type { PlayerView } from '../../sim/vision';
import { type Assets, PARTS } from '../assets';
import { Batch } from './batch';
import feel from '../../../data/sound_feel.json';
import { cheers, cryers, flinch, flinches, leap } from '../feel';
import type { CameraRig } from './camera';
import { type Figure, rowAt } from './figure';
import { CROWD } from './marks';
import { dress } from './paint';

const SIZE = 0.5; // a model's unit, in tiles
const TURN = 12; // how fast bodies turn, per second
const FLASH = 0.14; // seconds a struck body shines
const LIE = 3, SINK = 1.5; // seconds a fallen body stays, then sinks
const WALK_AT: Record<UnitKind, number> = { villager: 1.5, spearman: 2.4, archer: 2.4, knight: 2.6, ram: 1.3, catapult: 1.2, crossbow: 2.4, berserker: 2.5, paladin: 2.6, horseArcher: 2.6 }; // tiles a second the walk was made for

interface Body { at: Vec; face: number; clip: string; since: number; gait: number; seen: number; swing: number; hp: number; hurt: number; /** When it last gave way to a blow, and which way. */ gave: number; push: Vec }
/** A figure of this picture, before it is known whether the picture is of a crowd. */
interface Copy { figure: Figure; owner: number; at: Vec; y: number; face: number; row: number; holds: number; glow: number }
interface Fallen { kind: UnitKind; owner: number; at: Vec; face: number; since: number }

/** Where a unit is drawn, for rings and bars. */
export interface Drawn { unit: Unit; at: Vec; height: number; moving: boolean; busy: { clip: string; at: Vec } | null }
/** The figures of one match. */
export interface Units {
  draw(prev: PlayerView, now: PlayerView, alpha: number, seconds: number, onScreen: (v: Vec) => boolean): Drawn[];
  play(events: readonly GameEvent[], seconds: number): void;
  dispose(): void;
}

/** Makes the figures' batches. */
export function createUnits(parent: THREE.Object3D, a: Assets, camera: Pick<CameraRig, 'sees' | 'yaw'>, calm: () => boolean = () => false): Units {
  const batches = new Map<Figure, Batch>(), materials: THREE.Material[] = [];
  /** The batch of a figure, made when the first of its kind is seen. */
  const batchOf = (f: Figure): Batch => {
    const made = batches.get(f); if (made) return made;
    const material = dress(new THREE.MeshLambertMaterial({ vertexColors: true }), f.poses), depth = dress(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), f.poses);
    materials.push(material, depth);
    const b = new Batch(parent, f.geometry, material, { shadow: true, posed: true, depth }); batches.set(f, b); return b;
  };
  const bodies = new Map<EntityId, Body>(), fallen: Fallen[] = [];
  let blows: { from: Vec; to: Vec }[] = []; // those told of since the last picture
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), scale = new THREE.Vector3(SIZE, SIZE, SIZE);
  let lastTime = 0, lastTick = -1, copies: Copy[] = [], civs = new Map<number, Civ | null>();
  const put = (kind: UnitKind, owner: number, at: Vec, y: number, face: number, clip: string, t: number, holds: number, glow = 0): void => {
    const figure = a.dressed(kind, civs.get(owner)), c = figure.clips[clip] ?? figure.clips.idle;
    copies.push({ figure, owner, at, y, face, row: rowAt(c, t), holds, glow });
  };

  return {
    draw(prev, now, alpha, seconds, onScreen) {
      const dt = Math.max(0, Math.min(0.2, seconds - lastTime)), stepped = now.tick !== lastTick, out: Drawn[] = [];
      lastTime = seconds; lastTick = now.tick;
      const before = new Map(prev.units.map(u => [u.id, u])), nodes = new Map(now.nodes.map(n => [n.id, n])), buildings = new Map(now.buildings.map(b => [b.id, b])), others = new Map(now.units.map(u => [u.id, u]));
      copies = []; civs = new Map([now.me, ...now.others].map(p => [p.id, p.civ])); const cries = cryers(now);
      for (const u of now.units) {
        const old = before.get(u.id) ?? u, dx = u.pos.x - old.pos.x, dy = u.pos.y - old.pos.y, speed = Math.hypot(dx, dy) / TICK;
        const at = { x: old.pos.x + dx * alpha, y: old.pos.y + dy * alpha };
        let b = bodies.get(u.id);
        if (!b) bodies.set(u.id, b = { at, face: spread(u.id) * 6.3, clip: 'idle', since: seconds - spread(u.id) * 2, gait: spread(u.id), seen: seconds, swing: -9, hp: u.hp, hurt: -9, gave: -9, push: { x: 0, y: 0 } });
        b.at = at; b.seen = seconds;
        if (u.hp < b.hp - 0.5) {
          b.hurt = seconds;
          // Away from whoever struck; from in front when that was not seen.
          if (flinches(u.kind) && (seconds - b.gave >= feel.flinch.every || seconds < b.gave)) {
            const blow = blows.find(w => Math.hypot(w.to.x - u.pos.x, w.to.y - u.pos.y) < 0.8), x = blow ? at.x - blow.from.x : -Math.sin(b.face), y = blow ? at.y - blow.from.y : -Math.cos(b.face), d = Math.hypot(x, y) || 1;
            b.gave = seconds; b.push = { x: x / d, y: y / d };
          }
        }
        b.hp = u.hp;
        // Moving: face the way. Still: face the work or the enemy.
        const won = cheers(now.result, u.owner), moving = speed > 0.3 && !now.result, target = moving || won ? null : workplace(u, nodes, buildings, others);
        const want = moving ? Math.atan2(dx, dy) : target ? Math.atan2(target.x - at.x, target.y - at.y) : won ? camera.yaw : b.face;
        const turn = Math.atan2(Math.sin(want - b.face), Math.cos(want - b.face));
        b.face += turn * Math.min(1, dt * TURN);
        if (stepped && u.cooldown > old.cooldown + 1e-6) b.swing = seconds;
        const { clip, holds } = won ? { clip: 'cheer', holds: 0 } : doing(u, moving, target !== null, seconds - b.swing, a, nodes);
        if (clip !== b.clip) { b.clip = clip; b.since = clip === 'attack' ? b.swing : clip === 'cheer' ? seconds - spread(u.id) * 2 : seconds; }
        if (moving) b.gait += dt * speed / WALK_AT[u.kind];
        if (!onScreen(at)) continue;
        // A blow's flash comes before the light of the war cry, which breathes slowly.
        const flash = Math.max(0, 1 - Math.abs(seconds - b.hurt) / FLASH) * 1.1, fury = u.kind !== 'villager' && cries.has(u.owner) ? -0.75 - 0.25 * Math.sin(seconds * 7) : 0;
        const give = flinch(seconds - b.gave) * feel.flinch.far, where = give ? { x: at.x + b.push.x * give, y: at.y + b.push.y * give } : at; // the picture alone: rings and bars stay
        put(u.kind, u.owner, where, won && flinches(u.kind) && !calm() ? leap(seconds + spread(u.id) * 3) : 0, b.face, clip, clip === 'walk' ? b.gait : clip === 'attack' ? seconds - b.swing : seconds - b.since, holds, flash || fury);
        out.push({ unit: u, at, height: a.heights[u.kind], moving, busy: u.kind === 'villager' && target && !moving ? { clip, at: target } : null });
      }
      blows = [];
      for (const [id, b] of bodies) if (seconds - b.seen > 1) bodies.delete(id);
      for (let i = fallen.length; i--;) {
        const f = fallen[i], t = seconds - f.since;
        if (t > LIE + SINK) { fallen.splice(i, 1); continue; }
        if (onScreen(f.at)) put(f.kind, f.owner, f.at, -Math.max(0, t - LIE) / SINK * 0.8, f.face, 'death', t, 0);
      }
      // In a crowd nobody casts a shadow, so a body wholly outside the picture leaves nothing in it.
      const crowd = out.length > CROWD;
      for (const b of batches.values()) b.begin();
      for (const { figure: f, owner, at, y, face, row, holds, glow } of copies) {
        const b = batchOf(f);
        if (!crowd || camera.sees(at, f.reach[row] * SIZE, f.tall[row] * SIZE)) b.add(m.compose(pos.set(at.x, y, at.y), q.setFromAxisAngle(up, face), scale), owner, glow, row, holds);
      }
      for (const b of batches.values()) { b.end(); b.mesh.castShadow = !crowd; }
      return out;
    },
    play(events, seconds) {
      for (const e of events) if ((e.t === 'hit' || e.t === 'shot') && e.to) blows.push({ from: e.at, to: e.to });
      for (const e of events) if (e.t === 'death' && e.kind) fallen.push({ kind: e.kind as UnitKind, owner: e.player ?? 0, at: { ...e.at }, face: bodies.get(e.entity!)?.face ?? 0, since: seconds });
    },
    dispose() { for (const b of batches.values()) b.dispose(); for (const x of materials) x.dispose(); },
  };
}

/** A steady number from 0 to 1 for each unit, so that no two move in step. */
const spread = (id: number): number => (id * 0.618034) % 1;

type Spots = Map<EntityId, { at: Vec; kind: string }>;
function workplace(u: Unit, nodes: Map<EntityId, { at: Vec }>, buildings: Spots, units: Map<EntityId, Unit>): Vec | null {
  const o = u.order, id = o.t === 'gather' ? o.node : o.t === 'build' || o.t === 'repair' ? o.building : o.t === 'attack' ? o.target : null;
  if (id === null) return null;
  const n = nodes.get(id), b = buildings.get(id), e = units.get(id);
  if (n) return { x: n.at.x + 0.5, y: n.at.y + 0.5 };
  if (b) { const h = balance.buildings[b.kind as keyof typeof balance.buildings].size / 2; return { x: b.at.x + h, y: b.at.y + h }; }
  return e ? e.pos : null;
}

const bit = (part: keyof typeof PARTS): number => 2 ** (PARTS[part] - 1);
const JOB: Record<NodeKind | 'farm', { clip: string; tool: number }> = {
  bush: { clip: 'pick', tool: 0 }, tree: { clip: 'chop', tool: bit('axe') }, mine: { clip: 'mine', tool: bit('pick') }, farm: { clip: 'farm', tool: bit('hoe') },
};
/** The animation, and what is in a villager's hands and on the back. */
function doing(u: Unit, moving: boolean, placed: boolean, sinceSwing: number, a: Assets, nodes: Map<EntityId, { kind: NodeKind }>): { clip: string; holds: number } {
  const o = u.order, load = u.kind === 'villager' && u.carry && u.carry.amount >= 1 ? bit(u.carry.res) : 0;
  if (sinceSwing < a.units[u.kind].clips.attack.seconds && !moving) return { clip: 'attack', holds: load | (u.kind === 'villager' ? bit('axe') : 0) };
  if (u.kind !== 'villager') return { clip: moving ? 'walk' : 'idle', holds: 0 };
  const job = o.t === 'gather' ? JOB[nodes.get(o.node)?.kind ?? 'farm'] : o.t === 'build' || o.t === 'repair' ? { clip: 'build', tool: bit('hammer') } : null;
  if (job && !moving && placed) return { clip: job.clip, holds: load | job.tool };
  return { clip: moving ? 'walk' : 'idle', holds: load | (job?.tool ?? 0) };
}
