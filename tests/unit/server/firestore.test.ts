import { describe, expect, it } from 'vitest';
import data from '../../../data/ranking.json' with { type: 'json' };
import { newCast } from '../../../server/cast';
import { castFields, type Fields, firestoreStore, metadataToken, recFields, toCast, toRec } from '../../../server/firestore';
import type { Rec } from '../../../server/store';
import { PLAIN } from '../../../src/net/look';
import { contract } from './store-contract';

const ROOT = 'https://firestore.googleapis.com/v1/projects/proj/databases/(default)/documents';
const METADATA = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';
interface Asked { url: string; method: string; headers: Record<string, string>; body: any }
const json = (x: unknown, status = 200): Response => new Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json' } });

/** Understands what the store asks of Firestore, and nothing else: anything unknown is a 400, as there. */
function google() {
  const docs = new Map<string, Fields>(), asked: Asked[] = [];
  const numberAt = (f: Fields, path: string): number | null => { const v = f[path] as { integerValue?: unknown } | undefined; return typeof v?.integerValue === 'string' ? Number(v.integerValue) : null; };
  function select(q: any): [string, Fields][] {
    const [{ collectionId }] = q.from, { fieldFilter: w } = q.where ?? {}, order = q.orderBy?.[0];
    let list = [...docs].filter(([path]) => path.startsWith(`${collectionId}/`));
    if (w) {
      if (typeof w.value.integerValue !== 'string') throw new Error('integers are strings');
      const than = Number(w.value.integerValue), test = { GREATER_THAN: (n: number) => n > than, LESS_THAN: (n: number) => n < than, LESS_THAN_OR_EQUAL: (n: number) => n <= than }[w.op as string]!;
      list = list.filter(([, f]) => { const n = numberAt(f, w.field.fieldPath); return n !== null && test(n); });
    }
    if (order) {
      const path = order.field.fieldPath, sign = order.direction === 'DESCENDING' ? -1 : 1;
      list = list.filter(([, f]) => path in f).sort((a, b) => sign * (numberAt(a[1], path)! - numberAt(b[1], path)!));
    }
    return q.limit === undefined ? list : list.slice(0, q.limit);
  }
  const fake = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input), method = init.method ?? 'GET', body = init.body ? JSON.parse(String(init.body)) : undefined;
    asked.push({ url, method, headers: Object.fromEntries(new Headers(init.headers)), body });
    if (!url.startsWith(ROOT)) return json({}, 400);
    const rest = url.slice(ROOT.length), path = decodeURIComponent(rest.slice(1)), named = ([p, fields]: [string, Fields]) => ({ name: `projects/proj/databases/(default)/documents/${p}`, fields });
    if (method === 'POST' && rest === ':runQuery') { const found = select(body.structuredQuery); return json(found.length ? found.map(d => ({ document: named(d), readTime: 'now' })) : [{ readTime: 'now' }]); }
    if (method === 'POST' && rest === ':runAggregationQuery') {
      const { structuredQuery, aggregations: [{ alias }] } = body.structuredAggregationQuery;
      return json([{ result: { aggregateFields: { [alias]: { integerValue: String(select(structuredQuery).length) } } }, readTime: 'now' }]);
    }
    if (method === 'GET') return docs.has(path) ? json(named([path, docs.get(path)!])) : json({ error: { code: 404 } }, 404);
    if (method === 'PATCH') { docs.set(path, body.fields); return json(named([path, body.fields])); }
    if (method === 'DELETE') { docs.delete(path); return json({}); }
    return json({}, 400);
  }) as typeof fetch;
  return { docs, asked, fake };
}
const storeOn = (fake: typeof fetch) => firestoreStore({ project: 'proj', collection: 'ligas', accounts: 'contas', fetch: fake, token: async () => 'pass' });
const rec = (o: Partial<Rec> = {}): Rec => ({ name: 'Rita', look: { ...PLAIN }, points: 1012, counted: data.placement, won: 3, day: 90, met: [{ id: 'c1', day: 89 }], ...o });

contract(() => storeOn(google().fake));

describe('the documents', () => {
  it('hold a record as Firestore writes values, with its place in the table only once it has a league', () => {
    expect(recFields(rec())).toMatchObject({ name: { stringValue: 'Rita' }, points: { integerValue: '1012' }, table: { integerValue: '1012' }, met: { arrayValue: { values: [{ mapValue: { fields: { id: { stringValue: 'c1' }, day: { integerValue: '89' } } } }] } } });
    expect(recFields(rec({ counted: data.placement - 1 }))).not.toHaveProperty('table');
  });
  it('give back the record and the cast they were made from', () => {
    for (const r of [rec(), rec({ counted: 0, met: [] })]) expect(toRec(JSON.parse(JSON.stringify(recFields(r))))).toEqual(r);
    expect(toCast(JSON.parse(JSON.stringify(castFields(newCast(90)))))).toEqual(newCast(90));
  });
  it('may come with an empty list left out, as Firestore sends it', () => { expect(toRec({ ...recFields(rec()), met: { arrayValue: {} } })).toEqual(rec({ met: [] })); });
  it('that make no sense are nothing', () => {
    for (const bad of [undefined, {}, { ...recFields(rec()), points: { stringValue: 'many' } }, { ...recFields(rec()), met: { nullValue: null } }, { ...recFields(rec()), day: { integerValue: 'x' } }]) expect(toRec(bad as Fields)).toBeNull();
    for (const bad of [undefined, {}, castFields({ day: 90, members: [] }), castFields({ day: 90, members: [{ ...newCast(90).members[0], level: 99 }] })]) expect(toCast(bad)).toBeNull();
  });
  it('show an unknown look as the plain one', () => { expect(toRec(recFields(rec({ look: { color: 'gone', flag: 'gone', town: 'gone' } })))!.look).toEqual(PLAIN); });
});

