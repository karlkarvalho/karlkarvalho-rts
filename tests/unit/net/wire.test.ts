import { describe, expect, it } from 'vitest';
import { botOrders, newBot, PLANS } from '../../../src/bot/bot';
import { createPacker, unpack } from '../../../src/net/wire';
import { TICK } from '../../../src/sim/balance';
import { applyCommand } from '../../../src/sim/commands';
import { addBuilding, addUnit } from '../../../src/sim/map';
import { startGame, step } from '../../../src/sim/step';
import type { GameState } from '../../../src/sim/types';
import { stepWarCry } from '../../../src/sim/warcry';
import { type PlayerView, updateVision, viewFor } from '../../../src/sim/vision';
import { arena } from '../sim/helpers';

const four = (): GameState => startGame({ seed: 5, players: [0, 1, 2, 3].map(team => ({ team, bot: true })) });
const over = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T; // as the network would carry it

describe('what a player is sent', () => {
  it('adds up to the view the rules give, over a long match of four, within a phone\'s means', () => {
    const s = four(), bots = new Map(s.players.map(p => [p.id, newBot(PLANS[p.id % 3], p.id)]));
    const packer = createPacker(); let got: PlayerView | null = null, bytes = 0, steps = 0;
    for (; steps < 4200 && !s.result; steps++) {
      step(s, botOrders(s, bots));
      const text = JSON.stringify(packer.pack(viewFor(s, 0))); if (steps) bytes += text.length;
      got = unpack(got, JSON.parse(text));
      if (steps % 150) continue;
      const v = viewFor(s, 0), byId = (a: { id: number }, b: { id: number }): number => a.id - b.id;
      expect(got.tick).toBe(v.tick);
      expect(got.units.map(u => u.id).sort((a, b) => a - b)).toEqual(v.units.map(u => u.id).sort((a, b) => a - b));
      const mine = new Map(got.units.map(u => [u.id, u]));
      for (const u of v.units) { const g = mine.get(u.id)!; expect(Math.hypot(g.pos.x - u.pos.x, g.pos.y - u.pos.y)).toBeLessThan(0.02); expect(g.kind).toBe(u.kind); expect(Math.abs(g.hp - u.hp)).toBeLessThanOrEqual(1); }
      expect([...got.buildings].sort(byId).map(b => [b.id, b.kind, b.owner, b.stale, b.queue.length])).toEqual([...v.buildings].sort(byId).map(b => [b.id, b.kind, b.owner, b.stale, b.queue.length]));
      expect(got.fortune.prizes.map(p => [p.id, p.kind, +p.at.x.toFixed(1)])).toEqual(v.fortune.prizes.map(p => [p.id, p.kind, +p.at.x.toFixed(1)])); expect(got.fortune.blessed).toBe(Math.ceil(v.fortune.blessed));
      expect(Array.from(got.visible)).toEqual(Array.from(v.visible));
      expect(Array.from(got.me.explored)).toEqual(Array.from(v.me.explored));
      for (const r of ['food', 'wood', 'gold'] as const) expect(Math.abs(got.me.res[r] - v.me.res[r])).toBeLessThan(0.11);
      expect(got.others.map(o => [o.id, o.age, o.alive])).toEqual(v.others.map(o => [o.id, o.age, o.alive]));
    }
    expect(steps).toBeGreaterThan(3000);
    expect(bytes / (steps * TICK) / 1024).toBeLessThan(15);
  }, 30_000); // seven minutes of a match of four

  it('says nothing of where enemies are going, nor of what is taken in the dark', () => {
    const s = arena(); s.players[0].visible.fill(0);
    addUnit(s, 0, 'villager', { x: 10, y: 10 });
    addUnit(s, 1, 'spearman', { x: 11, y: 10 }).order = { t: 'attackMove', to: { x: 33.25, y: 44.75 } };
    s.nodes.set(900, { id: 900, kind: 'mine', at: { x: 50, y: 50 }, left: 800 });
    updateVision(s);
    const packer = createPacker(), first = unpack(null, over(packer.pack(viewFor(s, 0))));
    expect(JSON.stringify(first.units)).not.toMatch(/33.25|44.75/);
    s.nodes.get(900)!.left = 100;
    expect(unpack(first, over(packer.pack(viewFor(s, 0)))).nodes.find(n => n.id === 900)!.left).toBe(800);
    addUnit(s, 0, 'villager', { x: 48, y: 50 }); updateVision(s);
    expect(unpack(first, over(packer.pack(viewFor(s, 0)))).nodes.find(n => n.id === 900)!.left).toBe(100);
    s.nodes.delete(900);
    expect(unpack(first, over(packer.pack(viewFor(s, 0)))).nodes).toHaveLength(0);
  });

  it('tells a player of the marches of their own, and an enemy of none', () => {
    const s = arena(), order = { t: 'march', march: 77, slot: { x: -1, y: 2.4 }, end: 'stand' } as const;
    const mine = addUnit(s, 0, 'spearman', { x: 10, y: 10 }), foe = addUnit(s, 1, 'spearman', { x: 14, y: 10 }); mine.order = { ...order, slot: { x: -1, y: 0.8 * 3 } }; foe.order = { ...order };
    updateVision(s);
    const got = unpack(null, over(createPacker().pack(viewFor(s, 0))));
    expect(got.units.find(u => u.id === mine.id)!.order).toEqual(order); expect(got.units.find(u => u.id === foe.id)!.order).toEqual({ t: 'idle' });
  });

  it('sends where a soldier is bound, and not how it is getting on', () => {
    const s = arena(), u = addUnit(s, 0, 'spearman', { x: 10, y: 10 }), to = { x: 40, y: 10 }; u.order = { t: 'attackMove', to }; for (let i = 0; i < 5; i++) step(s, []);
    expect(u.order).toHaveProperty('headway'); expect(unpack(null, over(createPacker().pack(viewFor(s, 0)))).units[0].order).toEqual({ t: 'attackMove', to });
  });

  it('tells whoever comes back no more of what is in the dark than they knew', () => {
    const s = arena(); s.players[0].visible.fill(0); addUnit(s, 0, 'villager', { x: 10, y: 10 }); for (const id of [900, 901]) s.nodes.set(id, { id, kind: 'mine', at: { x: 50, y: id - 850 }, left: 800 });
    updateVision(s); const packer = createPacker(); packer.pack(viewFor(s, 0)); s.nodes.get(900)!.left = 100; s.nodes.delete(901); packer.reset();
    expect(unpack(null, over(packer.pack(viewFor(s, 0)))).nodes.map(n => n.left)).toEqual([800, 800]);
  });

  /** Two players with a soldier each in sight of one another. */
  const facing = (): GameState => { const s = arena(); addUnit(s, 0, 'spearman', { x: 10, y: 10 }); addUnit(s, 1, 'spearman', { x: 14, y: 10 }); updateVision(s); return s; };
  const cry = (s: GameState): void => { for (const p of [0, 1]) expect(applyCommand(s, p, { t: 'warCry' })).toBeNull(); };

  it('carries a player\'s own countdowns and the others\' cries', () => {
    const during = facing(); cry(during);
    const first = unpack(null, over(createPacker().pack(viewFor(during, 0))));
    expect(first.me.cry).toEqual(viewFor(during, 0).me.cry); expect(first.me.cry.left).toBeGreaterThan(0);
    expect(first.others.map(o => o.crying)).toEqual([true]);

    const s = facing(), packer = createPacker(); let got = unpack(null, over(packer.pack(viewFor(s, 0))));
    const next = (): void => { got = unpack(got, over(packer.pack(viewFor(s, 0)))); expect(got.me.cry).toEqual(viewFor(s, 0).me.cry); };
    expect(got.others.map(o => o.crying)).toEqual([false]);
    cry(s); next(); expect(got.me.cry.left).toBeGreaterThan(0); expect(got.others.map(o => o.crying)).toEqual([true]);
    const left = got.me.cry.left; stepWarCry(s); next(); expect(got.me.cry.left).toBeLessThan(left);
    while (s.players[0].cry.left > 0) stepWarCry(s);
    next(); expect(got.me.cry.left).toBe(0); expect(got.me.cry.ready).toBeGreaterThan(0); expect(got.others.map(o => o.crying)).toEqual([false]);
  });

  it('a view packed afresh in the middle of a cry has it', () => {
    const s = facing(), packer = createPacker(); cry(s); stepWarCry(s);
    packer.pack(viewFor(s, 0)); packer.reset(); // nothing has moved on since: all of it must be told again all the same
    const got = unpack(null, over(packer.pack(viewFor(s, 0))));
    expect(got.me.cry).toEqual(viewFor(s, 0).me.cry); expect(got.me.cry.left).toBeGreaterThan(0);
    expect(got.others.map(o => o.crying)).toEqual([true]);
  });

  it('starts from nothing for whoever comes back', () => {
    const s = four(), packer = createPacker();
    for (let i = 0; i < 30; i++) { step(s, []); packer.pack(viewFor(s, 0)); }
    packer.reset();
    const v = unpack(null, over(packer.pack(viewFor(s, 0))));
    expect(v.units).toHaveLength(viewFor(s, 0).units.length); expect(v.size).toBe(104);
  });

  it('remembers enemy buildings, so that they can still be attacked', () => {
    const s = arena(); s.players[0].visible.fill(0); const u = addUnit(s, 0, 'archer', { x: 20, y: 20 }), b = addBuilding(s, 1, 'house', { x: 22, y: 20 });
    updateVision(s); const packer = createPacker(), a = unpack(null, over(packer.pack(viewFor(s, 0))));
    u.pos = { x: 50, y: 50 }; updateVision(s);
    const later = unpack(a, over(packer.pack(viewFor(s, 0))));
    expect(later.buildings.find(x => x.id === b.id)!.stale).toBe(true);
    expect(later.me.seenBuildings.has(b.id)).toBe(true);
  });
});
