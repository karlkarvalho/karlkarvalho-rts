// A match against the bot, run in the page.

import { botOrders, newBot, PLANS } from '../bot/bot';
import { TICK } from '../sim/balance';
import { applyCommand, checkCommand } from '../sim/commands';
import { makeRng } from '../sim/rng';
import { startGame, step } from '../sim/step';
import type { Civ, GameEvent, GameState } from '../sim/types';
import { updateVision, viewFor } from '../sim/vision';
import type { Session } from './session';

const LONGEST = 0.25; // seconds a single update may move: a stall never fast-forwards the match

/** Starts a match of one person against one bot; `prepare` sets a check's scene before the first step, `gentle` goes easy on a newcomer, `civs` are the two sides' civilizations, `me` the person's place. */
export function localSession(seed: number, prepare?: (s: GameState) => void, gentle = false, civs: readonly (Civ | null)[] = [], me: 0 | 1 = 0): Session {
  const s = startGame({ seed, players: [0, 1].map(i => ({ team: i, bot: i !== me, civ: civs[i] })) });
  if (prepare) { prepare(s); updateVision(s); }
  const bots = new Map([[1 - me, newBot(PLANS[Math.floor(makeRng(seed)() * PLANS.length)], seed, gentle)]]);
  let now = viewFor(s, me), before = now, fresh = true, acc = 0, paused = false, events: GameEvent[] = [];
  return {
    me,
    // Carried out at once, so two quick taps never spend the same money twice.
    send(c) {
      const seenEvents = s.events.length, bad = applyCommand(s, me, c);
      if (!bad) { fresh = false; events.push(...s.events.slice(seenEvents)); }
      return bad;
    },
    check: c => checkCommand(s, me, c),
    view() { if (!fresh) { now = viewFor(s, me); fresh = true; } return now; },
    prevView: () => before,
    alpha: () => Math.min(acc / TICK, 0.999),
    takeEvents() { const out = events; events = []; return out; },
    update(dt) {
      if (paused || s.result) return;
      acc += Math.min(dt, LONGEST);
      while (acc >= TICK - 1e-9) {
        acc = Math.max(0, acc - TICK);
        before = this.view();
        step(s, botOrders(s, bots));
        now = viewFor(s, me); fresh = true;
        events.push(...now.events);
      }
    },
    pause(on) { paused = on; },
    dispose() { paused = true; events = []; },
  };
}
