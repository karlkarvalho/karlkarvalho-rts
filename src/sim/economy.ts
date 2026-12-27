// Villagers: who gathers what, carrying it home, and running from danger. The
// player only sets a priority; everything here works out the rest.

import { balance, TICK } from './balance';
import { isBlocked, middle } from './map';
import { moveToward, nearestReachable, rectGap } from './movement';
import type { Building, Cost, EntityId, GameState, NodeKind, Player, Priority, Resource, ResourceNode, Unit, Vec } from './types';
import { RESOURCES } from './types';

const KIND: Record<Resource, NodeKind> = { food: 'bush', wood: 'tree', gold: 'mine' };
const FROM: Record<NodeKind, Resource> = { bush: 'food', tree: 'wood', mine: 'gold' };
const REACH = 1.6; // from a node's middle to someone working it
const FARM_REACH = 1.2;
const DROP_REACH = 0.7;
const SMALL_LOAD = 3; // not worth a walk home when changing work

const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Whether a player has every resource of a cost. */
export function canAfford(p: Player, c: Cost): boolean { return RESOURCES.every(r => p.res[r] >= (c[r] ?? 0)); }
/** Takes a cost from a player, who must be able to afford it. */
export function pay(p: Player, c: Cost): void { for (const r of RESOURCES) p.res[r] -= c[r] ?? 0; }
/** Gives back a share of a cost. */
export function refund(p: Player, c: Cost, share: number): void { for (const r of RESOURCES) p.res[r] += (c[r] ?? 0) * share; }

/** Distance from a point to a building's walls. */
export function gapTo(p: Vec, b: Building): number {
  const n = balance.buildings[b.kind].size;
  return rectGap(p, { x0: b.at.x, y0: b.at.y, x1: b.at.x + n, y1: b.at.y + n });
}

/** A player's finished places to bring resources to. */
export function dropOffs(s: GameState, p: number): Building[] {
  return [...s.buildings.values()].filter(b => b.owner === p && b.progress >= 1 && (b.kind === 'townCenter' || b.kind === 'warehouse'));
}

/** How many of `n` villagers a priority wants on each resource; always adds up to n. */
export function gatherTargets(priority: Priority, n: number): Record<Resource, number> {
  const g = balance.gather;
  const sum = typeof priority === 'object' ? priority.food + priority.wood + priority.gold : 0;
  const share = (r: Resource): number => typeof priority === 'object' ? priority[r] / sum : priority === 'balanced' ? g.balanced[r] : r === priority ? g.focus : g.other;
  const out = { food: 0, wood: 0, gold: 0 };
  let left = n;
  for (const r of RESOURCES) left -= out[r] = Math.floor(share(r) * n + 1e-9);
  const rest = [...RESOURCES].sort((a, b) => (share(b) * n - out[b]) - (share(a) * n - out[a]));
  for (let i = 0; left > 0; i++, left--) out[rest[i % rest.length]]++;
  return out;
}

/** The resource a villager is working on, or null. */
export function workOf(s: GameState, u: Unit): Resource | null {
  if (u.order.t === 'deliver') return u.order.back === undefined ? null : u.carry?.res ?? null;
  if (u.order.t !== 'gather') return null;
  const n = s.nodes.get(u.order.node);
  return n ? FROM[n.kind] : s.buildings.has(u.order.node) ? 'food' : null;
}

interface Site { id: EntityId; res: Resource; at: Vec; crowd: number; farm: boolean; far: number }

/** Everything a player's villagers may be sent to: near a drop-off, with room to stand. */
function sites(s: GameState, p: number, homes: Building[]): Site[] {
  const crowd = new Map<EntityId, number>(), out: Site[] = [];
  for (const u of s.units.values()) if (u.owner === p) {
    const id = u.order.t === 'gather' ? u.order.node : u.order.t === 'deliver' ? u.order.back : undefined;
    if (id !== undefined) crowd.set(id, (crowd.get(id) ?? 0) + 1);
  }
  for (const n of s.nodes.values()) {
    const at = { x: n.at.x + 0.5, y: n.at.y + 0.5 };
    let far = Infinity;
    for (const h of homes) far = Math.min(far, gapTo(at, h));
    if (far > balance.gather.reach[n.kind] || !hasRoom(s, n)) continue;
    out.push({ id: n.id, res: FROM[n.kind], at, crowd: crowd.get(n.id) ?? 0, farm: false, far });
  }
  for (const b of s.buildings.values()) if (b.owner === p && b.kind === 'farm' && b.progress >= 1)
    out.push({ id: b.id, res: 'food', at: middle(b), crowd: crowd.get(b.id) ?? 0, farm: true, far: 0 });
  return out;
}

