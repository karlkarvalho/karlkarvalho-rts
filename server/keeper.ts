// Between the lobby, which waits for nobody, and the database, which may be slow or down: it reads who arrives before
// the lobby hears them, and keeps what the book has changed until the database has it.

import data from '../data/ranking.json' with { type: 'json' };
import { PROTOCOL } from '../src/net/protocol';
import type { Book } from './book';
import type { Line, Lobby } from './lobby';
import { keyOf, type Rec, type Store } from './store';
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
/** How long somebody waits to be read, in milliseconds, and how many writes are on their way at a time. */
const PATIENCE = 2000, AT_ONCE = 20;

/** `now` is in milliseconds since 1970. */
export function createKeeper(o: { store: Store; book: Book; lobby: Lobby; now: () => number; log: (line: string) => void }): Keeper {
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

  // Visitors ---------------------------------------------------------------------------------
  const table = createTable(store, book, () => now() / 1000);
  function hear(line: Line, raw: unknown, key?: string): void { try { lobby.hear(line, raw, key); } catch (e) { console.error('hear', e); } }

  function meet(line: Line): Visitor {
    const queue: unknown[] = [];
    let reading = false, closed = false, answering = false, key = '', here = false;
    // Only the lobby knows whom it lets in, and it tells them.
    const door: Line = { send(m) { if (m.t === 'hi') here = true; else if (m.t === 'moved') here = false; line.send(m); }, close() { line.close(); } };

    /** Learns who they are, and then lets the lobby hear them. */
    async function greet(m: unknown, who: string): Promise<void> {
      collect();
      const known = book.of(who) ?? waiting.get(who);
      if (known || book.forgotten.includes(who)) { enter(m, who, known); return; }
      const r: { key: string; newer?: Rec | null } = { key: who }; readings.add(r); reading = true;
      const read = await soon('get', store.get(who));
      collect(); readings.delete(r); reading = false;
      if (closed) return;
      enter(m, who, r.newer === undefined ? read : r.newer);
      go();
    }
    function enter(m: unknown, who: string, rec: Rec | null | undefined): void {
      book.learn(who, rec); hear(door, m, who);
      // Turned away, so not here by any other page either: the lobby lets in whoever already is.
      if (here) key = who; else book.drop(who);
    }
    function answer(): void {
      if (answering) return;
      answering = true;
      void table.of(key).then(t => { answering = false; if (!closed) line.send({ t: 'table', ...t }); });
    }
    function take(raw: unknown): void {
      const m = (typeof raw === 'object' && raw !== null ? raw : {}) as { t?: unknown; v?: unknown; token?: unknown };
      // The lobby turns away an old page or a bad token by itself, and whoever is here already only says it again.
      if (m.t === 'hi' && !here && m.v === PROTOCOL && typeof m.token === 'string' && m.token.length >= 16 && m.token.length <= 64) void greet(raw, keyOf(m.token));
      else if (m.t === 'table') { if (here) answer(); } else hear(door, raw);
    }
    function go(): void { while (!reading && queue.length) take(queue.shift()); }
    return {
      hear(raw) { queue.push(raw); go(); },
      gone() { closed = true; queue.length = 0; lobby.gone(door); },
    };
  }

  return {
    async wake() { store.sweep(today() - data.forgetAfterDays).catch(() => { /* counted, and done by the next server */ }); await readCast(); },
    meet,
    second() { book.today(today()); if (now() >= readCastAt) void readCast(); void save(); report(); },
    async flush() { await saving; await save(); },
  };
}
