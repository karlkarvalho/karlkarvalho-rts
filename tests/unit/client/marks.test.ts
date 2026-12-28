// The signs over the units: healing and the war cry, read back from what the graphics card is given.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createMarks } from '../../../src/client/scene/marks';
import { PLAYER_COLORS } from '../../../src/client/scene/paint';
import { addUnit } from '../../../src/sim/map';
import type { GameState, Unit, Vec } from '../../../src/sim/types';
import { viewFor } from '../../../src/sim/vision';
import { arena } from '../sim/helpers';

const HEALING = '#7dff6a';
/** The marks of one match as player 0 sees it; `draw` gives the colours painted over each unit's place. */
function marksOf(s: GameState) {
  const root = new THREE.Group(), marks = createMarks(root), camera = new THREE.PerspectiveCamera(); camera.updateMatrixWorld();
  const look = (seconds: number, shown: (u: Unit) => boolean = () => true): ((at: Vec) => string[]) => {
    s.tick = Math.round(seconds * 10); const v = viewFor(s, 0);
    marks.draw(v, v.units.filter(shown).map(unit => ({ unit, at: unit.pos, height: 1, moving: false, busy: null })), new Set(), camera, seconds, () => true);
    const painted: { css: string; x: number; z: number }[] = [], m = new THREE.Matrix4(), c = new THREE.Color();
    root.traverse(o => { if (o instanceof THREE.InstancedMesh && o.renderOrder >= 10) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); o.getColorAt(i, c); painted.push({ css: `#${c.getHexString()}`, x: m.elements[12], z: m.elements[14] }); } });
    return at => painted.filter(p => Math.hypot(p.x - at.x, p.z - at.y) < 1).map(p => p.css);
  };
  /** How many of the marks called `name` lie under a place, as last drawn. */
  const under = (name: string, at: Vec): number => {
    const o = root.getObjectByName(name) as THREE.InstancedMesh, m = new THREE.Matrix4(); let n = 0;
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); if (Math.hypot(m.elements[12] - at.x, m.elements[14] - at.y) < 0.1) n++; } return n;
  };
  return Object.assign(look, { under });
}

describe('the sign of healing', () => {
  it('shows over a unit of ours whose health went up, and for one second after the last rise', () => {
    const s = arena(), u = addUnit(s, 0, 'villager', { x: 10, y: 10 }), look = marksOf(s); u.hp = 10;
    expect(look(1)(u.pos)).not.toContain(HEALING); // nothing to compare with yet
    u.hp = 11; expect(look(1.1)(u.pos)).toContain(HEALING);
    u.hp = 12; look(1.8); expect(look(2.7)(u.pos)).toContain(HEALING);
    expect(look(2.9)(u.pos)).not.toContain(HEALING);
  });
  it('does not show when health falls or stays', () => {
    const s = arena(), u = addUnit(s, 0, 'spearman', { x: 10, y: 10 }), look = marksOf(s); u.hp = 20; look(1);
    expect(look(1.1)(u.pos)).not.toContain(HEALING); u.hp = 15; expect(look(1.2)(u.pos)).not.toContain(HEALING);
  });
  it('is only for our own', () => {
    const s = arena(), foe = addUnit(s, 1, 'spearman', { x: 10, y: 10 }), look = marksOf(s); foe.hp = 10; look(1);
    foe.hp = 11; expect(look(1.1)(foe.pos)).not.toContain(HEALING);
  });
  it('is not brought back by looking again at who healed long ago, out of the screen', () => {
    const s = arena(), u = addUnit(s, 0, 'spearman', { x: 10, y: 10 }), look = marksOf(s); u.hp = 10; look(1);
    u.hp = 20; look(1.1, () => false); look(5, () => false); expect(look(5.1)(u.pos)).not.toContain(HEALING);
  });
});

describe('the sign of the war cry', () => {
  it('is over the soldiers of who cries, in that player\'s colour, and over nobody else', () => {
    const s = arena({ teams: [0, 1, 2] }), at = (x: number): Vec => ({ x, y: 10 });
    const [mine, worker, foe, quiet] = [addUnit(s, 0, 'spearman', at(10)), addUnit(s, 0, 'villager', at(14)), addUnit(s, 1, 'archer', at(18)), addUnit(s, 2, 'knight', at(22))];
    const look = marksOf(s); s.players[0].cry = { left: 8, ready: 60 }; s.players[1].cry = { left: 3, ready: 55 };
    const seen = look(1); // the very first look, with both cries under way
    expect(seen(mine.pos)).toContain(PLAYER_COLORS[0]); expect(seen(foe.pos)).toContain(PLAYER_COLORS[1]);
    expect(seen(worker.pos)).toEqual([]); expect(seen(quiet.pos)).toEqual([]);
  });
  it('lights the ground under each of those soldiers while it lasts, and a wave leaves them as it begins', () => {
    const s = arena(), at = (x: number): Vec => ({ x, y: 10 }), look = marksOf(s);
    const [mine, worker, foe] = [addUnit(s, 0, 'spearman', at(10)), addUnit(s, 0, 'villager', at(14)), addUnit(s, 1, 'archer', at(18))];
    look(1); expect(look.under('fury', mine.pos)).toBe(0);
    s.players[0].cry = { left: 8, ready: 60 }; look(2);
    expect(look.under('fury', mine.pos)).toBe(1); expect(look.under('wave', mine.pos)).toBe(1);
    for (const u of [worker, foe]) for (const n of ['fury', 'wave']) expect(look.under(n, u.pos)).toBe(0);
    s.players[0].cry = { left: 5, ready: 57 }; look(5); expect(look.under('fury', mine.pos)).toBe(1); expect(look.under('wave', mine.pos)).toBe(0);
    s.players[0].cry = { left: 0, ready: 52 }; look(10); expect(look.under('fury', mine.pos)).toBe(0);
    s.players[0].cry = { left: 8, ready: 60 }; look(62); expect(look.under('wave', mine.pos)).toBe(1); // and again with the next
  });
  it('ends with the cry, though it still recharges', () => {
    const s = arena(), u = addUnit(s, 0, 'spearman', { x: 10, y: 10 }), look = marksOf(s); s.players[0].cry = { left: 0, ready: 52 };
    expect(look(1)(u.pos)).toEqual([]);
  });
});

it('signs over the most units there can be are all drawn, and in no more draws than bars take', () => {
  const s = arena({ teams: [0, 1, 2, 3] }); for (const p of s.players) p.cry = { left: 8, ready: 60 };
  for (let i = 0; i < 320; i++) addUnit(s, i % 4, 'spearman', { x: 2 + (i % 20) * 3, y: 2 + Math.floor(i / 20) * 3 }).hp = 10;
  const look = marksOf(s); look(1); for (const u of s.units.values()) u.hp = 11;
  const seen = look(1.1); for (const u of s.units.values()) { expect(seen(u.pos)).toContain(PLAYER_COLORS[u.owner]); if (u.owner === 0) expect(seen(u.pos)).toContain(HEALING); }
  const root = new THREE.Group(); createMarks(root); let over = 0; root.traverse(o => { if (o instanceof THREE.InstancedMesh && o.renderOrder >= 10) over++; });
  expect(over).toBe(2);
});
