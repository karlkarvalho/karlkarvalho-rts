// What a finger on the map means: who it chooses, and what it orders them to do.

import { balance } from '../sim/balance';
import type { Building, Command, EntityId, Unit, UnitKind, Vec } from '../sim/types';
import type { PlayerView } from '../sim/vision';

const GROUP = 6; // tiles round a soldier that come along with it
const REACH = 0.8; // tiles a finger covers when nobody says how many

/** What is under a finger. */
export type Pick = { t: 'unit' | 'building'; id: EntityId; mine: boolean } | { t: 'ground'; at: Vec };

const over = (b: Building, at: Vec): boolean => { const n = balance.buildings[b.kind].size; return at.x >= b.at.x && at.y >= b.at.y && at.x < b.at.x + n && at.y < b.at.y + n; };
const near = <T>(all: Iterable<T>, where: (t: T) => Vec, at: Vec, reach: number): T | null => {
  let best: T | null = null, d = reach;
  for (const x of all) { const p = where(x), q = Math.hypot(p.x - at.x, p.y - at.y); if (q <= d) { d = q; best = x; } }
  return best;
};

/** The nearest place on the map, for touches beyond its edge. */
const inside = (n: number, size: number): number => Math.min(size - 0.5, Math.max(0.5, n));

/** What a touch at a point of the map lands on; `reach` is a finger's width in tiles. */
export function pick(v: PlayerView, at: Vec, reach = REACH): Pick {
  const u = near(v.units, x => x.pos, at, reach);
  if (u) return { t: 'unit', id: u.id, mine: u.owner === v.me.id };
  const b = v.buildings.find(x => over(x, at));
  return b ? { t: 'building', id: b.id, mine: b.owner === v.me.id } : { t: 'ground', at };
}

/** The soldiers a touched one brings along; a villager comes alone. */
export function groupAround(v: PlayerView, u: Unit): EntityId[] {
  if (u.kind === 'villager') return [u.id];
  return v.units.filter(x => x.owner === v.me.id && x.kind !== 'villager' && Math.hypot(x.pos.x - u.pos.x, x.pos.y - u.pos.y) <= GROUP).map(x => x.id);
}

/** All of the player's units of a kind on the screen. */
export function sameKind(v: PlayerView, kind: UnitKind, onScreen: (p: Vec) => boolean): EntityId[] {
  return v.units.filter(u => u.owner === v.me.id && u.kind === kind && onScreen(u.pos)).map(u => u.id);
}

/** The order a touch gives to the chosen, or null when it gives none. */
export function orderFor(v: PlayerView, sel: ReadonlySet<EntityId>, at: Vec, reach = REACH): Command | null {
  const chosen = v.units.filter(u => u.owner === v.me.id && sel.has(u.id));
  if (!chosen.length) return null;
  const units = chosen.map(u => u.id), workers = chosen.filter(u => u.kind === 'villager').map(u => u.id), p = pick(v, at, reach);
  const friend = (owner: number): boolean => owner === v.me.id || v.others.find(o => o.id === owner)?.team === v.me.team;
  if (p.t === 'unit') { const u = v.units.find(x => x.id === p.id)!; return friend(u.owner) ? null : { t: 'attack', units, target: u.id }; }
  if (p.t === 'building') {
    const b = v.buildings.find(x => x.id === p.id)!;
    if (!friend(b.owner)) return { t: 'attack', units, target: b.id };
    if (!workers.length || !p.mine) return null;
    if (b.progress < 1 || b.hp < balance.buildings[b.kind].hp) return { t: 'repair', building: b.id, units: workers };
    return b.kind === 'farm' ? { t: 'gather', units: workers, node: b.id } : null;
  }
  const prize = workers.length < units.length ? near(v.fortune.prizes, x => x.at, at, Math.max(reach, 1.3)) : null;
  if (prize) return { t: 'move', units, to: { ...prize.at }, prize: prize.id };
  const n = workers.length ? near(v.nodes, x => ({ x: x.at.x + 0.5, y: x.at.y + 0.5 }), at, Math.max(reach, 0.75)) : null;
  return n ? { t: 'gather', units: workers, node: n.id } : { t: 'move', units, to: { x: inside(at.x, v.size), y: inside(at.y, v.size) } };
}
