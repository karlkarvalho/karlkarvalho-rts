// The war cry: for a while a player's soldiers hit harder and go faster. All it
// keeps is two countdowns on the player, so who is born during it has it too.

import { balance, TICK } from './balance';
import type { GameState, Player, Unit } from './types';

/** Whether a player's war cry is having its effect. */
export function crying(p: Pick<Player, 'cry'>): boolean { return p.cry.left > 1e-9; }

/** How fast a unit walks, in tiles a second. */
export function speedOf(s: Pick<GameState, 'players'>, u: Pick<Unit, 'kind' | 'owner'>): number {
  const { speed } = balance.units[u.kind];
  return u.kind !== 'villager' && crying(s.players[u.owner]) ? speed * (1 + balance.warCry.speed) : speed;
}

/** One step off both countdowns of every player. */
export function stepWarCry(s: GameState): void {
  for (const { cry } of s.players) { cry.left = less(cry.left); cry.ready = less(cry.ready); }
}

/** One step less, and exactly 0 at the end: counting in tenths leaves crumbs. */
const less = (seconds: number): number => seconds - TICK > 1e-9 ? seconds - TICK : 0;
