import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import online from '../../../data/online.json' with { type: 'json' };
import data from '../../../data/ranking.json' with { type: 'json' };
import { createBook } from '../../../server/book';
import { newCast } from '../../../server/cast';
import type { Verify } from '../../../server/pass';
import { createKeeper } from '../../../server/keeper';
import { createLobby, type Line } from '../../../server/lobby';
import type { Ended } from '../../../server/rating';
import { keyOf, memoryStore, type Rec, type Store } from '../../../server/store';
import { PLAIN } from '../../../src/net/look';
import type { Progress } from '../../../src/net/progress';
import { PROTOCOL, type ToPage } from '../../../src/net/protocol';
import { makeRng } from '../../../src/sim/rng';

const DAY = 100, DAY_MS = 86_400_000, MINUTE = 60_000;
const tokenOf = (who: string): string => `token-of-${who}-0123456789`, keyFor = (who: string): string => keyOf(who);
const rec = (o: Partial<Rec> = {}): Rec => ({ name: 'Rita', look: PLAIN, points: 1100, counted: 20, won: 7, day: DAY - 1, met: [], ...o });
const ended = (o: Partial<Ended> = {}): Ended => ({ winner: 0, seconds: 600, resigned: null, awayAtEnd: [false, false], day: DAY, ...o });
const down = async (): Promise<never> => { throw new Error('down'); };
/** A promise to be settled by hand. */
function gate<T>() { let open!: (x: T) => void; const wait = new Promise<T>(ok => { open = ok; }); return { wait, open }; }
/** Lets everything that waits for nothing but a turn go on. */
const settle = () => vi.advanceTimersByTimeAsync(0);

/** A server without sockets; `broken` replaces parts of the store and may be changed at any time. */
function setup() {
  const kept = memoryStore(), broken: Partial<Store> = {}, clock = { at: DAY * DAY_MS }, logged: string[] = [], door: { verify: Verify } = { verify: async p => p.startsWith('pass-') ? p.slice(5) : null };
  const store = Object.fromEntries(Object.keys(kept).map(k => [k, (...a: unknown[]) => ((broken[k as keyof Store] ?? kept[k as keyof Store]) as (...a: unknown[]) => unknown)(...a)])) as unknown as Store;
  const book = createBook(newCast(DAY), DAY), lobby = createLobby(makeRng(1), book);
  const keeper = createKeeper({ verify: p => door.verify(p), store, book, lobby, now: () => clock.at, log: line => logged.push(line) });
  const page = () => {
    const heard: ToPage[] = [], line: Line = { send: m => { heard.push(structuredClone(m)); }, close: () => { /* nothing to close */ } }, visitor = keeper.meet(line);
    const last = <T extends ToPage['t']>(t: T) => heard.findLast(m => m.t === t) as Extract<ToPage, { t: T }> | undefined;
    return { heard, last, ...visitor, hi: (who: string, more: object = {}) => visitor.hear({ t: 'hi', v: PROTOCOL, token: tokenOf(who), name: who, pass: `pass-${who}`, ...more }) };
  };
  const second = async (n = 1) => { for (let i = 0; i < n; i++) { clock.at += 1000; keeper.second(); await settle(); } };
  /** Away for so long that the lobby lets them go. */
  const forsake = () => { for (let i = 0; i <= online.holdSeat * 10; i++) lobby.tick(); };
  return { door, kept, broken, clock, logged, book, lobby, keeper, page, second, forsake };
}
beforeEach(() => { vi.useFakeTimers(); }); afterEach(() => { vi.useRealTimers(); });

