import { describe, expect, it } from 'vitest';
import { TICK } from '../../../src/sim/balance';
import { addUnit, isBlocked } from '../../../src/sim/map';
import { ejectUnits, invalidatePaths, moveToward, nearestReachable, separate } from '../../../src/sim/movement';
import type { GameState, Unit, Vec } from '../../../src/sim/types';
import { arena } from './helpers';

const wall = (s: GameState, cells: Vec[]): void => { for (const c of cells) s.blocked[c.y * s.size + c.x] = 1; invalidatePaths(s); };
const column = (x: number, y0: number, y1: number): Vec[] => Array.from({ length: y1 - y0 + 1 }, (_, i) => ({ x, y: y0 + i }));
/** Walks until every unit says it arrived; gives the seconds it took. */
function walk(s: GameState, units: Unit[], goal: Vec, reach = 0.2, max = 60): number {
  for (let t = 0; t < max; t += TICK) {
    let all = true;
    for (const u of units) if (!moveToward(s, u, goal, reach)) all = false;
    separate(s);
    for (const u of units) expect(isBlocked(s, Math.floor(u.pos.x), Math.floor(u.pos.y))).toBe(false);
    if (all) return t;
  }
  return max;
}

describe('moveToward', () => {
  it('walks 20 open tiles in 10 seconds with a spearman', () => {
    const s = arena(), u = addUnit(s, 0, 'spearman', { x: 10.5, y: 10.5 });
    expect(Math.abs(walk(s, [u], { x: 30.5, y: 10.5 }) - 10)).toBeLessThan(0.3);
  });

  it('goes round a wall without crossing it', () => {
    const s = arena(), u = addUnit(s, 0, 'spearman', { x: 10.5, y: 30.5 });
    wall(s, column(20, 20, 40));
    const seconds = walk(s, [u], { x: 30.5, y: 30.5 });
    expect(Math.hypot(u.pos.x - 30.5, u.pos.y - 30.5)).toBeLessThan(0.3);
    expect(seconds).toBeGreaterThan(12);
    expect(seconds).toBeLessThan(18);
  });

  it('gathers 20 units round one point without stacking them', () => {
    const s = arena(), goal = { x: 40, y: 30 };
    const us = Array.from({ length: 20 }, (_, i) => addUnit(s, 0, 'spearman', { x: 12 + i % 5, y: 12 + Math.floor(i / 5) }));
    walk(s, us, goal, 0.2, 40);
    for (const u of us) expect(Math.hypot(u.pos.x - goal.x, u.pos.y - goal.y)).toBeLessThan(4);
    for (const a of us) for (const b of us) if (a !== b) expect(Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y)).toBeGreaterThan(0.3);
  });

  it('takes the new way after the ground changes', () => {
    const s = arena(), u = addUnit(s, 0, 'spearman', { x: 10.5, y: 30.5 }), goal = { x: 30.5, y: 30.5 };
    for (let i = 0; i < 10; i++) moveToward(s, u, goal, 0.2);
    wall(s, column(20, 25, 35));
    walk(s, [u], goal);
    expect(u.pos.x).toBeGreaterThan(30);
  });
});

describe('nearestReachable', () => {
  it('gives a free tile beside a goal inside a rock', () => {
    const s = arena();
    wall(s, [{ x: 30, y: 30 }]);
    const p = nearestReachable(s, { x: 10.5, y: 30.5 }, { x: 30.5, y: 30.5 });
    expect(isBlocked(s, Math.floor(p.x), Math.floor(p.y))).toBe(false);
    expect(Math.hypot(p.x - 30.5, p.y - 30.5)).toBeLessThan(1.6);
  });

  it('stops outside a closed ring, and a unit sent there stops too', () => {
    const s = arena();
    wall(s, [...column(28, 28, 34), ...column(34, 28, 34), ...Array.from({ length: 5 }, (_, i) => ({ x: 29 + i, y: 28 })), ...Array.from({ length: 5 }, (_, i) => ({ x: 29 + i, y: 34 }))]);
    const goal = { x: 31.5, y: 31.5 }, p = nearestReachable(s, { x: 10.5, y: 31.5 }, goal);
    expect(p.x).toBeLessThan(28);
    expect(Math.hypot(p.x - goal.x, p.y - goal.y)).toBeLessThan(5);
    const u = addUnit(s, 0, 'spearman', { x: 10.5, y: 31.5 });
    expect(walk(s, [u], goal)).toBeLessThan(15);
  });
});

describe('ejectUnits', () => {
  it('leaves every unit on a free tile', () => {
    const s = arena(), cells = column(20, 20, 23).flatMap(c => [0, 1, 2, 3].map(dx => ({ x: c.x + dx, y: c.y })));
    const us = Array.from({ length: 6 }, (_, i) => addUnit(s, 0, 'villager', { x: 21 + i * 0.3, y: 21.5 }));
    wall(s, cells);
    ejectUnits(s, cells);
    for (const u of us) expect(isBlocked(s, Math.floor(u.pos.x), Math.floor(u.pos.y))).toBe(false);
  });
});
