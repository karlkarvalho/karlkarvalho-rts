import { balance } from '../../../src/sim/balance';
import { describe, expect, it } from 'vitest';
import { TICK } from '../../../src/sim/balance';
import { applyCommand } from '../../../src/sim/commands';
import { addBuilding, addUnit, isBlocked } from '../../../src/sim/map';
import { stepProduction } from '../../../src/sim/production';
import type { GameState } from '../../../src/sim/types';
import { arena, rich, unitsOf } from './helpers';

const run = (s: GameState, seconds: number): void => { for (let i = 0; i < Math.round(seconds / TICK); i++) stepProduction(s); };
/** A rich player with a base, houses for 50 and the buildings asked for. */
function town(...kinds: Parameters<typeof addBuilding>[2][]): GameState {
  const s = arena({ keepBases: true }); rich(s, 0);
  for (let i = 0; i < 8; i++) addBuilding(s, 0, 'house', { x: 30 + i * 2, y: 4 });
  kinds.forEach((k, i) => addBuilding(s, 0, k, { x: 24 + i * 5, y: 20 }));
  return s;
}

describe('training', () => {
  it('uses the right building with the shortest queue', () => {
    const s = town('barracks', 'barracks');
    for (let i = 0; i < 4; i++) expect(applyCommand(s, 0, { t: 'train', kind: 'spearman' })).toBeNull();
    expect([...s.buildings.values()].filter(b => b.kind === 'barracks').map(b => b.queue.length)).toEqual([2, 2]);
  });
  it('refuses the sixth in one queue', () => {
    const s = town('barracks');
    for (let i = 0; i < 5; i++) expect(applyCommand(s, 0, { t: 'train', kind: 'spearman' })).toBeNull();
    expect(applyCommand(s, 0, { t: 'train', kind: 'spearman' })).toBe('queueFull');
  });
  it('takes 10 seconds for a spearman, who appears on free ground beside the barracks', () => {
    const s = town('barracks');
    applyCommand(s, 0, { t: 'train', kind: 'spearman' });
    run(s, 9.8);
    expect(unitsOf(s, 0)).toHaveLength(0);
    run(s, 0.3);
    const [u] = unitsOf(s, 0);
    expect(isBlocked(s, Math.floor(u.pos.x), Math.floor(u.pos.y))).toBe(false);
    expect(Math.hypot(u.pos.x - 25.5, u.pos.y - 21.5)).toBeLessThan(4);
  });
  it('refuses more than the houses hold, siege taking 3', () => {
    const s = arena({ keepBases: true }); rich(s, 0); s.players[0].age = 2;
    addBuilding(s, 0, 'workshop', { x: 24, y: 20 });
    for (let i = 0; i < 8; i++) addUnit(s, 0, 'villager', { x: 5, y: 5 });
    expect(applyCommand(s, 0, { t: 'train', kind: 'ram' })).toBe('population');
    expect(applyCommand(s, 0, { t: 'train', kind: 'villager' })).toBeNull();
    expect(applyCommand(s, 0, { t: 'train', kind: 'villager' })).toBeNull();
    expect(applyCommand(s, 0, { t: 'train', kind: 'villager' })).toBe('population');
  });
  it('says what is missing: the age, then the building', () => {
    const s = town();
    expect(applyCommand(s, 0, { t: 'train', kind: 'archer' })).toBe('age');
    expect(applyCommand(s, 0, { t: 'train', kind: 'spearman' })).toBe('requirement');
  });
});

describe('ages', () => {
  it('needs a finished barracks for Feudal, takes 20 seconds, holds up villagers and scores 150', () => {
    const s = town(), p = s.players[0];
    expect(applyCommand(s, 0, { t: 'advanceAge' })).toBe('requirement');
    const b = addBuilding(s, 0, 'barracks', { x: 24, y: 20 }, 0.5);
    expect(applyCommand(s, 0, { t: 'advanceAge' })).toBe('requirement');
    b.progress = 1; p.res.food = 350;
    applyCommand(s, 0, { t: 'train', kind: 'villager' });
    expect(applyCommand(s, 0, { t: 'advanceAge' })).toBeNull();
    expect(p.res.food).toBe(0);
    expect(applyCommand(s, 0, { t: 'advanceAge' })).toBe('alreadyDone');
    run(s, 19.8);
    expect(p.age).toBe(0);
    expect(unitsOf(s, 0)).toHaveLength(0);
    run(s, 0.4);
    expect(p.age).toBe(1);
    expect(p.score.ages).toBe(150);
    run(s, 10);
    expect(unitsOf(s, 0)).toHaveLength(1);
  });
  it('needs two finished Feudal buildings for Castelos, two of the same counting', () => {
    const s = town('barracks', 'smith'); s.players[0].age = 1;
    expect(applyCommand(s, 0, { t: 'advanceAge' })).toBe('requirement');
    addBuilding(s, 0, 'smith', { x: 40, y: 20 });
    expect(applyCommand(s, 0, { t: 'advanceAge' })).toBeNull();
    run(s, 30.2);
    expect(s.players[0].age).toBe(2);
    expect(applyCommand(s, 0, { t: 'advanceAge' })).toBe('alreadyDone');
  });
});

