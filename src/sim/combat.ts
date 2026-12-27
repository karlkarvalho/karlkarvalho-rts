// Fighting: who soldiers go for, how hard they hit, and what falls. All blows of a
// step land together at its end, so no side gains from being worked out first.

import { balance, TICK } from './balance';
import { roleOf } from './civs';
import { removeBuilding } from './construction';
import { gapTo } from './economy';
import { middle } from './map';
import { keepPlace, withGuide, type Seen } from './march';
import { inSight, moveToward, wayLeft } from './movement';
import { eliminate } from './scoring';
import type { Building, BuildingKind, Cost, EntityId, GameState, Headway, Order, PlayerId, Unit, UnitKind, Vec } from './types';
import { RESOURCES } from './types';
import { crying } from './warcry';

const ARRIVE = 0.35;
const NEARER = 0.1; // tiles: less than this is being jostled, not getting on
const isUnit = (k: UnitKind | BuildingKind): k is UnitKind => k in balance.units;
const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);

/** What one blow does, the smith's upgrade and the war cry counted for soldiers. */
export function damage(attacker: UnitKind | BuildingKind, target: UnitKind | BuildingKind, up: { attack: boolean; cry?: boolean }): number {
  if (!isUnit(attacker)) return (balance.buildings[attacker].damage ?? 0) * (isUnit(target) ? balance.units[target].arrowTaken ?? 1 : balance.combat.vsBuildings);
  const a = balance.units[attacker], soldier = attacker !== 'villager';
  const hit = a.damage * (up.attack && soldier ? 1 + balance.upgrades.attack.bonus : 1) * (up.cry && soldier ? 1 + balance.warCry.damage : 1);
  if (!isUnit(target)) return hit * (a.vsBuildings ?? balance.combat.vsBuildings);
  return hit * (a.bonus?.[roleOf(target)] ?? 1) * (a.arrow ? balance.units[target].arrowTaken ?? 1 : 1);
}

/** The total of a cost, for the score. */
export function sum(c: Cost): number { return RESOURCES.reduce((n, r) => n + (c[r] ?? 0), 0); }

type Target = { unit: Unit; building?: undefined } | { unit?: undefined; building: Building };
type Blows = Map<EntityId, { amount: number; by: PlayerId }>;

/** One step of all fighting and marching; `sights` is what each march has in sight, from stepMarches. */
export function stepCombat(s: GameState, sights: Map<number, Seen>): void {
  const blows: Blows = new Map(), units = [...s.units.values()], buildings = [...s.buildings.values()];
  for (const u of units) {
    u.cooldown = Math.max(0, u.cooldown - TICK);
    act(s, u, units, buildings, blows, sights);
  }
  for (const b of buildings) {
    const range = balance.buildings[b.kind].range;
    if (!range || b.progress < 1) continue;
    b.cooldown = Math.max(0, b.cooldown - TICK);
    if (b.cooldown > 1e-9) continue;
    let best: Unit | null = null, near = range;
    for (const e of units) if (hostile(s, b.owner, e.owner)) { const d = gapTo(e.pos, b); if (d <= near) { near = d; best = e; } }
    if (!best) continue;
    b.cooldown = 1;
    strike(blows, best.id, damage(b.kind, best.kind, { attack: false }), b.owner);
    s.events.push({ t: 'shot', at: middle(b), to: { ...best.pos }, player: b.owner, entity: b.id, kind: b.kind });
  }
  land(s, blows);
}

const hostile = (s: GameState, a: PlayerId, b: PlayerId): boolean => s.players[a].team !== s.players[b].team;
function strike(blows: Blows, id: EntityId, amount: number, by: PlayerId): void {
  const b = blows.get(id);
  if (b) { b.amount += amount; b.by = by; } else blows.set(id, { amount, by });
}

