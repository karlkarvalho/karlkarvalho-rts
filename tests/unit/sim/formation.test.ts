import { describe, expect, it } from 'vitest';
import { slotsFor, spotOf } from '../../../src/sim/formation';
import type { UnitKind, Vec } from '../../../src/sim/types';

/** So many of each kind, numbered from 1 in the order given. */
const army = (...of: [UnitKind, number][]): { id: number; kind: UnitKind }[] =>
  of.flatMap(([kind, n]) => Array.from({ length: n }, () => kind)).map((kind, i) => ({ id: i + 1, kind }));

/** The places of one kind, in the order of the ids. */
const placesOf = (units: { id: number; kind: UnitKind }[], kind: UnitKind): Vec[] => {
  const slots = slotsFor(units); return units.filter(u => u.kind === kind).sort((a, b) => a.id - b.id).map(u => slots.get(u.id)!);
};
const xs = (v: Vec[]): number[] => v.map(p => p.x);
const ys = (v: Vec[]): number[] => v.map(p => +p.y.toFixed(3));

describe('the places of a formation', () => {
  it('puts spearmen ahead of archers, archers ahead of rams, rams ahead of catapults', () => {
    const units = army(['catapult', 1], ['ram', 1], ['archer', 6], ['spearman', 8]);
    const l = xs(placesOf(units, 'spearman')), a = xs(placesOf(units, 'archer')), r = xs(placesOf(units, 'ram')), k = xs(placesOf(units, 'catapult'));
    expect(Math.max(...l)).toBe(0); expect(Math.min(...l)).toBeGreaterThan(Math.max(...a));
    expect(Math.min(...a)).toBeGreaterThan(Math.max(...r)); expect(Math.min(...r)).toBeGreaterThan(Math.max(...k));
  });

  it('fills a row from the middle out, 0.8 apart, at most 8 wide', () => {
    const l = placesOf(army(['spearman', 10]), 'spearman');
    expect(xs(l)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, -1, -1]);
    expect(ys(l)).toEqual([0.4, -0.4, 1.2, -1.2, 2, -2, 2.8, -2.8, 0.4, -0.4]);
    expect(ys(placesOf(army(['spearman', 3]), 'spearman'))).toEqual([0, 0.8, -0.8]);
  });

  it('splits cavalry over both flanks, two files a side, growing backwards', () => {
    const units = army(['spearman', 8], ['knight', 6]), c = placesOf(units, 'knight');
    expect(c.filter(p => p.y > 2.8)).toHaveLength(3); expect(c.filter(p => p.y < -2.8)).toHaveLength(3);
    for (const p of c) expect(p.x).toBeLessThanOrEqual(0);
    for (const side of [1, -1]) {
      const mine = c.filter(p => Math.sign(p.y) === side);
      expect(ys(mine).map(Math.abs).sort()).toEqual([3.6, 3.6, 4.4]); expect(xs(mine).sort()).toEqual([-1, 0, 0]);
    }
  });

  it('keeps the flanks outside the widest line, not only the first', () => {
    const units = army(['spearman', 2], ['archer', 8], ['knight', 4]);
    for (const p of placesOf(units, 'knight')) expect(Math.abs(p.y)).toBeGreaterThan(2.8);
  });

  it('makes cavalry the front line when there are no spearmen', () => {
    const c = placesOf(army(['knight', 16]), 'knight');
    expect(xs(c).filter(x => x === 0)).toHaveLength(8); expect(xs(c).filter(x => x === -1)).toHaveLength(8);
    for (const p of c) expect(Math.abs(p.y)).toBeLessThanOrEqual(2.8 + 1e-9);
    const mixed = army(['knight', 2], ['archer', 2]);
    expect(xs(placesOf(mixed, 'knight'))).toEqual([0, 0]); expect(xs(placesOf(mixed, 'archer'))).toEqual([-1, -1]);
  });

  it('counts each civilization\'s own soldier as the one it stands for', () => {
    const units = army(['spearman', 1], ['berserker', 1], ['archer', 1], ['crossbow', 1], ['horseArcher', 1], ['knight', 1], ['paladin', 1]);
    const x = (kind: UnitKind): number => placesOf(units, kind)[0].x;
    expect([x('spearman'), x('berserker')]).toEqual([0, 0]);
    expect([x('archer'), x('crossbow'), x('horseArcher')]).toEqual([-1, -1, -1]);
    for (const kind of ['knight', 'paladin'] as const) expect(Math.abs(placesOf(units, kind)[0].y)).toBeGreaterThan(0.4);
  });

  it('gives the same places whatever order the units come in', () => {
    const units = army(['spearman', 11], ['archer', 6], ['knight', 5], ['ram', 2], ['catapult', 1]);
    const shuffled = units.map((_, i) => units[(i * 7 + 3) % units.length]);
    expect(new Set(shuffled).size).toBe(units.length); expect(slotsFor(shuffled)).toEqual(slotsFor(units));
  });

  it('gives villagers no place', () => {
    expect(slotsFor(army(['villager', 2], ['spearman', 1])).size).toBe(1);
  });

  it('turns a place with the heading', () => {
    const ahead = spotOf({ x: 10, y: 10 }, { x: 0, y: 1 }, { x: 2, y: 0 });
    expect(ahead.x).toBeCloseTo(10); expect(ahead.y).toBeCloseTo(12);
    const right = spotOf({ x: 10, y: 10 }, { x: 0, y: 1 }, { x: 0, y: 2 });
    expect(right.x).toBeCloseTo(8); expect(right.y).toBeCloseTo(10);
  });
});
