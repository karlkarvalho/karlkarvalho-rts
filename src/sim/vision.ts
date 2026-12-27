// What each player can see, and the one view of the match a player is ever given.

import { balance, TICK } from './balance';
import { popCap, popUsed } from './construction';
import { footprint, middle } from './map';
import { total } from './scoring';
import { crying } from './warcry';
import type { Age, Building, Civ, GameEvent, GameState, Player, PlayerId, Prize, ResourceNode, Result, Stats, Unit, Vec } from './types';

const SITE = 1; // tiles seen round a building under way: marking one out is no way to spy

/** All a player may know of a match. The client and the bot see nothing else. */
export interface PlayerView {
  tick: number; size: number; theme: GameState['theme'];
  me: Omit<Player, 'bot'>; popCap: number; pop: number;
  others: { id: PlayerId; team: number; civ: Civ | null; age: Age; alive: boolean; score: number; base: Vec; crying: boolean }[];
  units: Unit[]; buildings: (Building & { stale: boolean })[]; nodes: ResourceNode[];
  relic: GameState['relic']; fortune: { prizes: Prize[]; blessed: number }; visible: Uint8Array; events: GameEvent[]; result: Result | null;
  /** Everyone's figures by player number, once it is over. */
  stats: Stats[] | null;
}

/** Works out sight afresh, and what each player remembers of enemy buildings. */
export function updateVision(s: GameState): void {
  const n = s.size, grids = new Map<number, Uint8Array>();
  for (const p of s.players) if (!grids.has(p.team)) grids.set(p.team, new Uint8Array(n * n));
  const light = (g: Uint8Array, at: Vec, r: number): void => {
    for (let y = Math.max(0, Math.floor(at.y - r)); y <= Math.min(n - 1, at.y + r); y++) {
      const w = Math.sqrt(Math.max(0, r * r - (y + 0.5 - at.y) ** 2));
      const x0 = Math.max(0, Math.floor(at.x - w)), x1 = Math.min(n - 1, Math.floor(at.x + w));
      g.fill(1, y * n + x0, y * n + x1 + 1);
    }
  };
  for (const u of s.units.values()) light(grids.get(s.players[u.owner].team)!, u.pos, balance.units[u.kind].vision);
  for (const b of s.buildings.values()) light(grids.get(s.players[b.owner].team)!, middle(b), (b.progress < 1 ? SITE : balance.buildings[b.kind].vision) + balance.buildings[b.kind].size / 2);
  // Nothing is hidden from a fallen team, nor from anyone once it is over.
  for (const [team, g] of grids) if (s.result || !s.players.some(p => p.alive && p.team === team)) g.fill(1);
  for (const p of s.players) {
    const g = grids.get(p.team)!;
    p.visible.set(g);
    for (let i = 0; i < g.length; i++) if (g[i]) p.explored[i] = 1;
    for (const b of s.buildings.values()) if (s.players[b.owner].team !== p.team && sees(p, b, n)) p.seenBuildings.set(b.id, { ...b, at: { ...b.at }, queue: [] });
    for (const [id, b] of p.seenBuildings) if (!s.buildings.has(id) && sees(p, b, n)) p.seenBuildings.delete(id);
  }
}

const sees = (p: Player, b: Building, n: number): boolean => footprint(b).some(c => p.visible[c.y * n + c.x] === 1);
const PUBLIC = new Set<GameEvent['t']>(['age', 'relic', 'fortune', 'prize']);

/** A copy of everything a player may know right now. */
export function viewFor(s: GameState, id: PlayerId): PlayerView {
  const p = s.players[id], n = s.size;
  const lit = (v: Vec): boolean => p.visible[Math.floor(v.y) * n + Math.floor(v.x)] === 1;
  const friend = (o: PlayerId): boolean => s.players[o].team === p.team;
  const buildings: PlayerView['buildings'] = [];
  for (const b of s.buildings.values()) {
    if (friend(b.owner)) buildings.push({ ...b, queue: b.queue.map(q => ({ ...q })), stale: false });
    else if (sees(p, b, n)) buildings.push({ ...b, queue: [], stale: false });
  }
  for (const b of p.seenBuildings.values()) if (!buildings.some(x => x.id === b.id)) buildings.push({ ...b, stale: true });
  // A cry is told by the soldiers who have it, so an enemy's takes seeing one of them.
  const heard = (o: Player): boolean => crying(o) && (friend(o.id) || [...s.units.values()].some(u => u.owner === o.id && u.kind !== 'villager' && lit(u.pos)));
  const { bot: _, ...mine } = p; // who plays with whom is nobody's business
  return {
    tick: s.tick, size: n, theme: s.theme,
    me: { ...mine, cry: { ...p.cry }, res: { ...p.res }, score: { ...p.score }, stats: { ...p.stats, gathered: { ...p.stats.gathered } }, upgrades: [...p.upgrades], researching: p.researching.map(r => ({ ...r })) },
    popCap: popCap(s, id), pop: popUsed(s, id),
    others: s.players.filter(o => o.id !== id).map(o => ({ id: o.id, team: o.team, civ: o.civ, age: o.age, alive: o.alive, score: Math.round(total(o)), base: o.base, crying: heard(o) })),
    units: [...s.units.values()].filter(u => friend(u.owner) || lit(u.pos)).map(u => ({ ...u, pos: { ...u.pos }, carry: u.carry && { ...u.carry } })),
    buildings, nodes: [...s.nodes.values()].map(x => ({ ...x })),
    relic: { ...s.relic, claim: s.relic.claim && { ...s.relic.claim } },
    fortune: { prizes: s.fortune.prizes.map(({ way: _, ...x }) => ({ ...x, at: { ...x.at }, claim: x.claim && { ...x.claim } })), blessed: s.fortune.blessed }, visible: p.visible.slice(),
    events: s.events.filter(e => PUBLIC.has(e.t) || (e.player !== undefined && friend(e.player)) || lit(e.at)),
    result: s.result, stats: s.result && s.players.map(o => ({ ...o.stats, gathered: { ...o.stats.gathered } })),
  };
}
