// Plays some of the simulation's matches. bots.sim.ts bundles this file and runs
// several copies at once, each with its own share of the seeds.
import { parentPort, workerData } from 'node:worker_threads';
import { botOrders, newBot, type Plan, PLANS } from '../../src/bot/bot';
import { TICK } from '../../src/sim/balance';
import { startGame, step } from '../../src/sim/step';
import type { Result } from '../../src/sim/types';

/** One match, played to its end. */
export interface Played { plans: [Plan, Plan]; minutes: number; result: Result; ages: number[] }

/** Every pair of plans, sides swapped. */
const PAIRS = PLANS.flatMap(a => PLANS.map((b): [Plan, Plan] => [a, b]));

function play(i: number): Played {
  const plans = PAIRS[i % PAIRS.length], s = startGame({ seed: i + 1, players: [{ team: 0, bot: true }, { team: 1, bot: true }] });
  const bots = new Map(plans.map((p, k) => [k, newBot(p, i * 2 + k)]));
  while (!s.result) step(s, botOrders(s, bots));
  return { plans, minutes: s.tick * TICK / 60, result: s.result, ages: s.players.map(p => p.age) };
}

const { from, every, matches } = workerData as { from: number; every: number; matches: number };
for (let i = from; i < matches; i += every) parentPort!.postMessage(play(i));
