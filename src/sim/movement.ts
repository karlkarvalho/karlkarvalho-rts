// Walking. For each destination, one map of distances is worked out once (a "field")
// and shared by everyone going there; units step downhill on it.

import { balance, TICK } from './balance';
import { groundOf } from './ground';
import { footprint, isBlocked } from './map';
import type { GameState, Unit, Vec } from './types';
import { speedOf } from './warcry';

/** The cost of one step, and the extra cost of a blocked tile: a goal behind a wall leads to the wall's nearest side. */
const STRAIGHT = 10, DIAGONAL = 14, WALL = 600;
const FAR = 0x7fffffff;
const BUCKETS = WALL + DIAGONAL + 1; // no step costs more
const buckets: number[][] = Array.from({ length: BUCKETS }, () => []);
/** How far units keep from one another, in tiles. */
const APART = 0.55;
const ROUNDS = 3; // how often a step eases the crowd apart
const KEEP = 96; // fields remembered at once

/** Whatever walks: a unit, at its kind's speed, or something with a speed of its own. */
type Walker = { pos: Vec } & (Pick<Unit, 'kind' | 'owner'> & { speed?: undefined } | { speed: number });
interface Field { cost: Int32Array; rect: { x0: number; y0: number; x1: number; y1: number } | null }
interface Paths { fields: Map<number, Field> }
// Kept outside the state: it is worked out from it, and never saved or sent.
const caches = new WeakMap<GameState, Paths>();
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** Forgets every worked-out way; call it whenever a tile opens or closes. */
export function invalidatePaths(s: GameState): void { caches.delete(s); }

/** Distance from a point to a rectangle, 0 inside. */
export function rectGap(p: Vec, r: { x0: number; y0: number; x1: number; y1: number }): number {
  return Math.hypot(Math.max(r.x0 - p.x, 0, p.x - r.x1), Math.max(r.y0 - p.y, 0, p.y - r.y1));
}

function field(s: GameState, goal: Vec): Field {
  let cache = caches.get(s);
  if (!cache) caches.set(s, cache = { fields: new Map() });
  const n = s.size, gx = clamp(Math.floor(goal.x), n), gy = clamp(Math.floor(goal.y), n), key = gy * n + gx;
  const known = cache.fields.get(key);
  if (known) { cache.fields.delete(key); cache.fields.set(key, known); return known; } // most recent last

  let seeds: Vec[] = [{ x: gx, y: gy }], rect: Field['rect'] = null;
  if (s.blocked[key]) for (const b of s.buildings.values()) {
    const size = balance.buildings[b.kind].size;
    if (gx >= b.at.x && gy >= b.at.y && gx < b.at.x + size && gy < b.at.y + size) {
      seeds = footprint(b); rect = { x0: b.at.x, y0: b.at.y, x1: b.at.x + size, y1: b.at.y + size };
      break;
    }
  }
  // Whole-number costs, so tiles wait in one bucket per distance instead of a sorted heap.
  const cost = new Int32Array(n * n).fill(FAR), blocked = s.blocked;
  for (const c of seeds) { cost[c.y * n + c.x] = 0; buckets[0].push(c.y * n + c.x); }
  for (let d = 0, waiting = seeds.length; waiting; d++) {
    const now = buckets[d % BUCKETS];
    for (let i = 0; i < now.length; i++) {
      const at = now[i];
      waiting--;
      if (cost[at] !== d) continue;
      const x = at % n, y = (at - x) / n;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
        const to = ny * n + nx;
        if (dx && dy && (blocked[y * n + nx] || blocked[ny * n + x])) continue; // no cutting corners
        const c = d + (dx && dy ? DIAGONAL : STRAIGHT) + (blocked[to] ? WALL : 0);
        if (c < cost[to]) { cost[to] = c; buckets[c % BUCKETS].push(to); waiting++; }
      }
    }
    now.length = 0;
  }
  const f = { cost, rect };
  cache.fields.set(key, f);
  if (cache.fields.size > KEEP) cache.fields.delete(cache.fields.keys().next().value!);
  return f;
}