/** The best thing in sight to attack: soldiers before villagers, people before walls, and of the soldiers those it beats; siege goes for walls first. Only what `allowed` lets through competes, so a preference never hides a lesser target that will do. `sight` is how far it looks, for those told of an enemy by others. */
export function look(s: GameState, u: Unit, units: Unit[], buildings: Building[], allowed: (t: Target) => boolean = () => true, sight = balance.units[u.kind].vision): Target | null {
  const stats = balance.units[u.kind], siege = stats.vsBuildings !== undefined;
  let best: Target | null = null, near = Infinity;
  for (const e of units) {
    if (e.hp <= 0 || !hostile(s, u.owner, e.owner)) continue;
    const d = dist(u.pos, e.pos);
    if (d > sight) continue;
    const role = roleOf(e.kind), beats = !siege && ((stats.bonus?.[role] ?? 1) > 1 || !!stats.prefers?.includes(role));
    const cost = d + (e.kind === 'villager' ? 2 : 0) + (siege ? 40 : 0) - (beats ? balance.combat.prefer : 0);
    if (cost < near && allowed({ unit: e })) { near = cost; best = { unit: e }; }
  }
  for (const b of buildings) {
    if (b.hp <= 0 || !hostile(s, u.owner, b.owner)) continue;
    const d = gapTo(u.pos, b);
    if (d > sight) continue;
    const cost = d + (siege ? 0 : 20) + (b.kind === 'farm' ? 15 : 0);
    if (cost < near && allowed({ building: b })) { near = cost; best = { building: b }; }
  }
  return best;
}

/** Closes in on a target and hits it when in reach. */
function engage(s: GameState, u: Unit, t: Target, units: Unit[], buildings: Building[], blows: Blows): void {
  const stats = balance.units[u.kind], at = t.unit ? t.unit.pos : middle(t.building);
  const gap = t.unit ? dist(u.pos, at) : gapTo(u.pos, t.building);
  if (gap > stats.range) { moveToward(s, u, at, stats.range * 0.95); return; }
  if (u.cooldown > 1e-9) return;
  u.cooldown = stats.interval;
  const me = s.players[u.owner], up = { attack: me.upgrades.includes('attack'), cry: crying(me) }, id = t.unit ? t.unit.id : t.building.id;
  const spot = t.unit ? { ...at } : { x: Math.min(t.building.at.x + balance.buildings[t.building.kind].size, Math.max(t.building.at.x, u.pos.x)), y: Math.min(t.building.at.y + balance.buildings[t.building.kind].size, Math.max(t.building.at.y, u.pos.y)) };
  strike(blows, id, damage(u.kind, t.unit ? t.unit.kind : t.building.kind, up), u.owner);
  if (stats.splash) {
    for (const e of units) if (e.id !== id && hostile(s, u.owner, e.owner) && dist(e.pos, spot) <= stats.splash) strike(blows, e.id, damage(u.kind, e.kind, up), u.owner);
    for (const b of buildings) if (b.id !== id && hostile(s, u.owner, b.owner) && gapTo(spot, b) <= stats.splash) strike(blows, b.id, damage(u.kind, b.kind, up), u.owner);
  }
  s.events.push({ t: stats.range > 1 ? 'shot' : 'hit', at: { ...u.pos }, to: spot, player: u.owner, entity: u.id, kind: u.kind });
}

function rest(u: Unit): void { u.order = { t: 'idle' }; u.guard = { ...u.pos }; }

/**
 * Walks to where an order leads; true once there, or once it has got no nearer for a while. In a crowd the last
 * ones never reach a place that is taken, and would push for ever.
 */
function walkTo(s: GameState, u: Unit, o: Extract<Order, { t: 'move' | 'attackMove' }>, reach: number): boolean {
  const by = o.t === 'move' ? o.by : undefined;
  if (by) {
    // One way worked out for all of them, not one for each.
    if (inSight(s, u.pos, o.to) || dist(u.pos, by) <= balance.formation.keepWithin || stalled(s, u, o, by) || moveToward(s, u, by, ARRIVE)) { delete (o as { by?: Vec }).by; delete o.headway; }
    return false;
  }
  return stalled(s, u, o, o.to) || moveToward(s, u, o.to, reach);
}

/** Keeps count of how a walk is getting on; true once it has got no nearer for too long. */
function stalled(s: GameState, u: Unit, o: { headway?: Headway }, to: Vec): boolean {
  const left = wayLeft(s, u.pos, to), h = o.headway;
  // A way that has just grown much longer was closed ahead: the walk begins again, by another.
  const detour = balance.units[u.kind].speed * balance.combat.giveUp / 2;
  if (!h || left <= h.left - NEARER || left > h.left + detour) o.headway = { left, still: 0 };
  else h.still += TICK;
  return o.headway!.still >= balance.combat.giveUp - 1e-9;
}