describe('whoever arrives', () => {
  it('is known by what the database has of them', async () => {
    const { kept, page } = setup(); await kept.put(keyFor('ana'), rec()); const p = page(); p.hi('ana'); await settle();
    expect(p.last('hi')!.rank!.points).toBe(1100);
  });
  it('has what they say meanwhile heard after, in order, while others are not held up', async () => {
    const { broken, page, kept } = setup(), slow = gate<Rec | null>(), a = page(), b = page(); broken.get = k => k === keyFor('ana') ? slow.wait : kept.get(k);
    a.hi('ana'); a.hear({ t: 'make' }); a.hear({ t: 'leave' }); b.hi('bia'); b.hear({ t: 'make' }); await settle();
    expect(a.heard).toEqual([]); expect(b.last('room')).toBeDefined();
    slow.open(rec()); await settle(); expect(a.heard.map(m => m.t)).toEqual(['hi', 'room', 'out']);
  });
  it.each([['fails', down], ['is slow', () => gate<Rec | null>().wait]])('comes in and plays when the database %s, with no points to show', async (_, get) => {
    const { broken, page, book, logged, second } = setup(), p = page(); broken.get = get; p.hi('ana'); p.hear({ t: 'find' }); await vi.advanceTimersByTimeAsync(1999);
    if (get !== down) expect(p.heard).toEqual([]);
    await vi.advanceTimersByTimeAsync(1); expect(p.last('hi')!.rank).toBeNull(); expect(book.of(keyFor('ana'))).toBeNull();
    await second(); expect(logged).toHaveLength(1);
  });
  it('is not waited for once gone', async () => {
    const { broken, page, lobby, book } = setup(), slow = gate<Rec | null>(), p = page(); broken.get = () => slow.wait; p.hi('ana'); p.gone(); slow.open(rec()); await settle();
    expect(p.heard).toEqual([]); expect(lobby.size.people).toBe(0); expect(book.of(keyFor('ana'))).toBeNull();
  });
  it('leaves nothing in the book when turned away', async () => {
    const { page, book, lobby } = setup(); for (let i = 0; i < online.people; i++) lobby.hear({ send() { /* a crowd */ }, close() { /* a crowd */ } }, { t: 'hi', v: PROTOCOL, token: `crowd-${String(i).padStart(12, '0')}`, name: 'Rui' });
    const p = page(); p.hi('ana'); await settle(); expect(p.last('no')!.why).toBe('busy'); expect(book.of(keyFor('ana'))).toBeNull(); expect(lobby.size.people).toBe(online.people);
  });
  it('is not read at all with another version or no token, nor when already known here', async () => {
    const { broken, page, kept } = setup(), read: string[] = []; broken.get = k => { read.push(k); return kept.get(k); };
    const old = page(); old.hi('ana', { v: 1 }); old.hear({ t: 'hi', v: PROTOCOL, name: 'ana' }); old.hear(null); old.hear('hi'); expect(old.last('no')!.why).toBe('version');
    const p = page(); p.hi('ana'); await settle(); expect(read).toHaveLength(1);
    p.hi('ana'); const again = page(); again.hi('ana'); await settle(); expect(again.last('hi')).toBeDefined(); expect(p.last('moved')).toBeDefined(); expect(read).toHaveLength(1);
  });
  it('keeps their points when another page with their token is turned away', async () => {
    const { page, book } = setup(), p = page(); p.hi('ana'); await settle(); page().hi('ana', { v: 1 }); p.hi('ana'); p.hi('bia'); await settle(); expect(book.of(keyFor('ana'))).not.toBeNull();
  });
});

