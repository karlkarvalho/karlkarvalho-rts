import { describe, expect, it } from 'vitest';
import { balance, TICK } from '../../../src/sim/balance';
import { applyCommand, checkCommand } from '../../../src/sim/commands';
import { fortunesOf, stepFortune } from '../../../src/sim/fortune';
import { addUnit, isBlocked } from '../../../src/sim/map';
import { startGame, step } from '../../../src/sim/step';
import type { FortuneKind, GameState } from '../../../src/sim/types';
import { viewFor } from '../../../src/sim/vision';
import { arena } from './helpers';

const F = balance.fortune;
/** An empty map just before its first event, which is of the kind asked for. */
function before(kind: FortuneKind, teams = [0, 1]): GameState {
  let seed = 1; while (fortunesOf(seed)[0].kind !== kind) seed++;
  const s = arena({ teams, seed }); s.tick = Math.round(fortunesOf(seed)[0].at / TICK) - 1; return s;
}
const run = (s: GameState, seconds: number): void => { for (let i = 0; i < Math.round(seconds / TICK); i++) { s.tick++; stepFortune(s); } };

describe('what happens in the middle of a match', () => {
  it('is two different things, at about the same times, and the same for the same map', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 60; seed++) {
      const [a, b] = fortunesOf(seed); expect(fortunesOf(seed)).toEqual([a, b]); expect(a.kind).not.toBe(b.kind); seen.add(a.kind + b.kind);
      expect(Math.abs(a.at - F.times[0])).toBeLessThanOrEqual(F.spread); expect(Math.abs(b.at - F.times[1])).toBeLessThanOrEqual(F.spread);
    }
    expect(seen.size).toBe(6);
  });
  it('goes on for as long as the match does, never the same thing twice running', () => {
    for (let seed = 1; seed < 30; seed++) {
      const all = fortunesOf(seed, 20); expect(all.slice(0, 2)).toEqual(fortunesOf(seed)); expect(fortunesOf(seed, 9)).toEqual(all.slice(0, 9));
      for (let i = 1; i < all.length; i++) { expect(all[i].kind).not.toBe(all[i - 1].kind); expect(all[i].at - all[i - 1].at).toBeGreaterThan(120); expect(all[i].at - all[i - 1].at).toBeLessThan(300); }
    }
    const s = before('chest'); s.tick = Math.round(3000 / TICK); s.events = []; run(s, 600); expect(s.events.filter(e => e.t === 'fortune').length).toBeGreaterThanOrEqual(2);
  });
  it('is told to everyone when it begins, and not before', () => {
    const s = before('cart'); expect(s.fortune.prizes).toEqual([]); s.events = []; run(s, 0.2);
    expect(s.events.filter(e => e.t === 'fortune').map(e => e.what)).toEqual(['cart']); expect(viewFor(s, 1).events.some(e => e.t === 'fortune')).toBe(true);
  });
  it.each([[[0, 1]], [[0, 1, 2]], [[0, 1, 2, 3]]])('puts the treasure as near to one base as to another (%j)', teams => {
    const s = before('chest', teams); run(s, 0.2);
    expect(s.fortune.prizes).toHaveLength(teams.length);
    const near = s.players.map(p => Math.min(...s.fortune.prizes.map(c => Math.hypot(c.at.x - p.base.x, c.at.y - p.base.y))));
    expect(Math.max(...near) - Math.min(...near)).toBeLessThan(3);
  });
  it('gives a chest to whoever stays by it alone, and to nobody else', () => {
    const s = before('chest'); run(s, 0.2); const c = s.fortune.prizes[0], gold = s.players[0].res.gold;
    addUnit(s, 0, 'villager', c.at); run(s, F.chest.seconds + 1); expect(s.fortune.prizes).toHaveLength(2);
    addUnit(s, 0, 'spearman', c.at); const foe = addUnit(s, 1, 'spearman', c.at); run(s, F.chest.seconds + 1); expect(s.fortune.prizes).toHaveLength(2);
    s.units.delete(foe.id); s.events = []; run(s, F.chest.seconds + 0.2);
    expect(s.fortune.prizes).toHaveLength(1); expect(s.players[0].res.gold).toBeCloseTo(gold + F.chest.gold); expect(s.players[0].score.relic).toBeCloseTo(F.chest.points);
    expect(s.events).toContainEqual(expect.objectContaining({ t: 'prize', what: 'chest', player: 0 }));
  });
  it('shares the gold of a prize between partners', () => {
    const s = before('chest', [0, 0, 1, 1]); run(s, 0.2); const gold = s.players[1].res.gold;
    addUnit(s, 0, 'spearman', s.fortune.prizes[0].at); run(s, F.chest.seconds + 0.2);
    expect(s.players[1].res.gold).toBeCloseTo(gold + F.chest.gold / 2); expect(s.players[2].res.gold).toBe(gold);
  });
  it('sends the cart across open ground on a real map, and it leaves in the end', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) for (const n of [2, 3, 4]) {
      const s = startGame({ seed, players: Array.from({ length: n }, (_, team) => ({ team, bot: false })) }), f = fortunesOf(seed).find(x => x.kind === 'cart'); if (!f) continue;
      s.tick = Math.round(f.at / TICK) - 1; run(s, 0.2); const from = { ...s.fortune.prizes[0].at }; let far = 0;
      for (let i = 0; i < 1700 && s.fortune.prizes.some(p => p.kind === 'cart'); i++) { s.tick++; stepFortune(s); const c = s.fortune.prizes[0]; if (c?.kind === 'cart') { expect(isBlocked(s, Math.floor(c.at.x), Math.floor(c.at.y))).toBe(false); far = Math.max(far, Math.hypot(c.at.x - from.x, c.at.y - from.y)); } }
      expect(far).toBeGreaterThan(s.size * 0.4); expect(s.fortune.prizes.some(p => p.kind === 'cart')).toBe(false);
    }
  });
  it('stops the cart while soldiers are at it, and soldiers sent for it follow it', () => {
    const s = before('cart'); run(s, 3); const c = s.fortune.prizes[0], u = addUnit(s, 0, 'spearman', { x: c.at.x + 9, y: c.at.y + 4 });
    expect(applyCommand(s, 0, { t: 'move', units: [u.id], to: { x: 1, y: 1 }, prize: c.id })).toBeNull();
    for (let i = 0; i < 250 && s.fortune.prizes.length; i++) step(s, []);
    expect(s.fortune.prizes).toEqual([]); expect(s.players[0].score.relic).toBeCloseTo(F.cart.points);
    expect(checkCommand(s, 0, { t: 'move', units: [u.id], to: { x: 1, y: 1 }, prize: c.id })).toBe('notVisible');
  });
  it('makes the relic pay more for a while', () => {
    const s = before('blessing'); s.relic.owner = 0; run(s, 0.2); expect(viewFor(s, 0).fortune.blessed).toBeGreaterThan(F.blessing.seconds - 1);
    const gold = s.players[0].res.gold; step(s, []); expect(s.players[0].res.gold - gold).toBeCloseTo(balance.relic.goldPerSecond * TICK * F.blessing.times);
    run(s, F.blessing.seconds); expect(s.fortune.blessed).toBe(0);
  });
  it('never tells where the cart is bound', () => { const s = before('cart'); run(s, 0.2); expect(viewFor(s, 0).fortune.prizes[0]).not.toHaveProperty('way'); });
});