function hasRoom(s: GameState, n: ResourceNode): boolean {
  const { x, y } = n.at;
  return !isBlocked(s, x + 1, y) || !isBlocked(s, x - 1, y) || !isBlocked(s, x, y + 1) || !isBlocked(s, x, y - 1);
}

/** The best site of a resource for a villager: close to home, close by, and not crowded. */
function choose(s: GameState, u: Unit, res: Resource, all: Site[]): Site | null {
  const options = all.filter(o => o.res === res && !(o.farm && o.crowd > 0))
    .map(o => ({ o, cost: o.far + dist(u.pos, o.at) * 0.5 + o.crowd * (o.res === 'gold' ? 0.3 : 1.5) }))
    .sort((a, b) => a.cost - b.cost || a.o.id - b.o.id);
  for (const { o } of options.slice(0, 8)) if (o.farm || dist(nearestReachable(s, u.pos, o.at), o.at) <= REACH) return o;
  return null;
}

/** What a player can still gather, and how many hands food has room for. */
function wanted(p: Player, n: number, all: Site[]): Record<Resource, number> {
  const t = gatherTargets(p.priority, n);
  const has = (r: Resource): boolean => all.some(o => o.res === r);
  const farms = all.filter(o => o.farm).length, room = all.some(o => o.res === 'food' && !o.farm) ? Infinity : farms;
  const spill = (from: Resource, keep: number, to: Resource): void => { t[to] += t[from] - keep; t[from] = keep; };
  if (t.food > room) spill('food', room, 'wood');
  if (!has('gold')) spill('gold', 0, 'wood');
  if (!has('wood')) spill('wood', 0, has('gold') ? 'gold' : 'food');
  return t;
}

/** Gives work to a player's idle villagers and, once a second, moves some over when the split is off. */
export function assignIdle(s: GameState, p: Player): void {
  const mine = [...s.units.values()].filter(u => u.owner === p.id && u.kind === 'villager');
  const rebalance = s.tick % Math.round(1 / TICK) === 0;
  if (!rebalance && !mine.some(u => u.order.t === 'idle')) return;
  const homes = dropOffs(s, p.id), all = sites(s, p.id, homes);
  if (!all.length || !homes.length) return;
  const free = mine.filter(u => u.order.t === 'idle' || (workOf(s, u) && !manual(u)));
  const want = wanted(p, free.length, all), have = { food: 0, wood: 0, gold: 0 };
  for (const u of free) { const r = workOf(s, u); if (r) have[r]++; }

  if (rebalance) for (const r of RESOURCES) {
    if (!RESOURCES.some(o => o !== r && have[o] < want[o])) continue;
    for (const u of free) {
      if (have[r] <= want[r]) break;
      if (workOf(s, u) !== r) continue;
      have[r]--;
      release(s, u, all);
    }
  }
  for (const u of free) {
    if (u.order.t !== 'idle') continue;
    if (u.carry && u.carry.amount >= SMALL_LOAD) { goHome(s, u, homes); continue; }
    const order = [...RESOURCES].sort((a, b) => (want[b] - have[b]) - (want[a] - have[a]));
    for (const r of order) {
      const site = choose(s, u, r, all);
      if (!site) continue;
      u.order = { t: 'gather', node: site.id };
      if (u.carry && u.carry.res !== r) u.carry = null;
      site.crowd++; have[r]++;
      break;
    }
  }
}

const manual = (u: Unit): boolean => (u.order.t === 'gather' || u.order.t === 'deliver') && u.order.manual === true;

function release(s: GameState, u: Unit, all: Site[]): void {
  const id = u.order.t === 'gather' ? u.order.node : u.order.t === 'deliver' ? u.order.back : undefined;
  const site = all.find(o => o.id === id);
  if (site) site.crowd--;
  u.order = { t: 'idle' };
}

function goHome(s: GameState, u: Unit, homes: Building[], back?: EntityId, byHand?: boolean): void {
  let best: Building | null = null, far = Infinity;
  for (const h of homes) { const d = gapTo(u.pos, h); if (d < far) { far = d; best = h; } }
  u.order = best ? { t: 'deliver', building: best.id, back, manual: byHand } : { t: 'idle' };
}