describe('an account', () => {
  const progress = (o: Partial<Progress> = {}): Progress => ({ xp: 100, played: 5, won: 2, challenges: 3, best: 900, fastest: 600, run: 1, longestRun: 2, look: PLAIN, civ: 'lusos', name: 'Ana', skill: 1.5, daily: { last: 10, run: 3, day: 10, best: 700 }, ...o });
  const none = { pass: undefined };
  /** Looks for an opponent until there is one. */
  const seek = (s: ReturnType<typeof setup>, p: ReturnType<ReturnType<typeof setup>['page']>) => { p.hear({ t: 'find' }); for (let i = 0; i < 200 && !p.last('go'); i++) s.lobby.tick(); expect(p.last('go')).toBeDefined(); p.hear({ t: 'loaded' }); for (let i = 0; i < 60; i++) s.lobby.tick(); };
  it('is not needed to play, but without one nothing is read or kept', async () => {
    const s = setup(), read: string[] = [], p = s.page(); s.broken.get = async k => { read.push(k); return null; };
    p.hi('ana', none); await settle(); expect(p.last('hi')).toMatchObject({ account: false, rank: null }); seek(s, p); p.hear({ t: 'do', n: 1, c: { t: 'resign' } }); s.lobby.tick(); expect(p.last('rated')!.why).toBe('off');
    await s.second(); expect(read).toEqual([]); for (const k of [keyFor('ana'), keyOf(tokenOf('ana'))]) expect(await s.kept.get(k)).toBeNull();
  });
  it('is known by its pass, whatever the phone', async () => {
    const s = setup(); await s.kept.put(keyFor('ana'), rec()); const p = s.page(); p.hi('ana', { token: tokenOf('outro') }); await settle(); expect(p.last('hi')).toMatchObject({ account: true, rank: { points: 1100 } });
  });
  it('is not had by a pass that is not good', async () => { const s = setup(), p = s.page(); p.hi('ana', { pass: 'forged' }); await settle(); expect(p.last('hi')).toMatchObject({ account: false, rank: null }); p.hi('ana', { pass: 7 }); });
  it('stays theirs through a break in the line, though no pass is to be had', async () => {
    const s = setup(); await s.kept.put(keyFor('ana'), rec()); const p = s.page(); p.hi('ana'); await settle(); seek(s, p); const { id } = p.last('go')!; p.gone();
    const q = s.page(); q.hi('ana', { pass: '' }); await settle(); expect(q.last('hi')).toMatchObject({ account: true, back: true, playing: true }); expect(q.last('go')!.id).toBe(id);
    q.hear({ t: 'loaded' }); s.lobby.tick(); q.hear({ t: 'do', n: 1, c: { t: 'resign' } }); s.lobby.tick(); await s.second(); expect((await s.kept.get(keyFor('ana')))!.points).toBeLessThan(1100);
  });
  it('is left as soon as a page comes without one', async () => {
    const s = setup(); await s.kept.put(keyFor('ana'), rec()); const p = s.page(); p.hi('ana'); await settle(); p.gone(); const q = s.page(); q.hi('ana', none); await settle();
    expect(q.last('hi')).toMatchObject({ account: false, rank: null }); expect(s.book.of(keyFor('ana'))).toBeNull();
  });
  it('takes its match along to another phone, and nobody loses it', async () => {
    const s = setup(); await s.kept.put(keyFor('ana'), rec()); const p = s.page(), q = s.page(); p.hi('ana'); await settle(); q.hi('ana', { ...none, token: tokenOf('novo') }); await settle(); seek(s, p); q.gone();
    const r = s.page(); r.hi('ana', { token: tokenOf('novo') }); await settle(); expect(r.last('go')!.id).toBe(p.last('go')!.id); expect(p.last('moved')).toBeDefined(); expect(p.last('rated')).toBeUndefined();
    p.gone(); expect(s.lobby.size).toMatchObject({ people: 1, matches: 1 }); r.hear({ t: 'loaded' }); for (let i = 0; i < 20; i++) s.lobby.tick(); expect(r.last('rated')).toBeUndefined(); expect(r.last('s')).toBeDefined();
  });
  it('is not waited for more than two seconds in all', async () => {
    const s = setup(), p = s.page(), slow = gate<string | null>(); s.door.verify = () => slow.wait; p.hi('ana'); await vi.advanceTimersByTimeAsync(1999); expect(p.heard).toEqual([]);
    await vi.advanceTimersByTimeAsync(1); expect(p.last('hi')).toMatchObject({ account: false }); slow.open('ana'); await settle(); expect(p.heard.filter(m => m.t === 'hi')).toHaveLength(1);
  });
  it('is let in with no name, to fetch the one it has, but meets nobody until there is one', async () => {
    const s = setup(), p = s.page(); p.hi('ana', { name: '' }); await settle(); expect(p.last('hi')).toMatchObject({ account: true, name: '' });
    for (const m of [{ t: 'find' }, { t: 'make' }, { t: 'join', code: 'ABCD' }]) { p.heard.length = 0; p.hear(m); expect(p.last('no')?.why).toBe('name'); } expect(s.lobby.size.rooms).toBe(0);
    p.hear({ t: 'name', name: 'Ana' }); seek(s, p);
    await s.kept.put(keyFor('bia'), rec()); const q = s.page(); q.hi('bia', { name: '' }); await settle(); expect(q.last('hi')!.name).toBe('Rita'); expect(s.book.of(keyFor('bia'))!.name).toBe('Rita');
    const r = s.page(); r.hi('rui', { ...none, name: '' }); await settle(); expect(r.last('no')!.why).toBe('name');
  });
  it('joins what the phone brings with what it has, and keeps it', async () => {
    const s = setup(), p = s.page(); await s.kept.putAccount(keyFor('ana'), progress({ xp: 500 }), DAY); p.hi('ana'); p.hear({ t: 'keep', progress: progress({ won: 9 }), mine: false }); await settle();
    expect(p.last('kept')!.progress).toEqual(progress({ xp: 500, won: 9 })); expect(await s.kept.account(keyFor('ana'))).toEqual(progress({ xp: 500, won: 9 }));
  });
  it('says what it has when nothing is brought, and writes only what changed', async () => {
    const s = setup(), p = s.page(), wrote: string[] = []; s.broken.putAccount = async (k, x, d) => { wrote.push(k); await s.kept.putAccount(k, x, d); };
    p.hi('ana'); p.hear({ t: 'keep', mine: false }); await settle(); expect(p.last('kept')).toEqual({ t: 'kept', progress: null }); expect(wrote).toEqual([]);
    for (let i = 0; i < 3; i++) p.hear({ t: 'keep', progress: progress(), mine: true }); await settle(); expect(p.heard.filter(m => m.t === 'kept')).toHaveLength(4); expect(wrote).toHaveLength(1);
    p.hear({ t: 'keep', progress: 'x', mine: true }); await settle(); expect(p.last('kept')!.progress).toEqual(progress()); expect(wrote).toHaveLength(1);
  });
  it('says nothing when the database is down, so that the phone keeps it and tries again', async () => {
    for (const what of ['account', 'putAccount'] as const) { const s = setup(), p = s.page(); s.broken[what] = down; p.hi('ana'); p.hear({ t: 'keep', progress: progress(), mine: false }); await settle(); expect(p.last('kept')).toBeUndefined(); await s.second(); expect(s.logged).toHaveLength(1); delete s.broken[what]; p.hear({ t: 'keep', progress: progress(), mine: false }); await settle(); expect(p.last('kept')).toBeDefined(); }
  });
  it('is what it takes to keep, erase or forget', async () => {
    const s = setup(), p = s.page(); p.hear({ t: 'keep', progress: progress(), mine: false }); p.hi('ana', none); for (const m of [{ t: 'keep', progress: progress(), mine: false }, { t: 'erase' }, { t: 'forget' }]) p.hear(m); await settle();
    expect(p.heard.map(m => m.t)).toEqual(['hi']); expect(s.book.forgotten).toEqual([]);
  });
  it('is erased, league and all, and not brought back by what comes after', async () => {
    const s = setup(), p = s.page(); await s.kept.put(keyFor('ana'), rec()); await s.kept.putAccount(keyFor('ana'), progress(), DAY); p.hi('ana'); p.hear({ t: 'erase' }); p.hear({ t: 'keep', progress: progress(), mine: true }); await settle(); await s.second();
    expect(p.heard.map(m => m.t)).toEqual(['hi', 'erased']); expect(await s.kept.account(keyFor('ana'))).toBeNull(); expect(await s.kept.get(keyFor('ana'))).toBeNull();
  });
  it('is not brought back by another phone whose pass is still good, nor is its league', async () => {
    const s = setup(), p = s.page(), q = s.page(); p.hi('ana'); p.hear({ t: 'keep', progress: progress(), mine: true }); p.hear({ t: 'erase' }); await settle(); expect(p.last('erased')).toBeDefined(); await s.second();
    q.hi('ana', { token: tokenOf('tablet') }); await settle(); s.book.learn('foe', rec()); s.book.end(keyFor('ana'), 'foe', ended()); await s.second(); expect(await s.kept.get(keyFor('ana'))).not.toBeNull();
    q.hear({ t: 'keep', progress: progress(), mine: true }); await settle(); await s.second(); expect(q.last('kept')).toBeUndefined(); expect(await s.kept.account(keyFor('ana'))).toBeNull(); expect(await s.kept.get(keyFor('ana'))).toBeNull();
  });
  it('that was erased is not remembered for longer than a pass can last', async () => {
    const s = setup(); await s.kept.removeAccount(keyFor('ana'), s.clock.at); s.clock.at += 3 * 60 * MINUTE; await s.keeper.wake(); expect(await s.kept.erased(keyFor('ana'))).toBeNull();
  });
  it('has what two phones ask of it done one at a time', async () => {
    const s = setup(), p = s.page(), q = s.page(), slow = gate<void>(); s.broken.account = async k => { await slow.wait; return s.kept.account(k); };
    p.hi('ana'); await settle(); p.hear({ t: 'keep', progress: progress({ xp: 700 }), mine: true }); await settle(); q.hi('ana', { token: tokenOf('tablet') }); await settle(); q.hear({ t: 'erase' }); await settle(); slow.open(); await settle();
    expect(q.last('erased')).toBeDefined(); expect(await s.kept.account(keyFor('ana'))).toBeNull();
  });
  it('may be written now and then, but not without end, by however many lines', async () => {
    const s = setup(); let wrote = 0, read = 0; s.broken.putAccount = async (k, x, d) => { wrote++; await s.kept.putAccount(k, x, d); }; s.broken.account = async k => { read++; return s.kept.account(k); };
    const p = s.page(); p.hi('ana'); await settle(); let xp = 0; const pour = async (n: number): Promise<void> => { for (let i = 0; i < n; i++) { p.hear({ t: 'keep', progress: progress({ xp: ++xp }), mine: true }); await settle(); } };
    await pour(100); expect(wrote).toBe(10); expect(read).toBeLessThan(25); await s.second(60); await pour(100); expect(wrote).toBe(11);
    const q = s.page(); q.hi('ana', { token: tokenOf('tablet') }); await settle(); q.hear({ t: 'keep', progress: progress({ xp: 9999 }), mine: true }); await settle(); expect(wrote).toBe(11);
    await s.second(601); q.hear({ t: 'keep', progress: progress({ xp: 9999 }), mine: true }); await settle(); expect(wrote).toBe(12);
  });
  it('is not reached by a guest who goes by its name in Firebase', async () => {
    const uid = 'abcdefghijklmnopqrstuvwx1234', s = setup(), p = s.page(), g = s.page(); await s.kept.put(keyOf(uid), rec()); p.hi('ana', { pass: `pass-${uid}` }); await settle(); expect(p.last('hi')!.rank!.points).toBe(1100);
    g.hi('mau', { ...none, token: uid }); await settle(); expect(g.last('hi')).toMatchObject({ account: false, rank: null }); expect(s.book.of(keyOf(uid))!.name).toBe('ana'); g.gone(); s.lobby.tick(); expect(s.book.of(keyOf(uid))).not.toBeNull();
  });
  it('is not erased in the middle of a match, nor said to be when it is not', async () => {
    const s = setup(), p = s.page(); await s.kept.putAccount(keyFor('ana'), progress(), DAY); p.hi('ana'); await settle(); seek(s, p); p.hear({ t: 'erase' }); await settle(); expect(p.last('erased')).toBeUndefined(); expect(await s.kept.account(keyFor('ana'))).not.toBeNull();
    const q = setup(), r = q.page(); q.broken.removeAccount = down; r.hi('ana'); r.hear({ t: 'erase' }); await settle(); expect(r.heard.map(m => m.t)).toEqual(['hi']); delete q.broken.removeAccount; r.hear({ t: 'erase' }); await settle(); expect(r.last('erased')).toBeDefined();
  });
});

