// The database in Google's Firestore, spoken to over plain HTTP. One document for each player, and another for the
// progress of their account, and one for the whole cast.

import data from '../data/ranking.json' with { type: 'json' };
import { cleanLook } from '../src/net/look';
import { cleanProgress, type Progress } from '../src/net/progress';
import { cleanCiv } from '../src/sim/civs';
import type { CastDoc, Member } from './cast';
import type { Listed, Rec, Store } from './store';

/** A value as Firestore writes it: named by its type, and whole numbers as text. */
export type Value = { stringValue: string } | { integerValue: string } | { arrayValue: { values?: Value[] } } | { mapValue: { fields?: Fields } };
export type Fields = { [name: string]: Value };
interface Doc { name: string; fields?: Fields }

/** How long one request may take, and how many are removed at a time. */
const PATIENCE = 5000, PAGE = 200, AT_ONCE = 20;
/** A pass is replaced this long before it runs out, in seconds. */
const SPARE = 300;

// Documents --------------------------------------------------------------------------------
function valueOf(x: unknown): Value {
  if (typeof x === 'string') return { stringValue: x };
  if (typeof x === 'number') return { integerValue: String(x) };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(valueOf) } };
  return { mapValue: { fields: fieldsOf(x as object) } };
}
const fieldsOf = (x: object): Fields => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, valueOf(v)]));
/** What a value holds; undefined for any type never written here. */
function plain(v: Value): unknown {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(plain);
  if ('mapValue' in v) return plainAll(v.mapValue.fields);
  return undefined;
}
const plainAll = (f: Fields = {}): Record<string, unknown> => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, plain(v)]));
const whole = (...all: unknown[]): boolean => all.every(Number.isSafeInteger);

/** `table` repeats the points of those who have a league: the lists go by it, and leave out whoever has none. */
export function recFields(r: Rec): Fields {
  return fieldsOf({ ...r, ...(r.counted >= data.placement ? { table: r.points } : {}) });
}
/** Null when it is not a record. */
export function toRec(f: Fields | undefined): Rec | null {
  const { name, look, points, counted, won, day, met } = plainAll(f) as Partial<Rec>;
  if (typeof name !== 'string' || !whole(points, counted, won, day) || !Array.isArray(met) || !met.every(m => typeof m?.id === 'string' && whole(m.day))) return null;
  return { name, look: cleanLook(look), points: points!, counted: counted!, won: won!, day: day!, met: met.map(({ id, day }) => ({ id, day })) };
}
/** The progress goes as text: nothing is ever looked up by what is in it. */
export const accountFields = (p: Progress, day: number): Fields => fieldsOf({ text: JSON.stringify(p), day });
/** Null when it cannot be read. */
export function toProgress(f: Fields | undefined): Progress | null {
  const { text } = plainAll(f); if (typeof text !== 'string') return null;
  try { return cleanProgress(JSON.parse(text)); } catch { return null; }
}
export const castFields = (c: CastDoc): Fields => fieldsOf(c);
/** Null when it is not a cast. */
export function toCast(f: Fields | undefined): CastDoc | null {
  const { day, members } = plainAll(f) as Partial<CastDoc>;
  const sound = (m: Member): boolean => typeof m?.id === 'string' && typeof m.name === 'string' && !!cleanCiv(m.civ) && whole(m.level, m.points) && m.level in data.cast.home;
  if (!whole(day) || !Array.isArray(members) || !members.length || !members.every(sound)) return null;
  return { day: day!, members: members.map(({ id, name, look, civ, level, points }) => ({ id, name, look: cleanLook(look), civ, level, points })) };
}

