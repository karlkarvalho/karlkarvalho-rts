// The life of a march: soldiers who go together. A guide walks to where they are
// bound, and each soldier walks to a place of its own beside or behind it.

import { balance, TICK } from './balance';
import { gapTo } from './economy';
import { slotsFor, spotOf } from './formation';
import { isBlocked } from './map';
import { clear, inSight, moveToward } from './movement';
import type { Building, EntityId, GameState, March, MarchEnd, Unit, Vec } from './types';
import { crying } from './warcry';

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

/** The enemies in sight of those with the guide of a march, on the way to its goal. */
export interface Seen { units: Unit[]; buildings: Building[] }

/**
 * One step of every march: its guide, its phases and its end. Comes before stepCombat, where the soldiers walk
 * and fight, and tells it what each march that attacks has in sight, by its number; none, no entry.
 */
export function stepMarches(s: GameState): Map<number, Seen> {
  const sights = new Map<number, Seen>();
  if (!s.marches.size) return sights;
  const members = new Map<number, Unit[]>();
  for (const u of s.units.values()) if (u.order.t === 'march') {
    const l = members.get(u.order.march);
    if (l) l.push(u); else members.set(u.order.march, [u]);
  }
  for (const m of [...s.marches.values()]) {
    const us = members.get(m.id);
    if (!us) { s.marches.delete(m.id); continue; }
    if (m.end !== 'stand') {
      if (m.end === 'target' && !s.buildings.has(m.target!)) toPlace(m, us);
      // There, or as near as the guide gets: from here each goes on alone.
      if (m.arrived || dist(m.guide, m.goal) <= balance.formation.marchFrom) { breakUp(m, us); s.marches.delete(m.id); continue; }
      const seen = sightOf(s, m, us);
      if (seen) { sights.set(m.id, seen); m.phase = 'fight'; m.clock = 0; }
      else if (m.phase === 'fight') calm(m);
    }
    if (m.phase === 'muster') muster(s, m, us);
    if (m.phase === 'march') advance(s, m, us);
  }
  return sights;
}

/** True for a soldier near enough to the guide to fight as one with the rest: one far off never turns an army round. */
export const withGuide = (m: March, u: Unit): boolean => dist(u.pos, m.guide) <= balance.formation.shareWithin;

/** What those with the guide can see to attack on the way, or null: whatever `look` could find for one of them, but not what stands at the goal. */
function sightOf(s: GameState, m: March, all: Unit[]): Seen | null {
  const us = all.filter(u => withGuide(m, u));
  if (!us.length) return null;
  const team = s.players[m.owner].team, seen: Seen = { units: [], buildings: [] };
  // Most of the map is far from all of them: a box round them rules it out at a glance.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { pos, kind } of us) {
    const r = balance.units[kind].vision;
    x0 = Math.min(x0, pos.x - r); y0 = Math.min(y0, pos.y - r); x1 = Math.max(x1, pos.x + r); y1 = Math.max(y1, pos.y + r);
  }
  for (const e of s.units.values()) {
    if (e.hp <= 0 || s.players[e.owner].team === team || e.pos.x < x0 || e.pos.x > x1 || e.pos.y < y0 || e.pos.y > y1) continue;
    if (us.some(u => dist(u.pos, e.pos) <= balance.units[u.kind].vision)) seen.units.push(e);
  }
  for (const b of s.buildings.values()) {
    const size = balance.buildings[b.kind].size;
    if (b.hp <= 0 || s.players[b.owner].team === team || b.at.x + size < x0 || b.at.x > x1 || b.at.y + size < y0 || b.at.y > y1) continue;
    // The one they are bound for is no hindrance: the cavalry sees it early, and the guide would stop just short of it.
    if (gapTo(m.goal, b) === 0) continue;
    if (us.some(u => gapTo(u.pos, b) <= balance.units[u.kind].vision)) seen.buildings.push(b);
  }
  return seen.units.length || seen.buildings.length ? seen : null;
}

/** With nobody in sight for a while, they fall in again; the guide is where the fight stopped it. */
function calm(m: March): void {
  m.clock += TICK;
  if (m.clock >= balance.formation.calmSeconds - 1e-9) { m.phase = 'march'; m.clock = 0; }
}

/** The building they were after is gone: they go to where it stood, and attack what is there. */
function toPlace(m: March, us: Unit[]): void {
  m.end = 'base'; delete m.target;
  for (const u of us) if (u.order.t === 'march') u.order.end = 'base';
}

/** Each on their own from here, with the order they would have had without a march. */
function breakUp(m: March, us: Unit[]): void {
  for (const u of us) u.order = m.end === 'target' ? { t: 'attack', target: m.target! } : { t: 'attackMove', to: { ...m.goal } };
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
    if (waited(m)) dismiss(s, m, us); // only to stand: any other march breaks up before this
    return;
  }
  if (ready(s, m, us) >= balance.formation.keepReady - 1e-9) m.clock = 0;
  else if (!waited(m)) { m.clock += TICK; return; }
  const cry = crying(s.players[m.owner]) ? 1 + balance.warCry.speed : 1;
  const from = { ...m.guide }, speed = Math.min(...us.map(u => balance.units[u.kind].speed)) * balance.formation.pace * cry;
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
