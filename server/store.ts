// What the server keeps of a player, and the cast, behind one interface; here the form that lives in memory.

import { createHash } from 'node:crypto';
import data from '../data/ranking.json' with { type: 'json' };
import type { Look } from '../src/net/look';
import type { Progress } from '../src/net/progress';
import type { CastDoc } from './cast';

/** `counted` and `won`: the matches that moved their points; `day`: the last one they played; `met`: whom they met, and when. */
export interface Rec { name: string; look: Look; points: number; counted: number; won: number; day: number; met: { id: string; day: number }[] }
export interface Listed { key: string; name: string; look: Look; points: number }

export interface Store {
  get(key: string): Promise<Rec | null>;
  put(key: string, r: Rec): Promise<void>;
  remove(key: string): Promise<void>;
  /** Only those who have a league (counted >= placement), most points first. */
  top(n: number): Promise<Listed[]>;
  /** Of those with a league and not `key`: the n just above some points and the n at or below them, closest first. */
  near(points: number, key: string, n: number): Promise<{ above: Listed[]; below: Listed[] }>;
  /** How many with a league have more points. */
  ahead(points: number): Promise<number>;
  /** The progress of an account; null when there is none. Nobody's is ever swept. */
  account(key: string): Promise<Progress | null>;
  putAccount(key: string, p: Progress, day: number): Promise<void>;
  /** Leaves in its place only that it was erased, and when, in milliseconds: a pass given before that is good for a while yet. */
  removeAccount(key: string, at: number): Promise<void>;
  /** When it was erased; null when it was not, or that is forgotten. */
  erased(key: string): Promise<number | null>;
  /** Forgets those erased before then. */
  sweepErased(before: number): Promise<void>;
  cast(): Promise<CastDoc | null>;
  saveCast(c: CastDoc): Promise<void>;
  /** Removes those who have not played since before that day; says how many. */
  sweep(before: number): Promise<number>;
}

/** What the database knows an account by: never its name in Firebase. */
export function keyOf(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
/** What a guest goes by here. It is no account's, whatever they say their token is. */
export const guestKey = (token: string): string => keyOf(`guest:${token}`);

/** Keeps and hands out copies, as a database would. */
export function memoryStore(): Store {
  const recs = new Map<string, Rec>(), accounts = new Map<string, Progress>(), gone = new Map<string, number>();
  let kept: CastDoc | null = null;
  /** Those with a league, most points first. */
  const ranked = (): Listed[] => [...recs]
    .filter(([, r]) => r.counted >= data.placement)
    .map(([key, r]) => ({ key, name: r.name, look: { ...r.look }, points: r.points }))
    .sort((a, b) => b.points - a.points);
  return {
    async get(key) { return structuredClone(recs.get(key) ?? null); },
    async put(key, r) { recs.set(key, structuredClone(r)); },
    async remove(key) { recs.delete(key); },
    async top(n) { return ranked().slice(0, n); },
    async near(points, key, n) {
      const others = ranked().filter((l) => l.key !== key), above = others.filter((l) => l.points > points);
      return { above: above.reverse().slice(0, n), below: others.filter((l) => l.points <= points).slice(0, n) };
    },
    async ahead(points) { return ranked().filter((l) => l.points > points).length; },
    async account(key) { return structuredClone(accounts.get(key) ?? null); },
    async putAccount(key, p) { accounts.set(key, structuredClone(p)); gone.delete(key); },
    async removeAccount(key, at) { accounts.delete(key); gone.set(key, at); },
    async erased(key) { return gone.get(key) ?? null; },
    async sweepErased(before) { for (const [key, at] of gone) if (at < before) gone.delete(key); },
    async cast() { return structuredClone(kept); },
    async saveCast(c) { kept = structuredClone(c); },
    async sweep(before) {
      let gone = 0;
      for (const [key, r] of recs) if (r.day < before) { recs.delete(key); gone++; }
      return gone;
    },
  };
}
