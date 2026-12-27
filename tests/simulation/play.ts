// Plays whole matches between bots, shared out over the processor's cores but two.
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { build } from 'vite';
import type { Ask, Played } from './match';

const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

/** Plays every match asked for. */
export async function playAll(ask: Ask): Promise<Played[]> {
  const outDir = here(`../../node_modules/.cache/bot-matches-${ask.players}${ask.teams ? 't' : ''}${ask.civs ? 'c' : ''}${ask.levels?.join('') ?? ''}`);
  await build({ configFile: false, logLevel: 'error', build: { ssr: here('./match.ts'), outDir, emptyOutDir: true, rollupOptions: { output: { entryFileNames: 'match.mjs' } } } });
  const every = Math.max(1, availableParallelism() - 2), games: Played[] = [];
  await Promise.all(Array.from({ length: every }, (_, from) => new Promise<void>((ok, fail) => {
    const w = new Worker(`${outDir}/match.mjs`, { workerData: { from, every, ask } });
    w.on('message', (g: Played) => games.push(g)); w.on('error', fail); w.on('exit', () => ok());
  })));
  return games;
}
/** The value below which a share `q` of a list lies. */
export function at(list: number[], q: number): number { const s = [...list].sort((a, b) => a - b); return +s[Math.floor(q * (s.length - 1))].toFixed(1); }
