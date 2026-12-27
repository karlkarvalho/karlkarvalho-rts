import { describe, expect, it } from 'vitest';
import { addBuilding, addUnit } from '../../../src/sim/map';
import { eliminate } from '../../../src/sim/scoring';
import { step } from '../../../src/sim/step';
import type { Building, GameState, Unit, UnitKind, Vec } from '../../../src/sim/types';
import { arena } from './helpers';

// With the Town Centres kept, player 0's walls run from 11 to 15 in both directions.
const BESIDE: Vec = { x: 18, y: 13 };

const hurt = (s: GameState, kind: UnitKind = 'spearman', pos: Vec = BESIDE, owner = 0): Unit => {
  const u = addUnit(s, owner, kind, pos);
  u.hp = 10;
  return u;
};
const second = (s: GameState): void => { for (let i = 0; i < 10; i++) step(s, []); };
/** Health after one second of healing from 10. */
const healed = (full: number): number => 10 + full * 0.03;
const townOf = (s: GameState, p: number): Building => [...s.buildings.values()].find(b => b.owner === p)!;
const byPartner = (s: GameState): Vec => { const t = townOf(s, 1); return { x: t.at.x + 6, y: t.at.y + 2 }; };

describe('healing at home', () => {
  it('heals a soldier, an engine and a villager beside their own Town Centre', () => {
    const s = arena({ keepBases: true });
    const spear = hurt(s), ram = hurt(s, 'ram', { x: 18, y: 11 }), villager = hurt(s, 'villager', { x: 18, y: 15 });
    second(s);
    expect(spear.hp).toBeCloseTo(healed(70), 5);
    expect(ram.hp).toBeCloseTo(healed(250), 5);
    expect(villager.hp).toBeCloseTo(healed(40), 5);
  });

  it('heals beside a finished Castle and not beside one still going up', () => {
    const s = arena();
    addBuilding(s, 0, 'castle', { x: 10, y: 10 });
    addBuilding(s, 0, 'castle', { x: 40, y: 40 }, 0.5);
    const done = hurt(s, 'spearman', { x: 16, y: 12 }), going = hurt(s, 'spearman', { x: 46, y: 42 });
    second(s);
    expect(done.hp).toBeCloseTo(healed(70), 5);
    expect(going.hp).toBe(10);
  });

  it('heals beside a partner\'s Town Centre, also once a bot has taken it over', () => {
    const s = arena({ teams: [0, 0, 1], keepBases: true });
    const u = hurt(s, 'spearman', byPartner(s));
    second(s);
    expect(u.hp).toBeCloseTo(healed(70), 5);
    step(s, [{ player: 1, command: { t: 'resign' } }]);
    expect(s.players[1].bot).toBe(true);
    u.hp = 10;
    second(s);
    expect(u.hp).toBeCloseTo(healed(70), 5);
  });

  it('does not heal 7.5 tiles from the walls, and does at 6.5', () => {
    const s = arena({ keepBases: true });
    const far = hurt(s, 'spearman', { x: 22.5, y: 13 }), near = hurt(s, 'spearman', { x: 21.5, y: 11 });
    second(s);
    expect(far.hp).toBe(10);
    expect(near.hp).toBeCloseTo(healed(70), 5);
  });

  it.each([[8.5, 10], [9.5, healed(70)]])('with an enemy soldier %d tiles away ends on %d health', (away, hp) => {
    const s = arena({ keepBases: true });
    const u = hurt(s);
    addUnit(s, 1, 'spearman', { x: BESIDE.x + away, y: BESIDE.y });
    second(s);
    expect(u.hp).toBeCloseTo(hp, 5);
  });

  it('an enemy villager near does not stop it', () => {
    const s = arena({ keepBases: true });
    const u = hurt(s);
    addUnit(s, 1, 'villager', { x: BESIDE.x + 8, y: BESIDE.y });
    second(s);
    expect(u.hp).toBeCloseTo(healed(70), 5);
  });

  it.each([[8.5, 1, 10], [8.5, 0.5, healed(70)], [9.5, 1, healed(70)]])('with an enemy building %d tiles away, %d built, ends on %d health', (away, progress, hp) => {
    const s = arena({ keepBases: true });
    const u = hurt(s, 'spearman', { x: 27 - away, y: 13 });
    addBuilding(s, 1, 'house', { x: 27, y: 12 }, progress);
    second(s);
    expect(u.hp).toBeCloseTo(hp, 5);
  });

  it('never passes full health, the smith\'s upgrade counted', () => {
    const s = arena({ keepBases: true });
    s.players[0].upgrades.push('health');
    const u = hurt(s);
    u.hp = 83.5;
    second(s);
    expect(u.hp).toBeCloseTo(70 * 1.2, 5);
    expect(u.hp).toBeLessThanOrEqual(70 * 1.2);
  });

  it('heals nobody where a fallen partner\'s Town Centre stood', () => {
    const s = arena({ teams: [0, 0, 1], keepBases: true });
    const spot = byPartner(s);
    eliminate(s, 1, null);
    const u = hurt(s, 'spearman', spot);
    second(s);
    expect(s.players[0].alive).toBe(true);
    expect(u.hp).toBe(10);
  });

  it('heals nobody of a fallen player, even beside a standing Town Centre', () => {
    const s = arena({ keepBases: true });
    const u = hurt(s);
    s.players[0].alive = false; // by hand: falling for real takes the unit with it
    second(s);
    expect(u.hp).toBe(10);
  });

  it('a unit that dies in a step is not brought back by it', () => {
    // A catapult's stone, aimed at another, reaches a unit too far off from it to stop healing.
    const s = arena({ keepBases: true });
    const u = hurt(s), aim = addUnit(s, 0, 'spearman', { x: BESIDE.x + 1.4, y: BESIDE.y });
    addUnit(s, 1, 'catapult', { x: BESIDE.x + 9.4, y: BESIDE.y }).order = { t: 'attack', target: aim.id };
    step(s, []);
    expect(aim.hp).toBeLessThan(70);
    expect(s.units.has(u.id)).toBe(false);
    expect(u.hp).toBeLessThanOrEqual(0);
  });
});
