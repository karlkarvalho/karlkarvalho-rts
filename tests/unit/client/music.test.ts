import { describe, expect, it } from 'vitest';
import { SCORE, starts } from '../../../src/client/music';

describe('the score', () => {
  it('fills four bars of six with every tune', () => {
    for (const p of SCORE.PHRASES) { expect(p.tune.reduce((n, x) => n + x[1], 0)).toBe(SCORE.PART); expect(p.chords).toHaveLength(4); }
  });
  it('stays in one key and within what a flute can sing', () => {
    const key = new Set([2, 4, 5, 7, 9, 11, 0]);
    for (const p of SCORE.PHRASES) for (const [m] of p.tune) { expect(key.has(m % 12)).toBe(true); expect(m).toBeGreaterThanOrEqual(67); expect(m).toBeLessThanOrEqual(84); }
  });
  it('knows on which eighth each note begins', () => {
    expect([...starts([[70, 2], [71, 1], [72, 3]]).keys()]).toEqual([0, 2, 3]);
  });
  it('leaves some parts without tune or lute, so the village can be heard', () => {
    expect(SCORE.TURN.some(([, flute, lute]) => !flute && !lute)).toBe(true);
    for (const [k] of SCORE.TURN) expect(SCORE.PHRASES[k]).toBeDefined();
  });
});
