// Buildings: where they may go, putting them up, repairing them, and the people they house.

import { balance, TICK } from './balance';
import { canAfford, dropOffs, gapTo, pay, refund } from './economy';
import { groundOf, partAt, partsRound, wouldShut } from './ground';
import { addBuilding, footprint, isBlocked, middle, setBlocked } from './map';
import { ejectUnits, invalidatePaths, moveToward } from './movement';
import type { Building, BuildingKind, Cost, GameState, PlayerId, Reason, Unit, Vec } from './types';
import { RESOURCES } from './types';

const WORK_REACH = 0.9;
const RELIC_ROOM = 1; // tiles round the relic that stay open

/** Why a building cannot go somewhere, or null when it can. Says nothing of its price. */
export function canPlace(s: GameState, p: PlayerId, kind: BuildingKind, at: Vec): Reason | null {
  const stats = balance.buildings[kind];
  if (!stats || stats.max === 0 || !Number.isInteger(at?.x) || !Number.isInteger(at?.y)) return 'invalid';
  if (s.players[p].age < stats.age) return 'age';
  if (stats.max && count(s, p, kind) >= stats.max) return 'limit';
  const { x, y } = s.relic.at;
  if (x > at.x - RELIC_ROOM && y > at.y - RELIC_ROOM && x < at.x + stats.size + RELIC_ROOM && y < at.y + stats.size + RELIC_ROOM) return 'blocked';
  const cells = footprint({ kind, at });
  for (const c of cells) if (isBlocked(s, c.x, c.y) || !s.players[p].explored[c.y * s.size + c.x]) return 'blocked';
  for (const b of s.buildings.values()) if (b.kind === 'farm') { // fields are walkable, so their tiles are not marked
    const n = balance.buildings.farm.size;
    if (at.x < b.at.x + n && at.x + stats.size > b.at.x && at.y < b.at.y + n && at.y + stats.size > b.at.y) return 'blocked';
  }
  return wouldShut(s, { kind, at }) ? 'blocked' : null;
}

/** How many buildings of a kind a player has, unfinished ones included unless `done`. */
export function count(s: GameState, p: PlayerId, kind: BuildingKind, done = false): number {
  let n = 0;
  for (const b of s.buildings.values()) if (b.owner === p && b.kind === kind && (!done || b.progress >= 1)) n++;
  return n;
}

/** Pays for a building and marks out its site. Check canPlace and the price first. */
export function placeBuilding(s: GameState, p: PlayerId, kind: BuildingKind, at: Vec): Building {
  pay(s.players[p], balance.buildings[kind].cost);
  const b = addBuilding(s, p, kind, at, 0);
  if (kind !== 'farm') { invalidatePaths(s); ejectUnits(s, footprint(b)); }
  return b;
}

/** Takes a building off the map. */
export function removeBuilding(s: GameState, b: Building): void {
  s.buildings.delete(b.id);
  setBlocked(s, b, false);
  invalidatePaths(s);
}

/** Calls off an unfinished building, with part of its price back. */
export function cancelBuilding(s: GameState, b: Building): void {
  refund(s.players[b.owner], balance.buildings[b.kind].cost, balance.build.cancelRefund);
  removeBuilding(s, b);
}

/** The free place for a farm nearest to a drop-off, or null. */
export function findFarmSpot(s: GameState, p: PlayerId): Vec | null {
  const n = balance.buildings.farm.size, r = balance.build.farmRadius;
  let best: Vec | null = null, near = r;
  for (const h of dropOffs(s, p)) {
    const m = middle(h), span = Math.ceil(r + 4);
    for (let y = Math.floor(m.y) - span; y <= m.y + span; y++) for (let x = Math.floor(m.x) - span; x <= m.x + span; x++) {
      const gap = gapTo({ x: x + n / 2, y: y + n / 2 }, h);
      if (gap < near && canPlace(s, p, 'farm', { x, y }) === null) { near = gap; best = { x, y }; }
    }
  }
  return best;
}

/** How many a player's finished buildings can house. */
export function popCap(s: GameState, p: PlayerId): number {
  let n = 0;
  for (const b of s.buildings.values()) if (b.owner === p && b.progress >= 1) n += balance.buildings[b.kind].pop ?? 0;
  return Math.min(balance.popMax, n);
}

/** Room taken by a player's units, those in training included. */
export function popUsed(s: GameState, p: PlayerId): number {
  let n = 0;
  for (const u of s.units.values()) if (u.owner === p) n += balance.units[u.kind].pop;
  for (const b of s.buildings.values()) if (b.owner === p) for (const q of b.queue) n += balance.units[q.kind].pop;
  return n;
}

