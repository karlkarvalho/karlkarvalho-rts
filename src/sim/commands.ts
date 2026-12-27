// The only way to change a match from outside. Every order is checked in full
// before anything moves, so a refused one leaves the match exactly as it was.

import { balance } from './balance';
import { kindFor, trainingTime } from './civs';
import { canPlace, cancelBuilding, count, crewOf, findFarmSpot, freeHands, placeBuilding, popCap, popUsed, villagersOf, sendBuilders } from './construction';
import { canAfford, pay } from './economy';
import { isBlocked, middle } from './map';
import { resign } from './scoring';
import type { Building, Command, GameState, PlayerId, Reason, Unit, Vec } from './types';
import { RESOURCES } from './types';

const REPAIR_CREW = 3;
const SPACING = 0.8;

const inMap = (s: GameState, v: Vec): boolean => Number.isFinite(v?.x) && Number.isFinite(v?.y) && v.x >= 0 && v.y >= 0 && v.x < s.size && v.y < s.size;
const seen = (s: GameState, p: PlayerId, v: Vec): boolean => s.players[p].visible[Math.floor(v.y) * s.size + Math.floor(v.x)] === 1;

function ours(s: GameState, p: PlayerId, ids: number[]): Reason | null {
  if (!Array.isArray(ids) || !ids.length) return 'invalid';
  return ids.every(id => s.units.get(id)?.owner === p) ? null : 'notYours';
}
/** The finished building of a kind with the shortest queue. */
function shortest(s: GameState, p: PlayerId, kind: Building['kind']): Building | null {
  let best: Building | null = null;
  for (const b of s.buildings.values()) if (b.owner === p && b.kind === kind && b.progress >= 1 && (!best || b.queue.length < best.queue.length)) best = b;
  return best;
}
const army = (s: GameState, p: PlayerId): Unit[] => [...s.units.values()].filter(u => u.owner === p && u.kind !== 'villager');

