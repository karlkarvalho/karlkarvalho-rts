import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { build } from 'vite';
import { describe, expect, it } from 'vitest';
import { type Plan, PLANS } from '../../src/bot/bot';
import type { Played } from './match';

const MATCHES = Number(process.env.MATCHES ?? 200);
const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

/** Plays every match, shared out over the processor's cores but two. */
async function playAll(): Promise<Played[]> {
  const outDir = here('../../node_modules/.cache/bot-matches');
  await build({ configFile: false, logLevel: 'error', build: { ssr: here('./match.ts'), outDir, emptyOutDir: true, rollupOptions: { output: { entryFileNames: 'match.mjs' } } } });
  const every = Math.max(1, availableParallelism() - 2), games: Played[] = [];
  await Promise.all(Array.from({ length: every }, (_, from) => new Promise<void>((ok, fail) => {
    const w = new Worker(`${outDir}/match.mjs`, { workerData: { from, every, matches: MATCHES } });
    w.on('message', (g: Played) => games.push(g)); w.on('error', fail); w.on('exit', () => ok());
  })));
  return games;
}

describe('bots against bots', () => {
  it('play matches of 8 to 12 minutes that no plan dominates', async () => {
    const games = await playAll();
    expect(games).toHaveLength(MATCHES);
    const lengths = games.map(g => g.minutes).sort((a, b) => a - b), reasons: Record<string, number> = {}, versus: Record<string, number> = {};
    const won: Record<Plan, number> = { rush: 0, fastCastle: 0, boom: 0 }, played = { ...won };
    for (const { plans, result } of games) {
      reasons[result.reason] = (reasons[result.reason] ?? 0) + 1;
      if (plans[0] === plans[1]) continue;
      for (const p of plans) played[p]++;
      if (!result.winners.length) continue;
      const w = plans[result.winners[0]], l = plans[1 - result.winners[0]];
      won[w]++; versus[`${w}>${l}`] = (versus[`${w}>${l}`] ?? 0) + 1;
    }
    const at = (q: number): number => +lengths[Math.floor(q * (lengths.length - 1))].toFixed(1);
    const rates = Object.fromEntries(PLANS.map(p => [p, +(won[p] / played[p]).toFixed(2)]));
    const early = lengths.filter(m => m < 5).length / MATCHES, firstSide = games.filter(g => g.result.winners[0] === 0).length / MATCHES;
    console.log(JSON.stringify({ minutes: { p5: at(0.05), p25: at(0.25), median: at(0.5), p75: at(0.75) }, early, reasons, rates, versus, firstSide }));
    expect(at(0.5)).toBeGreaterThanOrEqual(8);
    expect(at(0.5)).toBeLessThanOrEqual(12);
    expect(early).toBeLessThan(0.05);
    for (const p of PLANS) expect(rates[p]).toBeLessThanOrEqual(0.6);
  });
});
