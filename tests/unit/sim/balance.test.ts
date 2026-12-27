import { describe, expect, it } from 'vitest';
import { balance } from '../../../src/sim/balance';
import { makeRng } from '../../../src/sim/rng';
import { BUILDING_KINDS, UNIT_KINDS, UPGRADES } from '../../../src/sim/types';

describe('balance', () => {
  it('reads the numbers the design fixes', () => {
    expect(balance.units.knight.cost).toEqual({ food: 80, gold: 40 });
    expect(balance.buildings.townCenter.hp).toBe(3000);
    expect(balance.ages[2].cost).toEqual({ food: 500, gold: 300 });
    expect(balance.units.villager.trainedAt).toBe('townCenter');
  });
  it('has the numbers of healing and of the war cry', () => {
    expect(balance.rules).toBe(7);
    expect(balance.heal).toEqual({ rate: 0.03, radius: 7, calmRadius: 9, at: ['townCenter', 'castle'] });
    expect(balance.warCry).toEqual({ seconds: 8, cooldown: 60, damage: 0.25, speed: 0.2 });
    expect(balance.bot.levels.map(l => l.cry)).toEqual([false, false, true, true, true, true]);
    expect(balance.bot.cry).toEqual({ own: 4, foes: 3, within: 8 });
    expect(balance.bot.healed).toBe(0.8);
    expect(balance.bot.mendSeconds).toBe(60);
  });
  it('has an entry for every kind', () => {
    expect(Object.keys(balance.units).sort()).toEqual([...UNIT_KINDS].sort());
    expect(Object.keys(balance.buildings).sort()).toEqual([...BUILDING_KINDS].sort());
    expect(Object.keys(balance.upgrades).sort()).toEqual([...UPGRADES].sort());
  });
});

describe('makeRng', () => {
  it('repeats the same sequence for the same seed', () => {
    const a = makeRng(7), b = makeRng(7);
    const first = Array.from({ length: 50 }, a);
    expect(Array.from({ length: 50 }, b)).toEqual(first);
    expect(new Set(first).size).toBeGreaterThan(40);
  });
});
