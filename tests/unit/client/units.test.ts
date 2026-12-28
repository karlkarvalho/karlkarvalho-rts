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
  const run = (inView: number, beyond: number, cry = { left: 0, ready: 0 }) => {
    const root = new THREE.Group(), f = figure(), units = createUnits(root, { units: Object.fromEntries(UNIT_KINDS.map(k => [k, f])), dressed: () => f, heights: Object.fromEntries(UNIT_KINDS.map(k => [k, 1])) } as unknown as Assets, camera);
    const at = (i: number): Vec => i < inView ? inside : outside;
    const view = { tick: 1, units: Array.from({ length: inView + beyond }, (_, i) => ({ id: i + 1, owner: 0, kind: 'spearman', pos: { ...at(i) }, hp: 10, order: { t: 'idle' }, cooldown: 0, carry: null }) as unknown as Unit), nodes: [], buildings: [], me: { id: 0, cry }, others: [] } as unknown as PlayerView;
    const out = units.draw(view, view, 0, 1, () => true), meshes = root.children as THREE.InstancedMesh[];
    return { out: out.length, copies: meshes.reduce((n, m) => n + m.count, 0), shadow: meshes[0].castShadow, light: meshes.find(m => m.count)!.geometry.getAttribute('aLook').getY(0) };
  };

  it('shine with their own light while their war cry lasts, and not after', () => {
    expect(run(1, 0, { left: 8, ready: 60 }).light).toBeLessThan(0); expect(run(1, 0, { left: 0, ready: 50 }).light).toBe(0);
  });

  it('leaves out of a crowd the bodies wholly outside the picture, but still reports them', () => {
    expect(run(CROWD, 10)).toMatchObject({ out: CROWD + 10, copies: CROWD, shadow: false });
  });
  it('keeps them while shadows are cast, for theirs may fall into the picture', () => {
    expect(run(5, 10)).toMatchObject({ out: 15, copies: 15, shadow: true });
  });
});

describe('a body in the picture', () => {
  const camera = createCamera({ size: 64, base: { x: 32, y: 32 }, width: 844, height: 390 }), at = camera.toGround(422, 195);
  const stage = () => {
    const root = new THREE.Group(), f = figure(), g = figure(); f.clips.cheer = { ...g.clips.idle, row: g.clips.death.row };
    const units = createUnits(root, { units: Object.fromEntries(UNIT_KINDS.map(k => [k, f])), dressed: () => f, heights: Object.fromEntries(UNIT_KINDS.map(k => [k, 1])) } as unknown as Assets, camera), meshes = root.children as THREE.InstancedMesh[];
    const view = (hp: number, more: object = {}, kind = 'spearman') => ({ tick: 1, units: [{ id: 1, owner: 0, kind, pos: { ...at }, hp, order: { t: 'idle' }, cooldown: 0, carry: null }], nodes: [], buildings: [], me: { id: 0, cry: { left: 0, ready: 0 } }, others: [], result: null, ...more }) as unknown as PlayerView;
    const m = new THREE.Matrix4(), mesh = () => meshes.find(x => x.count)!;
    return { units, view, where: () => { mesh().getMatrixAt(0, m); return { x: m.elements[12], y: m.elements[14] }; }, cheering: () => { const at = mesh().geometry.getAttribute('aPose').getX(0), c = f.clips.cheer; return at >= c.row && at < c.row + c.rows; }, draw: (v: PlayerView, t: number) => units.draw(v, v, 0, t, () => true) };
  };
  it('gives way to a blow, away from who struck, while its ring stays where it truly is', () => {
    const s = stage(); s.draw(s.view(50), 1); s.units.play([{ t: 'hit', at: { x: at.x - 1, y: at.y }, to: { ...at } }], 1.1); s.draw(s.view(40), 1.1);
    const [seen] = s.draw(s.view(40), 1.15); expect(s.where().x).toBeGreaterThan(at.x + 0.1); expect(s.where().y).toBeCloseTo(at.y, 3); expect(seen.at).toEqual({ ...at });
    s.draw(s.view(40), 1.4); expect(s.where().x).toBeCloseTo(at.x, 3);
  });
  it('gives way once to a hail of blows', () => {
    const s = stage(); s.draw(s.view(100), 1); let turns = 0, up = false;
    for (let i = 1; i <= 24; i++) { s.draw(s.view(100 - i), 1 + i * 0.02); const off = Math.hypot(s.where().x - at.x, s.where().y - at.y) > 0.05; if (off && !up) turns++; up = off; }
    expect(turns).toBe(1);
  });
  it('stays put when it is an engine', () => { const s = stage(); s.draw(s.view(50, {}, 'ram'), 1); s.draw(s.view(40, {}, 'ram'), 1.1); s.draw(s.view(40, {}, 'ram'), 1.15); expect(s.where().x).toBeCloseTo(at.x, 3); });
  it('cheers when its side has won, and only then', () => {
    const won = stage(); won.draw(won.view(50, { result: { winners: [0], reason: 'resign' } }), 1); expect(won.cheering()).toBe(true);
    const lost = stage(); lost.draw(lost.view(50, { result: { winners: [1], reason: 'conquest' } }), 1); expect(lost.cheering()).toBe(false);
  });
});

describe('the clothes of a civilization', () => {
  it('are worn by its own troops, and those of an unknown one look ordinary', () => {
    const camera = createCamera({ size: 64, base: { x: 32, y: 32 }, width: 844, height: 390 }), at = camera.toGround(422, 195), root = new THREE.Group(), plain = figure(), norse = figure();
    const units = createUnits(root, { units: Object.fromEntries(UNIT_KINDS.map(k => [k, plain])), dressed: (_: string, civ: string | null) => civ === 'norse' ? norse : plain, heights: {} } as unknown as Assets, camera);
    const man = (id: number, owner: number) => ({ id, owner, kind: 'knight', pos: at, hp: 9, order: { t: 'idle' }, cooldown: 0, carry: null });
    const view = { tick: 1, units: [man(1, 0), man(2, 1), man(3, 1)], nodes: [], buildings: [], me: { id: 0, civ: null, cry: { left: 0, ready: 0 } }, others: [{ id: 1, civ: 'norse', crying: false }], result: null } as unknown as PlayerView;
    units.draw(view, view, 0, 1, () => true); expect((root.children as THREE.InstancedMesh[]).map(m => m.count)).toEqual([1, 2]);
    // The fallen keep theirs.
    units.play([{ t: 'death', at, entity: 2, kind: 'knight', player: 1 }], 1.1); const after = { ...view, units: [man(1, 0)] } as unknown as PlayerView;
    units.draw(after, after, 0, 1.2, () => true); expect((root.children as THREE.InstancedMesh[]).map(m => m.count)).toEqual([1, 1]);
  });
});
