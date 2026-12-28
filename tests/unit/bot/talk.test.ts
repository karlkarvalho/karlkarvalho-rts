import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import data from '../../../data/talk.json';
import { botOrders, newBot, PLANS } from '../../../src/bot/bot';
import { newTalker, speakUp } from '../../../src/bot/talk';
import { PLAN, type Saying, SAYINGS } from '../../../src/net/protocol';
import { TICK } from '../../../src/sim/balance';
import { startGame, step } from '../../../src/sim/step';
import type { GameState } from '../../../src/sim/types';
import { type PlayerView, viewFor } from '../../../src/sim/vision';

const blank0 = startGame({ seed: 5, players: [{ team: 0, bot: false }, { team: 1, bot: true }] });
interface Said { t: number; what: Saying }
const blank = (seed = 5): GameState => startGame({ seed, players: [{ team: 0, bot: false }, { team: 1, bot: true }] });
/** A quiet match of so many seconds; `hear` is what the player says, and when. */
function evening(seed: number, seconds: number, hear: [number, Saying][] = []): Said[] {
  const v = viewFor(blank(), 1), talker = newTalker(seed), out: Said[] = [], left = [...hear];
  for (let i = 0; i < seconds / TICK; i++) {
    const t = i * TICK; while (left.length && left[0][0] <= t) talker.hear(left.shift()![1], t);
    if (i % 10 === 0) talker.look({ ...v, tick: i });
    const what = talker.due(t); if (what) out.push({ t, what });
  }
  return out;
}
const many = (n: number, f: (seed: number) => Said[]): Said[][] => Array.from({ length: n }, (_, i) => f(i * 7919 + 1));