/** The next tile downhill, or -1 at the bottom. */
function downhill(s: GameState, f: Field, at: number): number {
  const n = s.size, x = at % n, y = (at - x) / n;
  let best = -1, cost = f.cost[at];
  for (const [dx, dy] of DIRS) {
    if (isBlocked(s, x + dx, y + dy)) continue;
    if (dx && dy && (isBlocked(s, x + dx, y) || isBlocked(s, x, y + dy))) continue;
    const to = (y + dy) * n + x + dx;
    if (f.cost[to] < cost) { cost = f.cost[to]; best = to; }
  }
  return best;
}

/** True when a unit can walk straight from a to b. */
export function clear(s: GameState, a: Vec, b: Vec): boolean {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), steps = Math.ceil(len / 0.3);
  if (!steps) return true;
  const sx = -dy / len * 0.2, sy = dx / len * 0.2; // a little room on both sides
  for (let i = 1; i <= steps; i++) {
    const x = a.x + dx * i / steps, y = a.y + dy * i / steps;
    if (isBlocked(s, Math.floor(x + sx), Math.floor(y + sy)) || isBlocked(s, Math.floor(x - sx), Math.floor(y - sy))) return false;
  }
  return true;
}

/** True when a goal is near and there is a straight way to it, so that none has to be worked out. */
export function inSight(s: GameState, from: Vec, goal: Vec): boolean {
  return Math.hypot(goal.x - from.x, goal.y - from.y) < 12 && !isBlocked(s, Math.floor(goal.x), Math.floor(goal.y)) && clear(s, from, goal);
}

/** How far there is still to walk to a goal, in tiles: straight when it is in sight, else by the way round. */
export function wayLeft(s: GameState, from: Vec, goal: Vec): number {
  if (inSight(s, from, goal)) return Math.hypot(goal.x - from.x, goal.y - from.y);
  const { cost } = field(s, goal), n = s.size, x0 = Math.floor(from.x), y0 = Math.floor(from.y);
  // Measured to the middles of the tiles around, so that every small step counts and not only each new tile.
  let least = Infinity;
  for (let y = y0 - 1; y <= y0 + 1; y++) for (let x = x0 - 1; x <= x0 + 1; x++) {
    if ((x !== x0 || y !== y0) && (isBlocked(s, x, y) || isBlocked(s, x0, y) || isBlocked(s, x, y0))) continue;
    least = Math.min(least, cost[y * n + x] / STRAIGHT + Math.hypot(x + 0.5 - from.x, y + 0.5 - from.y));
  }
  return least;
}

/**
 * Takes one step towards a goal. True once within `reach` of it (of its walls, for a
 * building), or when there is no getting any nearer.
 */
export function moveToward(s: GameState, u: Walker, goal: Vec, reach: number): boolean {
  const n = s.size, away = Math.hypot(goal.x - u.pos.x, goal.y - u.pos.y);
  // In plain sight there is no way to work out: most of a chase costs nothing.
  if (inSight(s, u.pos, goal)) return away <= reach || walk(s, u, goal);
  const f = field(s, goal), gap = f.rect ? rectGap(u.pos, f.rect) : away;
  if (gap <= reach) return true;
  let at = Math.floor(u.pos.y) * n + Math.floor(u.pos.x), aim: Vec | null = null;
  for (let i = 0; i < 6; i++) { // look a few tiles ahead and cut straight to the furthest clear one
    const next = downhill(s, f, at);
    if (next < 0) break;
    const p = { x: next % n + 0.5, y: Math.floor(next / n) + 0.5 };
    if (aim && !clear(s, u.pos, p)) break;
    aim = p; at = next;
  }
  if (!aim) { // on the last tile before a wall or a rock: go up to it, unless something else is in between
    if (gap > 2.2) return true;
    aim = f.rect ? { x: Math.min(f.rect.x1, Math.max(f.rect.x0, u.pos.x)), y: Math.min(f.rect.y1, Math.max(f.rect.y0, u.pos.y)) } : goal;
  }
  return walk(s, u, aim);
}

