import { describe, expect, it } from 'vitest';
import { TICK } from '../../../src/sim/balance';
import { canPlace, placeBuilding, stepConstruction } from '../../../src/sim/construction';
import { addBuilding, addUnit, isBlocked } from '../../../src/sim/map';
import { nearestReachable } from '../../../src/sim/movement';
import { stepProduction } from '../../../src/sim/production';
import type { GameState, Vec } from '../../../src/sim/types';
import { arena, rich, unitsOf } from './helpers';

/** Closes a square ring of tiles, by hand. */
function ring(s: GameState, x0: number, y0: number, size: number, open: Vec[] = []): void {
  for (let i = 0; i < size; i++) for (const [x, y] of [[x0 + i, y0], [x0 + i, y0 + size - 1], [x0, y0 + i], [x0 + size - 1, y0 + i]]) if (!open.some(o => o.x === x && o.y === y)) s.blocked[y * s.size + x] = 1;
}
const free = (s: GameState, from: Vec): boolean => { const p = nearestReachable(s, from, s.relic.at); return Math.hypot(p.x - s.relic.at.x, p.y - s.relic.at.y) < 1; };

describe('the ground stays open', () => {
  it('lets whoever a new building shuts in step out', () => {
    const s = arena(); rich(s, 0); ring(s, 10, 10, 6, [{ x: 12, y: 15 }, { x: 13, y: 15 }]);
    const u = addUnit(s, 0, 'villager', { x: 12.5, y: 12.5 });
    expect(canPlace(s, 0, 'house', { x: 12, y: 15 })).toBeNull();
    placeBuilding(s, 0, 'house', { x: 12, y: 15 });
    expect(free(s, u.pos)).toBe(true);
  });

  it('pushes units from under a building to ground that leads somewhere', () => {
    const s = arena(); rich(s, 0); ring(s, 10, 10, 3); s.blocked[10 * s.size + 13] = s.blocked[10 * s.size + 14] = 1; // one free tile, shut in, right beside the site
    const u = addUnit(s, 0, 'spearman', { x: 13.1, y: 11.5 });
    placeBuilding(s, 0, 'house', { x: 13, y: 11 });
    expect(free(s, u.pos)).toBe(true);
  });

  it('trains units onto open ground, not into a gap between buildings', () => {
    const s = arena(); rich(s, 0);
    const b = addBuilding(s, 0, 'barracks', { x: 10, y: 10 }); ring(s, 12, 12, 3); s.blocked[13 * s.size + 13] = 0;
    b.queue.push({ kind: 'spearman', left: TICK });
    stepProduction(s);
    expect(unitsOf(s, 0)).toHaveLength(1);
    expect(free(s, unitsOf(s, 0)[0].pos)).toBe(true);
  });

  it('refuses a building that would wall off a whole town or a building already there', () => {
    const town = arena(); rich(town, 0); ring(town, 5, 5, 16, [{ x: 12, y: 20 }, { x: 13, y: 20 }]);
    expect(canPlace(town, 0, 'house', { x: 12, y: 20 })).toBe('blocked');
    const s = arena(); rich(s, 0); ring(s, 10, 10, 6, [{ x: 12, y: 15 }, { x: 13, y: 15 }]);
    addBuilding(s, 0, 'house', { x: 11, y: 11 });
    expect(canPlace(s, 0, 'house', { x: 12, y: 15 })).toBe('blocked');
  });

  it('refuses a site nobody can get to', () => {
    const s = arena(); rich(s, 0); ring(s, 10, 10, 6);
    expect(canPlace(s, 0, 'house', { x: 12, y: 12 })).toBe('blocked');
  });

  it('keeps everyone free however tightly a town is built', () => {
    for (const seed of [1, 2, 3, 4]) {
      const s = arena({ keepBases: true, seed }), b = s.players[0].base; rich(s, 0); s.players[0].age = 2;
      for (let i = 0; i < 20; i++) addUnit(s, 0, i % 2 ? 'villager' : 'spearman', { x: b.x + 3.5 + (i * seed) % 6, y: b.y + 3.5 + (i * 3) % 7 });
      let turn = 0; // the screen moves a little between one building and the next
      for (const kind of ['house', 'barracks', 'house', 'range', 'house', 'stable', 'smith', 'house', 'house', 'tower', 'house', 'workshop', 'tower', 'house'] as const) {
        turn++; const mx = b.x + 5 + (turn * seed * 7) % 5, my = b.y + 5 + (turn * 5) % 6;
        let best: Vec | null = null, near = Infinity; // always the closest place that is allowed, wall against wall
        for (let y = 1; y < 30; y++) for (let x = 1; x < 30; x++) { const d = Math.hypot(x - mx, y - my); if (d < near && canPlace(s, 0, kind, { x, y }) === null) { near = d; best = { x, y }; } }
        placeBuilding(s, 0, kind, best!);
        for (const u of s.units.values()) { expect(isBlocked(s, Math.floor(u.pos.x), Math.floor(u.pos.y))).toBe(false); expect(free(s, u.pos)).toBe(true); }
      }
    }
  });
});

describe('builders', () => {
  it('come from those who can get there, not from the nearest behind a wall', () => {
    const s = arena(); rich(s, 0); ring(s, 14, 18, 6);
    for (const y of [20.5, 21.5]) addUnit(s, 0, 'villager', { x: 17.5, y });
    const able = [0, 1, 2].map(i => addUnit(s, 0, 'villager', { x: 30.5 + i, y: 21.5 })), b = addBuilding(s, 0, 'house', { x: 20, y: 20 }, 0);
    for (let i = 0; i < 40 / TICK && b.progress < 1; i++) stepConstruction(s);
    expect(b.progress).toBe(1);
    expect(able.filter(u => u.pos.x < 25)).toHaveLength(2);
  });

  it('are left at their work when nobody can get there', () => {
    const s = arena(); rich(s, 0);
    const u = addUnit(s, 0, 'villager', { x: 40.5, y: 40.5 }), b = addBuilding(s, 0, 'house', { x: 20, y: 20 }, 0); ring(s, 18, 18, 6);
    for (let i = 0; i < 20; i++) { stepConstruction(s); expect(u.order.t).toBe('idle'); }
    expect(b.progress).toBe(0);
  });
});