describe('upgrades', () => {
  it('take 25 seconds and happen once', () => {
    const s = town('smith'), p = s.players[0]; p.age = 1;
    expect(applyCommand(s, 0, { t: 'research', up: 'attack' })).toBeNull();
    expect(applyCommand(s, 0, { t: 'research', up: 'attack' })).toBe('alreadyDone');
    run(s, 24.8);
    expect(p.upgrades).toEqual([]);
    run(s, 0.4);
    expect(p.upgrades).toEqual(['attack']);
    expect(applyCommand(s, 0, { t: 'research', up: 'attack' })).toBe('alreadyDone');
  });
  it('need the building, the age, and the first level before the second', () => {
    const s = town('warehouse'), p = s.players[0];
    expect(applyCommand(s, 0, { t: 'research', up: 'attack' })).toBe('age');
    p.age = 1;
    expect(applyCommand(s, 0, { t: 'research', up: 'attack' })).toBe('requirement');
    expect(applyCommand(s, 0, { t: 'research', up: 'gather2' })).toBe('age');
    p.age = 2;
    expect(applyCommand(s, 0, { t: 'research', up: 'gather2' })).toBe('requirement');
    p.upgrades.push('gather1');
    expect(applyCommand(s, 0, { t: 'research', up: 'gather2' })).toBeNull();
  });
  it('raise the health of the soldiers already there by a fifth, not the villagers', () => {
    const s = town('smith'); s.players[0].age = 1;
    const a = addUnit(s, 0, 'spearman', { x: 5, y: 5 }), v = addUnit(s, 0, 'villager', { x: 6, y: 5 });
    a.hp = 35;
    applyCommand(s, 0, { t: 'research', up: 'health' });
    run(s, 25.2);
    expect(a.hp).toBeCloseTo(42);
    expect(v.hp).toBe(40);
    expect(addUnit(s, 0, 'spearman', { x: 7, y: 5 }).hp).toBeCloseTo(84);
  });
});

describe('a warehouse', () => {
  it('gives gold for food or wood, for as long as there is some to give', () => {
    const s = town('warehouse'), p = s.players[0], { give, gold } = balance.trade; p.age = 1; p.res = { food: give * 2, wood: give - 1, gold: 5 };
    expect(applyCommand(s, 0, { t: 'trade', give: 'food' })).toBeNull(); expect(p.res).toEqual({ food: give, wood: give - 1, gold: 5 + gold });
    expect(applyCommand(s, 0, { t: 'trade', give: 'wood' })).toBe('resources');
    applyCommand(s, 0, { t: 'trade', give: 'food' }); expect(applyCommand(s, 0, { t: 'trade', give: 'food' })).toBe('resources'); expect(p.res.gold).toBe(5 + gold * 2);
  });
  it('gives none in the first age, without the warehouse, or for gold itself', () => {
    const s = town('warehouse'); rich(s, 0); expect(applyCommand(s, 0, { t: 'trade', give: 'food' })).toBe('age');
    const bare = town('smith'); rich(bare, 0); bare.players[0].age = 1; expect(applyCommand(bare, 0, { t: 'trade', give: 'food' })).toBe('requirement');
    expect(applyCommand(s, 0, { t: 'trade', give: 'gold' as never })).toBe('invalid');
  });
});

describe('the most villagers', () => {
  /** A town with room for all and so many villagers. */
  const crowd = (n: number) => {
    const s = arena({ keepBases: true }); s.players[0].res = { food: 9000, wood: 9000, gold: 9000 };
    for (const [id, u] of s.units) if (u.owner === 0) s.units.delete(id);
    for (let i = 0; i < 14; i++) addBuilding(s, 0, 'house', { x: 4 + (i % 10) * 3, y: 40 + Math.floor(i / 10) * 3 });
    addBuilding(s, 0, 'barracks', { x: 30, y: 30 });
    for (let i = 0; i < n; i++) addUnit(s, 0, 'villager', { x: 5 + i % 10, y: 52 + Math.floor(i / 10) });
    return s;
  };
  it('leaves room for soldiers', () => {
    const s = crowd(balance.villagersMax); expect(applyCommand(s, 0, { t: 'train', kind: 'villager' })).toBe('villagers'); expect(applyCommand(s, 0, { t: 'train', kind: 'spearman' })).toBeNull();
    expect(balance.popMax - balance.villagersMax).toBeGreaterThanOrEqual(40);
  });
  it('counts those on their way', () => {
    const s = crowd(balance.villagersMax - 1); expect(applyCommand(s, 0, { t: 'train', kind: 'villager' })).toBeNull(); expect(applyCommand(s, 0, { t: 'train', kind: 'villager' })).toBe('villagers');
  });
  it('gives the place back when one dies', () => {
    const s = crowd(balance.villagersMax); s.units.delete([...s.units.values()].find(u => u.owner === 0)!.id); expect(applyCommand(s, 0, { t: 'train', kind: 'villager' })).toBeNull();
  });
  it('is the reason given even with no house free', () => {
    const s = crowd(balance.villagersMax); for (const [id, b] of s.buildings) if (b.owner === 0 && b.kind === 'house') s.buildings.delete(id);
    expect(applyCommand(s, 0, { t: 'train', kind: 'villager' })).toBe('villagers');
  });
});
