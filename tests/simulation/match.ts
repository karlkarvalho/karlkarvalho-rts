// Plays some of the simulation's matches. play.ts bundles this file and runs
// several copies at once, each with its own share of the seeds.
import { parentPort, workerData } from 'node:worker_threads';
import { botOrders, newBot, type Plan, PLANS } from '../../src/bot/bot';
import { TICK } from '../../src/sim/balance';
import { startGame, step } from '../../src/sim/step';
import { CIVS } from '../../src/sim/civs';
import type { Civ, Result } from '../../src/sim/types';

/** One match, played to its end. */
export interface Played { /** The map. */ seed: number; plans: Plan[]; minutes: number; /** Null when an hour was not enough. */ result: Result | null; ages: number[]; mined: number[]; levels?: number[]; civs: (Civ | null)[] }
/** What is asked of every copy; `players` on their own, or two against two. */
export interface Ask { matches: number; players: number; teams?: boolean; /** Every two different civilizations meet, sides swapped, with every pair of plans. */ civs?: boolean; /** How well the first and the second play. */ levels?: [number, number] }

/** Every pair of plans, sides swapped. */
const PAIRS = PLANS.flatMap(a => PLANS.map((b): Plan[] => [a, b]));

const MEET = CIVS.flatMap(a => CIVS.filter(b => b !== a).map((b): Civ[] => [a, b]));

function play(i: number, { players, teams, civs, levels }: Ask): Played {
  const plans = players === 2 ? PAIRS[i % PAIRS.length] : Array.from({ length: players }, (_, k) => PLANS[(i + k * (1 + Math.floor(i / 3) % 2)) % PLANS.length]);
  const sides: (Civ | null)[] = civs ? MEET[i % MEET.length] : plans.map(() => null);
  if (civs) plans.splice(0, 2, ...PAIRS[Math.floor(i / MEET.length) % PAIRS.length]);
  const s = startGame({ seed: i + 1, players: plans.map((_, k) => ({ team: teams ? Math.floor(k / 2) : k, bot: true, civ: sides[k] })) });
  const bots = new Map(plans.map((p, k) => [k, newBot(p, i * players + k, levels && k < 2 ? levels[i % 2 ? 1 - k : k] : undefined)]));
  while (!s.result && s.tick * TICK < 3600) step(s, botOrders(s, bots));
  return { seed: i + 1, plans, minutes: s.tick * TICK / 60, result: s.result, ages: s.players.map(p => p.age), mined: s.players.map(p => Math.round(p.stats.gathered.gold)), levels: levels && (i % 2 ? [levels[1], levels[0]] : levels), civs: sides };
}

const { from, every, ask } = workerData as { from: number; every: number; ask: Ask };
for (let i = from; i < ask.matches; i += every) parentPort!.postMessage(play(i, ask));