describe('results', () => {
  /** Ana, known and here, has just won a match worth 12 points, and is gone from the lobby. */
  async function won(s: ReturnType<typeof setup>) {
    const p = s.page(); await s.kept.put(keyFor('ana'), rec()); p.hi('ana'); await settle(); s.book.learn('foe', rec()); s.book.end(keyFor('ana'), 'foe', ended()); p.gone(); s.forsake(); expect(s.book.of(keyFor('ana'))).toBeNull();
  }
  it('are kept at the next second', async () => { const s = setup(); await won(s); await s.second(); expect((await s.kept.get(keyFor('ana')))!.points).toBe(1112); });
  it('that could not be kept are tried again, the latest of each', async () => {
    const s = setup(); s.broken.put = down; await won(s); await s.second(2);
    s.book.learn('foe', rec()); const p = s.page(); p.hi('ana'); await settle(); expect(p.last('hi')!.rank!.points).toBe(1112);
    s.book.end(keyFor('ana'), 'foe', ended()); const { points } = s.book.of(keyFor('ana'))!; await s.second(); delete s.broken.put; await s.second();
    expect((await s.kept.get(keyFor('ana')))!.points).toBe(points);
  });
  it('are not lost to a newer one that comes while an older one is being kept', async () => {
    const s = setup(), slow = gate<void>(); s.broken.put = async (k, r) => { await slow.wait; await s.kept.put(k, r); }; s.book.learn('a', rec()); s.book.learn('b', rec());
    s.book.end('a', 'b', ended()); await s.second(); s.book.end('a', 'b', ended());
    s.page().hi('ana'); await settle(); /* whoever arrives has the book's changes taken over */ slow.open(); await settle(); await s.second(); expect(await s.kept.get('a')).toEqual(s.book.of('a'));
  });
  it('are what somebody comes back to, whatever the database says', async () => {
    const s = setup(); s.broken.put = down; await won(s); await s.second(); s.broken.get = down; const p = s.page(); p.hi('ana'); await settle(); expect(p.last('hi')!.rank!.points).toBe(1112);
  });
  it('win over a reading begun before them, even when they are kept before it ends', async () => {
    const s = setup(), slow = gate<Rec | null>(); s.broken.get = () => slow.wait; const p = s.page(); p.hi('ana'); await settle();
    s.book.learn(keyFor('ana'), rec()); s.book.learn('foe', rec()); s.book.end(keyFor('ana'), 'foe', ended()); s.book.drop(keyFor('ana')); await s.second(); expect((await s.kept.get(keyFor('ana')))!.points).toBe(1112);
    slow.open(rec()); await settle(); expect(p.last('hi')!.rank!.points).toBe(1112);
  });
  it('do not hold each other up', async () => {
    const s = setup(); s.broken.put = (k, r) => k === 'a' ? down() : s.kept.put(k, r); for (const k of ['a', 'b']) s.book.learn(k, rec()); s.book.end('a', 'b', ended()); await s.second(); expect(await s.kept.get('b')).not.toBeNull();
  });
  it('are kept before the server ends', async () => {
    const s = setup(), slow = gate<void>(); s.broken.put = async (k, r) => { await slow.wait; await s.kept.put(k, r); }; for (const k of ['a', 'b', 'c']) s.book.learn(k, rec());
    s.book.end('a', 'b', ended()); await s.second(); s.book.end('a', 'c', ended()); const done = s.keeper.flush(); slow.open(); await done; expect(await s.kept.get('a')).toEqual(s.book.of('a')); expect(await s.kept.get('c')).not.toBeNull();
  });
});

