// What every form of the database has to do, run against each of them.

import { describe, expect, it } from 'vitest';
import data from '../../../data/ranking.json' with { type: 'json' };
import { newCast } from '../../../server/cast';
import type { Rec, Store } from '../../../server/store';
import { PLAIN } from '../../../src/net/look';

const rec = (points: number, more: Partial<Rec> = {}): Rec =>
  ({ name: `p${points}`, look: { ...PLAIN }, points, counted: data.placement, won: 2, day: 100, met: [{ id: 'c1', day: 99 }], ...more });

export function contract(make: () => Store): void {
  /** A store holding one record under each key. */
  const holding = async (recs: Record<string, Rec>): Promise<Store> => {
    const s = make();
    for (const [key, r] of Object.entries(recs)) await s.put(key, r);
    return s;
  };
  const keys = (list: { key: string }[]) => list.map((l) => l.key);

  describe('the database', () => {
    it('knows nothing of a key it was never given', async () => {
      expect(await make().get('who')).toBeNull();
    });

    it('gives back a copy of what was put', async () => {
      const put = rec(1000), s = await holding({ a: put });
      put.met.push({ id: 'c2', day: 100 });
      const got = await s.get('a');
      expect(got).toEqual(rec(1000));
      got!.look.flag = 'other';
      expect(await s.get('a')).toEqual(rec(1000));
    });

    it('replaces what was there', async () => {
      const s = await holding({ a: rec(1000) });
      await s.put('a', rec(1024));
      expect(await s.get('a')).toEqual(rec(1024));
    });

    it('lists the best of those who have a league', async () => {
      const s = await holding({ low: rec(900), new: rec(2000, { counted: data.placement - 1 }), high: rec(1300), mid: rec(1100) });
      expect(await s.top(2)).toEqual([
        { key: 'high', name: 'p1300', look: PLAIN, points: 1300 },
        { key: 'mid', name: 'p1100', look: PLAIN, points: 1100 },
      ]);
    });

    it('finds those just above and just below, closest first', async () => {
      const s = await holding({
        far: rec(1400), near: rec(1150), next: rec(1200), eu: rec(1100), level: rec(1100), under: rec(1050), deep: rec(800),
        new: rec(1101, { counted: 0 }), newer: rec(1099, { counted: 0 }),
      });
      const { above, below } = await s.near(1100, 'eu', 2);
      expect(keys(above)).toEqual(['near', 'next']);
      expect(keys(below)).toEqual(['level', 'under']);
      expect(above[0]).toEqual({ key: 'near', name: 'p1150', look: PLAIN, points: 1150 });
    });

    it('counts those with a league and more points', async () => {
      const s = await holding({ a: rec(1300), b: rec(1200), same: rec(1100), c: rec(900), new: rec(1500, { counted: 4 }) });
      expect(await s.ahead(1100)).toBe(2);
    });

    it('removes a record', async () => {
      const s = await holding({ a: rec(1000) });
      await s.remove('a');
      expect(await s.get('a')).toBeNull();
      expect(await s.top(10)).toEqual([]);
    });

    it('sweeps those who have not played since before a day', async () => {
      const s = await holding({ old: rec(1000, { day: 49 }), still: rec(1000, { day: 50 }) });
      expect(await s.sweep(50)).toBe(1);
      expect(await s.get('old')).toBeNull();
      expect(await s.get('still')).not.toBeNull();
    });

    it('has no cast until one is saved, and then keeps a copy of it', async () => {
      const s = make(), cast = newCast(100);
      expect(await s.cast()).toBeNull();
      await s.saveCast(cast);
      cast.members[0].points += 1;
      expect(await s.cast()).toEqual(newCast(100));
    });
  });
}