describe('what the opponent says', () => {
  it('is only what a person against another can say', () => {
    const lists = [data.opening.says, ...Object.values(data.moments).map(m => m.says), ...Object.values(data.answers)];
    for (const says of lists) for (const w of Object.keys(says)) { expect(SAYINGS).toContain(w); expect(PLAN).not.toContain(w); }
    expect(Object.keys(data.answers).sort()).toEqual(SAYINGS.filter(w => !PLAN.includes(w)).sort());
  });
  it('is the same for the same match', () => { expect(evening(11, 60, [[5, 'luck']])).toEqual(evening(11, 60, [[5, 'luck']])); });

  it('speaks first in about half of the matches, some times twice, at no set moment and never with the same thing', () => {
    const all = many(1000, seed => evening(seed, 70)), spoke = all.filter(x => x.length);
    expect(spoke.length / all.length).toBeGreaterThan(0.4); expect(spoke.length / all.length).toBeLessThan(0.6);
    const twice = spoke.filter(x => x.length > 1).length / spoke.length; expect(twice).toBeGreaterThan(0.15); expect(twice).toBeLessThan(0.45); expect(Math.max(...all.map(x => x.length))).toBe(2);
    for (let from = 3; from < 39; from += 6) { const n = spoke.filter(x => x[0].t >= from && x[0].t < from + 6).length / spoke.length; expect(n).toBeGreaterThan(0.08); expect(n).toBeLessThan(0.28); }
    const firsts = spoke.map(x => x[0]), share = (w: Saying): number => firsts.filter(x => x.what === w).length / all.length;
    for (const w of SAYINGS) expect(share(w)).toBeLessThan(0.15);
    const times = firsts.map(x => x.t); expect(Math.max(...times) - Math.min(...times)).toBeGreaterThan(30);
  });
  it('does not always answer, nor with the same words, nor as fast', () => {
    const all = many(600, seed => evening(seed, 55, [[30, 'luck']]).filter(x => x.t > 30)), spoke = all.filter(x => x.length);
    expect(spoke.length / all.length).toBeGreaterThan(0.3); expect(spoke.length / all.length).toBeLessThan(0.75);
    expect(new Set(spoke.map(x => x[0].what)).size).toBeGreaterThanOrEqual(3);
    const waits = spoke.map(x => x[0].t - 30); expect(Math.min(...waits)).toBeGreaterThanOrEqual(4); expect(waits.reduce((n, x) => n + x, 0) / waits.length).toBeGreaterThan(7); expect(Math.max(...waits)).toBeLessThan(20); expect(Math.max(...waits) - Math.min(...waits)).toBeGreaterThan(4);
  });
  it('never speaks right after the other does, even with something already on its mind', () => {
    let spoke = 0;
    for (let seed = 1; seed < 1500; seed++) for (const said of [101, 103, 105]) {
      const v = viewFor(blank0, 1), talker = newTalker(seed * 13);
      for (let i = 1000; i < 1300; i++) {
        if (i === 1000) talker.look({ ...v, tick: i, events: [{ t: 'collapse', at: { x: 1, y: 1 }, player: 1, kind: 'barracks' }] });
        if (i === said * 10) talker.hear('laugh', said);
        if (talker.due(i * TICK)) { if (i > said * 10) { spoke++; expect(i * TICK - said).toBeGreaterThanOrEqual(4 - 1e-6); } }
      }
    }
    expect(spoke).toBeGreaterThan(300);
  });
  it('answers never, once, or a few times, as each match has it', () => {
    const talk = Array.from({ length: 8 }, (_, i): [number, Saying] => [30 + i * 15, (['luck', 'happy', 'laugh', 'warn'] as const)[i % 4]]);
    const times = many(600, seed => evening(seed, 160, talk).filter(x => x.t > 30)).map(x => x.length), share = (f: (n: number) => boolean): number => times.filter(f).length / times.length;
    for (const f of [(n: number) => n === 0, (n: number) => n === 1, (n: number) => n > 1]) { expect(share(f)).toBeGreaterThan(0.15); expect(share(f)).toBeLessThan(0.55); }
  });
  it('answers as the match goes for it', () => {
    const cheer = (ahead: boolean): number => {
      const v = viewFor(blank(), 1), none = { economy: 0, military: 0, ages: 0, relic: 0 }; let glad = 0, all = 0;
      for (let seed = 1; seed < 1200; seed++) {
        const talker = newTalker(seed * 7); talker.look({ ...v, tick: 1000, me: { ...v.me, score: { ...v.me.score, ...none, economy: ahead ? 900 : 100 } }, others: v.others.map(o => ({ ...o, score: 400 })) });
        talker.hear('laugh', 100); const what = talker.due(200); if (what) { all++; if (what === 'laugh' || what === 'cool') glad++; }
      }
      return glad / all;
    };
    expect(cheer(true)).toBeGreaterThan(cheer(false) + 0.3);
  });
  it('tires of whoever goes on and on, and never says one thing twice running', () => {
    const spam = Array.from({ length: 60 }, (_, i): [number, Saying] => [30 + i * 3, 'laugh']);
    for (const said of many(200, seed => evening(seed, 260, spam))) {
      expect(said.length).toBeLessThanOrEqual(Math.max(...data.kinds.map(k => k.most)));
      said.slice(1).forEach((x, i) => { expect(x.what).not.toBe(said[i].what); expect(x.t - said[i].t).toBeGreaterThan(1.5); });
    }
  });
  it('comes from what happens to it: a lost barracks brings no laughter', () => {
    const says = new Set<Saying>();
    for (let seed = 1; seed < 400; seed++) {
      const v = viewFor(blank(), 1), talker = newTalker(seed);
      for (let i = 1000; i < 1200; i++) {
        if (i % 10 === 0) talker.look({ ...v, tick: i, events: i === 1050 ? [{ t: 'collapse', at: { x: 1, y: 1 }, player: 1, kind: 'barracks' }] : [] });
        const what = talker.due(i * TICK); if (what) says.add(what);
      }
    }
    expect(says.size).toBeGreaterThanOrEqual(3); for (const w of says) expect(Object.keys(data.moments.lost.says)).toContain(w);
  });
  it('is a surprise even in its silences: the same thing three times over brings every mix of words and none', () => {
    const mixes = new Map<string, number>(), N = 3000;
    for (let seed = 1; seed <= N; seed++) {
      const v = viewFor(blank0, 1), talker = newTalker(seed * 31); let mix = '';
      for (const start of [1000, 3000, 5000]) {
        let spoke = false;
        for (let i = start; i < start + 200; i += 1) { if (i === start) talker.look({ ...v, tick: i, events: [{ t: 'collapse', at: { x: 1, y: 1 }, player: 1, kind: 'barracks' }] }); if (talker.due(i * TICK)) spoke = true; }
        mix += spoke ? 'x' : '-';
      }
      mixes.set(mix, (mixes.get(mix) ?? 0) + 1);
    }
    expect(mixes.size).toBe(8); expect(mixes.get('xxx')! / N).toBeLessThan(0.1);
    for (const [a, b] of [['x--', '-x-'], ['-x-', '--x']]) expect(mixes.get(a)! / mixes.get(b)!).toBeGreaterThan(0.6); // no turn is the likely one
  });
  it('is nothing once it is over, or once it has fallen', () => {
    const s = blank(), loud = { hear() {}, look() {}, due: (): Saying => 'game' };
    expect(speakUp(s, 1, loud)).toBe('game'); s.players[1].alive = false; expect(speakUp(s, 1, loud)).toBeNull();
    s.players[1].alive = true; s.result = { winners: [0], reason: 'resign' }; expect(speakUp(s, 1, loud)).toBeNull();
  });

  it('follows no pattern over whole matches', { timeout: 60_000 }, () => {
    const runs: Said[][] = [];
    for (let n = 0; n < 6; n++) {
      const s = startGame({ seed: 40 + n, players: [{ team: 0, bot: true }, { team: 1, bot: true }] });
      const bots = new Map([0, 1].map(i => [i, newBot(PLANS[(n + i) % 3], 40 + n + i)])), talkers = Array.from({ length: 24 }, (_, i) => newTalker(n * 1000 + i * 77 + 3)), said: Said[][] = talkers.map(() => []);
      // All of them watch the same match, each for itself.
      const crowd = { hear() {}, look: (v: PlayerView) => { for (const k of talkers) k.look(v); }, due: (t: number) => { talkers.forEach((k, i) => { const what = k.due(t); if (what) said[i].push({ t, what }); }); return null; } };
      while (!s.result && s.tick < 7200) { step(s, botOrders(s, bots)); speakUp(s, 1, crowd); }
      runs.push(...said);
    }
    const silent = runs.filter(r => !r.length).length / runs.length, mean = runs.reduce((n, r) => n + r.length, 0) / runs.length;
    if (process.env.SHOW) writeFileSync(process.env.SHOW, JSON.stringify({ silent, mean, first: runs.slice(0, 24).map(r => r.map(x => `${Math.round(x.t)}:${x.what}`).join(' ')) }, null, 1));
    expect(silent).toBeGreaterThan(0.2); expect(silent).toBeLessThan(0.65); expect(mean).toBeGreaterThan(0.6); expect(mean).toBeLessThan(4);
    for (const w of SAYINGS) expect(runs.filter(r => r.some(x => x.what === w)).length / runs.length).toBeLessThan(0.45);
  });
});
