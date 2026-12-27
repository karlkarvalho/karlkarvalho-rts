import { describe, expect, it } from 'vitest';
import { TICK } from '../../../src/sim/balance';
import { stepCombat } from '../../../src/sim/combat';
import { applyCommand } from '../../../src/sim/commands';
import { addBuilding, addUnit, middle } from '../../../src/sim/map';
import { checkEnd, eliminate, total } from '../../../src/sim/scoring';
import type { Building, GameState } from '../../../src/sim/types';
import { arena, unitsOf } from './helpers';

const tc = (s: GameState, p: number): Building => [...s.buildings.values()].find(b => b.owner === p && b.kind === 'townCenter')!;

describe('losing the Town Centre', () => {
  it('takes everything the player had, gives 300 to who did it, and ends a match of two', () => {
    const s = arena({ keepBases: true });
    addBuilding(s, 1, 'house', { x: 30, y: 30 }); addUnit(s, 1, 'spearman', { x: 5, y: 5 });
    const b = tc(s, 1), m = middle(b);
    b.hp = 1;
    addUnit(s, 0, 'knight', { x: m.x - 2.5, y: m.y }).order = { t: 'attack', target: b.id };
    stepCombat(s, new Map()); checkEnd(s);
    expect([...s.buildings.values()].some(x => x.owner === 1)).toBe(false);
    expect(unitsOf(s, 1)).toHaveLength(0);
    expect(s.players[1].alive).toBe(false);
    expect(s.players[0].score.military).toBe(300);
    expect(s.result).toEqual({ winners: [0], reason: 'conquest' });
  });
});

describe('giving up', () => {
  it('hands the match to the other player, without points', () => {
    const s = arena({ keepBases: true });
    expect(applyCommand(s, 1, { t: 'resign' })).toBeNull();
    expect(s.result).toEqual({ winners: [0], reason: 'resign' });
    expect(total(s.players[0])).toBe(0);
  });
  it('in a team leaves the base to a bot', () => {
    const s = arena({ teams: [0, 0, 1, 1], keepBases: true });
    applyCommand(s, 0, { t: 'resign' });
    expect(s.players[0]).toMatchObject({ bot: true, alive: true });
    expect(tc(s, 0)).toBeDefined();
    expect(s.result).toBeNull();
  });
});

describe('the end', () => {
  it('comes only when one team has a Town Centre left', () => {
    const s = arena({ teams: [0, 0, 1, 1], keepBases: true });
    eliminate(s, 2, 0); checkEnd(s);
    expect(s.result).toBeNull();
    eliminate(s, 3, 1); checkEnd(s);
    expect(s.result).toEqual({ winners: [0, 1], reason: 'conquest' });
  });
  it('never comes by the clock, however long the match and whatever the points', () => {
    const s = arena({ keepBases: true });
    s.players[1].score.economy = 5000; s.tick = 3 * 60 * 60 / TICK; checkEnd(s);
    expect(s.result).toBeNull();
    eliminate(s, 1, 0); checkEnd(s);
    expect(s.result).toEqual({ winners: [0], reason: 'conquest' });
  });
  it('goes to points when the last two Town Centres fall together', () => {
    const s = arena({ keepBases: true });
    s.players[1].score.economy = 7;
    eliminate(s, 0, 1); eliminate(s, 1, 0); checkEnd(s);
    expect(s.result).toEqual({ winners: [1], reason: 'conquest' });
  });

  it('takes a fallen player off everyone\'s map', () => {
    const s = arena({ teams: [0, 1, 2], keepBases: true }), theirs = [...s.buildings.values()].filter(b => b.owner !== 0);
    for (const b of theirs) s.players[0].seenBuildings.set(b.id, { ...b });
    eliminate(s, 1, 0);
    expect([...s.players[0].seenBuildings.values()].map(b => b.owner)).toEqual([2]);
  });
});
