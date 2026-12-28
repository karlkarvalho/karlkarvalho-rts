// The records of whoever is here, and the cast, in memory: what the lobby reads and writes while the database is
// somebody else's business. It knows of no network and no clock.

import data from '../data/ranking.json' with { type: 'json' };
import { PLAIN } from '../src/net/look';
import { type CastDoc, drift } from './cast';
import { type Ended, type Moved, settle, type Side } from './rating';
import type { Rec } from './store';

export interface Book {
  /** Today, in days since 1970 (UTC); the cast drifts when it changes. */
  today(day: number): void;
  /** What the database has of somebody: null for nothing, undefined when it could not be read. What is already known here is newer, and stays. */
  learn(key: string, rec: Rec | null | undefined): void;
  /** Their record itself, not a copy; null when it could not be read, and then this visit does not count. */
  of(key: string): Rec | null;
  /** They are gone; what is still to be kept of them stays for `changed`. */
  drop(key: string): void;
  /** Its `day` is today. */
  readonly cast: CastDoc;
  /** Puts the cast that was kept in place of this one, moved on to today; false, and nothing done, once a match has moved this one. */
  swap(kept: CastDoc): boolean;
  /** Writes down a finished match; each side is a person's key or the id of one of the cast. `off` is only for whoever could not be read, and for the cast against them. */
  end(a: string, b: string, e: Ended): [Moved, Moved];
  /** What has changed since last asked, to be kept: copies. */
  changed(): { recs: { key: string; rec: Rec }[]; cast: boolean };
  /** Wipes somebody, who starts again as new. */
  forget(key: string): void;
  /** Those to remove from the database; whoever does it takes them out. */
  readonly forgotten: string[];
}

export function createBook(cast: CastDoc, day: number): Book {
  const recs = new Map<string, Rec | null>(), unkept = new Map<string, Rec>(), forgotten: string[] = [];
  let members = new Map(cast.members.map(m => [m.id, m]));
  let castMoved = false, castPlayed = false;
  const fresh = (): Rec => ({ name: '', look: PLAIN, points: data.start, counted: 0, won: 0, day: cast.day, met: [] });
  const today = (d: number): void => { if (drift(cast, d)) castMoved = true; };
  const sideOf = (id: string): Side | null => {
    const m = members.get(id); if (m) return { id, points: m.points, counted: data.placement, met: [], weight: data.weight.cast };
    const r = recs.get(id); return r ? { id, points: r.points, counted: r.counted, met: r.met } : null;
  };
  /** Stands in for a person who could not be read. */
  const unread = (id: string): Side => ({ id, points: data.start, counted: data.placement, met: [] });
  const unforget = (key: string): void => { const i = forgotten.indexOf(key); if (i >= 0) forgotten.splice(i, 1); };
  function write(id: string, other: string, x: Moved, on: number): void {
    const m = members.get(id); if (m) { if (x.counts) { m.points = x.points; castMoved = castPlayed = true; } return; }
    const r = recs.get(id)!;
    r.points = x.points; r.day = on; r.met = [...r.met, { id: other, day: on }].slice(-data.remember);
    if (x.counts) r.counted++;
    if (x.won) r.won++;
    // Somebody new is only worth keeping once a match has counted for them.
    if (r.counted) { unkept.set(id, r); unforget(id); }
  }
  today(day);

  return {
    today, cast, forgotten,
    swap(kept) {
      if (castPlayed) return false;
      const now = cast.day;
      // Those already in a match stay the same objects: the lobby holds on to them.
      cast.members = kept.members.map(m => Object.assign(members.get(m.id) ?? {}, m));
      members = new Map(cast.members.map(m => [m.id, m]));
      cast.day = kept.day; today(now);
      return true;
    },
    learn(key, rec) {
      const known = recs.get(key) ?? unkept.get(key);
      if (known) recs.set(key, known);
      else if (rec === null || forgotten.includes(key)) recs.set(key, fresh());
      else recs.set(key, rec ? structuredClone(rec) : null);
    },
    of: key => recs.get(key) ?? null,
    drop(key) { recs.delete(key); },
    end(a, b, e) {
      const x = sideOf(a), y = sideOf(b), off = (s: Side | null): Moved => ({ points: s?.points ?? data.start, counts: false, won: false, why: 'off' });
      // One of the cast stays put against somebody who could not be read, and so do two such.
      if ((!x && (!y || members.has(b))) || (!y && members.has(a))) return [off(x), off(y)];
      // A person moves as usual: `off` would tell them that their opponent was a person too.
      const moved = settle([x ?? unread(a), y ?? unread(b)], e);
      if (x) write(a, b, moved[0], e.day); else moved[0] = off(x);
      if (y) write(b, a, moved[1], e.day); else moved[1] = off(y);
      return moved;
    },
    changed() {
      const out = { recs: [...unkept].map(([key, rec]) => ({ key, rec: structuredClone(rec) })), cast: castMoved };
      unkept.clear(); castMoved = false;
      return out;
    },
    forget(key) {
      const old = recs.get(key); if (old) recs.set(key, { ...fresh(), name: old.name, look: old.look });
      unkept.delete(key); if (!forgotten.includes(key)) forgotten.push(key);
    },
  };
}