function act(s: GameState, u: Unit, units: Unit[], buildings: Building[], blows: Blows, sights: Map<number, Seen>): void {
  const o = u.order, p = s.players[u.owner];
  if (o.t === 'move' && o.prize !== undefined) { // it may be on its way somewhere
    const p = s.fortune.prizes.find(x => x.id === o.prize);
    if (!p || moveToward(s, u, p.at, balance.fortune[p.kind].radius * 0.6)) rest(u);
    return;
  }
  if (o.t === 'move') { if (walkTo(s, u, o, ARRIVE)) rest(u); return; }
  if (o.t === 'attack') {
    const unit = s.units.get(o.target), building = s.buildings.get(o.target);
    if (building) { engage(s, u, { building }, units, buildings, blows); return; }
    if (unit) {
      const near = dist(u.pos, unit.pos) <= balance.units[u.kind].vision;
      if (near || p.visible[Math.floor(unit.pos.y) * s.size + Math.floor(unit.pos.x)]) { o.last = { ...unit.pos }; engage(s, u, { unit }, units, buildings, blows); return; }
      if (o.last && !moveToward(s, u, o.last, ARRIVE)) return;
      rest(u); // it got away
      return;
    }
    const next = u.kind === 'villager' ? null : look(s, u, units, buildings);
    if (next?.unit) u.order = { t: 'attack', target: next.unit.id };
    else rest(u);
    return;
  }
  if (o.t === 'attackMove') {
    const t = look(s, u, units, buildings);
    if (t) { delete o.headway; engage(s, u, t, units, buildings, blows); } // a fight may lead away: the count is for walking
    else if (walkTo(s, u, o, 1)) rest(u);
    return;
  }
  if (o.t === 'march') {
    const m = s.marches.get(o.march);
    if (m && m.end !== 'stand') {
      // Whatever the march is doing, whoever sees an enemy fights: a place never holds anyone back.
      const t = look(s, u, units, buildings);
      if (t) { engage(s, u, t, units, buildings, blows); return; }
      if (m.phase === 'fight' && withGuide(m, u)) { // the back lines go up to whom the others see; who is far off comes along first
        const seen = sights.get(m.id), far = seen && look(s, u, seen.units, seen.buildings, undefined, Infinity);
        if (far) moveToward(s, u, far.unit ? far.unit.pos : middle(far.building), 0);
        return;
      }
    }
    const post = m ? keepPlace(s, u, m, o.slot) : u.pos;
    if (post) { u.order = { t: 'idle' }; u.guard = { ...post }; }
    return;
  }
  if (o.t !== 'idle' || u.kind === 'villager') return;
  if (dist(u.pos, u.guard) > balance.combat.chase) { u.order = { t: 'move', to: { ...u.guard } }; return; }
  const leash = balance.combat.chase + balance.units[u.kind].range;
  const t = look(s, u, units, buildings, c => dist(c.unit ? c.unit.pos : middle(c.building), u.guard) <= leash + (c.building ? 2 : 0));
  if (t) engage(s, u, t, units, buildings, blows);
  else if (dist(u.pos, u.guard) > 0.8) moveToward(s, u, u.guard, 0.5);
}

/** Applies every blow of the step, and takes away the dead. */
function land(s: GameState, blows: Blows): void {
  for (const [id, { amount, by }] of blows) {
    const u = s.units.get(id), b = u ? undefined : s.buildings.get(id), hit = u ?? b;
    if (!hit) continue;
    hit.hp -= amount;
    const at = u ? { ...u.pos } : middle(b!);
    if (b || u!.kind === 'villager') s.events.push({ t: 'underAttack', at, player: hit.owner, entity: id });
    if (hit.hp > 1e-9) continue;
    const killer = s.players[by].score, did = s.players[by].stats;
    if (u) {
      s.units.delete(id);
      did.defeated++; s.players[u.owner].stats.lost++;
      killer.military += sum(balance.units[u.kind].cost) * balance.score.perKillCost;
      s.events.push({ t: 'death', at, player: u.owner, entity: id, kind: u.kind });
    } else {
      did.razed++;
      killer.military += sum(balance.buildings[b!.kind].cost) * balance.score.perBuildingCost;
      removeBuilding(s, b!);
      s.events.push({ t: 'collapse', at, player: b!.owner, entity: id, kind: b!.kind });
      if (b!.kind === 'townCenter') eliminate(s, b!.owner, by);
    }
  }
}
