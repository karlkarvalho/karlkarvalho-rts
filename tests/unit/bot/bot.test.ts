import { describe, expect, it } from 'vitest';
import { botOrders, newBot, type Plan } from '../../../src/bot/bot';
import { balance, TICK } from '../../../src/sim/balance';
import { checkCommand } from '../../../src/sim/commands';
import { addBuilding, addUnit } from '../../../src/sim/map';
import { startGame, step } from '../../../src/sim/step';
import type { BuildingKind, Command, GameState, UnitKind } from '../../../src/sim/types';
import { updateVision, viewFor } from '../../../src/sim/vision';
import { arena } from '../sim/helpers';

const PLANS: Plan[] = ['rush', 'fastCastle', 'boom'];

/** Plays two bots; `each` sees every step. */
function play(plans: [Plan, Plan], seed: number, seconds: number, each: (s: GameState, orders: { player: number; command: Command }[]) => void): GameState {
  const s = startGame({ seed, players: [{ team: 0, bot: true }, { team: 1, bot: true }] });
  const bots = new Map(plans.map((p, i) => [i, newBot(p, seed + i)]));
  for (let i = 0; i < seconds / TICK && !s.result; i++) { const o = botOrders(s, bots); each(s, o); step(s, o); }
  return s;
}
const owns = (s: GameState, k: BuildingKind): boolean => [...s.buildings.values()].some(b => b.owner === 0 && b.kind === k && b.progress >= 1);

describe('a plan', () => {
  it.each(PLANS)('%s has a barracks by 2 minutes, Feudal by 5, and room to grow', plan => {
    let barracks = Infinity, feudal = Infinity, crowded = 0;
    play([plan, plan], 3, 300, s => {
      const t = s.tick * TICK;
      if (barracks === Infinity && owns(s, 'barracks')) barracks = t;
      if (feudal === Infinity && s.players[0].age >= 1) feudal = t;
      if (s.tick % 10 === 0) { const v = viewFor(s, 0); if (v.pop >= v.popCap && v.popCap < balance.popMax) crowded++; }
    });
    expect(barracks).toBeLessThanOrEqual(120);
    expect(feudal).toBeLessThanOrEqual(300);
    expect(crowded).toBeLessThan(90);
  });
});

describe('training', () => {
  it.each([['knight', 'spearman'], ['spearman', 'archer'], ['archer', 'knight']] as [UnitKind, UnitKind][])('answers %s with %s', (seen, answer) => {
    // A town with nothing left to want but soldiers.
    const s = arena({ keepBases: true }); s.players[0].age = 2; s.players[0].upgrades = ['attack', 'health', 'gather1', 'gather2'];
    const home = s.players[0].base;
    (['barracks', 'range', 'stable', 'smith', 'workshop'] as const).forEach((k, i) => addBuilding(s, 0, k, { x: 2 + i * 4, y: 26 }));
    for (let i = 0; i < 8; i++) addBuilding(s, 0, 'house', { x: 2 + i * 2, y: 32 });
    addBuilding(s, 0, 'tower', { x: 22, y: 6 }); addBuilding(s, 0, 'warehouse', { x: 26, y: 6 });
    for (let i = 0; i < 13; i++) addBuilding(s, 0, 'farm', { x: 2 + (i % 7) * 4, y: 40 + Math.floor(i / 7) * 4 });
    for (let i = 0; i < 30; i++) addUnit(s, 0, 'villager', { x: home.x + 4, y: home.y });
    for (let i = 0; i < 6; i++) addUnit(s, 1, seen, { x: 26 + i, y: 26 });
    updateVision(s);
    const bot = newBot('boom', 1), trained: UnitKind[] = [];
    for (let i = 0; i < 40; i++) {
      s.players[0].res = { food: 600, wood: 600, gold: 250 };
      s.tick += 10;
      for (const c of bot.think(viewFor(s, 0))) if (c.t === 'train' && c.kind !== 'villager') trained.push(c.kind);
    }
    expect(trained.length).toBeGreaterThan(5);
    expect(trained.filter(k => k === answer).length / trained.length).toBeGreaterThan(0.5);
  });
});

describe('defence', () => {
  it('sends the army back at enemies beside the base, after 3 seconds and not before', () => {
    const s = arena({ keepBases: true }), home = s.players[0].base;
    const army = Array.from({ length: 5 }, (_, i) => addUnit(s, 0, 'spearman', { x: 40 + i, y: 40 }).id);
    const foes = Array.from({ length: 4 }, (_, i) => addUnit(s, 1, 'spearman', { x: home.x + 5, y: home.y + i }).id);
    updateVision(s);
    const bot = newBot('rush', 1), back: { at: number; c: Command }[] = [];
    for (let i = 0; i < 6; i++) { s.tick += 10; for (const c of bot.think(viewFor(s, 0))) if (c.t === 'attack') back.push({ at: i, c }); }
    expect(back[0].at).toBeGreaterThanOrEqual(3);
    const c = back[0].c;
    expect(c.t === 'attack' && foes.includes(c.target) && army.every(id => c.units.includes(id))).toBe(true);
  });
});

describe('orders', () => {
  it.each([1, 2, 3, 4, 5])('are never impossible or somebody else\'s, and never more than two a second (match %d)', seed => {
    let refused = 0, given = 0;
    const wrong: unknown[] = [];
    play([PLANS[seed % 3], PLANS[(seed + 1) % 3]], seed, balance.matchSeconds, (s, orders) => {
      for (const p of [0, 1]) if (orders.filter(o => o.player === p).length > balance.bot.levels[balance.bot.usual].orders) wrong.push(orders);
      for (const o of orders) {
        const why = checkCommand(s, o.player, o.command);
        if (why === 'notYours' || why === 'invalid') wrong.push([why, o]);
        given++; if (why) refused++;
      }
    });
    expect(wrong).toEqual([]);
    expect(refused / given).toBeLessThan(0.1);
  }, 20000);

  it('are the same again for the same seed', () => {
    const log = (): string => { const out: unknown[] = []; play(['rush', 'boom'], 7, 200, (s, o) => { if (o.length) out.push(s.tick, o); }); return JSON.stringify(out); };
    expect(log()).toBe(log());
  });
});
