// One step of a whole match, in a fixed order.

import { applyCommand } from './commands';
import { stepCombat } from './combat';
import { stepConstruction } from './construction';
import { stepEconomy } from './economy';
import { newGame } from './map';
import { stepMarches } from './march';
import { separate } from './movement';
import { stepProduction } from './production';
import { stepFortune } from './fortune';
import { stepHeal } from './heal';
import { stepRelic } from './relic';
import { checkEnd } from './scoring';
import type { Command, GameState, PlayerId, Reason } from './types';
import { updateVision } from './vision';
import { stepWarCry } from './warcry';

const LOOK_EVERY = 5; // steps between two looks round

/** A new match, ready to play and to be seen. */
export function startGame(opts: Parameters<typeof newGame>[0]): GameState {
  const s = newGame(opts);
  updateVision(s);
  return s;
}

/** Moves a match on by one step, first carrying out the orders given; tells why each was refused, or null. */
export function step(s: GameState, commands: { player: PlayerId; command: Command }[]): (Reason | null)[] {
  if (s.result) return commands.map(() => 'gameOver');
  s.events = [];
  const standing = s.players.filter(p => p.alive).length, answers = commands.map(({ player, command }) => applyCommand(s, player, command));
  if (s.result) { updateVision(s); return answers; }
  stepProduction(s);
  stepConstruction(s);
  stepEconomy(s);
  stepCombat(s, stepMarches(s));
  stepHeal(s);
  separate(s);
  stepWarCry(s);
  stepFortune(s);
  stepRelic(s);
  s.tick++;
  checkEnd(s);
  // Whoever has just fallen sees at once what they may see from now on.
  if (s.tick % LOOK_EVERY === 0 || s.result || s.players.filter(p => p.alive).length < standing) updateVision(s);
  return answers;
}
