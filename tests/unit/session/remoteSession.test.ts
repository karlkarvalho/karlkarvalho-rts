import { describe, expect, it } from 'vitest';
import { createMatch, type ServerMatch } from '../../../server/match';
import type { ToServer } from '../../../src/net/protocol';
import { type RemoteSession, remoteSession } from '../../../src/session/remoteSession';
import { TICK } from '../../../src/sim/balance';
import { attacking } from '../../../src/sim/commands';
import { addUnit } from '../../../src/sim/map';
import type { Unit } from '../../../src/sim/types';

/** A server and a page, with so many steps of delay each way. */
function pair(delay = 1): { m: ServerMatch; s: RemoteSession; run(steps: number): void; sent: ToServer[] } {
  const m = createMatch({ seed: 4, seats: [{ team: 0, bot: false }, { team: 1, bot: false }] }), up: { at: number; m: ToServer }[] = [], down: { at: number; text: string }[] = [], sent: ToServer[] = [];
  let now = 0;
  const s = remoteSession(0, x => { sent.push(x); up.push({ at: now + delay, m: x }); }, JSON.parse(JSON.stringify(m.news(0))));
  m.loaded(0); m.loaded(1);
  return { m, s, sent, run(steps) {
    for (let i = 0; i < steps; i++) {
      now++;
      while (up.length && up[0].at <= now) { const x = up.shift()!.m; if (x.t === 'do') m.order(0, x.n, x.c); }
      m.step(); down.push({ at: now + delay, text: JSON.stringify(m.news(0)) });
      while (down.length && down[0].at <= now) s.hear(JSON.parse(down.shift()!.text));
      s.update(TICK);
    }
  } };
}
const villagers = (s: RemoteSession): Unit[] => s.view().units.filter(u => u.owner === 0 && u.kind === 'villager');

describe('a match played over the network', () => {
  it('shows the match a little behind the server, one step at a time', () => {
    const p = pair(); p.run(30); const a = p.s.view().tick; expect(a).toBeGreaterThan(24);
    p.run(1); expect(p.s.view().tick).toBe(a + 1); expect(p.s.prevView().tick).toBe(a);
  });
  it('shows what an order does before the server answers, and the same after', () => {
    const p = pair(3); p.run(10); const food = Math.floor(p.s.view().me.res.food);
    expect(p.s.send({ t: 'train', kind: 'villager' })).toBeNull();
    const queue = (): number => p.s.view().buildings.find(b => b.owner === 0 && b.kind === 'townCenter')!.queue.length;
    expect(queue()).toBe(1); const after = p.s.view().me.res.food; expect(after).toBeLessThanOrEqual(food - 50);
    for (let i = 0; i < 12; i++) { p.run(1); expect(queue()).toBe(1); expect(p.s.view().me.res.food).toBeLessThan(food); }
    expect(p.m.state.players[0].res.food).toBeLessThan(food);
  });
  it('shows an attack on a base never seen once the server answers, and a retreat at once', () => {
    const p = pair(3), { base } = p.m.state.players[0]; for (let i = 0; i < 5; i++) addUnit(p.m.state, 0, 'spearman', { x: base.x + 3 + i * 0.8, y: base.y + 3 });
    p.run(10); const any = (): boolean => p.s.view().units.some(u => u.owner === 0 && attacking(u));
    expect(any()).toBe(false); expect(p.s.send({ t: 'attackNearest' })).toBeNull(); p.run(12); expect(any()).toBe(true);
    expect(p.s.send({ t: 'retreat' })).toBeNull(); for (let i = 0; i < 12; i++) { expect(any()).toBe(false); p.run(1); }
  });
  it('refuses at once what cannot be, without asking the server', () => {
    const p = pair(); p.run(3); expect(p.s.send({ t: 'train', kind: 'knight' })).toBe('age'); expect(p.s.check({ t: 'advanceAge' })).toBe('requirement'); expect(p.sent.filter(x => x.t === 'do')).toHaveLength(0);
    p.m.state.players[0].res.food = 60; p.run(6); expect(p.s.send({ t: 'train', kind: 'villager' })).toBeNull(); expect(p.s.send({ t: 'train', kind: 'villager' })).toBe('resources');
  });
  it('takes back what the server refuses, and says why', () => {
    const p = pair(2); p.run(5); p.m.state.players[0].res.food = 0;
    expect(p.s.send({ t: 'train', kind: 'villager' })).toBeNull(); p.run(10);
    expect(p.s.takeRefusals()).toEqual([{ command: { t: 'train', kind: 'villager' }, reason: 'resources' }]); expect(p.s.takeRefusals()).toEqual([]);
    expect(p.s.view().buildings.find(b => b.owner === 0)!.queue).toHaveLength(0);
  });
  it('puts a building down at once, once', () => {
    const p = pair(3); p.run(5); const v = p.s.view(), [u] = villagers(p.s), houses = (): number => p.s.view().buildings.filter(b => b.kind === 'house').length; let ok = false;
    for (let y = -7; y < 8 && !ok; y++) for (let x = -7; x < 8 && !ok; x++) { const c = { t: 'build', kind: 'house', at: { x: Math.floor(v.me.base.x) + x, y: Math.floor(v.me.base.y) + y } } as const; if (!p.s.check(c)) { p.s.send(c); ok = true; } }
    expect(ok).toBe(true); expect(u).toBeTruthy(); for (let i = 0; i < 12; i++) { expect(houses()).toBe(1); p.run(1); }
  });
  it('catches up after a pause in the network, and hears everything once', () => {
    const p = pair(1); p.run(10); const hold: string[] = [];
    for (let i = 0; i < 25; i++) { p.m.step(); hold.push(JSON.stringify(p.m.news(0))); p.s.update(TICK); }
    expect(p.s.alpha()).toBeLessThanOrEqual(1); for (const t of hold) p.s.hear(JSON.parse(t)); for (let i = 0; i < 12; i++) p.s.update(TICK);
    expect(p.m.state.tick - p.s.view().tick).toBeLessThanOrEqual(3);
  });
  it('forgets orders lost with the line, but still gives up when asked to', () => {
    const p = pair(1); p.run(10); const back = (): void => { p.m.away(0); p.m.step(); p.m.back(0); p.s.hear(JSON.parse(JSON.stringify(p.m.news(0)))); };
    p.s.send({ t: 'train', kind: 'villager' }); back(); expect(p.s.view().buildings.find(b => b.owner === 0)!.queue).toHaveLength(0);
    p.s.send({ t: 'resign' }); const n = p.sent.length; back(); expect(p.sent.slice(n)).toMatchObject([{ t: 'do', c: { t: 'resign' } }]);
  });
  it('begins again from the whole match after a return', () => {
    const p = pair(1); p.run(20); p.m.away(0); for (let i = 0; i < 20; i++) p.m.step(); p.m.back(0); p.s.hear(JSON.parse(JSON.stringify(p.m.news(0))));
    p.s.update(TICK); expect(p.s.view().tick).toBe(p.m.state.tick); p.run(5); expect(villagers(p.s).length).toBeGreaterThan(3);
  });
});