describe('whoever leaves the table', () => {
  it('is removed, with what waited to be kept, and tried again when that fails', async () => {
    const s = setup(), p = s.page(); await s.kept.put(keyFor('ana'), rec()); p.hi('ana'); await settle(); s.book.learn('foe', rec()); s.broken.put = down; s.broken.remove = down;
    s.book.end(keyFor('ana'), 'foe', ended()); await s.second(); p.hear({ t: 'forget' }); expect(p.last('forgot')).toBeDefined(); await s.second(); expect(s.book.forgotten).toEqual([keyFor('ana')]);
    s.broken = Object.assign(s.broken, { put: undefined, remove: undefined }); await s.second(2); expect(s.book.forgotten).toEqual([]); expect(await s.kept.get(keyFor('ana'))).toBeNull();
  });
  it('starts again as new even when a reading begun before says otherwise', async () => {
    const s = setup(), slow = gate<Rec | null>(); s.broken.get = () => slow.wait; const p = s.page(); p.hi('ana'); await settle();
    s.book.forget(keyFor('ana')); await s.second(); expect(s.book.forgotten).toEqual([]); slow.open(rec()); await settle(); expect(p.last('hi')!.rank!.points).toBe(data.start);
  });
  it('is kept again when they play while being removed', async () => {
    const s = setup(), slow = gate<void>(); for (const k of ['a', 'b']) { s.book.learn(k, rec()); await s.kept.put(k, rec()); }
    s.broken.remove = async k => { await slow.wait; await s.kept.remove(k); }; s.book.forget('a'); await s.second(); s.book.end('a', 'b', ended()); await s.second(); slow.open(); await settle(); await s.second();
    expect(await s.kept.get('a')).toEqual(s.book.of('a'));
  });
});

