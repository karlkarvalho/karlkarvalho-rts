import { describe, expect, it } from 'vitest';
import { balance, TICK } from '../../../src/sim/balance';
import { canPlace, cancelBuilding, findFarmSpot, placeBuilding, popCap, popUsed, sendBuilders, stepConstruction } from '../../../src/sim/construction';
import { gapTo } from '../../../src/sim/economy';
import { addBuilding, addUnit, footprint, isBlocked, newGame } from '../../../src/sim/map';
import type { Building, GameState } from '../../../src/sim/types';
import { arena, rich, unitsOf } from './helpers';

/** Seconds until a building is finished. */
function finish(s: GameState, b: Building, max = 60): number {
  for (let i = 1; i <= max / TICK; i++) { stepConstruction(s); s.tick++; if (b.progress >= 1) return i * TICK; }
  return max;
}
function site(workers: number): { s: GameState; b: Building } {
  const s = arena(); rich(s, 0);
  const b = placeBuilding(s, 0, 'house', { x: 20, y: 20 });
  for (let i = 0; i < workers; i++) addUnit(s, 0, 'villager', { x: 19.6, y: 20.2 + i * 0.3 }).order = { t: 'build', building: b.id };
  return { s, b };
}

describe('building', () => {
  it.each([[1, 10], [3, 5], [4, 4], [5, 4]])('with %d villagers a house takes %d seconds', (n, seconds) => {
    const { s, b } = site(n);
    expect(Math.abs(finish(s, b) - seconds)).toBeLessThan(0.15);
    expect(b.hp).toBeCloseTo(400, 3);
    expect(unitsOf(s, 0).every(u => u.order.t === 'idle')).toBe(true);
  });

  it('leaves the relic in the open', () => {
    const s = arena(); rich(s, 0); s.players[0].explored.fill(1);
    const { x, y } = s.relic.at;
    for (const kind of ['house', 'farm'] as const) {
      expect(canPlace(s, 0, kind, { x: Math.floor(x), y: Math.floor(y) })).toBe('blocked');
      expect(canPlace(s, 0, kind, { x: Math.floor(x) + 3, y: Math.floor(y) + 3 })).toBeNull();
    }
  });

  it('gains health with progress', () => {
    const { s, b } = site(1);
    for (let i = 0; i < 50; i++) stepConstruction(s);
    expect(b.progress).toBeCloseTo(0.5, 1);
    expect(b.hp).toBeCloseTo(200, -1);
  });

  it('calls the two nearest villagers who are not building', () => {
    const s = arena(); rich(s, 0);
    const near = [0, 1].map(i => addUnit(s, 0, 'villager', { x: 17.5 + i, y: 20.5 })), far = addUnit(s, 0, 'villager', { x: 40.5, y: 20.5 });
    const b = placeBuilding(s, 0, 'house', { x: 20, y: 20 });
    stepConstruction(s);
    for (const u of near) expect(u.order).toEqual({ t: 'build', building: b.id });
    expect(far.order.t).toBe('idle');
  });
});

describe('population', () => {
  it('starts at 10, grows with finished houses and the castle, and stops at the most', () => {
    const s = arena({ keepBases: true });
    expect(popCap(s, 0)).toBe(10);
    const h = addBuilding(s, 0, 'house', { x: 30, y: 10 }, 0.5);
    expect(popCap(s, 0)).toBe(10);
    h.progress = 1;
    expect(popCap(s, 0)).toBe(15);
    addBuilding(s, 0, 'castle', { x: 30, y: 20 });
    expect(popCap(s, 0)).toBe(25);
    for (let i = 0; i < balance.popMax / balance.buildings.house.pop!; i++) addBuilding(s, 0, 'house', { x: 34 + i * 2, y: 10 });
    expect(popCap(s, 0)).toBe(balance.popMax);
  });
  it('counts siege as 3 and units in training too', () => {
    const s = arena(), b = addBuilding(s, 0, 'workshop', { x: 20, y: 20 });
    addUnit(s, 0, 'villager', { x: 5, y: 5 });
    b.queue.push({ kind: 'ram', left: 5 });
    expect(popUsed(s, 0)).toBe(4);
  });
});