/** Why an order would be refused, or null when it is fine. Never changes the match. */
export function checkCommand(s: GameState, p: PlayerId, c: Command): Reason | null {
  const me = s.players[p];
  if (!me || !c) return 'invalid';
  if (s.result || !me.alive) return 'gameOver';
  const price = (cost: Parameters<typeof canAfford>[1]): Reason | null => canAfford(me, cost) ? null : 'resources';
  switch (c.t) {
    case 'move': return ours(s, p, c.units) ?? (!inMap(s, c.to) ? 'invalid' : c.prize !== undefined && !s.fortune.prizes.some(x => x.id === c.prize) ? 'notVisible' : null);
    case 'attack': {
      const bad = ours(s, p, c.units);
      if (bad) return bad;
      const u = s.units.get(c.target), b = s.buildings.get(c.target), foe = u ?? b;
      if (!foe) return me.seenBuildings.has(c.target) ? null : 'notVisible';
      if (s.players[foe.owner].team === me.team) return 'invalid';
      return seen(s, p, u ? u.pos : middle(b!)) || me.seenBuildings.has(c.target) ? null : 'notVisible';
    }
    case 'attackNearest': return army(s, p).length ? null : 'requirement';
    case 'gather': {
      const bad = ours(s, p, c.units);
      if (bad) return bad;
      const farm = s.buildings.get(c.node);
      return c.units.every(id => s.units.get(id)!.kind === 'villager') && (s.nodes.has(c.node) || (farm?.kind === 'farm' && farm.owner === p && farm.progress >= 1)) ? null : 'invalid';
    }
    case 'build': return canPlace(s, p, c.kind, c.at) ?? price(balance.buildings[c.kind].cost);
    case 'buildFarm': return price(balance.buildings.farm.cost) ?? (findFarmSpot(s, p) ? null : 'blocked');
    case 'cancelBuild': case 'repair': {
      const b = s.buildings.get(c.building);
      if (b?.owner !== p) return 'notYours';
      if (c.t === 'cancelBuild') return b.progress < 1 ? null : 'alreadyDone';
      if (c.units) {
        const bad = ours(s, p, c.units);
        if (bad) return bad;
        if (!c.units.every(id => s.units.get(id)!.kind === 'villager')) return 'invalid';
        if (b.progress < 1) return null;
      }
      const { hp, cost, repairCost } = balance.buildings[b.kind];
      if (b.progress < 1 || b.hp >= hp) return 'alreadyDone';
      if (RESOURCES.some(r => (repairCost ?? cost)[r] && me.res[r] < 1)) return 'resources';
      return c.units ? null : crewOf(s, b) >= balance.build.maxBuilders ? 'limit' : freeHands(s, b).length ? null : 'requirement';
    }
    case 'train': {
      const asked = balance.units[c.kind];
      if (!asked || (asked.civ && asked.civ !== me.civ)) return 'invalid';
      const u = balance.units[kindFor(me.civ, c.kind)];
      if (me.age < u.age) return 'age';
      const b = shortest(s, p, u.trainedAt);
      if (!b) return 'requirement';
      if (b.queue.length >= balance.queueMax) return 'queueFull';
      if (c.kind === 'villager' && villagersOf(s, p) >= balance.villagersMax) return 'villagers';
      if (popUsed(s, p) + u.pop > popCap(s, p)) return 'population';
      return price(u.cost);
    }
    case 'priority': if (typeof c.value === 'object') { const v = c.value, each = RESOURCES.map(r => v[r]); return each.every(n => Number.isInteger(n) && n >= 0 && n <= balance.popMax) && each.some(n => n > 0) ? null : 'invalid'; }
      return c.value === 'balanced' || RESOURCES.includes(c.value) ? null : 'invalid';
    case 'advanceAge': {
      if (me.age >= 2 || me.ageLeft !== null) return 'alreadyDone';
      if (me.age === 0 ? !count(s, p, 'barracks', true) : feudal(s, p) < balance.castleAgeBuildings) return 'requirement';
      return price(balance.ages[me.age + 1].cost);
    }
    case 'trade': {
      const { give, at, age } = balance.trade;
      if (c.give !== 'food' && c.give !== 'wood') return 'invalid';
      return me.age < age ? 'age' : !count(s, p, at, true) ? 'requirement' : price({ [c.give]: give });
    }
    case 'research': {
      const up = balance.upgrades[c.up];
      if (!up) return 'invalid';
      if (me.upgrades.includes(c.up) || me.researching.some(r => r.up === c.up)) return 'alreadyDone';
      if (me.age < up.age) return 'age';
      if (!count(s, p, up.at, true) || (c.up === 'gather2' && !me.upgrades.includes('gather1'))) return 'requirement';
      return price(up.cost);
    }
    case 'resign': return null;
    default: return 'invalid';
  }
}

const feudal = (s: GameState, p: PlayerId): number => (['range', 'stable', 'smith', 'tower'] as const).reduce((n, k) => n + count(s, p, k, true), 0);

