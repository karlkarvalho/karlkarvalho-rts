import { describe, expect, it } from 'vitest';
import { createChallenges } from '../../../src/client/challenges';
import { createProfile, endedBy, levelOf, type Outcome, worth } from '../../../src/client/profile';
import { createRematch } from '../../../src/client/rematch';
import { startGame } from '../../../src/sim/step';
import { makeRng } from '../../../src/sim/rng';
import { viewFor } from '../../../src/sim/vision';

const store = (first?: string) => { let kept = first ?? null; return { getItem: () => kept, setItem: (_: string, v: string) => { kept = v; } }; };
const match = (o: Partial<Outcome> = {}): Outcome => ({ won: true, resigned: false, points: 2400, seconds: 700, challenges: 2, ...o });

describe('the profile', () => {
  it('reaches the second level with the first match, won or lost', () => {
    expect(levelOf(worth(match())).level).toBeGreaterThanOrEqual(2); expect(levelOf(worth(match({ won: false, challenges: 1 }))).level).toBe(2);
  });
  it('gives next to nothing for a match given up at once', () => {
    expect(worth(match({ won: false, resigned: true, points: 100, seconds: 20, challenges: 0 }))).toBeLessThan(5);
    expect(worth(match({ won: true, points: 100, seconds: 20, challenges: 0 }))).toBeLessThan(5);
  });
  it('asks a little more of each level', () => { expect(levelOf(0)).toEqual({ level: 1, into: 0, need: 100 }); expect(levelOf(100)).toEqual({ level: 2, into: 0, need: 160 }); expect(levelOf(259).level).toBe(2); expect(levelOf(260).level).toBe(3); });
  it('is found again on the next visit, with its records', () => {
    const s = store(), p = createProfile(s); p.add(match()); p.add(match({ won: false, points: 3000 })); const g = p.add(match({ seconds: 500 }));
    expect(g.records).toEqual(['fastest']); expect(createProfile(s).now).toMatchObject({ played: 3, won: 2, best: 3000, fastest: 500, longestRun: 1 });
  });
  it('opens looks with the levels, and only those can be worn', () => {
    const p = createProfile(store()); expect(p.wear('color', 'purple')).toBe(false); expect(p.now.look.color).toBe('seat');
    expect(p.add(match()).opened).toContainEqual({ part: 'color', id: 'purple' }); expect(p.wear('color', 'purple')).toBe(true); expect(p.wear('town', 'nothing')).toBe(false);
  });
  it('survives a spoiled memory', () => {
    for (const x of ['', '{', '[]', '{"xp":"many","won":-3,"look":4}', '{"xp":0,"look":{"color":"orange"}}']) expect(createProfile(store(x)).now).toMatchObject({ xp: 0, won: 0, look: { color: 'seat' } });
  });
});

describe('the challenges of a match', () => {
  const start = () => startGame({ seed: 3, players: [{ team: 0, bot: false }, { team: 1, bot: true }] });
  it('are three, of different kinds, and not those of the match before', () => {
    const rng = makeRng(5); let last = createChallenges(rng).list.map(c => c.id);
    for (let i = 0; i < 50; i++) { const now = createChallenges(rng, last).list.map(c => c.id); expect(new Set(now).size).toBe(3); expect(now.some(x => last.includes(x))).toBe(false); last = now; }
  });
  /** The first picking that holds the one wanted. */
  const having = (id: string) => { for (let k = 1; ; k++) { const c = createChallenges(makeRng(k)); if (c.list.some(x => x.id === id)) return { c, one: c.list.find(x => x.id === id)! }; } };
  it('are met once, at the moment they are', () => {
    const s = start(), { c, one } = having('defeated'); s.players[0].stats.defeated = 24; expect(c.look(viewFor(s, 0))).toEqual([]); expect(one.value).toBe(24);
    s.players[0].stats.defeated = 26; expect(c.look(viewFor(s, 0))).toEqual([one]); expect(one.value).toBe(25); expect(c.look(viewFor(s, 0))).toEqual([]);
  });
  it('are lost when their time has passed', () => {
    const s = start(), { c, one } = having('relicBy'); s.tick = 3001; s.relic.owner = 0; expect(c.look(viewFor(s, 0))).toEqual([]); expect(one).toMatchObject({ done: false, gone: true });
    const t = start(), other = having('relicBy'); t.tick = 2999; t.relic.owner = 0; expect(other.c.look(viewFor(t, 0))).toEqual([other.one]);
  });
  it('count the time the relic is held, though not all in one go', () => {
    const s = start(), { c, one } = having('hold'); s.relic.owner = 0; for (let k = 0; k < 60; k++) { s.tick += 10; c.look(viewFor(s, 0)); } expect(one.value).toBe(60);
    s.relic.owner = 1; for (let k = 0; k < 30; k++) { s.tick += 10; c.look(viewFor(s, 0)); } s.relic.owner = 0; for (let k = 0; k < 61; k++) { s.tick += 10; c.look(viewFor(s, 0)); } expect(one.done).toBe(true);
  });
});

describe('a profile that was damaged', () => {
  it('still opens', () => { const p = createProfile({ getItem: () => '{"xp":1e300,"best":1e300}', setItem: () => {} }); expect(p.level.level).toBeGreaterThan(100); expect(p.now.best).toBeLessThanOrEqual(1e9); });
});
describe('how a match is said to have ended', () => {
  it('is giving up only for whoever gave up', () => { expect(endedBy('resign', false, true)).toBe('resign'); expect(endedBy('resign', false, false)).toBe('conquest'); expect(endedBy('resign', true, false)).toBe('resign'); expect(endedBy('time', false, false)).toBe('time'); });
});

describe('the civilization', () => {
  it('is one of the four from the start, and is remembered', () => {
    const kept = new Map<string, string>(), store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } };
    const p = createProfile(store); expect(p.now.civ).toBe('lusos'); p.side('franks'); expect(createProfile(store).now.civ).toBe('franks');
    kept.set('tres-eras.perfil', '{"civ":"atlantes","xp":300}'); expect(createProfile(store).now).toMatchObject({ civ: 'lusos', xp: 300 });
  });
});

describe('asking for a rematch', () => {
  it('begins when both want it, whoever asked first', () => {
    const a = createRematch(false); a.ask(); expect(a.state).toBe('asked'); a.hear('wants'); expect(a.state).toBe('on');
    const b = createRematch(false); b.hear('wants'); expect(b.state).toBe('wanted'); b.ask(); expect(b.state).toBe('on');
    const c = createRematch(false); c.hear('alone'); c.ask(); expect(c.state).toBe('alone');
  });
  it('is answered by the computer in good time: mostly yes, and now and then it leaves instead', () => {
    const ends = Array.from({ length: 200 }, (_, k) => { const r = createRematch(true, makeRng(k * 77)); r.ask(); r.update(1); expect(r.state).toBe('asked'); for (let i = 0; i < 150; i++) r.update(0.1); return r.state; });
    const yes = ends.filter(e => e === 'on').length; expect(yes + ends.filter(e => e === 'alone').length).toBe(200); expect(yes).toBeGreaterThan(140); expect(yes).toBeLessThan(190);
  });
  it('is sometimes asked for by the computer, and sometimes it leaves', () => {
    const ends = Array.from({ length: 200 }, (_, k) => { const r = createRematch(true, makeRng(k * 77)); for (let i = 0; i < 300; i++) r.update(0.1); return r.state; });
    for (const x of ['wanted', 'alone', 'open']) expect(ends.filter(e => e === x).length).toBeGreaterThan(20);
  });
});