/** A player's villagers, those in training included. */
export function villagersOf(s: GameState, p: PlayerId): number {
  let n = 0;
  for (const u of s.units.values()) if (u.owner === p && u.kind === 'villager') n++;
  for (const b of s.buildings.values()) if (b.owner === p) for (const q of b.queue) if (q.kind === 'villager') n++;
  return n;
}

/** The villagers who can get to a building and are not already building or fleeing, the nearest first. */
export function freeHands(s: GameState, b: Building): Unit[] {
  const g = groundOf(s), ways = partsRound(g, b);
  return [...s.units.values()]
    .filter(u => ways.has(partAt(g, u.pos)) && u.owner === b.owner && u.kind === 'villager' && !['build', 'repair', 'flee'].includes(u.order.t))
    .map(u => ({ u, gap: gapTo(u.pos, b) }))
    .sort((x, y) => x.gap - y.gap || x.u.id - y.u.id)
    .map(({ u }) => u);
}

/** Sends the nearest free villagers. */
export function sendBuilders(s: GameState, b: Building, job: 'build' | 'repair', most: number): void {
  for (const u of freeHands(s, b).slice(0, most)) u.order = { t: job, building: b.id };
}

/** How many are on their way to a building, or at it. */
export function crewOf(s: GameState, b: Building): number {
  let n = 0;
  for (const u of s.units.values()) if ((u.order.t === 'build' || u.order.t === 'repair') && u.order.building === b.id) n++;
  return n;
}

/** One step of building and repairing. */
export function stepConstruction(s: GameState): void {
  const crews = new Map<number, number>(), called = new Set<number>();
  for (const u of s.units.values()) {
    if (u.order.t !== 'build' && u.order.t !== 'repair') continue;
    const b = s.buildings.get(u.order.building);
    const done = !b || b.owner !== u.owner || (u.order.t === 'build' ? b.progress >= 1 : b.progress < 1 || b.hp >= maxHp(b));
    if (done) { u.order = { t: 'idle' }; continue; }
    called.add(b.id);
    if (gapTo(u.pos, b) <= WORK_REACH) crews.set(b.id, (crews.get(b.id) ?? 0) + 1);
    else if (moveToward(s, u, middle(b), b.kind === 'farm' ? 0.5 : WORK_REACH) && gapTo(u.pos, b) > WORK_REACH) u.order = { t: 'idle' };
  }
  for (const b of s.buildings.values()) {
    const crew = Math.min(crews.get(b.id) ?? 0, balance.build.maxBuilders);
    if (b.progress < 1 && !called.has(b.id)) sendBuilders(s, b, 'build', balance.build.autoBuilders);
    if (!crew) continue;
    const stats = balance.buildings[b.kind], pace = 1 + (crew - 1) * balance.build.helperBonus;
    if (b.progress < 1) {
      const part = Math.min(pace * TICK / stats.time, 1 - b.progress);
      b.progress += part;
      b.hp = Math.min(stats.hp, b.hp + stats.hp * part);
      if (b.progress >= 1 - 1e-9) {
        b.progress = 1;
        s.players[b.owner].stats.built++;
        s.events.push({ t: 'built', at: middle(b), player: b.owner, entity: b.id, kind: b.kind });
      }
    } else {
      const part = Math.min(pace * TICK / (stats.repairTime ?? stats.time), 1 - b.hp / stats.hp);
      const bill: Cost = {};
      for (const r of RESOURCES) bill[r] = ((stats.repairCost ?? stats.cost)[r] ?? 0) * balance.build.repairCost * part;
      if (!canAfford(s.players[b.owner], bill)) { // nothing to do it with: back to work
        for (const u of s.units.values()) if (u.order.t === 'repair' && u.order.building === b.id) u.order = { t: 'idle' };
        continue;
      }
      pay(s.players[b.owner], bill);
      b.hp = Math.min(stats.hp, b.hp + stats.hp * part);
      if (b.hp > stats.hp - 1e-6) b.hp = stats.hp;
    }
  }
  for (const u of s.units.values()) if (u.order.t === 'build' && (s.buildings.get(u.order.building)?.progress ?? 1) >= 1
    || u.order.t === 'repair' && (s.buildings.get(u.order.building)?.hp ?? Infinity) >= maxHp(s.buildings.get(u.order.building))) u.order = { t: 'idle' };
}

const maxHp = (b?: Building): number => b ? balance.buildings[b.kind].hp : 0;
