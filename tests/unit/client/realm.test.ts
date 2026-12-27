import { describe, expect, it } from 'vitest';
import { realmOf } from '../../../src/client/realm';
import { daylight } from '../../../src/client/scene/daylight';
import { T } from '../../../src/client/strings';

describe('the realm of a player', () => {
  it('begins as a camp, never shrinks, and ends as an empire', () => {
    expect(realmOf(1).now.id).toBe('camp'); expect(realmOf(999)).toMatchObject({ now: { id: 'empire' }, next: null });
    let before = 0; for (let l = 1; l < 60; l++) { const { now, next } = realmOf(l); expect(now.level).toBeGreaterThanOrEqual(before); expect(now.level).toBeLessThanOrEqual(l); if (next) expect(next.level).toBeGreaterThan(l); expect(T.realms[now.id]).toBeTruthy(); before = now.level; }
  });
  it('grows within the first few matches', () => { expect(realmOf(1).next!.level).toBeLessThanOrEqual(3); });
});
describe('the light of the day', () => {
  it('changes little by little, comes round again, and is never too dark to play', () => {
    const power = (t: number): number => { const d = daylight(t); return d.strength * (d.sun.r + d.sun.g + d.sun.b) / 3 + d.fill * (d.sky.r + d.sky.g + d.sky.b) / 3; }, noon = power(240);
    for (let t = 0; t < 2000; t += 1) { expect(Math.abs(power(t + 1) - power(t))).toBeLessThan(0.05); expect(power(t)).toBeGreaterThan(noon * 0.5); expect(daylight(t).height).toBeGreaterThan(14); }
    expect(daylight(960)).toEqual(daylight(0)); expect(daylight(600).sun.b).toBeLessThan(daylight(240).sun.b);
  });
});
