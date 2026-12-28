import { describe, expect, it } from 'vitest';
import { createBook } from '../../../server/book';
import { newCast } from '../../../server/cast';
import { leagueOf } from '../../../server/rating';
import { memoryStore, type Rec, type Store } from '../../../server/store';
import { createTable } from '../../../server/table';
import { PLAIN } from '../../../src/net/look';
import type { Row } from '../../../src/net/protocol';

const rec = (name: string, points: number, counted = 20): Rec => ({ name, look: PLAIN, points, counted, won: 9, day: 0, met: [] });
/** A table over so many people, each known to the store and the book under their place in the list. */
async function setup(people: Rec[], wrap: (s: Store) => Partial<Store> = () => ({})) {
  const kept = memoryStore(), book = createBook(newCast(0), 0), clock = { at: 0 };
  for (const [i, r] of people.entries()) { await kept.put(`k${i}`, r); book.learn(`k${i}`, r); }
  const store: Store = { ...kept, ...wrap(kept) };
  return { kept, book, clock, table: createTable(store, book, () => clock.at) };
}
const three = () => [rec('Ana', 1700), rec('Bia', 1300), rec('Caio', 1100)];
const castAbove = (book: ReturnType<typeof createBook>, points: number): number => book.cast.members.filter(m => m.points > points).length;
const mine = (rows: Row[]): Row[] => rows.filter(r => r.me);
/** Every row has what a row has and no more, in order, and places that follow. */
const plain = (rows: Row[], from: number): void => {
  rows.forEach((r, i) => {
    expect(Object.keys(r).sort()).toEqual(r.me ? ['league', 'look', 'me', 'name', 'points', 'pos'] : ['league', 'look', 'name', 'points', 'pos']);
    expect(r.pos).toBe(from + i); expect(r.league).toBe(leagueOf(r.points));
    if (i) expect(r.points).toBeLessThanOrEqual(rows[i - 1].points);
  });
};