/** One step straight at a point; true when something keeps the unit where it is. */
function walk(s: GameState, u: Walker, aim: Vec): boolean {
  const x0 = u.pos.x, y0 = u.pos.y;
  const dx = aim.x - u.pos.x, dy = aim.y - u.pos.y, d = Math.hypot(dx, dy), step = Math.min((u.speed !== undefined ? u.speed : speedOf(s, u)) * TICK, d);
  if (d > 0) slide(s, u, dx / d * step, dy / d * step);
  return u.pos.x === x0 && u.pos.y === y0;
}

/** Moves a unit, sliding along what is in the way. */
function slide(s: GameState, u: Pick<Unit, 'pos'>, dx: number, dy: number): void {
  const free = (x: number, y: number): boolean => !isBlocked(s, Math.floor(x), Math.floor(y));
  const stuck = !free(u.pos.x, u.pos.y); // never trap a unit that is already inside something
  if (stuck || free(u.pos.x + dx, u.pos.y + dy)) { u.pos.x = inside(u.pos.x + dx, s.size); u.pos.y = inside(u.pos.y + dy, s.size); }
  else if (free(u.pos.x + dx, u.pos.y)) u.pos.x += dx;
  else if (free(u.pos.x, u.pos.y + dy)) u.pos.y += dy;
}

/** The point nearest to a goal that can be walked to. */
export function nearestReachable(s: GameState, from: Vec, goal: Vec): Vec {
  const f = field(s, goal), n = s.size, end = clamp(Math.floor(goal.y), n) * n + clamp(Math.floor(goal.x), n);
  let at = Math.floor(from.y) * n + Math.floor(from.x);
  for (let next = at; next >= 0; next = downhill(s, f, at)) at = next;
  return at === end ? { ...goal } : { x: at % n + 0.5, y: Math.floor(at / n) + 0.5 };
}

/** Eases apart units that stand on one another. Villagers at work may share a spot. */
export function separate(s: GameState): void { for (let i = 0; i < ROUNDS; i++) partOnce(s); }

function partOnce(s: GameState): void {
  const n = s.size, tiles = new Map<number, Unit[]>();
  for (const u of s.units.values()) {
    const k = Math.floor(u.pos.y) * n + Math.floor(u.pos.x), l = tiles.get(k);
    if (l) l.push(u); else tiles.set(k, [u]);
  }
  for (const a of s.units.values()) {
    const ax = Math.floor(a.pos.x), ay = Math.floor(a.pos.y);
    for (let y = ay - 1; y <= ay + 1; y++) for (let x = ax - 1; x <= ax + 1; x++) for (const b of tiles.get(y * n + x) ?? []) {
      if (b.id <= a.id || (a.kind === 'villager' && b.kind === 'villager')) continue;
      let dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y, d = Math.hypot(dx, dy);
      if (d >= APART) continue;
      if (d < 0.01) { const t = (a.id * 7 + b.id * 13) % 63 / 10; dx = Math.cos(t); dy = Math.sin(t); d = 1; } // same spot: part along a fixed angle
      const push = (APART - Math.min(d, APART)) / 2 * 0.8;
      slide(s, a, -dx / d * push, -dy / d * push);
      slide(s, b, dx / d * push, dy / d * push);
    }
  }
}

/** Moves whoever stands on a tile that has just closed, or was shut in by it, to the nearest open ground. */
export function ejectUnits(s: GameState, cells: Vec[]): void {
  const g = groundOf(s), n = s.size, closed = new Set(cells.map(c => c.y * n + c.x));
  for (const u of s.units.values()) {
    const at = Math.floor(u.pos.y) * n + Math.floor(u.pos.x);
    if (g.part[at] === g.main || (s.blocked[at] && !closed.has(at))) continue;
    let far = Infinity, to = -1;
    for (let i = 0; i < n * n; i++) if (g.part[i] === g.main) { const d = Math.hypot(i % n + 0.5 - u.pos.x, Math.floor(i / n) + 0.5 - u.pos.y); if (d < far) { far = d; to = i; } }
    if (to >= 0) u.pos = { x: to % n + 0.5, y: Math.floor(to / n) + 0.5 };
  }
}

const clamp = (v: number, n: number): number => Math.min(n - 1, Math.max(0, v));
const inside = (v: number, n: number): number => Math.min(n - 0.01, Math.max(0.01, v));
