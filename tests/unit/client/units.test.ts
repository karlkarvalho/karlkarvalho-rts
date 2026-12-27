import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Assets } from '../../../src/client/assets';
import { createCamera } from '../../../src/client/scene/camera';
import { bake } from '../../../src/client/scene/figure';
import { CROWD } from '../../../src/client/scene/marks';
import { createUnits } from '../../../src/client/scene/units';
import { UNIT_KINDS, type Unit, type Vec } from '../../../src/sim/types';
import type { PlayerView } from '../../../src/sim/vision';

/** A box one unit wide and two tall that lies down and doubles its length in `death`. */
function figure() {
  const root = new THREE.Group(), g = new THREE.BoxGeometry(1, 2, 1).translate(0, 1, 0), n = g.attributes.position.count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4).fill(1), 4)); root.add(new THREE.Mesh(g));
  const still = { seconds: 0.1, loop: true, pose() { root.rotation.z = 0; root.scale.setScalar(1); } };
  return bake(root, { idle: still, walk: still, attack: { ...still, loop: false }, death: { seconds: 0.1, loop: false, pose() { root.rotation.z = Math.PI / 2; root.scale.setScalar(2); } } });
}

describe('the room a baked figure takes', () => {
  it('holds every corner of the model in every pose, and not much more', () => {
    const f = figure(), idle = f.clips.idle.row, death = f.clips.death.row;
    expect(f.reach[idle]).toBeGreaterThan(0.7071); expect(f.reach[idle]).toBeLessThan(2);
    expect(f.tall[idle]).toBeGreaterThanOrEqual(2); expect(f.tall[idle]).toBeLessThan(3);
    expect(f.reach[death]).toBeGreaterThanOrEqual(4);
  });
});

describe('the figures of a match', () => {
  const camera = createCamera({ size: 64, base: { x: 32, y: 32 }, width: 844, height: 390 });
  const inside = camera.toGround(422, 195), outside = camera.toGround(422, -camera.scale * 2.6);
  const run = (inView: number, beyond: number) => {
    const root = new THREE.Group(), f = figure(), units = createUnits(root, { units: Object.fromEntries(UNIT_KINDS.map(k => [k, f])), heights: Object.fromEntries(UNIT_KINDS.map(k => [k, 1])) } as unknown as Assets, camera);
    const at = (i: number): Vec => i < inView ? inside : outside;
    const view = { tick: 1, units: Array.from({ length: inView + beyond }, (_, i) => ({ id: i + 1, owner: 0, kind: 'spearman', pos: { ...at(i) }, hp: 10, order: { t: 'idle' }, cooldown: 0, carry: null }) as unknown as Unit), nodes: [], buildings: [] } as unknown as PlayerView;
    const out = units.draw(view, view, 0, 1, () => true), meshes = root.children as THREE.InstancedMesh[];
    return { out: out.length, copies: meshes.reduce((n, m) => n + m.count, 0), shadow: meshes[0].castShadow };
  };

  it('leaves out of a crowd the bodies wholly outside the picture, but still reports them', () => {
    expect(run(CROWD, 10)).toEqual({ out: CROWD + 10, copies: CROWD, shadow: false });
  });
  it('keeps them while shadows are cast, for theirs may fall into the picture', () => {
    expect(run(5, 10)).toEqual({ out: 15, copies: 15, shadow: true });
  });
});
