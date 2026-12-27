// Builds the start of a match: a square map that looks the same from every base.

import { balance } from './balance';
import { makeRng } from './rng';
import { noStats } from './types';
import type { Building, BuildingKind, Civ, GameState, NodeKind, Player, PlayerId, Unit, UnitKind, Vec } from './types';

/** Side of the map in tiles, by number of players. */
const SIZE = { small: 64, large: 104 } as const;
/** How far a base sits from its corner, as a share of the map. */
const BASE_AT = 0.2;
/** The same for three, whose bases stand on a circle, as far apart as four's are. */
const THIRD_AT = 0.255;
/** How far from the shore the gold between two neighbours is, as a share of the map. */
const SIDE_AT = 0.13;

/** True when nothing can walk on the tile (outside the map included). */
export function isBlocked(s: Pick<GameState, 'size' | 'blocked'>, x: number, y: number): boolean {
  return x < 0 || y < 0 || x >= s.size || y >= s.size || s.blocked[y * s.size + x] === 1;
}

/** The tiles a building covers. */
export function footprint(b: Pick<Building, 'kind' | 'at'>): Vec[] {
  const n = balance.buildings[b.kind].size, out: Vec[] = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out.push({ x: b.at.x + x, y: b.at.y + y });
  return out;
}

/** The middle of a building. */
export function middle(b: Pick<Building, 'kind' | 'at'>): Vec {
  const h = balance.buildings[b.kind].size / 2;
  return { x: b.at.x + h, y: b.at.y + h };
}

/** Marks a building's tiles walkable or not. Farms are fields: people walk on them. */
export function setBlocked(s: GameState, b: Pick<Building, 'kind' | 'at'>, on: boolean): void {
  if (b.kind === 'farm') return;
  for (const c of footprint(b)) s.blocked[c.y * s.size + c.x] = on ? 1 : 0;
}

/** A unit's full health, its owner's upgrades counted. Villagers do not get the soldiers' upgrade. */
export function maxHealth(p: Pick<Player, 'upgrades'>, kind: UnitKind): number {
  return balance.units[kind].hp * (p.upgrades.includes('health') && kind !== 'villager' ? 1 + balance.upgrades.health.bonus : 1);
}

/** Adds a unit to the match. */
export function addUnit(s: GameState, owner: PlayerId, kind: UnitKind, pos: Vec): Unit {
  const u: Unit = {
    id: s.nextId++, owner, kind, pos: { ...pos }, hp: maxHealth(s.players[owner], kind),
    order: { t: 'idle' }, cooldown: 0, carry: null, guard: { ...pos },
  };
  s.units.set(u.id, u);
  return u;
}

/** Adds a building; `progress` 1 is a finished one. */
export function addBuilding(s: GameState, owner: PlayerId, kind: BuildingKind, at: Vec, progress = 1): Building {
  const b: Building = {
    id: s.nextId++, owner, kind, at: { ...at }, hp: Math.max(1, balance.buildings[kind].hp * progress), progress, queue: [], cooldown: 0,
  };
  s.buildings.set(b.id, b);
  setBlocked(s, b, true);
  return b;
}

