import { describe, expect, it } from 'vitest';
import commanders from '../../../data/commanders.json' with { type: 'json' };
import { planOf } from '../../../src/session/localSession';
import { createDaily, dailyOf, dayOf } from '../../../src/client/daily';
import { follow } from '../../../src/client/challenges';
import { startGame } from '../../../src/sim/step';
import { viewFor } from '../../../src/sim/vision';

const store = (first?: string) => { let kept = first ?? null; return { getItem: () => kept, setItem: (_: string, v: string) => { kept = v; } }; };
const met = { met: true, points: 2000 }, not = { met: false, points: 2500 }, day = dayOf(new Date(2026, 11, 27));

describe('the challenge of the day', () => {
  it('is the same for everyone on a day, whatever the hour, and another the day after', () => {
    expect(dayOf(new Date(2026, 11, 27, 0, 1))).toBe(day); expect(dayOf(new Date(2026, 11, 27, 23, 59))).toBe(day); expect(dayOf(new Date(2026, 11, 28, 0, 1))).toBe(day + 1);
    expect(dailyOf(day)).toEqual(dailyOf(day));
    for (let d = day; d < day + 60; d++) { const a = dailyOf(d), b = dailyOf(d + 1); expect(a.seed).not.toBe(b.seed); expect(a.goal).not.toEqual(b.goal); expect(a.foe.name).not.toBe(b.foe.name); }
  });
  it('is against a commander of the game, never a name that could be a player\'s, and tells truly how they play', () => {
    const names = new Set(Object.values(commanders).flat()), seen = new Set<string>();
    for (let d = day; d < day + 60; d++) { const { foe, seed } = dailyOf(d); expect(names).toContain(foe.name); expect(commanders[foe.civ]).toContain(foe.name); expect(foe.name).toMatch(/ /); expect(foe.plan).toBe(planOf(seed)); seen.add(foe.name); }
    expect(seen.size).toBe(12);
  });
  it('gets harder from Monday to Sunday', () => {
    const monday = dayOf(new Date(2026, 11, 28)), week = Array.from({ length: 7 }, (_, i) => dailyOf(monday + i).level);
    expect(week).toEqual([...week].sort((a, b) => a - b)); expect(week[6]).toBeGreaterThan(week[0]); expect(dailyOf(monday + 7).level).toBe(week[0]);
  });
  it('counts the days in a row on which it was met, once a day', () => {
    const s = createDaily(store()); expect(s.of(day)).toEqual({ met: false, run: 0, best: 0 });
    s.add(day, met); s.add(day, met); expect(s.of(day)).toEqual({ met: true, run: 1, best: 2000 });
    s.add(day + 1, met); expect(s.of(day + 1).run).toBe(2); expect(s.of(day + 2)).toEqual({ met: false, run: 2, best: 0 });
    expect(s.of(day + 3).run).toBe(0); s.add(day + 3, met); expect(s.of(day + 3).run).toBe(1);
  });
  it('keeps the best of the day, met or not, and a match that misses it takes nothing away', () => {
    const s = createDaily(store()); s.add(day, met); s.add(day, not); expect(s.of(day)).toEqual({ met: true, run: 1, best: 2500 });
  });
  it('counts a match that went on past midnight for the day it began', () => {
    const s = createDaily(store()); s.add(day, met); s.add(day - 1, met); expect(s.of(day).run).toBe(1); expect(s.of(day).met).toBe(true);
  });
  it('is remembered, and survives nonsense', () => {
    const k = store(); createDaily(k).add(day, met); expect(createDaily(k).of(day).run).toBe(1);
    for (const x of ['', '{', '[]', '{"last":"x","run":-3}']) expect(createDaily(store(x)).of(day)).toEqual({ met: false, run: 0, best: 0 });
  });
  it('asks to win in time, which is met only by a win in time', () => {
    const s = startGame({ seed: 3, players: [{ team: 0, bot: false }, { team: 1, bot: true }] }), aims = () => follow([{ id: 'winBy', goal: 1, by: 600 }]);
    let a = aims(); s.tick = 3000; a.look(viewFor(s, 0)); expect(a.list[0].done).toBe(false);
    s.result = { winners: [0], reason: 'conquest' }; a.look(viewFor(s, 0)); expect(a.list[0].done).toBe(true);
    a = aims(); s.tick = 6100; a.look(viewFor(s, 0)); expect(a.list[0]).toMatchObject({ done: false, gone: true });
    a = aims(); s.tick = 3000; s.result = { winners: [1], reason: 'conquest' }; a.look(viewFor(s, 0)); expect(a.list[0]).toMatchObject({ done: false, gone: true });
  });
});
