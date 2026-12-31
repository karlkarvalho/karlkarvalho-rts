// Between the lobby, which waits for nobody, and the database, which may be slow or down: it reads who arrives before
// the lobby hears them, and keeps what the book has changed until the database has it.

import data from '../data/ranking.json' with { type: 'json' };
import { cleanProgress, mergeProgress } from '../src/net/progress';
import { PROTOCOL, type ToPage } from '../src/net/protocol';
import type { Book } from './book';
import type { Line, Lobby } from './lobby';
import type { Verify } from './pass';
import { guestKey, keyOf, type Rec, type Store } from './store';
import { createTable } from './table';

/** One connection, from its first message to its last. */
export interface Visitor { hear(raw: unknown): void; gone(): void }
export interface Keeper {
  /** Reads the cast and removes those long gone; never fails, and takes two seconds at most. */
  wake(): Promise<void>;
  meet(line: Line): Visitor;
  /** A second has passed. */
  second(): void;
  /** Tries once to keep all that is still to be kept. */
  flush(): Promise<void>;
}

const DAY = 86_400_000, MINUTE = 60_000;
/** How long somebody waits to be read, in milliseconds, how many writes are on their way at a time, and how much one person may ask of their account at once. */
const PATIENCE = 2000, AT_ONCE = 20, MOST_AHEAD = 4;
/** An account may be kept this many times in a row, and then once a minute: one person cannot use up what the database gives everyone in a day. */
const KEEPS = 10;
/** For how long an account that was erased is remembered, in milliseconds: a pass lasts an hour. */
const REMEMBERED = 2 * 60 * MINUTE;