// Requests ---------------------------------------------------------------------------------
/** The pass Cloud Run gives this server, asked for again only when it is about to run out. `now` is in milliseconds. */
export function metadataToken(ask: typeof fetch, now: () => number = Date.now): () => Promise<string> {
  let held: { until: number; token: Promise<string> } | null = null;
  async function fresh(): Promise<{ token: string; until: number }> {
    const a = await ask('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(PATIENCE) });
    if (!a.ok) { await a.body?.cancel(); throw new Error(`metadata ${a.status}`); }
    const { access_token, expires_in } = await a.json() as { access_token: string; expires_in: number };
    return { token: access_token, until: now() + (expires_in - SPARE) * 1000 };
  }
  return () => {
    if (held && now() < held.until) return held.token;
    // While it is on its way, everyone waits for the same one.
    const asked = fresh(), mine = held = { until: Infinity, token: asked.then(x => x.token) };
    asked.then(x => { mine.until = x.until; }, () => { if (held === mine) held = null; });
    return mine.token;
  };
}

export function firestoreStore(o: { project: string; collection: string; accounts: string; fetch: typeof fetch; token: () => Promise<string> }): Store {
  const root = `https://firestore.googleapis.com/v1/projects/${o.project}/databases/(default)/documents`;
  const at = (key: string): string => `/${o.collection}/${encodeURIComponent(key)}`, accountAt = (key: string): string => `/${o.accounts}/${encodeURIComponent(key)}`, castAt = `/${o.collection}-elenco/atual`;
  /** The answer, or null for a 404. An error says only its number: the address has a player's key in it. */
  async function ask(method: string, path: string, body?: object): Promise<unknown> {
    const text = body && JSON.stringify(body); // before any wait, so that it is what was given
    const a = await o.fetch(root + path, { method, headers: { Authorization: `Bearer ${await o.token()}`, ...(text ? { 'Content-Type': 'application/json' } : {}) }, body: text, signal: AbortSignal.timeout(PATIENCE) });
    if (a.ok) return a.json();
    await a.body?.cancel();
    if (a.status === 404 && method === 'GET') return null;
    throw new Error(`Firestore ${a.status}`);
  }
  const read = async (path: string): Promise<Fields | undefined> => (await ask('GET', path) as Doc | null)?.fields;
  const from = [{ collectionId: o.collection }];
  const where = (field: string, op: 'GREATER_THAN' | 'LESS_THAN' | 'LESS_THAN_OR_EQUAL', than: number) => ({ where: { fieldFilter: { field: { fieldPath: field }, op, value: valueOf(than) } } });
  const by = (direction: 'ASCENDING' | 'DESCENDING') => ({ orderBy: [{ field: { fieldPath: 'table' }, direction }] });
  /** The documents found; with none, the answer is one line without a document. */
  async function query(q: object): Promise<Doc[]> {
    return (await ask('POST', ':runQuery', { structuredQuery: { from, ...q } }) as { document?: Doc }[]).flatMap(x => x.document ?? []);
  }
  const keyIn = (d: Doc): string => d.name.slice(d.name.lastIndexOf('/') + 1);
  async function list(q: object): Promise<Listed[]> {
    return (await query(q)).flatMap(d => { const r = toRec(d.fields); return r ? { key: keyIn(d), name: r.name, look: r.look, points: r.points } : []; });
  }
  const remove = async (key: string): Promise<void> => { await ask('DELETE', at(key)); };
  /** Removes all the documents of a collection with a field below that; says how many. */
  async function clean(collectionId: string, field: string, below: number, address: (key: string) => string): Promise<number> {
    for (let gone = 0; ;) {
      const old = await query({ from: [{ collectionId }], select: { fields: [{ fieldPath: '__name__' }] }, ...where(field, 'LESS_THAN', below), limit: PAGE });
      for (let i = 0; i < old.length; i += AT_ONCE) await Promise.all(old.slice(i, i + AT_ONCE).map(d => ask('DELETE', address(keyIn(d)))));
      gone += old.length;
      if (old.length < PAGE) return gone;
    }
  }

  return {
    async get(key) { return toRec(await read(at(key))); },
    async put(key, r) { await ask('PATCH', at(key), { fields: recFields(r) }); },
    remove,
    top: n => list({ ...by('DESCENDING'), limit: n }),
    async near(points, key, n) {
      // One more than asked for, as `key` may be among them.
      const but = (l: Listed[]): Listed[] => l.filter(x => x.key !== key).slice(0, n);
      const [above, below] = await Promise.all([
        list({ ...where('table', 'GREATER_THAN', points), ...by('ASCENDING'), limit: n + 1 }),
        list({ ...where('table', 'LESS_THAN_OR_EQUAL', points), ...by('DESCENDING'), limit: n + 1 }),
      ]);
      return { above: but(above), below: but(below) };
    },
    async ahead(points) {
      const [a] = await ask('POST', ':runAggregationQuery', { structuredAggregationQuery: { structuredQuery: { from, ...where('table', 'GREATER_THAN', points) }, aggregations: [{ alias: 'n', count: {} }] } }) as { result: { aggregateFields: Fields } }[];
      return plain(a.result.aggregateFields.n) as number;
    },
    async account(key) { return toProgress(await read(accountAt(key))); },
    async putAccount(key, p, day) { await ask('PATCH', accountAt(key), { fields: accountFields(p, day) }); },
    async removeAccount(key, at) { await ask('PATCH', accountAt(key), { fields: fieldsOf({ erased: at }) }); },
    async erased(key) { const { erased } = plainAll(await read(accountAt(key))); return whole(erased) ? erased as number : null; },
    async sweepErased(before) { await clean(o.accounts, 'erased', before, accountAt); },
    async cast() { return toCast(await read(castAt)); },
    async saveCast(c) { await ask('PATCH', castAt, { fields: castFields(c) }); },
    sweep: before => clean(o.collection, 'day', before, at),
  };
}