describe('the cast', () => {
  const stored = () => { const c = newCast(DAY); c.members[0].points = 777; return c; };
  const points = (s: ReturnType<typeof setup>) => s.book.cast.members[0].points;
  it('is made and kept the first time', async () => { const s = setup(); await s.keeper.wake(); await s.second(); expect(await s.kept.cast()).toEqual(newCast(DAY)); });
  it('is the one that was kept, moved on to today', async () => {
    const s = setup(), old = { ...stored(), day: DAY - 2 }; await s.kept.saveCast(old); await s.keeper.wake(); expect(s.book.cast.day).toBe(DAY);
    const twice = createBook(structuredClone(old), DAY); expect(s.book.cast).toEqual(twice.cast); await s.second(); expect(await s.kept.cast()).toEqual(twice.cast);
  });
  it('that could not be read is not written over, and is read again a minute later', async () => {
    const s = setup(); await s.kept.saveCast(stored()); s.broken.cast = down; await s.keeper.wake(); s.clock.at += DAY_MS - 1000; await s.second(); expect(s.book.cast.day).toBe(DAY + 1); expect(await s.kept.cast()).toEqual(stored());
    delete s.broken.cast; await s.second(61); expect(s.book.cast).toEqual(createBook(stored(), DAY + 1).cast); await s.second(); expect(await s.kept.cast()).toEqual(s.book.cast);
  });
  it('is waited for two seconds at most', async () => {
    const s = setup(); await s.kept.saveCast(stored()); s.broken.cast = () => gate<null>().wait; let awake = false; void s.keeper.wake().then(() => { awake = true; }); await vi.advanceTimersByTimeAsync(1999); expect(awake).toBe(false); await vi.advanceTimersByTimeAsync(1); expect(awake).toBe(true);
    await s.second(); expect(await s.kept.cast()).toEqual(stored());
  });
  it('that comes after a match has moved the one at hand is left as it is, for good', async () => {
    const s = setup(); await s.kept.saveCast(stored()); s.broken.cast = down; await s.keeper.wake(); s.book.learn('a', rec()); s.book.end('a', 'c0', ended()); const now = points(s); delete s.broken.cast;
    await s.second(61); expect(points(s)).toBe(now); s.book.end('a', 'c0', ended()); await s.second(61); expect(await s.kept.cast()).toEqual(stored());
  });
  it('at hand is kept after all when it turns out there was none', async () => {
    const s = setup(); s.broken.cast = down; await s.keeper.wake(); s.book.learn('a', rec()); s.book.end('a', 'c0', ended()); await s.second(); expect(await s.kept.cast()).toBeNull(); delete s.broken.cast; await s.second(61); expect(await s.kept.cast()).toEqual(s.book.cast);
  });
  it('drifts once when the day changes, and that is kept, again if it fails', async () => {
    const s = setup(); await s.keeper.wake(); await s.second(); s.broken.saveCast = down; s.clock.at = (DAY + 1) * DAY_MS; await s.second(3); expect((await s.kept.cast())!.day).toBe(DAY);
    delete s.broken.saveCast; await s.second(); expect(await s.kept.cast()).toEqual(createBook(newCast(DAY), DAY + 1).cast);
  });
  it('wakes with a sweep of those long gone', async () => {
    const s = setup(); await s.kept.put('old', rec({ day: DAY - data.forgetAfterDays - 1 })); await s.kept.put('here', rec({ day: DAY - data.forgetAfterDays })); await s.keeper.wake(); await settle(); expect(await s.kept.get('old')).toBeNull(); expect(await s.kept.get('here')).not.toBeNull();
  });
});

