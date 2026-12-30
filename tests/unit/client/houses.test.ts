import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Assets } from '../../../src/client/assets';
import { createBuildings } from '../../../src/client/scene/buildings';
import type { Growth } from '../../../src/client/scene/growth';
import { BUILDING_KINDS, type Building, type Vec } from '../../../src/sim/types';
import type { PlayerView } from '../../../src/sim/vision';

/** Shapes told apart by how wide they are: the menus' house is 7. */
const wide = (w: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, 1, 1), widthOf = (m: THREE.Mesh): number => { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox!; return b.max.x - b.min.x; };
const HOUSE = 7, assets = {
  buildings: Object.fromEntries(BUILDING_KINDS.map(k => [k, wide(k === 'house' ? HOUSE : 1)])),
  prop: () => wide(1), tree: () => wide(1), bush: wide(1), mine: wide(1), mill: { body: wide(1), sails: wide(1), hub: [0, 0, 0] },
} as unknown as Assets;
const spots: Vec[] = Array.from({ length: 100 }, (_, i) => ({ x: 4 + i % 10 * 3, y: 4 + Math.floor(i / 10) * 3 }));
const still = { of: () => ({ age: 0, hop: 0 }) } as unknown as Growth;
const view = (buildings: Building[]): PlayerView => ({ me: { id: 0, age: 0 }, others: [{ id: 1, age: 0 }], buildings, nodes: [] }) as unknown as PlayerView;
/** An empty map, drawn once: until then the batches hold copies nobody asked for. */
const start = () => { const scene = new THREE.Scene(), b = createBuildings(scene, assets, 'meadow', Math.PI / 4, new THREE.MeshBasicMaterial(), 0); b.draw(view([]), 0, () => true, false, still); return { scene, b }; };
/** The width of each house drawn, and which way it is turned. */
const drawn = (scene: THREE.Object3D): { width: number; turn: number }[] => {
  const out: { width: number; turn: number }[] = [], m = new THREE.Matrix4();
  scene.traverseVisible(o => { if (o instanceof THREE.InstancedMesh && widthOf(o) >= HOUSE) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); out.push({ width: widthOf(o), turn: new THREE.Euler().setFromRotationMatrix(m).y }); } });
  return out;
};
const alike = (l: { width: number; turn: number }[]): void => { expect(new Set(l.map(d => d.width))).toEqual(new Set([HOUSE])); expect(new Set(l.map(d => d.turn.toFixed(3))).size).toBe(1); };

describe('houses', () => {
  it('keep one shape and one direction while dragged over the map: those of the menus', () => {
    const { scene, b } = start();
    alike(spots.flatMap(at => { b.ghost({ kind: 'house', at, ok: true }); return drawn(scene); }));
  });
  it('are all alike wherever they stand, going up or finished', () => {
    for (const progress of [0.7, 1]) {
      const { scene, b } = start(), buildings = spots.map((at, i) => ({ id: i + 1, owner: i % 2, kind: 'house', at, progress, hp: 1, queue: [], cooldown: 0, stale: false })) as unknown as Building[];
      b.draw(view(buildings), 1, () => true, false, still);
      const all = drawn(scene); expect(all).toHaveLength(spots.length); alike(all);
    }
  });
});
