// Healing at home: the wounded get better near their team's Town Centre or Castle
// while no enemy is near. Nothing is remembered: it is all read off where things stand.

import { balance, TICK } from './balance';
import { gapTo } from './economy';
import { maxHealth } from './map';
import type { GameState } from './types';

/** One step of healing. */
export function stepHeal(s: GameState): void {
  const { rate, radius, calmRadius, at } = balance.heal;
  // Only what is finished counts, for the enemy too: a site costs next to nothing to mark, and the wounded cannot see it from this far.
  const buildings = [...s.buildings.values()].filter(b => b.progress >= 1), homes = buildings.filter(b => at.includes(b.kind));
  const soldiers = [...s.units.values()].filter(u => u.kind !== 'villager');
  for (const u of s.units.values()) {
    const p = s.players[u.owner], full = maxHealth(p, u.kind);
    if (!p.alive || u.hp >= full) continue;
    const ours = (owner: number): boolean => s.players[owner].team === p.team;
    if (!homes.some(b => ours(b.owner) && gapTo(u.pos, b) <= radius)) continue;
    if (soldiers.some(e => !ours(e.owner) && Math.hypot(e.pos.x - u.pos.x, e.pos.y - u.pos.y) <= calmRadius)) continue;
    if (buildings.some(b => !ours(b.owner) && gapTo(u.pos, b) <= calmRadius)) continue;
    u.hp = Math.min(full, u.hp + full * rate * TICK);
  }
}
