// What travels between the server and one player: at first all they may see, then only
// what has changed since. Numbers are rounded to what the eye can tell.

import type { Building, GameEvent, Order, Player, ResourceNode, Result, Stats, Unit } from '../sim/types';
import type { PlayerView } from '../sim/vision';

type Bag = Record<string, unknown>;
/** What changed in a list: things new or changed, with only the fields that did, and those gone. */
interface Change { s?: Bag[]; d?: number[] }
/** One step's news for one player. */
export interface Delta {
  k: number;
  /** Only in the first one, or after a return. */
  size?: number; theme?: PlayerView['theme']; seen?: string;
  me?: Bag; pc?: number; pp?: number; o?: PlayerView['others']; u?: Change; b?: Change; n?: Change; r?: PlayerView['relic']; f?: PlayerView['fortune'];
  v?: string; e?: GameEvent[]; end?: Result; st?: Stats[];
}

const round = (x: number, by: number): number => Math.round(x * by) / by;
const at = (v: { x: number; y: number }): { x: number; y: number } => ({ x: round(v.x, 100), y: round(v.y, 100) });

/** Keeps what one player has been sent, to send only the rest. */
export interface Packer { pack(v: PlayerView): Delta; /** Forgets it all: the next one is whole. */ reset(): void }

/** Makes the packer of one player. */
export function createPacker(): Packer {
  let first = true, me: Bag = {}, others = '', relic = '', fortune = '', visible = '', cap = -1, pop = -1;
  const units = new Map<number, Bag>(), buildings = new Map<number, Bag>(), nodes = new Map<number, Bag>(), blows = new Map<number, { left: number; count: number }>();

  function pack(v: PlayerView): Delta {
    const d: Delta = { k: v.tick }, team = new Set([v.me.id, ...v.others.filter(o => o.team === v.me.team).map(o => o.id)]);
    const known = new Set([...v.units.map(u => u.id), ...v.buildings.map(b => b.id)]);
    if (first) { d.size = v.size; d.theme = v.theme; d.seen = bits(v.me.explored); }
    const { explored: _, visible: __, seenBuildings: ___, ...mine } = v.me;
    d.me = differ(me, {
      ...mine, res: { food: down(mine.res.food), wood: down(mine.res.wood), gold: down(mine.res.gold) }, ageLeft: mine.ageLeft === null ? null : round(mine.ageLeft, 5),
      researching: mine.researching.map(r => ({ up: r.up, left: Math.ceil(r.left) })), stats: { ...mine.stats, gathered: tens(mine.stats.gathered) },
      score: { economy: Math.round(mine.score.economy), military: Math.round(mine.score.military), ages: mine.score.ages, relic: Math.round(mine.score.relic) },
    });
    if (v.popCap !== cap) d.pc = cap = v.popCap;
    if (v.pop !== pop) d.pp = pop = v.pop;
    const o = JSON.stringify(v.others); if (o !== others) { others = o; d.o = v.others; }
    const r = JSON.stringify({ ...v.relic, claim: v.relic.claim && { by: v.relic.claim.by, left: round(v.relic.claim.left, 10) } }); if (r !== relic) { relic = r; d.r = JSON.parse(r) as PlayerView['relic']; }
    const f = JSON.stringify({ prizes: v.fortune.prizes.map(p => ({ ...p, at: at(p.at), left: Math.ceil(p.left / 10) * 10, claim: p.claim && { by: p.claim.by, left: round(p.claim.left, 10) } })), blessed: Math.ceil(v.fortune.blessed) }); if (f !== fortune) { fortune = f; d.f = JSON.parse(f) as PlayerView['fortune']; }
    const g = bits(v.visible); if (g !== visible) d.v = visible = g;

    d.u = change(units, v.units.map(u => {
      // Only a new blow matters to the picture, so the wait between blows travels as a count of them.
      const b = blows.get(u.id) ?? { left: 0, count: 0 }; if (u.cooldown > b.left + 1e-6) b.count++; b.left = u.cooldown; blows.set(u.id, b);
      return { id: u.id, owner: u.owner, kind: u.kind, pos: at(u.pos), hp: Math.ceil(u.hp), order: team.has(u.owner) ? tidy(u.order) : seen(u.order, known), cooldown: b.count, carry: u.carry && { res: u.carry.res, amount: Math.ceil(u.carry.amount) } };
    }));
    d.b = change(buildings, v.buildings.map(b => ({ id: b.id, owner: b.owner, kind: b.kind, at: b.at, hp: Math.ceil(b.hp), progress: b.progress >= 1 ? 1 : Math.min(0.99, round(b.progress, 100)), queue: b.queue.map(q => ({ kind: q.kind, left: Math.ceil(q.left) })), stale: b.stale })));
    // In the dark a tree or a mine stays as it was last seen, or a shrinking one would tell who is at it.
    const list: Bag[] = [], there = new Map(v.nodes.map(n => [n.id, n])), lit = (n: { at: { x: number; y: number } }): boolean => v.visible[n.at.y * v.size + n.at.x] === 1;
    for (const n of v.nodes) { const old = nodes.get(n.id); list.push(old && !lit(n) ? old : { id: n.id, kind: n.kind, at: n.at, left: Math.ceil(n.left / 5) * 5 }); }
    for (const [id, old] of nodes) if (!there.has(id) && !lit(old as unknown as ResourceNode)) list.push(old);
    if (first) nodes.clear(); // what they knew of the dark is all that is told again
    d.n = change(nodes, list);
    for (const id of blows.keys()) if (!units.has(id)) blows.delete(id);
    if (v.events.length) d.e = v.events.map(e => ({ ...e, at: at(e.at), ...(e.to ? { to: at(e.to) } : {}) }));
    if (v.result) d.end = v.result;
    if (v.stats) d.st = v.stats.map(s => ({ ...s, gathered: { food: Math.round(s.gathered.food), wood: Math.round(s.gathered.wood), gold: Math.round(s.gathered.gold) } }));
    first = false;
    for (const k of ['me', 'u', 'b', 'n'] as const) if (!d[k] || !Object.keys(d[k]).length) delete d[k];
    return d;
  }
  return { pack, reset() { first = true; me = {}; others = relic = fortune = visible = ''; cap = pop = -1; units.clear(); buildings.clear(); } };
}