function unload(s: GameState, u: Unit): void {
  if (!u.carry) return;
  const p = s.players[u.owner];
  p.res[u.carry.res] += u.carry.amount;
  p.stats.gathered[u.carry.res] += u.carry.amount;
  p.score.economy += u.carry.amount * balance.score.perResource;
  u.carry = null;
}

/** One step of every villager's working day. */
export function stepEconomy(s: GameState): void {
  const homes = s.players.map(p => dropOffs(s, p.id));
  for (const u of s.units.values()) {
    if (u.kind !== 'villager') continue;
    watch(s, u);
    if (u.order.t === 'gather') gather(s, u, homes[u.owner]);
    else if (u.order.t === 'deliver') deliver(s, u);
    else if (u.order.t === 'flee') flee(s, u, homes[u.owner]);
  }
  for (const p of s.players) if (p.alive) assignIdle(s, p);
}

/** Soldiers near a villager, or near the work it ran from. */
function danger(s: GameState, u: Unit, from: Vec): boolean {
  const r = balance.gather.dangerRadius, team = s.players[u.owner].team;
  for (const e of s.units.values()) if (e.kind !== 'villager' && s.players[e.owner].team !== team && (dist(e.pos, u.pos) < r || dist(e.pos, from) < r)) return true;
  return false;
}

function watch(s: GameState, u: Unit): void {
  const t = u.order.t;
  if ((t === 'gather' || t === 'deliver' || t === 'idle' || t === 'build' || t === 'repair') && danger(s, u, u.pos))
    u.order = { t: 'flee', from: { ...u.pos }, safeSince: null };
}

function flee(s: GameState, u: Unit, homes: Building[]): void {
  if (u.order.t !== 'flee') return;
  const home = homes.find(h => h.kind === 'townCenter');
  if (home && moveToward(s, u, middle(home), DROP_REACH)) unload(s, u);
  if (danger(s, u, u.order.from)) u.order.safeSince = null;
  else if (u.order.safeSince === null) u.order.safeSince = s.tick;
  else if ((s.tick - u.order.safeSince) * TICK >= balance.gather.calmSeconds) u.order = { t: 'idle' };
}

function gather(s: GameState, u: Unit, homes: Building[]): void {
  if (u.order.t !== 'gather') return;
  const id = u.order.node, node = s.nodes.get(id), farm = node ? undefined : s.buildings.get(id);
  if (!node && !(farm && farm.progress >= 1 && farm.owner === u.owner)) { u.order = { t: 'idle' }; return; }
  const at = node ? { x: node.at.x + 0.5, y: node.at.y + 0.5 } : middle(farm!), reach = node ? REACH : FARM_REACH;
  if (dist(u.pos, at) > reach) {
    if (moveToward(s, u, at, reach) && dist(u.pos, at) > reach) u.order = { t: 'idle' }; // cut off
    return;
  }
  const g = balance.gather, { upgrades: ups, civ } = s.players[u.owner], res = node ? FROM[node.kind] : 'food';
  let rate = 1;
  for (const up of ['gather1', 'gather2'] as const) if (ups.includes(up)) rate += balance.upgrades[up].bonus;
  if (civ) rate += balance.civs[civ].gather?.[res] ?? 0;
  if (u.carry?.res !== res) u.carry = { res, amount: 0 };
  const take = Math.min(g.rate * rate * TICK, g.carry - u.carry.amount, node ? node.left : Infinity);
  u.carry.amount += take;
  if (node) {
    node.left -= take;
    if (node.left <= 1e-9) { s.nodes.delete(id); s.blocked[node.at.y * s.size + node.at.x] = 0; }
  }
  if (u.carry.amount >= g.carry - 1e-9) { u.carry.amount = g.carry; goHome(s, u, homes, id, u.order.manual); }
}

function deliver(s: GameState, u: Unit): void {
  if (u.order.t !== 'deliver') return;
  const { back, manual: byHand } = u.order, home = s.buildings.get(u.order.building);
  if (!home || !u.carry) { u.order = { t: 'idle' }; return; }
  if (gapTo(u.pos, home) > DROP_REACH) {
    if (moveToward(s, u, middle(home), DROP_REACH) && gapTo(u.pos, home) > DROP_REACH) u.order = { t: 'idle' };
    return;
  }
  unload(s, u);
  u.order = back !== undefined && (s.nodes.has(back) || s.buildings.has(back)) ? { t: 'gather', node: back, manual: byHand } : { t: 'idle' };
}

export { KIND as NODE_OF };