/** Carries out an order; gives the reason when it is refused. */
export function applyCommand(s: GameState, p: PlayerId, c: Command): Reason | null {
  const bad = checkCommand(s, p, c);
  if (bad) return bad;
  const me = s.players[p];
  switch (c.t) {
    case 'move':
      if (c.prize !== undefined) { for (const id of c.units) s.units.get(id)!.order = { t: 'move', to: { ...c.to }, prize: c.prize }; break; }
      march(s, c.units.map(id => s.units.get(id)!), c.to, 'move'); break;
    case 'attack': {
      // Only remembered, and gone since: they go and see.
      const ghost = s.units.has(c.target) || s.buildings.has(c.target) ? undefined : me.seenBuildings.get(c.target), to = ghost && middle(ghost);
      for (const id of c.units) { const u = s.units.get(id)!; u.order = to ? { t: u.kind === 'villager' ? 'move' : 'attackMove', to: { ...to } } : { t: 'attack', target: c.target }; }
      break;
    }
    case 'attackNearest': {
      const us = army(s, p), n = us.length;
      const from = { x: us.reduce((a, u) => a + u.pos.x, 0) / n, y: us.reduce((a, u) => a + u.pos.y, 0) / n };
      let to: Vec | null = null, far = Infinity;
      for (const b of s.buildings.values()) if (b.kind === 'townCenter' && s.players[b.owner].team !== me.team) {
        const m = middle(b), d = Math.hypot(m.x - from.x, m.y - from.y);
        if (d < far) { far = d; to = m; }
      }
      if (to) for (const u of us) u.order = { t: 'attackMove', to };
      break;
    }
    case 'gather': {
      const farm = s.buildings.get(c.node), sent = c.units.map(id => s.units.get(id)!);
      if (farm) { till(s, farm, sent); break; }
      for (const u of sent) u.order = { t: 'gather', node: c.node, manual: true };
      break;
    }
    case 'build': placeBuilding(s, p, c.kind, c.at); break;
    case 'buildFarm': placeBuilding(s, p, 'farm', findFarmSpot(s, p)!); break;
    case 'cancelBuild': cancelBuilding(s, s.buildings.get(c.building)!); break;
    case 'repair': {
      const b = s.buildings.get(c.building)!;
      if (c.units) for (const id of c.units) s.units.get(id)!.order = { t: b.progress < 1 ? 'build' : 'repair', building: b.id };
      else sendBuilders(s, b, 'repair', Math.min(REPAIR_CREW, balance.build.maxBuilders - crewOf(s, b)));
      break;
    }
    case 'train': {
      const kind = kindFor(me.civ, c.kind), u = balance.units[kind];
      pay(me, u.cost);
      shortest(s, p, u.trainedAt)!.queue.push({ kind, left: trainingTime(me.civ, kind) });
      break;
    }
    case 'priority':
      me.priority = typeof c.value === 'object' ? { ...c.value } : c.value;
      for (const u of s.units.values()) if (u.owner === p && (u.order.t === 'gather' || u.order.t === 'deliver')) u.order.manual = undefined;
      break;
    case 'advanceAge': pay(me, balance.ages[me.age + 1].cost); me.ageLeft = balance.ages[me.age + 1].time; break;
    case 'research': pay(me, balance.upgrades[c.up].cost); me.researching.push({ up: c.up, left: balance.upgrades[c.up].time }); break;
    case 'trade': pay(me, { [c.give]: balance.trade.give }); me.res.gold += balance.trade.gold; break;
    case 'resign': resign(s, p); break;
  }
  return null;
}

/** A farm feeds one villager: the nearest of those sent takes it, and whoever was there leaves. */
function till(s: GameState, farm: Building, sent: Unit[]): void {
  const at = (u: Unit): boolean => u.order.t === 'gather' && u.order.node === farm.id || u.order.t === 'deliver' && u.order.back === farm.id;
  const m = middle(farm), far = (u: Unit): number => Math.hypot(u.pos.x - m.x, u.pos.y - m.y);
  const one = sent.find(at) ?? [...sent].sort((a, b) => far(a) - far(b) || a.id - b.id)[0];
  for (const u of s.units.values()) if (u !== one && at(u)) u.order = { t: 'idle' };
  if (at(one)) (one.order as { manual?: boolean }).manual = true; else one.order = { t: 'gather', node: farm.id, manual: true };
}

/** Sends units to spots side by side round a point, the nearest spots first. */
function march(s: GameState, units: Unit[], to: Vec, t: 'move' | 'attackMove'): void {
  const spots: Vec[] = [], r = Math.ceil(Math.sqrt(units.length));
  if (units.length > 1) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    const v = { x: to.x + x * SPACING, y: to.y + y * SPACING };
    if (!isBlocked(s, Math.floor(v.x), Math.floor(v.y))) spots.push(v);
  }
  spots.sort((a, b) => Math.hypot(a.x - to.x, a.y - to.y) - Math.hypot(b.x - to.x, b.y - to.y));
  units.forEach((u, i) => { u.order = { t, to: spots[i] ?? { ...to } }; });
}