/** What has been gathered, told ten at a time: it changes at every step, and nobody reads it so closely. */
const tens = (g: Stats['gathered']): Stats['gathered'] => ({ food: Math.floor(g.food / 10) * 10, wood: Math.floor(g.wood / 10) * 10, gold: Math.floor(g.gold / 10) * 10 });
const down = (x: number): number => Math.floor(x * 10 + 1e-6) / 10;
const same = (a: unknown, b: unknown): boolean => a === b || (typeof a === 'object' && typeof b === 'object' && a !== null && b !== null && JSON.stringify(a) === JSON.stringify(b));
/** The fields that changed, put into `old` as well. */
function differ(old: Bag, now: Bag): Bag {
  const out: Bag = {};
  for (const k in now) if (!same(old[k], now[k])) old[k] = out[k] = now[k];
  return out;
}
function change(old: Map<number, Bag>, now: Bag[]): Change {
  const s: Bag[] = [], ids = new Set<number>(), out: Change = {};
  for (const x of now) {
    const id = x.id as number, was = old.get(id); ids.add(id);
    if (!was) { old.set(id, { ...x }); s.push(x); } else if (was !== x) { const c = differ(was, x); if (Object.keys(c).length) s.push({ id, ...c }); }
  }
  const d = [...old.keys()].filter(id => !ids.has(id));
  for (const id of d) old.delete(id);
  if (s.length) out.s = s; if (d.length) out.d = d;
  return out;
}
function tidy(o: Order): Order {
  if (o.t === 'move' || o.t === 'attackMove') return { t: o.t, to: at(o.to) };
  if (o.t === 'attack') return { t: 'attack', target: o.target };
  if (o.t === 'march') return { ...o, slot: at(o.slot) };
  if (o.t === 'flee') return { t: 'flee', from: at(o.from), safeSince: null };
  return o;
}
/** What an enemy's work looks like from outside: whom they strike or what they work on, never where they are bound. */
function seen(o: Order, known: ReadonlySet<number>): Order {
  if (o.t === 'attack' && known.has(o.target)) return { t: 'attack', target: o.target };
  if ((o.t === 'build' || o.t === 'repair') && known.has(o.building)) return o;
  return o.t === 'gather' ? { t: 'gather', node: o.node } : { t: 'idle' };
}

/** Puts one step's news on top of what was known; the old view is left as it was. */
export function unpack(prev: PlayerView | null, d: Delta): PlayerView {
  const size = d.size ?? prev!.size, visible = d.v ? grid(d.v, size * size) : prev!.visible;
  let explored = d.seen ? grid(d.seen, size * size) : prev!.me.explored;
  if (d.v) { explored = explored.slice(); for (let i = 0; i < visible.length; i++) if (visible[i]) explored[i] = 1; }
  const units = apply<Unit>(prev?.units ?? [], d.size ? { ...d.u, d: undefined } : d.u, !!d.size, u => ({ ...u, guard: u.pos }));
  const buildings = apply<Building & { stale: boolean }>(prev?.buildings ?? [], d.b, !!d.size, b => ({ ...b, cooldown: 0 })), others = d.o ?? prev!.others;
  const foe = new Set(others.filter(o => o.team !== ((d.me?.team ?? prev?.me.team) as number)).map(o => o.id));
  const me = { ...prev?.me, ...d.me, explored, visible, seenBuildings: new Map(buildings.filter(b => foe.has(b.owner)).map(b => [b.id, b])) } as PlayerView['me'];
  return {
    tick: d.k, size, theme: d.theme ?? prev!.theme, me, popCap: d.pc ?? prev!.popCap, pop: d.pp ?? prev!.pop, others,
    units, buildings, nodes: apply<ResourceNode>(prev?.nodes ?? [], d.n, !!d.size, n => n), relic: d.r ?? prev!.relic, fortune: d.f ?? prev!.fortune, visible, events: d.e ?? [], result: d.end ?? null, stats: d.st ?? null,
  };
}
function apply<T extends { id: number }>(old: T[], c: Change | undefined, whole: boolean, done: (x: T) => T): T[] {
  if (whole) return ((c?.s ?? []) as unknown as T[]).map(done);
  if (!c) return old;
  const news = new Map((c.s ?? []).map(x => [x.id as number, x])), gone = new Set(c.d), out: T[] = [];
  for (const x of old) if (!gone.has(x.id)) { const n = news.get(x.id); out.push(n ? done({ ...x, ...n } as T) : x); news.delete(x.id); }
  for (const n of news.values()) out.push(done(n as unknown as T));
  return out;
}

/** A grid of zeros and ones as text, eight tiles to a byte. */
function bits(g: Uint8Array): string {
  let text = '';
  for (let i = 0; i < g.length; i += 8) { let b = 0; for (let k = 0; k < 8; k++) if (g[i + k]) b |= 1 << k; text += String.fromCharCode(b); }
  return btoa(text);
}
function grid(text: string, n: number): Uint8Array {
  const raw = atob(text), g = new Uint8Array(n);
  for (let i = 0; i < n; i++) g[i] = raw.charCodeAt(i >> 3) >> (i & 7) & 1;
  return g;
}
