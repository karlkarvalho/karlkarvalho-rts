// The life of a march: soldiers who go together. A guide walks to where they are
// bound, and each soldier walks to a place of its own beside or behind it.

import { balance, TICK } from './balance';
import { slotsFor, spotOf } from './formation';
import { isBlocked } from './map';
import { clear, inSight, moveToward } from './movement';
import type { EntityId, GameState, March, MarchEnd, Unit, Vec } from './types';

const ARRIVE = 0.35;
const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Sets soldiers marching together; with fewer than `formation.min` it returns null and touches nothing. */
export function startMarch(s: GameState, units: Unit[], goal: Vec, end: MarchEnd, opts: { muster?: boolean; target?: EntityId } = {}): March | null {
  const slots = slotsFor(units), us = units.filter(u => slots.has(u.id)).sort((a, b) => a.id - b.id);
  if (us.length < balance.formation.min) return null;
  const mid = { x: us.reduce((n, u) => n + u.pos.x, 0) / us.length, y: us.reduce((n, u) => n + u.pos.y, 0) / us.length };
  let first = us[0];
  for (const u of us) if (dist(u.pos, mid) < dist(first.pos, mid)) first = u;
  const far = dist(first.pos, goal);
  const m: March = {
    id: s.nextId++, owner: first.owner, guide: { ...first.pos }, heading: far ? { x: (goal.x - first.pos.x) / far, y: (goal.y - first.pos.y) / far } : { x: 1, y: 0 },
    goal: { ...goal }, end, ...(opts.target === undefined ? {} : { target: opts.target }), phase: opts.muster ? 'muster' : 'march', arrived: false, clock: 0,
  };
  s.marches.set(m.id, m);
  for (const u of us) u.order = { t: 'march', march: m.id, slot: slots.get(u.id)!, end };
  return m;
}

/** One step of every march: its guide, its phases and its end. Comes before stepCombat, where the soldiers walk. */
export function stepMarches(s: GameState): void {
  if (!s.marches.size) return;
  const members = new Map<number, Unit[]>();
  for (const u of s.units.values()) if (u.order.t === 'march') {
    const l = members.get(u.order.march);
    if (l) l.push(u); else members.set(u.order.march, [u]);
  }
  for (const m of [...s.marches.values()]) {
    const us = members.get(m.id);
    if (!us) { s.marches.delete(m.id); continue; }
    if (m.phase === 'muster') muster(s, m, us);
    if (m.phase === 'march') advance(s, m, us);
  }
}

/** Waits for most of them, but not for long. */
function muster(s: GameState, m: March, us: Unit[]): void {
  m.clock += TICK;
  if (ready(s, m, us) >= balance.formation.musterReady - 1e-9) { m.phase = 'march'; m.clock = 0; }
  // The clock is left as it stands: those still missing have had their wait, and get no second one.
  else if (waited(m)) m.phase = 'march';
}

/** Takes the guide one step on, unless too many have fallen behind; they too are waited for only so long. */
function advance(s: GameState, m: March, us: Unit[]): void {
  if (m.arrived) {
    m.clock += TICK;
    if (m.end === 'stand' && waited(m)) dismiss(s, m, us);
    return;
  }
  if (ready(s, m, us) >= balance.formation.keepReady - 1e-9) m.clock = 0;
  else if (!waited(m)) { m.clock += TICK; return; }
  const from = { ...m.guide }, speed = Math.min(...us.map(u => balance.units[u.kind].speed)) * balance.formation.pace;
  if (moveToward(s, { pos: m.guide, speed }, m.goal, ARRIVE)) { m.arrived = true; m.clock = 0; return; }
  turn(m, { x: m.guide.x - from.x, y: m.guide.y - from.y });
}

/**
 * Ends a march for those still in it. In a crowd some never get to their place, so whoever is near it, or
 * stands in the crowd round the guide, stops there; the rest are only late, and go the rest of the way alone.
 */
function dismiss(s: GameState, m: March, us: Unit[]): void {
  const { keepWithin, rowGap } = balance.formation, late = new Set(us), crowd: Vec[] = [];
  const others = [...s.units.values()].filter(u => u.owner === m.owner && u.kind !== 'villager' && (late.has(u) || u.order.t === 'idle'));
  // The crowd spreads from the guide to whoever is as near as the next line to somebody already in it.
  let left = others.filter(u => { const near = dist(u.pos, m.guide) <= keepWithin; if (near) crowd.push(u.pos); return !near; });
  for (let i = 0; i < crowd.length; i++) left = left.filter(u => { const near = dist(u.pos, crowd[i]) <= rowGap; if (near) crowd.push(u.pos); return !near; });
  const apart = new Set(left);
  for (const u of us) if (u.order.t === 'march') {
    const at = placeOf(s, m, u.order.slot); // open ground, or the guide
    u.order = apart.has(u) && dist(u.pos, at) > keepWithin ? { t: 'move', to: { ...at } } : { t: 'idle' };
    u.guard = { ...u.pos };
  }
}

const waited = (m: March): boolean => m.clock >= balance.formation.musterSeconds - 1e-9;

/** Wheels towards where the guide has just gone. */
function turn(m: March, gone: Vec): void {
  const far = Math.hypot(gone.x, gone.y), h = m.heading, by = balance.formation.turn;
  if (!far) return;
  let to = { x: gone.x / far, y: gone.y / far };
  // Turning back goes by the side: straight through the middle there is no way round.
  if (h.x * to.x + h.y * to.y < 0) to = h.x * to.y - h.y * to.x < 0 ? { x: h.y, y: -h.x } : { x: -h.y, y: h.x };
  const x = h.x + (to.x - h.x) * by, y = h.y + (to.y - h.y) * by, d = Math.hypot(x, y);
  m.heading = { x: x / d, y: y / d };
}

/** The share of them that are about where they should be. */
function ready(s: GameState, m: March, us: Unit[]): number {
  let n = 0;
  for (const u of us) if (u.order.t === 'march' && dist(u.pos, placeOf(s, m, u.order.slot)) <= balance.formation.keepWithin) n++;
  return n / us.length;
}

/** Where a place is right now. One on closed ground, or that the guide has no straight way to, is the guide itself: through a gap they go in file. */
export function placeOf(s: GameState, m: March, slot: Vec): Vec {
  const at = spotOf(m.guide, m.heading, slot);
  return isBlocked(s, Math.floor(at.x), Math.floor(at.y)) || !clear(s, m.guide, at) ? m.guide : at;
}

/** Takes a soldier one step towards its place. Once its march is over for it, the point it is to guard; null until then. */
export function keepPlace(s: GameState, u: Unit, m: March, slot: Vec): Vec | null {
  const at = placeOf(s, m, slot), over = m.end === 'stand' && m.arrived;
  // Those left without a place cannot all stand on the guide: near it will do.
  if (over && at === m.guide && dist(u.pos, at) <= balance.formation.keepWithin && clear(s, at, u.pos)) return u.pos;
  // On the way they go right up to it, and so at the guide's pace: stopping short would be stop and go all along.
  // Who cannot see their place makes for the guide: one way worked out for all, not one for each.
  const there = moveToward(s, u, inSight(s, u.pos, at) ? at : m.guide, over ? ARRIVE : 0);
  if (!over || !there) return null;
  return dist(u.pos, at) <= ARRIVE ? at : u.pos; // or shut in, and as near as it gets
}