describe('the table', () => {
  it('is for whoever has said hi, and waits behind it', async () => {
    const s = setup(), p = s.page(); await s.kept.put(keyFor('ana'), rec({ points: 1900 })); p.hear({ t: 'table' }); await settle(); expect(p.heard).toEqual([]);
    p.hi('ana'); p.hear({ t: 'table' }); await settle(); expect(p.last('table')).toMatchObject({ me: 1 }); expect(p.last('table')!.top[0]).toMatchObject({ name: 'ana', me: true });
  });
  it('costs the database the same however often it is asked for, on one line or several', async () => {
    const s = setup(), asked: string[] = []; for (const k of ['top', 'ahead', 'near'] as const) s.broken[k] = ((...a: never[]) => { asked.push(k); return (s.kept[k] as (...a: never[]) => unknown)(...a); }) as never;
    await s.kept.put(keyFor('ana'), rec({ points: 1100 })); const p = s.page(); p.hi('ana'); await settle(); for (let i = 0; i < 20; i++) { p.hear({ t: 'table' }); await settle(); } expect(p.heard.filter(m => m.t === 'table')).toHaveLength(20); expect(asked.sort()).toEqual(['ahead', 'near', 'top']);
    p.gone(); await s.second(5); const q = s.page(); q.hi('ana'); q.hear({ t: 'table' }); await settle(); expect(q.last('table')!.me).toBeGreaterThan(10); expect(asked).toHaveLength(3);
    // Out of the table, nothing read of them is left: once placed again they are asked about anew.
    q.hear({ t: 'forget' }); await s.second(); Object.assign(s.book.of(keyFor('ana'))!, { counted: 5 }); q.hear({ t: 'table' }); await settle(); expect(asked.sort()).toEqual(['ahead', 'ahead', 'near', 'near', 'top']);
  });
  it('is answered once at a time to each', async () => {
    const s = setup(), slow = gate<[]>(), p = s.page(); s.broken.top = () => slow.wait; p.hi('ana'); await settle(); p.hear({ t: 'table' }); p.hear({ t: 'table' }); p.hear({ t: 'make' }); expect(p.last('room')).toBeDefined();
    slow.open([]); await settle(); expect(p.heard.filter(m => m.t === 'table')).toHaveLength(1); p.hear({ t: 'table' }); await settle(); expect(p.heard.filter(m => m.t === 'table')).toHaveLength(2);
  });
  it('has no rows when the database fails, which is logged', async () => {
    const s = setup(), p = s.page(); s.broken.top = down; p.hi('ana'); p.hear({ t: 'table' }); await settle(); expect(p.last('table')).toEqual({ t: 'table', top: [], near: [], me: null }); await s.second(); expect(s.logged).toHaveLength(1);
  });
  it('is not sent to whoever left meanwhile', async () => {
    const s = setup(), slow = gate<[]>(), p = s.page(); s.broken.top = () => slow.wait; p.hi('ana'); await settle(); p.hear({ t: 'table' }); p.gone(); slow.open([]); await settle(); expect(p.last('table')).toBeUndefined();
  });
});

describe('the log', () => {
  it('has one line a minute, with counts and no names', async () => {
    const s = setup(), p = s.page(); s.broken.put = down; s.broken.get = down; p.hi('ana'); await settle(); for (const k of ['a', 'b']) s.book.learn(k, rec()); s.book.end('a', 'b', ended());
    await s.second(MINUTE / 1000); expect(s.logged).toHaveLength(1); await s.second(2); expect(s.logged).toHaveLength(2);
    for (const line of s.logged) { expect(line).toMatch(/^database: \d+ \w+(, \d+ \w+)* failed; \d+ waiting to be kept$/); expect(line).not.toMatch(/ana|Rita|[0-9a-f]{16}/); }
  });
  it('is silent while all goes well', async () => { const s = setup(), p = s.page(); await s.keeper.wake(); p.hi('ana'); await s.second(70); expect(s.logged).toEqual([]); });
});