describe('canPlace', () => {
  it('says why a place or a building is refused', () => {
    const s = arena({ keepBases: true }), base = [...s.buildings.values()][0];
    expect(canPlace(s, 0, 'house', { x: 24, y: 30 })).toBeNull();
    expect(canPlace(s, 0, 'house', base.at)).toBe('blocked');
    expect(canPlace(s, 0, 'house', { x: 63, y: 30 })).toBe('blocked');
    expect(canPlace(s, 0, 'house', { x: -1, y: 30 })).toBe('blocked');
    expect(canPlace(s, 0, 'house', { x: NaN, y: 30 })).toBe('invalid');
    expect(canPlace(s, 0, 'house', { x: 24.5, y: 30 })).toBe('invalid');
    expect(canPlace(s, 0, 'range', { x: 24, y: 30 })).toBe('age');
    expect(canPlace(s, 0, 'townCenter', { x: 24, y: 30 })).toBe('invalid');
    addBuilding(s, 0, 'farm', { x: 40, y: 30 });
    expect(canPlace(s, 0, 'house', { x: 41, y: 31 })).toBe('blocked');
    s.players[0].explored.fill(0);
    expect(canPlace(s, 0, 'house', { x: 24, y: 30 })).toBe('blocked');
  });
  it('allows four towers and one castle', () => {
    const s = arena(); rich(s, 0); s.players[0].age = 2;
    for (let i = 0; i < 4; i++) { expect(canPlace(s, 0, 'tower', { x: 20 + i * 2, y: 10 })).toBeNull(); placeBuilding(s, 0, 'tower', { x: 20 + i * 2, y: 10 }); }
    expect(canPlace(s, 0, 'tower', { x: 30, y: 10 })).toBe('limit');
    placeBuilding(s, 0, 'castle', { x: 20, y: 20 });
    expect(canPlace(s, 0, 'castle', { x: 30, y: 20 })).toBe('limit');
  });
});

describe('placing on people', () => {
  it('moves six units out from under a new building', () => {
    const s = arena(); rich(s, 0);
    for (let i = 0; i < 6; i++) addUnit(s, i % 2, 'spearman', { x: 20.3 + i * 0.2, y: 20.5 });
    placeBuilding(s, 0, 'barracks', { x: 20, y: 20 });
    for (const u of s.units.values()) expect(isBlocked(s, Math.floor(u.pos.x), Math.floor(u.pos.y))).toBe(false);
  });
});

describe('cancelling and repairing', () => {
  it('gives back 75% and opens the ground', () => {
    const s = arena(); s.players[0].res.wood = 100;
    const b = placeBuilding(s, 0, 'house', { x: 20, y: 20 });
    expect(s.players[0].res.wood).toBe(50);
    cancelBuilding(s, b);
    expect(s.players[0].res.wood).toBe(87.5);
    expect(s.buildings.has(b.id)).toBe(false);
    expect(footprint(b).some(c => isBlocked(s, c.x, c.y))).toBe(false);
  });
  it('repairs from half to full for a quarter of the price', () => {
    const s = arena(); s.players[0].res.wood = 100;
    const b = addBuilding(s, 0, 'house', { x: 20, y: 20 }); b.hp = 200;
    addUnit(s, 0, 'villager', { x: 19.6, y: 20.5 });
    sendBuilders(s, b, 'repair', 1);
    for (let i = 0; i < 100; i++) stepConstruction(s);
    expect(b.hp).toBeCloseTo(400, 3);
    expect(s.players[0].res.wood).toBeCloseTo(87.5, 3);
    expect(unitsOf(s, 0)[0].order.t).toBe('idle');
  });
  it('stops repairing without money, never going below zero', () => {
    const s = arena(); s.players[0].res = { food: 0, wood: 1, gold: 0 };
    const b = addBuilding(s, 0, 'house', { x: 20, y: 20 }); b.hp = 100;
    addUnit(s, 0, 'villager', { x: 19.6, y: 20.5 });
    sendBuilders(s, b, 'repair', 1);
    for (let i = 0; i < 100; i++) stepConstruction(s);
    expect(s.players[0].res.wood).toBeGreaterThanOrEqual(0);
    expect(b.hp).toBeLessThan(120);
  });
});

describe('findFarmSpot', () => {
  it('finds a valid place near the Town Centre on real maps, and null when there is none', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const s = newGame({ seed, players: [{ team: 0, bot: false }, { team: 1, bot: false }] });
      s.players[0].explored.fill(1); rich(s, 0);
      const home = [...s.buildings.values()].find(b => b.owner === 0)!;
      for (let i = 0; i < 6; i++) {
        const at = findFarmSpot(s, 0)!;
        expect(canPlace(s, 0, 'farm', at)).toBeNull();
        expect(gapTo({ x: at.x + 1.5, y: at.y + 1.5 }, home)).toBeLessThan(balance.build.farmRadius);
        placeBuilding(s, 0, 'farm', at);
      }
    }
    const s = arena({ keepBases: true }); s.blocked.fill(1);
    expect(findFarmSpot(s, 0)).toBeNull();
  });
});
