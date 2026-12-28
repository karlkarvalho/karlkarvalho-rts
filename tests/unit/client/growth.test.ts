import { describe, expect, it } from 'vitest';
import feel from '../../../data/town_feel.json';
import { createGrowth } from '../../../src/client/scene/growth';
import type { Age, Building } from '../../../src/sim/types';
import type { PlayerView } from '../../../src/sim/vision';

const b = (id: number, x: number, more: Partial<Building> = {}) => ({ id, owner: 0, kind: id === 1 ? 'townCenter' : 'house', at: { x, y: 10 }, progress: 1, hp: 1, queue: [], cooldown: 0, stale: false, ...more });
const view = (age: Age, buildings = [b(1, 10), b(2, 16), b(3, 30)], theirs: Age = 0) => ({ me: { id: 0, age, base: { x: 12, y: 12 } }, others: [{ id: 1, age: theirs, base: { x: 50, y: 50 } }], buildings }) as unknown as PlayerView;
const { seconds } = feel.growth;

describe('a town coming into a new age', () => {
  it('changes from the middle outwards, all of it in time', () => {
    const g = createGrowth(() => false); g.look(view(0), 10); g.look(view(1), 10.1);
    const ages = (t: number) => { g.look(view(1), t); return [1, 2, 3].map(id => g.of(b(id, 0), t).age); };
    expect(ages(10.15)).toEqual([1, 0, 0]);
    let near = 0, far = 0; for (let t = 10.2; t < 10.1 + seconds + 0.05; t += 0.05) { const [, x, y] = ages(t); if (x && !near) near = t; if (y && !far) far = t; }
    expect(near).toBeGreaterThan(10.1); expect(far).toBeGreaterThan(near); expect(far).toBeLessThanOrEqual(10.1 + seconds + 0.05);
  });
  it('hops each building once as it changes, and tells of it once', () => {
    const g = createGrowth(() => false); g.look(view(0), 10); const told: number[] = []; let most = 0;
    for (let t = 10; t < 15; t += 0.03) { told.push(...g.look(view(1), t).map(x => x.id)); most = Math.max(most, g.of(b(3, 30), t).hop); }
    expect(told).toEqual([1, 2, 3]); expect(most).toBeGreaterThan(0.8); expect(g.of(b(3, 30), 15).hop).toBe(0);
  });
  it('is simply there for whoever comes in the middle, or comes back after a while', () => {
    const g = createGrowth(() => false); expect(g.look(view(2), 400)).toEqual([]); expect(g.of(b(3, 30), 400)).toEqual({ age: 2, hop: 0 });
    const back = createGrowth(() => false); back.look(view(0), 10); expect(back.look(view(1), 60)).toEqual([]); expect(back.of(b(3, 30), 60)).toEqual({ age: 1, hop: 0 });
  });
  it('gives a building finished meanwhile the new age at once', () => {
    const g = createGrowth(() => false); g.look(view(0), 10); g.look(view(1), 10.1);
    expect(g.of(b(9, 40), 10.2)).toEqual({ age: 1, hop: 0 });
  });
  it('does not hop for whoever asked for less movement', () => {
    const g = createGrowth(() => true); g.look(view(0), 10); for (let t = 10.1; t < 13; t += 0.05) { g.look(view(1), t); expect(g.of(b(2, 16), t).hop).toBe(0); }
  });
  it('shows the other towns change as well', () => {
    const g = createGrowth(() => false), theirs = b(7, 50, { owner: 1 }), told: number[] = []; g.look(view(0, [theirs]), 10); for (let t = 10.1; t < 13; t += 0.1) told.push(...g.look(view(0, [theirs], 1), t).map(x => x.id)); expect(told).toEqual([7]);
    expect(g.of(b(1, 10), 13).age).toBe(0); expect(g.of(theirs, 13).age).toBe(1);
  });
});
