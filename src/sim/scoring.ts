// Points, elimination and how a match ends.

import { balance } from './balance';
import { removeBuilding } from './construction';
import { middle } from './map';
import type { GameState, Player, PlayerId, Result } from './types';

/** A player's points. */
export function total(p: Player): number { return p.score.economy + p.score.military + p.score.ages + p.score.relic; }

/** A team's points, its fallen members' included. */
export function teamTotal(s: GameState, team: number): number {
  return s.players.reduce((n, p) => n + (p.team === team ? total(p) : 0), 0);
}

/** Puts a player out: all they had falls, and whoever did it scores the Town Centre alone. */
export function eliminate(s: GameState, p: PlayerId, by: PlayerId | null): void {
  if (!s.players[p].alive) return;
  s.players[p].alive = false;
  for (const u of [...s.units.values()]) if (u.owner === p) {
    s.units.delete(u.id);
    s.events.push({ t: 'death', at: { ...u.pos }, player: p, entity: u.id, kind: u.kind });
  }
  for (const b of [...s.buildings.values()]) if (b.owner === p) {
    removeBuilding(s, b);
    s.events.push({ t: 'collapse', at: middle(b), player: p, entity: b.id, kind: b.kind });
  }
  for (const m of [...s.marches.values()]) if (m.owner === p) s.marches.delete(m.id);
  // The fall is known to all, so nobody goes on remembering what stood there.
  for (const o of s.players) for (const [id, b] of o.seenBuildings) if (b.owner === p) o.seenBuildings.delete(id);
  if (by !== null) s.players[by].score.military += balance.score.townCenter;
}

/** Leaves the match: a bot takes the base over in a team, and it falls otherwise. */
export function resign(s: GameState, p: PlayerId): void {
  if (s.players.some(o => o.id !== p && o.alive && o.team === s.players[p].team)) { s.players[p].bot = true; return; }
  eliminate(s, p, null);
  checkEnd(s, 'resign');
}

/** Sets the result once only one team stands. There is no time limit: a match lasts until somebody is beaten. */
export function checkEnd(s: GameState, reason: Result['reason'] = 'conquest'): void {
  if (s.result) return;
  const standing = [...new Set(s.players.filter(p => p.alive).map(p => p.team))];
  const winners = (team: number | null): PlayerId[] => s.players.filter(p => p.team === team).map(p => p.id);
  if (standing.length === 1) s.result = { winners: winners(standing[0]), reason };
  else if (!standing.length) s.result = { winners: winners(best(s, [...new Set(s.players.map(p => p.team))])), reason };
}

/** The team with most points, then the healthiest Town Centres, or null for a draw. */
function best(s: GameState, teams: number[]): number | null {
  const health = (team: number): number => [...s.buildings.values()].reduce((n, b) => n + (b.kind === 'townCenter' && s.players[b.owner].team === team ? b.hp : 0), 0);
  const ranked = teams.map(team => ({ team, points: Math.round(teamTotal(s, team)), hp: Math.round(health(team)) }))
    .sort((a, b) => b.points - a.points || b.hp - a.hp);
  const [a, b] = ranked;
  return b && a.points === b.points && a.hp === b.hp ? null : a.team;
}