describe('the table', () => {
  it('mixes people and the cast, with nothing that tells them apart', async () => {
    const { table, book } = await setup(three()), { top } = await table.of('k0'), names = new Set(book.cast.members.map(m => m.name));
    expect(top).toHaveLength(10); plain(top, 1); expect(top[0]).toMatchObject({ name: 'Ana', points: 1700, me: true }); expect(top.slice(1).every(r => names.has(r.name))).toBe(true);
  });
  it('places one below the head among the two above and the two below', async () => {
    const { table, book } = await setup(three()), { top, near, me } = await table.of('k2');
    expect(me).toBe(1 + 2 + castAbove(book, 1100) + book.cast.members.filter(m => m.points === 1100 && m.name.localeCompare('Caio', 'pt') < 0).length);
    expect(near).toHaveLength(5); plain(near, me! - 2); expect(near[2]).toMatchObject({ name: 'Caio', points: 1100, me: true }); expect(mine(near)).toHaveLength(1); expect(mine(top)).toEqual([]);
  });
  it('has no lines around whoever is at the head', async () => {
    const { table } = await setup(three()), { top, near, me } = await table.of('k0');
    expect(me).toBe(1); expect(near).toEqual([]); expect(mine(top).map(r => r.name)).toEqual(['Ana']);
  });
  it('has fewer lines around the last', async () => {
    const { table, book } = await setup([rec('Zé', 0)]), { near, me } = await table.of('k0');
    expect(me).toBe(book.cast.members.length + 1); expect(near).toHaveLength(3); plain(near, me! - 2); expect(near[2].me).toBe(true);
  });
  it('shows the head alone to one still to be placed, or unknown', async () => {
    const { table, book } = await setup([rec('Ana', 1700, 4), rec('Bia', 1800)]);
    book.learn('unread', undefined);
    for (const key of ['k0', 'unread', 'nobody']) {
      const { top, near, me } = await table.of(key);
      expect(me).toBeNull(); expect(near).toEqual([]); expect(top).toHaveLength(10); expect(top[0].name).toBe('Bia'); expect(top.map(r => r.name)).not.toContain('Ana'); expect(mine(top)).toEqual([]);
    }
  });
  it('gives two of the same name and points a line each, and only one is the reader', async () => {
    for (const [points, list] of [[1700, 'top'], [1100, 'near']] as const) {
      const { table } = await setup([rec('Rui', points), rec('Rui', points)]);
      for (const key of ['k0', 'k1']) {
        const t = await table.of(key), rows = t[list].filter(r => r.name === 'Rui');
        expect(rows).toHaveLength(2); expect(rows[1].pos).toBe(rows[0].pos + 1); expect(mine(t[list])).toHaveLength(1); expect(mine(t[list])[0].pos).toBe(t.me);
      }
      expect((await table.of('k0')).me).not.toBe((await table.of('k1')).me);
    }
  });
  it('shows the reader as the book has them now, not as last kept', async () => {
    const { table, book } = await setup(three());
    Object.assign(book.of('k2')!, { points: 1090, name: 'Caio II' });
    const down = await table.of('k2'); expect(down.near[2]).toMatchObject({ name: 'Caio II', points: 1090, me: true });
    Object.assign(book.of('k2')!, { points: 1090 - 500 });
    const lower = await table.of('k2'); expect(lower.me).toBe(1 + 2 + castAbove(book, 590));
    Object.assign(book.of('k2')!, { points: 1800 });
    const up = await table.of('k2'); expect(up.me).toBe(1); expect(up.top.filter(r => r.name === 'Caio II')).toHaveLength(1); expect(up.top.map(r => r.name)).not.toContain('Caio');
  });
  it('does not count the reader as kept above themselves', async () => {
    const { table, book } = await setup(three());
    book.of('k2')!.points = 1000;
    expect((await table.of('k2')).me).toBe(1 + 2 + castAbove(book, 1000) + book.cast.members.filter(m => m.points === 1000 && m.name.localeCompare('Caio', 'pt') < 0).length);
  });
  it('leaves out whoever is still to be removed', async () => {
    const { table, book } = await setup([rec('Ana', 1700), rec('Bia', 1105), rec('Caio', 1100)]);
    book.forget('k0'); book.forget('k1');
    const { top, near } = await table.of('k2'); expect([...top, ...near].map(r => r.name)).not.toContain('Ana'); expect(near.map(r => r.name)).not.toContain('Bia');
  });
  it('reads the head of the database once a minute at most', async () => {
    let reads = 0;
    const { table, clock, kept } = await setup(three(), s => ({ top: n => { reads++; return s.top(n); } }));
    await Promise.all([table.of('k0'), table.of('k1')]); clock.at = 59; await kept.put('late', rec('Duda', 1900));
    expect((await table.of('k0')).top[0].name).toBe('Ana'); expect(reads).toBe(1);
    clock.at = 60; expect((await table.of('k0')).top[0].name).toBe('Duda'); expect(reads).toBe(2);
  });
  it('moves the cast in the head with the people in it, not before', async () => {
    const { table, clock, kept, book } = await setup(three()), best = [...book.cast.members].sort((a, b) => b.points - a.points)[0], was = best.points;
    const shown = async (key: string) => (await table.of(key)).top.find(r => r.name === best.name)?.points;
    expect(await shown('k0')).toBe(was); best.points += 24; await kept.put('k0', rec('Ana', 1724)); clock.at = 59; expect(await shown('k1')).toBe(was);
    clock.at = 60; expect(await shown('k1')).toBe(was + 24); expect((await table.of('k1')).top.find(r => r.name === 'Ana')!.points).toBe(1724);
  });
  it('moves the cast around the reader with the people there, not before', async () => {
    const { table, clock, book } = await setup(three()), { near } = await table.of('k2'), beside = book.cast.members.find(m => m.name === near[1].name)!;
    beside.points += 200; clock.at = 59; expect((await table.of('k2')).near).toEqual(near); clock.at = 60; expect((await table.of('k2')).near.map(r => r.name)).not.toContain(beside.name);
  });
  /** A table that counts what each reader costs. */
  async function counted(people: Rec[]) {
    const asked: string[] = [], s = await setup(people, k => ({
      get: key => { asked.push(`get ${key}`); return k.get(key); }, ahead: n => { asked.push('ahead'); return k.ahead(n); }, near: (n, key, m) => { asked.push(`near ${key}`); return k.near(n, key, m); },
    }));
    return { ...s, asked };
  }
  it('asks the database about each reader once a minute at most, however often they look', async () => {
    const { table, clock, asked } = await counted([...three(), rec('Duda', 1100)]);
    await Promise.all([table.of('k2'), table.of('k2')]); for (clock.at = 1; clock.at < 60; clock.at++) await table.of('k2'); expect(asked.sort()).toEqual(['ahead', 'get k2', 'near k2']);
    clock.at = 59; await table.of('k3'); expect(asked).toHaveLength(6); clock.at = 60; await table.of('k2'); expect(asked).toHaveLength(9); await table.of('k3'); expect(asked).toHaveLength(9);
  });
  it('shows their own points and place as they are now between two readings', async () => {
    const people = [...three(), rec('Duda', 1105), rec('Edu', 1095)], { table, asked, book } = await counted(people), others = [1700, 1300, 1105, 1095]; await table.of('k2');
    for (const points of [1112, 1088]) {
      book.of('k2')!.points = points; const { near, me } = await table.of('k2');
      expect(near[2]).toMatchObject({ me: true, points }); plain(near, me! - 2);
      expect(me).toBe(1 + others.filter(n => n > points).length + castAbove(book, points) + book.cast.members.filter(m => m.points === points && m.name.localeCompare('Caio', 'pt') < 0).length);
    }
    expect(asked).toHaveLength(3);
  });
  it('does not keep a failed answer, nor that of whoever leaves the table', async () => {
    let down = true; const { table } = await setup(three(), s => ({ ahead: n => down ? Promise.reject(new Error('down')) : s.ahead(n) }));
    expect((await table.of('k2')).me).toBeNull(); down = false; expect((await table.of('k2')).me).not.toBeNull();
    const c = await counted(three()); await c.table.of('k2'); c.table.forget('k2'); await c.table.of('k2'); expect(c.asked).toHaveLength(6);
  });
  it('is the cast alone while the database fails, and tries again', async () => {
    let down = true;
    const fail = async (): Promise<never> => { throw new Error('down'); };
    const { table, book } = await setup(three(), s => ({ top: n => down ? fail() : s.top(n) })), names = new Set(book.cast.members.map(m => m.name));
    const t = await table.of('k2'); expect(t).toMatchObject({ me: null, near: [] }); expect(t.top).toHaveLength(10); plain(t.top, 1); expect(t.top.every(r => names.has(r.name))).toBe(true);
    down = false; expect((await table.of('k2')).top[0].name).toBe('Ana');
    for (const broken of ['get', 'near', 'ahead'] as const) {
      const other = await setup(three(), () => ({ [broken]: fail }));
      expect(await other.table.of('k2')).toMatchObject({ me: null, near: [] });
    }
  });
});
