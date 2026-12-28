import { existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import index from '../../../data/sound_index.json';
import { drift, nearest, other } from '../../../src/client/recordings';

describe('the recordings', () => {
  it('never play the same take twice running when there is another', () => {
    for (let n = 2; n < 6; n++) for (let last = 0; last < n; last++) for (const roll of [0, 0.3, 0.7, 0.999]) { const k = other(n, last, roll); expect(k).not.toBe(last); expect(k).toBeGreaterThanOrEqual(0); expect(k).toBeLessThan(n); }
    expect(other(1, 0, 0.5)).toBe(0);
    expect(new Set([0, 0.4, 0.8].map(r => other(3, -1, r))).size).toBe(3);
  });
  it('take the note recorded closest to the one asked for', () => {
    const takes = [{ at: 0, time: 1, midi: 48 }, { at: 1, time: 1, midi: 54 }, { at: 2, time: 1, midi: 60 }];
    expect(nearest(takes, 50).at).toBe(0); expect(nearest(takes, 52).at).toBe(1); expect(nearest(takes, 90).at).toBe(2);
  });
  it('find how far the decoder pushed the sounds along', () => {
    const d = new Float32Array(48000); d[Math.round(48000 * 0.148)] = -0.7; d[Math.round(48000 * 0.32)] = 1;
    expect(drift(d, 48000, 0.1)).toBeCloseTo(0.048, 3);
    expect(drift(new Float32Array(48000), 48000, 0.1)).toBe(0);
  });
  it('do not touch each other in the file', () => {
    for (const sheet of [index.effects, index.instruments]) {
      let end = index.mark * 2; for (const { takes } of Object.values(sheet)) for (const t of takes) { expect(t.at).toBeGreaterThan(end); end = t.at + t.time + 0.1; }
    }
  });
  it('has every recording the battle asks for', () => {
    const need = { bow: 3, thunk: 3, launch: 2, ram: 3, hoof: 4, step: 4, grunt: 4, cry: 4, shout: 2, fire: 4 };
    for (const [name, n] of Object.entries(need)) expect((index.effects as Record<string, { takes: unknown[] }>)[name]?.takes.length, name).toBe(n);
  });
  it('keeps the sounds under a megabyte', () => {
    expect(statSync('assets/sounds/effects.m4a').size + statSync('assets/sounds/instruments.m4a').size).toBeLessThanOrEqual(1024 * 1024);
  });
  it('hold a real note near every one the music asks for', () => {
    // As written in music.ts: the lute from 41 to 79, the flute from 67 to 84, the horns from 41 to 72.
    for (const [name, low, high] of [['harp', 41, 79], ['flute', 67, 84], ['horn', 41, 72]] as const)
      for (let m = low; m <= high; m++) expect(Math.abs(nearest(index.instruments[name].takes, m).midi! - m)).toBeLessThan(name === 'horn' ? 7.2 : 3.2);
  });
  it('are all on record with where they came from', async () => {
    const { readFileSync } = await import('node:fs'); const said = readFileSync('assets/provenance.yaml', 'utf8');
    for (const f of ['assets/sounds/effects.m4a', 'assets/sounds/instruments.m4a']) { expect(existsSync(f)).toBe(true); expect(said).toContain(`path: ${f}`); }
  });
});
