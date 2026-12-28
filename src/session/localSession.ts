// A match against the bot, run in the page.

import { botOrders, newBot, type Plan, PLANS } from '../bot/bot';
import { speakUp, type Talker } from '../bot/talk';
import type { Saying } from '../net/protocol';
import { balance, TICK } from '../sim/balance';
import { applyCommand, checkCommand } from '../sim/commands';
import { makeRng } from '../sim/rng';
import { startGame, step } from '../sim/step';
import type { Civ, Command, GameEvent, GameState } from '../sim/types';
import { type PlayerView, updateVision, viewFor } from '../sim/vision';
import type { Session } from './session';

const WATCH = 5; // steps between two looks at a match gone through again
const LONGEST = 0.25; // seconds a single update may move: a stall never fast-forwards the match

/** How a match can be gone on with later: what the player ordered, and when. */
export interface Line {
  /** Told of every order taken, with the step it came before. */
  told?(tick: number, c: Command): void;
  /** Goes through these orders again, up to a step; `watch` sees the match on the way. */
  past?: { orders: readonly (readonly [number, Command])[]; until: number; watch?(v: PlayerView): void };
  /** Who speaks for the bot, and what is told of what they say. */
  talk?: { talker: Talker; said(what: Saying): void };
}

/** How the bot of a map plays: the same for the same map. */
export function planOf(seed: number): Plan { return PLANS[Math.floor(makeRng(seed)() * PLANS.length)]; }

/** Starts a match of one person against one bot; `prepare` sets a check's scene before the first step, `level` is how well the bot plays, `civs` are the two sides' civilizations, `me` the person's place, `line` keeps or restores its course. */
export function localSession(seed: number, prepare?: (s: GameState) => void, level = balance.bot.usual, civs: readonly (Civ | null)[] = [], me: 0 | 1 = 0, line: Line = {}): Session {
  const s = startGame({ seed, players: [0, 1].map(i => ({ team: i, bot: i !== me, civ: civs[i] })) });
  if (prepare) { prepare(s); updateVision(s); }
  const bots = new Map([[1 - me, newBot(planOf(seed), seed, level)]]);
  // In the dark a tree or a mine stays as it was last seen, or a shrinking one would tell who is at it.
  const nodes = new Map([...s.nodes.values()].map(n => [n.id, { ...n }]));
  function remember(): void {
    const lit = s.players[me].visible;
    for (const [id, n] of nodes) if (lit[n.at.y * s.size + n.at.x]) { const real = s.nodes.get(id); if (real) n.left = real.left; else nodes.delete(id); }
  }
  const see = (): PlayerView => { remember(); return { ...viewFor(s, me), nodes: [...nodes.values()].map(n => ({ ...n })) }; };
  if (line.past) {
    const { orders, until } = line.past; let next = 0;
    while (s.tick < until && !s.result) {
      while (next < orders.length && orders[next][0] <= s.tick) applyCommand(s, me, orders[next++][1]);
      step(s, botOrders(s, bots)); remember();
      if (s.tick % WATCH === 0) line.past.watch?.(see());
    }
    while (next < orders.length) applyCommand(s, me, orders[next++][1]);
  }
  let now = see(), before = now, fresh = true, acc = 0, paused = false, events: GameEvent[] = [];
  return {
    me,
    // Carried out at once, so two quick taps never spend the same money twice.
    send(c) {
      const seenEvents = s.events.length, bad = applyCommand(s, me, c);
      if (!bad) { line.told?.(s.tick, c); fresh = false; events.push(...s.events.slice(seenEvents)); }
      return bad;
    },
    check: c => checkCommand(s, me, c),
    view() { if (!fresh) { now = see(); fresh = true; } return now; },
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
        now = see(); fresh = true;
        events.push(...now.events);
        const what = line.talk && speakUp(s, 1 - me, line.talk.talker); if (what) line.talk!.said(what);
      }
    },
    told(what) { line.talk?.talker.hear(what, s.tick * TICK); },
    pause(on) { paused = on; },
    dispose() { paused = true; events = []; },
  };
}
