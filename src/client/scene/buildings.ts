// Draws what stands still: buildings in every state, and what villagers gather from.

import * as THREE from 'three';
import { balance } from '../../sim/balance';
import { type Building, BUILDING_KINDS, type BuildingKind, type Vec } from '../../sim/types';
import type { PlayerView } from '../../sim/vision';
import type { Assets } from '../assets';
import { Batch } from './batch';
import { dress } from './paint';
import { speck } from './terrain';

/** The middle of a building on the ground. */
export function center(b: Pick<Building, 'kind' | 'at'>): Vec { const h = balance.buildings[b.kind].size / 2; return { x: b.at.x + h, y: b.at.y + h }; }

/** The buildings and resources of one match. */
export interface Buildings {
  draw(now: PlayerView, onScreen: (v: Vec) => boolean): void;
  /** Shows where a building would go, or nothing. */
  ghost(g: { kind: BuildingKind; at: Vec; ok: boolean } | null): void;
  dispose(): void;
}

/** Makes the batches; `yaw` is the camera's, so that fronts face the player. */
export function createBuildings(parent: THREE.Object3D, a: Assets, theme: PlayerView['theme'], yaw: number, material: THREE.Material): Buildings {
  const front = Math.round((yaw + Math.PI / 4) / (Math.PI / 2)) * (Math.PI / 2);
  const make = (g: THREE.BufferGeometry): Batch => new Batch(parent, g, material, { shadow: true });
  const kinds = Object.fromEntries(BUILDING_KINDS.map(k => [k, make(a.buildings[k])])) as Record<BuildingKind, Batch>;
  const stages = ['building_stage_A', 'building_stage_B', 'building_scaffolding'].map(n => ({ batch: make(a.prop(n)), span: spanOf(a.prop(n)) }));
  const trees = [make(a.tree(theme, 0)), make(a.tree(theme, 1))], bush = make(a.bush), mine = make(a.mine);
  const all = [...Object.values(kinds), ...stages.map(s => s.batch), ...trees, bush, mine];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), scale = new THREE.Vector3();
  const put = (b: Batch, at: Vec, turn: number, across: number, tall = across, owner = 0, glow = 0): void => {
    b.add(m.compose(pos.set(at.x, 0, at.y), q.setFromAxisAngle(up, turn), scale.set(across, tall, across)), owner, glow);
  };
  const plan = dress(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false }));
  const ghost = new THREE.Group(); parent.add(ghost); ghost.visible = false;
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false }));
  ghost.add(pad);
  let shape: Batch | null = null, shown: BuildingKind | null = null;

  return {
    draw(now, onScreen) {
      for (const b of all) b.begin();
      for (const b of now.buildings) {
        const at = center(b);
        if (!onScreen(at)) continue;
        if (b.progress >= 1) { put(kinds[b.kind], at, front, 1, 1, b.owner); continue; }
        const size = balance.buildings[b.kind].size;
        if (b.kind === 'farm') { put(kinds.farm, at, front, 1, 0.15 + b.progress * 0.85, b.owner); continue; }
        const stage = b.progress < 0.3 ? stages[0] : b.progress < 0.6 ? stages[1] : stages[2];
        put(stage.batch, at, front, size * 0.85 / stage.span);
        if (b.progress >= 0.6) put(kinds[b.kind], at, front, 0.9, 0.35 + (b.progress - 0.6) * 1.5, b.owner);
      }
      for (const n of now.nodes) {
        const at = { x: n.at.x + 0.5, y: n.at.y + 0.5 };
        if (!onScreen(at)) continue;
        const r = speck(n.at.x, n.at.y), turn = r * 6.3;
        if (n.kind === 'tree') put(trees[r < 0.55 ? 0 : 1], { x: at.x + (r - 0.5) * 0.3, y: at.y + (speck(n.at.x, n.at.y, 9) - 0.5) * 0.3 }, turn, 0.95 + speck(n.at.x, n.at.y, 7) * 0.4);
        else if (n.kind === 'bush') put(bush, at, turn, 0.75 + 0.45 * n.left / balance.nodes.bush);
        else put(mine, at, turn, 0.75 + 0.45 * Math.min(1, n.left / balance.nodes.baseMine));
      }
      for (const b of all) b.end();
    },
    ghost(g) {
      ghost.visible = g !== null;
      if (!g) return;
      if (shown !== g.kind) { shape?.dispose(); shape = new Batch(ghost, a.buildings[g.kind], plan, { order: 5 }); shown = g.kind; }
      const at = center(g), size = balance.buildings[g.kind].size;
      pad.position.set(at.x, 0.04, at.y); pad.scale.set(size, 1, size);
      (pad.material as THREE.MeshBasicMaterial).color.set(g.ok ? '#4be36b' : '#ff4a3a');
      shape!.begin(); shape!.add(m.compose(pos.set(at.x, 0, at.y), q.setFromAxisAngle(up, front), scale.setScalar(1)), 0, g.ok ? 0.2 : -0.35); shape!.end();
    },
    dispose() { for (const b of all) b.dispose(); shape?.dispose(); parent.remove(ghost); plan.dispose(); },
  };
}

function spanOf(g: THREE.BufferGeometry): number { g.computeBoundingBox(); const b = g.boundingBox!; return Math.max(b.max.x - b.min.x, b.max.z - b.min.z); }
