// One step of a whole match, in a fixed order.

import { applyCommand } from './commands';
import { stepCombat } from './combat';
import { stepConstruction } from './construction';
import { stepEconomy } from './economy';
import { newGame } from './map';
import { separate } from './movement';
import { stepProduction } from './production';
import { stepRelic } from './relic';
import { checkEnd } from './scoring';
import type { Command, GameState, PlayerId } from './types';
import { updateVision } from './vision';

const LOOK_EVERY = 5; // steps between two looks round

/** A new match, ready to play and to be seen. */
export function startGame(opts: Parameters<typeof newGame>[0]): GameState {
  const s = newGame(opts);
  updateVision(s);
  return s;
}

/** Moves a match on by one step, first carrying out the orders given. */
export function step(s: GameState, commands: { player: PlayerId; command: Command }[]): void {
  if (s.result) return;
  s.events = [];
  for (const { player, command } of commands) applyCommand(s, player, command);
  if (s.result) return;
  stepProduction(s);
  stepConstruction(s);
  stepEconomy(s);
  stepCombat(s);
  separate(s);
  stepRelic(s);
  s.tick++;
  if (s.tick % LOOK_EVERY === 0) updateVision(s);
  checkEnd(s);
}
