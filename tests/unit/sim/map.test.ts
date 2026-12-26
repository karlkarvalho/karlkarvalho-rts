import { describe, expect, it } from 'vitest';
import { footprint, isBlocked, newGame } from '../../../src/sim/map';
import type { GameState, Vec } from '../../../src/sim/types';

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);
const make = (seed: number, n: number): GameState =>
  newGame({ seed, players: Array.from({ length: n }, (_, i) => ({ team: i, bot: false })) });
const center = (s: GameState, p: number): Vec => {
  const b = [...s.buildings.values()].find(x => x.owner === p && x.kind === 'townCenter')!;
  return { x: b.at.x + 2, y: b.at.y + 2 };
};
const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Tiles reachable from a point, walking in four directions. */
function flood(s: GameState, from: Vec): Set<number> {
  const seen = new Set<number>(), todo = [Math.floor(from.y) * s.size + Math.floor(from.x)];
  while (todo.length) {
    const c = todo.pop()!;
    if (seen.has(c)) continue;
    seen.add(c);
    const x = c % s.size, y = (c - x) / s.size;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!isBlocked(s, x + dx, y + dy)) todo.push((y + dy) * s.size + x + dx);
  }
  return seen;
}

describe('newGame', () => {
  it('sizes the map by the number of players', () => {
    expect([2, 3, 4].map(n => make(1, n).size)).toEqual([64, 88, 88]);
  });

  it('gives every player the same start on every seed', () => {
    for (const seed of SEEDS) for (const n of [2, 3, 4]) {
      const s = make(seed, n);
      for (const p of s.players) {
        const c = center(s, p.id), near = (kind: string, d: number): number =>
          [...s.nodes.values()].filter(x => x.kind === kind && dist(x.at, c) < d).length;
        expect(p.res).toEqual({ food: 200, wood: 200, gold: 0 });
        expect([...s.units.values()].filter(u => u.owner === p.id && u.kind === 'villager')).toHaveLength(5);
        expect(near('bush', 10)).toBe(6);
        expect(near('mine', 12)).toBe(1);
        expect(near('tree', 14)).toBeGreaterThanOrEqual(20);
      }
    }
  });

  it('is the same map seen from every side', () => {
    for (const seed of SEEDS) for (const n of [2, 4]) {
      const s = make(seed, n), at = new Map([...s.nodes.values()].map(x => [`${x.at.x},${x.at.y}`, x.kind]));
      const last = s.size - 1;
      for (const x of s.nodes.values()) {
        const other = n === 2 ? { x: last - x.at.x, y: last - x.at.y } : { x: last - x.at.y, y: x.at.x };
        expect(at.get(`${other.x},${other.y}`)).toBe(x.kind);
      }
    }
  });

  it('puts the relic in the centre, reachable from every base', () => {
    for (const seed of SEEDS) for (const n of [2, 3, 4]) {
      const s = make(seed, n);
      expect(s.relic.at).toEqual({ x: s.size / 2, y: s.size / 2 });
      const free = flood(s, s.relic.at);
      for (const u of s.units.values()) expect(free.has(Math.floor(u.pos.y) * s.size + Math.floor(u.pos.x))).toBe(true);
      // Every node can be worked: some tile beside it can be reached.
      for (const x of s.nodes.values()) if (x.kind !== 'tree')
        expect([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => free.has((x.at.y + dy) * s.size + x.at.x + dx))).toBe(true);
    }
  });

  it('repeats exactly for the same seed, and differs for another', () => {
    const nodes = (seed: number): unknown => [...make(seed, 2).nodes.values()];
    expect(nodes(5)).toEqual(nodes(5));
    expect(nodes(5)).not.toEqual(nodes(6));
  });

  it('blocks the tiles under buildings and nodes', () => {
    const s = make(1, 2);
    for (const b of s.buildings.values()) for (const c of footprint(b)) expect(isBlocked(s, c.x, c.y)).toBe(true);
    for (const x of s.nodes.values()) expect(isBlocked(s, x.at.x, x.at.y)).toBe(true);
    expect(isBlocked(s, -1, 0)).toBe(true);
  });
});