describe('Firestore', () => {
  it('is asked for each thing at its address, with the pass', async () => {
    const { fake, asked, docs } = google(), s = storeOn(fake);
    await s.put('k', rec()); await s.get('k'); await s.top(3); await s.near(1000, 'k', 2); await s.ahead(1000); await s.saveCast(newCast(1)); await s.cast(); await s.remove('k'); await s.sweep(5);
    for (const q of asked) expect(q.headers.authorization).toBe('Bearer pass');
    expect(asked.slice(0, 2)).toMatchObject([{ method: 'PATCH', url: `${ROOT}/ligas/k` }, { method: 'GET', url: `${ROOT}/ligas/k` }]);
    expect([...docs.keys()]).toEqual(['ligas-elenco/atual']);
  });
  it('knows nothing of a missing document, and says when it fails', async () => {
    expect(await storeOn((async () => json({}, 404)) as typeof fetch).get('k')).toBeNull();
    const down = storeOn((async () => json({}, 500)) as typeof fetch);
    for (const ask of [down.get('k'), down.put('k', rec()), down.remove('k'), down.top(1), down.near(1, 'k', 1), down.ahead(1), down.cast(), down.saveCast(newCast(1)), down.sweep(1)]) await expect(ask).rejects.toThrow('500');
    await expect(storeOn((async () => json({}, 404)) as typeof fetch).put('k', rec())).rejects.toThrow('404');
  });
  it('takes an account it cannot read for none', async () => {
    const { fake, docs } = google(), s = storeOn(fake); docs.set('contas/a', { text: { stringValue: '{"xp":' }, day: { integerValue: '1' } }); docs.set('contas/b', {}); docs.set('contas/c', { text: { stringValue: '7' } });
    for (const k of ['a', 'b', 'c']) expect(await s.account(k)).toBeNull();
    const down = storeOn((async () => json({}, 500)) as typeof fetch); await expect(down.account('k')).rejects.toThrow('500'); await expect(down.removeAccount('k', 1)).rejects.toThrow('500');
  });
  it('names nobody when it fails', async () => { await expect(storeOn((async () => json({}, 500)) as typeof fetch).get('secret-key')).rejects.not.toThrow('secret-key'); });
  it('leaves out of its lists what it cannot read', async () => {
    const { fake, docs } = google(), s = storeOn(fake); await s.put('a', rec()); docs.set('ligas/b', { table: { integerValue: '2000' } }); docs.set('ligas/c', {});
    expect((await s.top(5)).map(l => l.key)).toEqual(['a']); expect(await s.get('c')).toBeNull();
  });
  it('sweeps however many there are', async () => {
    const { fake, docs } = google(), s = storeOn(fake); for (let i = 0; i < 450; i++) await s.put(`k${i}`, rec({ day: 1 }));
    await s.put('here', rec({ day: 9 })); expect(await s.sweep(5)).toBe(450); expect([...docs.keys()]).toEqual(['ligas/here']);
  });
});

describe('the pass', () => {
  function metadata(answer: () => Response = () => json({ access_token: 'pass', expires_in: 3600, token_type: 'Bearer' })) {
    const clock = { at: 0 }, asked: { url: string; flavor: string | null }[] = [];
    const token = metadataToken((async (url: string, init: RequestInit) => { asked.push({ url, flavor: new Headers(init.headers).get('Metadata-Flavor') }); return answer(); }) as typeof fetch, () => clock.at);
    return { clock, asked, token };
  }
  it('is asked for once for ten requests at once and ten more', async () => {
    const { token, asked } = metadata(), { fake } = google(), s = firestoreStore({ project: 'proj', collection: 'ligas', accounts: 'contas', fetch: fake, token });
    await Promise.all(Array.from({ length: 10 }, () => s.get('k'))); for (let i = 0; i < 10; i++) await s.get('k');
    expect(asked).toEqual([{ url: METADATA, flavor: 'Google' }]);
  });
  it('is asked for again five minutes before it runs out', async () => {
    const { token, asked, clock } = metadata(); await token(); clock.at = 3299_000; await token(); expect(asked).toHaveLength(1); clock.at = 3300_000; await token(); expect(asked).toHaveLength(2);
  });
  it('is asked for again after a failure', async () => {
    let down = true; const { token } = metadata(() => down ? json({}, 503) : json({ access_token: 'pass', expires_in: 3600 }));
    await expect(token()).rejects.toThrow('503'); down = false; expect(await token()).toBe('pass');
  });
});