/** Starts a match. */
export function newGame(opts: { seed: number; players: { team: number; bot: boolean; civ?: Civ | null }[] }): GameState {
  const n = opts.players.length, size = n <= 2 ? SIZE.small : SIZE.large;
  const rng = makeRng(opts.seed);
  const s: GameState = {
    tick: 0, size, seed: opts.seed, theme: (['meadow', 'autumn', 'snow'] as const)[Math.floor(rng() * 3)],
    blocked: new Uint8Array(size * size), players: [], units: new Map(), buildings: new Map(), nodes: new Map(), marches: new Map(),
    relic: { at: { x: size / 2, y: size / 2 }, owner: null, claim: null }, fortune: { prizes: [], blessed: 0 }, nextId: 1, rng, events: [], result: null,
  };
  s.players = opts.players.map((p, id): Player => ({
    id, team: p.team, bot: p.bot, civ: p.civ ?? null, res: { ...balance.start.resources }, age: 0, ageLeft: null, upgrades: [], researching: [],
    priority: 'balanced', alive: true, cry: { left: 0, ready: 0 }, base: { x: 0, y: 0 }, score: { economy: 0, military: 0, ages: 0, relic: 0 }, stats: noStats(),
    explored: new Uint8Array(size * size), visible: new Uint8Array(size * size), seenBuildings: new Map(),
  }));

  // Everything is placed once and repeated by turning the map: half turns for two
  // players, thirds of a turn for three, quarter turns for four.
  const turns = Math.max(2, n);
  const turn = (v: Vec, k: number, span: number): Vec => { // span: size for points, size - 1 for tiles
    if (turns === 2) return k ? { x: span - v.x, y: span - v.y } : v;
    if (turns === 3) {
      const a = k * Math.PI * 2 / 3, h = span / 2, dx = v.x - h, dy = v.y - h, r = { x: h + dx * Math.cos(a) - dy * Math.sin(a), y: h + dx * Math.sin(a) + dy * Math.cos(a) };
      return span === size || !k ? k ? r : v : { x: Math.round(r.x), y: Math.round(r.y) }; // thirds do not fall on whole tiles
    }
    let r = v;
    for (let i = 0; i < k; i++) r = { x: span - r.y, y: r.x };
    return r;
  };

  const c = Math.round(size * (turns === 3 ? THIRD_AT : BASE_AT)), base = { x: c, y: c }, mid = size / 2;
  const reserved = new Uint8Array(size * size);
  const reserve = (at: Vec, r: number): void => {
    for (let k = 0; k < turns; k++) {
      const p = turn(at, k, size);
      for (let y = Math.floor(p.y - r); y <= p.y + r; y++) for (let x = Math.floor(p.x - r); x <= p.x + r; x++)
        if (x >= 0 && y >= 0 && x < size && y < size && Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) <= r) reserved[y * size + x] = 1;
    }
  };
  const lane = (a: Vec, b: Vec, r: number): void => {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2);
    for (let i = 0; i <= steps; i++) reserve({ x: a.x + (b.x - a.x) * i / steps, y: a.y + (b.y - a.y) * i / steps }, r);
  };
  const place = (kind: NodeKind, at: Vec, left: number, force = false): boolean => {
    let spots = Array.from({ length: turns }, (_, k) => turn(at, k, size - 1));
    // A corner turned by a third falls outside the map: a wood there simply has no twin.
    if (kind === 'tree') spots = spots.filter(p => p.x >= 0 && p.y >= 0 && p.x < size && p.y < size);
    const free = spots.every(p => !isBlocked(s, p.x, p.y) && (force || !reserved[p.y * size + p.x]));
    if (!free) return false;
    for (const p of spots) {
      const id = s.nextId++;
      s.nodes.set(id, { id, kind, at: p, left });
      s.blocked[p.y * size + p.x] = 1;
    }
    return true;
  };

  reserve(base, 6);
  reserve({ x: mid, y: mid }, 6);
  lane(base, { x: mid, y: mid }, 2);
  // The turned copies of a building's top-left tile: turn its middle, then step back.
  for (const p of s.players) {
    const t = turn(base, p.id, size), m = { x: Math.round(t.x), y: Math.round(t.y) };
    p.base = { ...m };
    addBuilding(s, p.id, 'townCenter', { x: m.x - 2, y: m.y - 2 });
    for (let i = 0; i < balance.start.villagers; i++) {
      const v = turns === 3 ? { x: m.x - 1.5 + i, y: m.y + 2.7 } : turn({ x: c - 1.5 + i, y: c + 2.7 }, p.id, size); // a third of a turn would put some inside
      addUnit(s, p.id, 'villager', v);
    }
  }

  // Beside the base: bushes on one flank, a mine on the other, a wood behind them.
  const flip = rng() < 0.5; // which flank is which, the same for everyone
  const flank = (along: number, out: number): Vec => {
    const v = { x: c + along, y: c + out };
    return flip ? { x: v.y, y: v.x } : v;
  };
  const bush = flank(1, -7.5), mine = flank(-7, 6);
  // Two by three; a third of a turn may put two on one tile, and then one more is found beside them.
  for (let i = 0, left = balance.nodes.bushesPerBase; left && i < 18; i++) {
    const extra = i - 6, long = i < 6 ? Math.floor(flip ? i / 2 : i % 3) : -1 - Math.floor(extra / 2), short = i < 6 ? Math.floor(flip ? i % 2 : i / 3) : extra % 2;
    if (place('bush', { x: Math.floor(bush.x) + (flip ? short : long), y: Math.floor(bush.y) + (flip ? long : short) }, balance.nodes.bush, true)) left--;
  }
  place('mine', { x: Math.floor(mine.x), y: Math.floor(mine.y) }, balance.nodes.baseMine, true);
  reserve(bush, 3.5); reserve(mine, 2.5);
  lane(base, bush, 1.5); lane(base, mine, 1.5);

  const grove = (at: Vec, r: number, most: number): void => {
    let left = most;
    for (let d = 0; d <= r && left > 0; d += 1)
      for (let y = Math.floor(at.y - d); y <= at.y + d && left > 0; y++) for (let x = Math.floor(at.x - d); x <= at.x + d && left > 0; x++) {
        const q = Math.hypot(x - at.x, y - at.y);
        if (q <= d && q > d - 1 && (d < r - 1 || rng() < 0.6) && place('tree', { x, y }, balance.nodes.tree)) left--;
      }
  };
  grove(flank(9.5, 2), 4, 30);
  grove(flank(-9, -4), 3, 14);

  // The rich mines stand off the straight road between the bases.
  const off = turns === 2 ? 11 : 13, a = turns === 2 ? -Math.PI / 4 : turns === 3 ? -Math.PI * 5 / 12 : Math.PI / 2;
  const rich = { x: Math.floor(mid + Math.cos(a) * off), y: Math.floor(mid + Math.sin(a) * off) };
  place('mine', rich, balance.nodes.centerMine, true);
  reserve(rich, 3);
  lane({ x: mid, y: mid }, rich, 1.5);
  // With more than two there is also gold on the way from each base to the next, out near the shore.
  if (turns > 2) {
    const out = mid - size * SIDE_AT, side = { x: Math.floor(mid + Math.cos(a) * out), y: Math.floor(mid + Math.sin(a) * out) };
    place('mine', side, balance.nodes.sideMine, true);
    reserve(side, 3); lane(rich, side, 1.5);
  }

  const groves = Math.round(size * size / 420);
  for (let i = 0; i < groves; i++) grove({ x: rng() * size, y: rng() * size }, 2 + rng() * 2.5, 22);
  return s;
}
