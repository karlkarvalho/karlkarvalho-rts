import { describe, expect, it } from 'vitest';
import { newBot } from '../../../src/bot/bot';
import { balance } from '../../../src/sim/balance';
import { CIVS, kindFor, roleOf, trainable } from '../../../src/sim/civs';
import { damage } from '../../../src/sim/combat';
import { applyCommand, checkCommand } from '../../../src/sim/commands';
import { addBuilding } from '../../../src/sim/map';
import { startGame, step } from '../../../src/sim/step';
import type { Civ, GameState } from '../../../src/sim/types';
import { viewFor } from '../../../src/sim/vision';

const start = (a: Civ, b: Civ = 'lusos'): GameState => {
  const s = startGame({ seed: 4, players: [{ team: 0, bot: false, civ: a }, { team: 1, bot: true, civ: b }] }), p = s.players[0];
  p.age = 2; p.res = { food: 2000, wood: 2000, gold: 2000 };
  addBuilding(s, 0, 'barracks', { x: 4, y: 4 }); addBuilding(s, 0, 'range', { x: 4, y: 9 }); addBuilding(s, 0, 'stable', { x: 4, y: 20 });
  return s;
};

describe('the civilizations', () => {
  it('each have one kind of soldier of their own, in place of a common one', () => {
    for (const c of CIVS) {
      const own = trainable(c).filter(k => balance.units[k].civ === c); expect(own).toHaveLength(1);
      expect(trainable(c)).not.toContain(roleOf(own[0])); expect(trainable(c)).toHaveLength(6); expect(kindFor(c, roleOf(own[0]))).toBe(own[0]);
      expect(balance.units[own[0]].trainedAt).toBe(balance.units[roleOf(own[0])].trainedAt); expect(balance.units[own[0]].age).toBe(balance.units[roleOf(own[0])].age);
    }
  });
  it('train their own where the common one is asked for, and never another civilization\'s', () => {
    const s = start('franks'); expect(applyCommand(s, 0, { t: 'train', kind: 'knight' })).toBeNull();
    expect([...s.buildings.values()].flatMap(b => b.queue).map(q => q.kind)).toEqual(['paladin']);
    expect(checkCommand(s, 0, { t: 'train', kind: 'paladin' })).toBeNull(); expect(checkCommand(s, 0, { t: 'train', kind: 'berserker' })).toBe('invalid');
  });
  it('keep the same rules of who beats whom', () => {
    const up = { attack: false };
    expect(damage('spearman', 'paladin', up)).toBe(damage('spearman', 'knight', up)); expect(damage('archer', 'berserker', up)).toBe(damage('archer', 'spearman', up)); expect(damage('knight', 'horseArcher', up)).toBe(damage('knight', 'archer', up));
    expect(damage('berserker', 'knight', up)).toBeGreaterThan(damage('berserker', 'archer', up));
  });
  it('gather or train a little better, each in its own way', () => {
    const wait = (c: Civ): number => { const s = start(c); applyCommand(s, 0, { t: 'train', kind: 'ram' }); addBuilding(s, 0, 'workshop', { x: 9, y: 4 }); applyCommand(s, 0, { t: 'train', kind: 'ram' }); return [...s.buildings.values()].flatMap(b => b.queue)[0].left; };
    expect(wait('norse')).toBeCloseTo(balance.units.ram.time * balance.civs.norse.training!); expect(wait('moors')).toBe(balance.units.ram.time);
    const villager = (c: Civ): number => { const s = start(c); applyCommand(s, 0, { t: 'train', kind: 'villager' }); return [...s.buildings.values()].flatMap(b => b.queue)[0].left; };
    expect(villager('norse')).toBe(balance.units.villager.time);
    const wood = (c: Civ): number => { const s = start(c); applyCommand(s, 0, { t: 'priority', value: 'wood' }); for (let i = 0; i < 900; i++) step(s, []); return s.players[0].stats.gathered.wood; };
    expect(wood('lusos')).toBeGreaterThan(wood('norse') * 1.03);
  });
  it('are known to everyone in the match', () => { const s = start('moors', 'norse'); expect(viewFor(s, 0).me.civ).toBe('moors'); expect(viewFor(s, 0).others[0].civ).toBe('norse'); });
  it('are played by the bot with their own soldiers', () => {
    const s = startGame({ seed: 9, players: [{ team: 0, bot: false, civ: 'lusos' }, { team: 1, bot: true, civ: 'norse' }] }), bot = newBot('rush', 3); let seen = false;
    while (!seen && s.tick < 3000) { step(s, s.tick % 10 ? [] : bot.think(viewFor(s, 1)).map(command => ({ player: 1, command }))); seen = [...s.units.values()].some(u => u.kind === 'berserker'); }
    expect(seen).toBe(true);
  });
});