/** `now` is in milliseconds since 1970. */
export function createKeeper(o: { verify: Verify; store: Store; book: Book; lobby: Lobby; now: () => number; log: (line: string) => void }): Keeper {
  const { book, lobby, now } = o;
  const today = (): number => Math.floor(now() / DAY);

  // What goes wrong is counted by what was asked, and told once a minute at most: never of whom.
  const failed = new Map<string, number>(); let told = -Infinity;
  const fail = (what: string): void => { failed.set(what, (failed.get(what) ?? 0) + 1); };
  const store = Object.fromEntries(Object.entries(o.store).map(([what, ask]) => [what, async (...a: unknown[]) => {
    try { return await (ask as (...a: unknown[]) => unknown)(...a); } catch (e) { fail(what); throw e; }
  }])) as unknown as Store;
  function report(): void {
    if (!failed.size || now() - told < MINUTE) return;
    told = now(); o.log(`database: ${[...failed].map(([what, n]) => `${n} ${what}`).join(', ')} failed; ${waiting.size + book.forgotten.length} waiting to be kept`); failed.clear();
  }
  /** What was read; undefined when that failed or took too long. */
  function soon<T>(what: string, reading: Promise<T>): Promise<T | undefined> {
    return new Promise(done => {
      const late = setTimeout(() => { fail(what); done(undefined); }, PATIENCE);
      reading.then(done, () => done(undefined)).finally(() => clearTimeout(late));
    });
  }

  // Keeping ----------------------------------------------------------------------------------
  /** The last of each player that the database has not confirmed yet. */
  const waiting = new Map<string, Rec>();
  /** Those being read now; `newer`: what became of them meanwhile, null when they were wiped. */
  const readings = new Set<{ key: string; newer?: Rec | null }>();
  let castDue = false, castOurs = false, readCastAt = Infinity, saving: Promise<void> | null = null;

  /** Takes over what the book has changed: it says so only once. */
  function collect(): void {
    const { recs, cast } = book.changed(); castDue ||= cast;
    for (const { key, rec } of recs) { waiting.set(key, rec); for (const r of readings) if (r.key === key) r.newer = rec; }
    for (const key of book.forgotten) { waiting.delete(key); for (const r of readings) if (r.key === key) r.newer = null; table.forget(key); }
  }
  async function keep(key: string, rec: Rec): Promise<void> {
    await store.put(key, rec);
    if (waiting.get(key) === rec) waiting.delete(key); // or else there is a newer one by now
  }
  async function wipe(key: string): Promise<void> {
    await store.remove(key);
    const i = book.forgotten.indexOf(key); if (i >= 0) book.forgotten.splice(i, 1);
  }
  async function keepCast(): Promise<void> { castDue = false; try { await store.saveCast(book.cast); } catch (e) { castDue = true; throw e; } }
  async function pass(): Promise<void> {
    collect();
    const jobs = [...book.forgotten.map(key => () => wipe(key)), ...[...waiting].map(([key, rec]) => () => keep(key, rec)), ...(castDue && castOurs ? [keepCast] : [])];
    // What fails is already counted, stays where it was, and is tried at the next pass.
    while (jobs.length) await Promise.allSettled(jobs.splice(0, AT_ONCE).map(job => job()));
  }
  /** One pass at a time, so that two writes about one player never cross. */
  const save = (): Promise<void> => saving ??= pass().finally(() => { saving = null; });

  /**
   * The cast that is kept has moved with every match so far, the one at hand with none, or with a few played while the
   * database was down. So the kept one takes over while nothing is lost by it. Once a match has moved the one at hand,
   * a swap would undo points that somebody may have seen: this server goes on with its own to the end, but does not
   * write it over the other, which the next server finds as it was.
   */
  async function readCast(): Promise<void> {
    readCastAt = Infinity;
    const kept = await soon('cast', store.cast());
    if (kept === undefined) readCastAt = now() + MINUTE;
    else if (kept === null) castOurs = castDue = true; // there was none to write over
    else castOurs = book.swap(kept);
  }

  // Accounts ---------------------------------------------------------------------------------
  /** What is asked of each account, by whatever line: one thing at a time, in the order asked. `left`: how many times it may still be kept, as of `at`. */
  const desks = new Map<string, { work: Promise<void>; ahead: number; left: number; at: number }>();
  const leftOf = (d: { left: number; at: number }): number => Math.min(KEEPS, d.left + (now() - d.at) / MINUTE);
  /** `costs`: it is a keeping. What fails is counted and gets no answer, as what is too much: the phone has it all, and asks again. */
  function next(who: string, costs: boolean, job: () => Promise<void>): void {
    const d = desks.get(who) ?? { work: Promise.resolve(), ahead: 0, left: KEEPS, at: now() }; desks.set(who, d);
    if (d.ahead >= MOST_AHEAD) return;
    if (costs) { const left = leftOf(d); if (left < 1) return; d.left = left - 1; d.at = now(); }
    d.ahead++; d.work = d.work.then(job).catch(() => { /* counted */ }).finally(() => { d.ahead--; });
  }
  async function join(who: string, brought: unknown, mine: boolean): Promise<ToPage | null> {
    const had = await store.account(who);
    if (!had) {
      const at = await store.erased(who);
      // Another phone of theirs, with a pass from before: what it has played since goes too.
      if (at !== null && now() - at < REMEMBERED) { book.forget(who); return null; }
    }
    const phone = cleanProgress(brought), all = phone ? cleanProgress(mergeProgress(had, phone, mine)) : had;
    if (all && JSON.stringify(all) !== JSON.stringify(cleanProgress(had))) await store.putAccount(who, all, today());
    return { t: 'kept', progress: all };
  }

  // Visitors ---------------------------------------------------------------------------------
  const table = createTable(store, book, () => now() / 1000);
  function hear(line: Line, raw: unknown, key?: string, account?: boolean): void { try { lobby.hear(line, raw, key, account); } catch (e) { console.error('hear', e); } }

  function meet(line: Line): Visitor {
    const queue: unknown[] = [];
    let reading = false, closed = false, answering = false, key = '', account = false, here = false;
    // Only the lobby knows whom it lets in, and it tells them. `wipe`: they asked for more than the league to go, so the answer is not that yet.
    const wipe = { asked: false, done: false };
    const door: Line = {
      send(m) { if (m.t === 'hi') here = true; else if (m.t === 'moved') here = false; else if (m.t === 'forgot' && wipe.asked) { wipe.done = true; return; } line.send(m); },
      close() { line.close(); },
    };

    /**
     * Learns who they are, and then lets the lobby hear them. With no pass at all they have no account, and there is
     * nothing to read. With one that is no good, or cannot be checked in time, they are whoever they were here before:
     * nobody loses a match to a slow answer.
     */
    async function greet(m: unknown, token: string, pass: string | undefined): Promise<void> {
      let who: string | null = null, rec: Rec | null | undefined;
      if (pass) {
        const r: { key: string; newer?: Rec | null } = { key: '' }; let late = false; reading = true;
        rec = await soon('get', (async () => {
          const uid = await o.verify(pass); if (uid === null || late) return undefined;
          who = r.key = keyOf(uid); collect();
          const known = book.of(who) ?? waiting.get(who); if (known || book.forgotten.includes(who)) return known;
          readings.add(r); return store.get(who);
        })());
        late = true; collect(); readings.delete(r); reading = false;
        if (closed) return;
        if (r.newer !== undefined) rec = r.newer;
      }
      if (who !== null) enter(m, token, who, true, rec);
      else {
        const before = pass === undefined ? null : lobby.who(token);
        if (before?.account) enter(m, token, before.key, true, book.of(before.key) ?? waiting.get(before.key)); else enter(m, token, guestKey(token), false, undefined);
      }
      go();
    }
    function enter(m: unknown, token: string, who: string, has: boolean, rec: Rec | null | undefined): void {
      book.learn(who, rec); hear(door, m, who, has);
      const there = here ? lobby.who(token) : null;
      // Turned away, so not here by any other page either: the lobby lets in whoever already is.
      if (there) ({ key, account } = there); else book.drop(who);
    }
    function answer(): void {
      if (answering) return;
      answering = true;
      void table.of(key).then(t => { answering = false; if (!closed) line.send({ t: 'table', ...t }); });
    }

    const tell = (m: ToPage | null): void => { if (m && !closed) line.send(m); };
    /** The league first: the lobby says no in the middle of a match. */
    async function erase(who: string): Promise<ToPage | null> {
      wipe.asked = true; wipe.done = false; hear(door, { t: 'forget' }); wipe.asked = false;
      if (!wipe.done) return null;
      await store.removeAccount(who, now());
      return { t: 'erased' };
    }

    function take(raw: unknown): void {
      const m = (typeof raw === 'object' && raw !== null ? raw : {}) as { t?: unknown; v?: unknown; token?: unknown; pass?: unknown; progress?: unknown; mine?: unknown }, who = key;
      // The lobby turns away an old page or a bad token by itself, and whoever is here already only says it again.
      if (m.t === 'hi' && !here && m.v === PROTOCOL && typeof m.token === 'string' && m.token.length >= 16 && m.token.length <= 64) void greet(raw, m.token, m.pass === undefined ? undefined : typeof m.pass === 'string' ? m.pass : '');
      else if (m.t === 'table') { if (here) answer(); }
      else if (m.t === 'keep') { if (here && account) next(who, true, async () => tell(await join(who, m.progress, m.mine === true))); }
      else if (m.t === 'erase') { if (here && account) next(who, false, async () => tell(await erase(who))); }
      // Whoever has no account has nothing here to be forgotten.
      else if (m.t !== 'forget' || (here && account)) hear(door, raw);
    }
    function go(): void { while (!reading && queue.length) take(queue.shift()); }
    return {
      hear(raw) { queue.push(raw); go(); },
      gone() { closed = true; queue.length = 0; lobby.gone(door); },
    };
  }

  return {
    async wake() { for (const old of [store.sweep(today() - data.forgetAfterDays), store.sweepErased(now() - REMEMBERED)]) old.catch(() => { /* counted, and done by the next server */ }); await readCast(); },
    meet,
    second() { book.today(today()); for (const [who, d] of desks) if (!d.ahead && leftOf(d) >= KEEPS) desks.delete(who); if (now() >= readCastAt) void readCast(); void save(); report(); },
    async flush() { await saving; await save(); },
  };
}
