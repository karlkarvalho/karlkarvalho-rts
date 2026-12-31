import { describe, expect, it } from 'vitest';
import data from '../../../data/ranking.json' with { type: 'json' };
import { type Book, createBook } from '../../../server/book';
import { newCast } from '../../../server/cast';
import type { Ended } from '../../../server/rating';
import type { Rec } from '../../../server/store';
import { PLAIN } from '../../../src/net/look';

const DAY = 100;
const rec = (o: Partial<Rec> = {}): Rec => ({ name: 'Rita', look: PLAIN, points: 1000, counted: 20, won: 7, day: 90, met: [], ...o });
const ended = (o: Partial<Ended> = {}): Ended => ({ winner: 0, seconds: 600, resigned: null, awayAtEnd: [false, false], day: DAY, ...o });
const book = (known: Record<string, Rec | null | undefined> = {}): Book => { const b = createBook(newCast(DAY), DAY); for (const [k, r] of Object.entries(known)) b.learn(k, r); return b; };
const pointsOf = (b: Book): number[] => b.cast.members.map(m => m.points);

describe('the book', () => {
  it('writes a match between two people down for both', () => {
    const b = book({ a: rec(), b: rec({ name: 'Rui' }) }), [x, y] = b.end('a', 'b', ended());
    expect([x.points, y.points]).toEqual([1012, 988]);
    expect(b.of('a')).toEqual(rec({ points: 1012, counted: 21, won: 8, day: DAY, met: [{ id: 'b', day: DAY }] }));
    expect(b.of('b')).toEqual(rec({ name: 'Rui', points: 988, counted: 21, day: DAY, met: [{ id: 'a', day: DAY }] }));
    expect(b.changed()).toEqual({ recs: [{ key: 'a', rec: b.of('a') }, { key: 'b', rec: b.of('b') }], cast: false });
  });
  it('remembers only the last ones met', () => {
    const met = Array.from({ length: data.remember }, (_, i) => ({ id: `x${i}`, day: 90 })), b = book({ a: rec({ met }), b: rec() }); b.end('a', 'b', ended());
    expect(b.of('a')!.met).toEqual([...met.slice(1), { id: 'b', day: DAY }]);
  });
  it('moves one of the cast by its own weight, on either side', () => {
    const b = book({ a: rec() }), m = b.cast.members[12]; m.points = 1000;
    const [, y] = b.end('a', 'c12', ended()); expect(y.points).toBe(1000 - data.weight.cast / 2); expect(m.points).toBe(y.points);
    expect(b.of('a')!.met).toEqual([{ id: 'c12', day: DAY }]); expect(b.changed()).toMatchObject({ recs: [{ key: 'a' }], cast: true });
    m.points = b.of('a')!.points; b.end('c12', 'a', ended()); expect(m.points).toBe(1012 + data.weight.cast / 2);
  });
  it('moves one of the cast as much as a person in its place, for the same result', () => {
    for (const winner of [0, 1, null] as const) for (const points of [1000, 1400]) {
      const b = book({ a: rec({ points: 1150 }), p: rec({ points }), q: rec({ points: 1150 }) }), m = b.cast.members[12]; m.points = points;
      expect(b.end('a', 'c12', ended({ winner }))[1].points).toBe(b.end('q', 'p', ended({ winner }))[1].points);
    }
  });
  it('says what changed once, in copies that later matches leave alone', () => {
    const b = book({ a: rec(), b: rec() }); expect(b.changed()).toEqual({ recs: [], cast: false });
    b.end('a', 'b', ended()); const { recs } = b.changed(); expect(b.changed()).toEqual({ recs: [], cast: false });
    b.end('a', 'b', ended()); expect(recs[0].rec.counted).toBe(21);
  });
  it('counts nothing between two who could not be read', () => {
    const b = book({ a: undefined, d: undefined }), before = pointsOf(b); expect(b.of('a')).toBeNull();
    for (const m of [...b.end('a', 'd', ended()), ...b.end('d', 'a', ended())]) expect(m).toMatchObject({ counts: false, won: false, why: 'off' });
    expect(pointsOf(b)).toEqual(before); expect(b.changed()).toEqual({ recs: [], cast: false }); expect(b.of('a')).toBeNull();
  });
  it('moves one of the cast against whoever could not be read as it would a person', () => {
    const b = book({ a: undefined, p: rec() }), m = b.cast.members[3]; m.points = 1000;
    const person = b.end('p', 'a', ended())[0], [cast, off] = b.end('c3', 'a', ended());
    expect(cast.points).toBe(person.points); expect(m.points).toBe(person.points); expect(off).toMatchObject({ counts: false, why: 'off' }); expect(b.changed().cast).toBe(true);
    const was = m.points; expect(b.end('a', 'c3', ended())[0]).toMatchObject({ counts: false, why: 'off' }); expect(m.points).toBeLessThan(was); expect(b.of('a')).toBeNull();
  });
  it('counts as usual for a person whose opponent could not be read, as if that one had the points of the start', () => {
    const off = { points: data.start, counts: false, won: false, why: 'off' }, b = book({ a: undefined, b: rec({ points: 1100 }) }), known = book({ a: rec({ points: data.start }), b: rec({ points: 1100 }) });
    expect(b.end('b', 'a', ended())).toEqual([known.end('b', 'a', ended())[0], off]); expect(b.end('a', 'b', ended())[0]).toEqual(off);
    expect(b.of('b')).toMatchObject({ counted: 22, won: 8, met: [{ id: 'a', day: DAY }, { id: 'a', day: DAY }] }); expect(b.of('a')).toBeNull();
    expect(b.changed()).toMatchObject({ recs: [{ key: 'b' }], cast: false });
    b.end('b', 'a', ended()); const { points } = b.of('b')!; expect(b.end('b', 'a', ended())).toEqual([{ points, counts: false, won: false, why: 'same' }, off]);
  });
  it('starts somebody new, and keeps nothing of them until a match counts', () => {
    const b = book({ a: null, b: rec() }); expect(b.of('a')).toMatchObject({ points: data.start, counted: 0, won: 0, met: [] });
    b.end('a', 'b', ended({ resigned: 1, seconds: 60 })); expect(b.changed().recs.map(r => r.key)).toEqual(['b']); expect(b.of('a')!.counted).toBe(0);
    b.end('a', 'b', ended({ winner: 1, resigned: 0, seconds: 60 })); expect(b.changed().recs.map(r => r.key)).toEqual(['a', 'b']); expect(b.of('a')!.counted).toBe(1);
  });
  it('moves nobody at the fourth match of a day, and counts again the day after', () => {
    const b = book({ a: rec(), b: rec() }); for (let i = 0; i < 3; i++) expect(b.end('a', 'b', ended())[0].counts).toBe(true);
    expect(b.end('a', 'b', ended())).toMatchObject([{ why: 'same' }, { why: 'same' }]); expect(b.of('a')!.counted).toBe(23);
    expect(b.end('a', 'b', ended({ day: DAY + 1 }))[0].counts).toBe(true);
  });
  it('lets the cast drift once when the day changes', () => {
    const b = book(), before = pointsOf(b); b.today(DAY); expect(pointsOf(b)).toEqual(before); expect(b.changed().cast).toBe(false);
    b.today(DAY + 1); const after = pointsOf(b); expect(after).not.toEqual(before); expect(b.changed().cast).toBe(true);
    b.today(DAY + 1); expect(pointsOf(b)).toEqual(after); expect(b.changed().cast).toBe(false);
  });
  it('brings a cast from another day up to today', () => { const b = createBook(newCast(DAY - 2), DAY); expect(b.cast.day).toBe(DAY); expect(b.changed().cast).toBe(true); });
  it('still has what is to be kept of somebody dropped, and prefers it to an older reading', () => {
    const b = book({ a: rec(), b: rec() }); b.end('a', 'b', ended()); b.drop('a'); expect(b.of('a')).toBeNull();
    b.learn('a', rec()); expect(b.of('a')!.points).toBe(1012); b.drop('a'); expect(b.changed().recs.map(r => r.key)).toEqual(['a', 'b']);
    b.learn('a', rec({ points: 1500 })); expect(b.of('a')!.points).toBe(1500);
  });
  it('is not set back by a second reading, but is helped by one when it had none', () => {
    const b = book({ a: rec(), b: rec(), c: undefined }); b.end('a', 'b', ended()); b.changed();
    b.learn('a', rec()); b.learn('b', undefined); expect([b.of('a')!.points, b.of('b')!.points]).toEqual([1012, 988]);
    b.learn('c', rec()); expect(b.of('c')).toEqual(rec());
  });
  it('forgets: what waited to be kept goes, and they start again even if the database still has them', () => {
    const b = book({ a: rec(), b: rec() }); b.end('a', 'b', ended()); b.forget('a'); b.forget('a'); expect(b.forgotten).toEqual(['a']);
    expect(b.of('a')).toMatchObject({ name: 'Rita', points: data.start, counted: 0, won: 0, met: [] }); expect(b.changed().recs.map(r => r.key)).toEqual(['b']);
    b.drop('a'); b.learn('a', rec()); expect(b.of('a')!.counted).toBe(0);
  });
  it('no longer asks for the removal of whoever plays again after being forgotten', () => {
    const b = book({ a: rec(), b: rec() }); b.forget('a'); b.end('a', 'b', ended()); expect(b.forgotten).toEqual([]); expect(b.changed().recs.map(r => r.key)).toEqual(['a', 'b']);
  });
  it('takes the cast that was kept in place of its own, up to today, until a match has moved its own', () => {
    const stored = newCast(DAY - 1), b = book({ a: rec() }), held = b.cast.members[12]; stored.members[12].points = 1111; const same = createBook(structuredClone(stored), DAY).cast;
    b.today(DAY); expect(b.swap(stored)).toBe(true); expect(b.cast).toEqual(same); expect(b.cast.members[12]).toBe(held); expect(b.changed().cast).toBe(true);
    b.end('a', 'c12', ended()); expect(b.cast.members[12].points).not.toBe(same.members[12].points); const now = pointsOf(b); expect(b.swap(newCast(DAY))).toBe(false); expect(pointsOf(b)).toEqual(now);
  });
});
