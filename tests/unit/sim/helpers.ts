// Small worlds for the rules' tests: an open map with nothing on it but what a test adds.
import { newGame } from '../../../src/sim/map';
import type { GameState, PlayerId, Unit } from '../../../src/sim/types';

/** Two players (or as many teams as given) on an empty, fully seen map; Town Centres kept unless asked. */
export function arena(opts: { teams?: number[]; keepBases?: boolean; seed?: number } = {}): GameState {
  const teams = opts.teams ?? [0, 1];
  const s = newGame({ seed: opts.seed ?? 1, players: teams.map(team => ({ team, bot: false })) });
  s.units.clear(); s.nodes.clear(); s.blocked.fill(0);
  if (!opts.keepBases) s.buildings.clear();
  else for (const b of s.buildings.values()) for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) s.blocked[(b.at.y + y) * s.size + b.at.x + x] = 1;
  for (const p of s.players) { p.explored.fill(1); p.visible.fill(1); }
  return s;
}

/** A player's living units. */
export const unitsOf = (s: GameState, p: PlayerId): Unit[] => [...s.units.values()].filter(u => u.owner === p);

/** Gives a player plenty of everything. */
export function rich(s: GameState, p: PlayerId, n = 100000): void { s.players[p].res = { food: n, wood: n, gold: n }; }

/** The whole state as text, to compare two moments of a match. */
export function snapshot(s: GameState): string {
  return JSON.stringify(s, (_, v) => v instanceof Map ? [...v.entries()] : v instanceof Uint8Array ? Array.from(v).join('') : v);
}
