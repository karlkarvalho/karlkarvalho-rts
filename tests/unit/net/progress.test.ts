import { describe, expect, it } from 'vitest';
import { PLAIN } from '../../../src/net/look';
import { cleanProgress, mergeProgress, type Progress } from '../../../src/net/progress';
import { CIVS } from '../../../src/sim/civs';

const p = (o: Partial<Progress> = {}): Progress => ({ xp: 100, played: 5, won: 2, challenges: 3, best: 900, fastest: 600, run: 1, longestRun: 2, look: PLAIN, civ: 'lusos', name: 'Ana', skill: 1.5, daily: { last: 10, run: 3, day: 10, best: 700 }, ...o });

describe('the progress of an account and of a phone', () => {
  it('gives a new account all the phone has', () => { expect(mergeProgress(null, p(), false)).toEqual(p()); });
  it('keeps the best of each number', () => {
    const m = mergeProgress(p({ xp: 500, best: 800, fastest: 700, longestRun: 4 }), p({ xp: 100, best: 900, fastest: 600, won: 9, played: 12 }), false);
    expect(m).toMatchObject({ xp: 500, best: 900, fastest: 600, longestRun: 4, won: 9, played: 12 });
  });
  it('takes a time over none', () => {
    expect(mergeProgress(p({ fastest: null }), p({ fastest: 640 }), false).fastest).toBe(640);
    expect(mergeProgress(p({ fastest: 640 }), p({ fastest: null }), true).fastest).toBe(640);
  });
  it('goes by the account in what is chosen, unless the phone has news', () => {
    const a = p({ civ: 'norse', name: 'Rui', run: 4, skill: 3, look: { ...PLAIN, color: 'red' } }), b = p({ civ: 'moors', name: 'Ana', run: 0, skill: 2 });
    expect(mergeProgress(a, b, false)).toMatchObject({ civ: 'norse', name: 'Rui', run: 4, skill: 3, look: a.look });
    expect(mergeProgress(a, b, true)).toMatchObject({ civ: 'moors', name: 'Ana', run: 0, skill: 2, look: PLAIN });
  });
  it('never swaps a name for none', () => {
    expect(mergeProgress(p({ name: 'Rui' }), p({ name: '' }), true).name).toBe('Rui');
    expect(mergeProgress(p({ name: '' }), p({ name: 'Ana' }), false).name).toBe('Ana');
  });
  it('goes by the latest day in the challenge of the day', () => {
    const m = mergeProgress(p({ daily: { last: 10, run: 9, day: 12, best: 100 } }), p({ daily: { last: 12, run: 1, day: 12, best: 300 } }), false);
    expect(m.daily).toEqual({ last: 12, run: 1, day: 12, best: 300 });
  });
  it('is the same after a second time', () => { const m = mergeProgress(p({ xp: 500 }), p(), false); expect(mergeProgress(m, m, true)).toEqual(m); });
  it('takes nonsense for nothing, and mends what it can', () => {
    for (const raw of [null, 7, 'x', []]) expect(cleanProgress(raw)).toBeNull();
    expect(cleanProgress({ xp: -5, won: 1e99, fastest: 0, skill: 99, civ: 'aztecs', name: 'merda', daily: 'x' })).toMatchObject({ xp: 0, won: 1e9, fastest: null, skill: 5, civ: CIVS[0], name: '', daily: { last: 0, run: 0, day: 0, best: 0 } });
    expect(cleanProgress({ skill: 'x', xp: NaN })).toMatchObject({ skill: 0, xp: 0 });
    expect(cleanProgress(p())).toEqual(p());
  });
});
