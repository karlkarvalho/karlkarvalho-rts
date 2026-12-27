// The relic in the middle of the map: hold the ground round it alone for a while and it pays gold.

import { balance, TICK } from './balance';
import type { GameState, PlayerId, Vec } from './types';

/** The teams with soldiers near a point, each with its first player there. */
export function present(s: GameState, at: Vec, radius: number): Map<number, PlayerId> {
  const there = new Map<number, PlayerId>();
  for (const u of s.units.values()) if (u.kind !== 'villager' && Math.hypot(u.pos.x - at.x, u.pos.y - at.y) <= radius) {
    const team = s.players[u.owner].team;
    there.set(team, Math.min(there.get(team) ?? Infinity, u.owner));
  }
  return there;
}
/** Who holds the ground round a point with no enemy on it, or null. */
export function alone(s: GameState, at: Vec, radius: number): PlayerId | null { const t = present(s, at, radius); return t.size === 1 ? [...t.values()][0] : null; }

/** One step of taking and holding the relic. */
export function stepRelic(s: GameState): void {
  const { radius, seconds, goldPerSecond, pointsPerSecond } = balance.relic, r = s.relic, more = s.fortune.blessed > 0 ? balance.fortune.blessing.times : 1;
  const by = alone(s, r.at, radius);
  if (by === null || (r.owner !== null && s.players[r.owner].team === s.players[by].team)) r.claim = null;
  else {
    if (!r.claim || s.players[r.claim.by].team !== s.players[by].team) r.claim = { by, left: seconds };
    r.claim.left -= TICK;
    if (r.claim.left <= 1e-9) {
      r.owner = by; r.claim = null;
      s.events.push({ t: 'relic', at: { ...r.at }, player: by });
    }
  }
  if (r.owner === null) return;
  const team = s.players.filter(p => p.team === s.players[r.owner!].team && p.alive);
  if (!team.length) { r.owner = null; return; }
  if (!s.players[r.owner].alive) r.owner = team[0].id;
  for (const p of team) p.res.gold += goldPerSecond * more * TICK / team.length;
  s.players[r.owner].score.relic += pointsPerSecond * more * TICK;
}
