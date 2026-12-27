import { describe, expect, it } from 'vitest';
import { type Plan, PLANS } from '../../src/bot/bot';
import { balance } from '../../src/sim/balance';
import { CIVS } from '../../src/sim/civs';
import type { Ask } from './match';
import { at as share, playAll } from './play';

/** Plays them all; every one has to come to an end by itself. */
async function settled(ask: Ask) { return (await playAll(ask)).map(g => { if (!g.result) throw new Error(`the match on map ${g.seed} never ended`); return { ...g, result: g.result }; }); }
const MATCHES = Number(process.env.MATCHES ?? 200);

describe('bots against bots', () => {
  it('play matches that mostly last 8 to 12 minutes and that no plan dominates', async () => {
    const games = await settled({ matches: MATCHES, players: 2 });
    expect(games).toHaveLength(MATCHES);
    const lengths = games.map(g => g.minutes), reasons: Record<string, number> = {}, versus: Record<string, number> = {};
    const won: Record<Plan, number> = { rush: 0, fastCastle: 0, boom: 0 }, played = { ...won };
    for (const { plans, result } of games) {
      reasons[result.reason] = (reasons[result.reason] ?? 0) + 1;
      if (plans[0] === plans[1]) continue;
      for (const p of plans) played[p]++;
      if (!result.winners.length) continue;
      const w = plans[result.winners[0]], l = plans[1 - result.winners[0]];
      won[w]++; versus[`${w}>${l}`] = (versus[`${w}>${l}`] ?? 0) + 1;
    }
    const at = (q: number): number => share(lengths, q);
    const rates = Object.fromEntries(PLANS.map(p => [p, +(won[p] / played[p]).toFixed(2)]));
    const early = lengths.filter(m => m < 5).length / MATCHES, firstSide = games.filter(g => g.result.winners[0] === 0).length / MATCHES;
    console.log(JSON.stringify({ minutes: { p5: at(0.05), p25: at(0.25), median: at(0.5), p75: at(0.75) }, early, reasons, rates, versus, firstSide }));
    expect(at(0.5)).toBeGreaterThanOrEqual(8);
    expect(at(0.5)).toBeLessThanOrEqual(12);
    expect(early).toBeLessThan(0.05);
    for (const p of PLANS) expect(rates[p]).toBeLessThanOrEqual(0.6);
  });

  it('give every civilization about the same share of the wins', async () => {
    const games = await settled({ matches: Number(process.env.CIV_MATCHES ?? 1296), players: 2, civs: true }), won: Record<string, number> = {}, played: Record<string, number> = {}, versus: Record<string, number> = {};
    for (const g of games) { for (const c of g.civs) played[c!] = (played[c!] ?? 0) + 1; for (const w of g.result.winners) { won[g.civs[w]!] = (won[g.civs[w]!] ?? 0) + 1; const k = `${g.civs[w]}>${g.civs[1 - w]}`; versus[k] = (versus[k] ?? 0) + 1; } }
    const rates = Object.fromEntries(CIVS.map(c => [c, +((won[c] ?? 0) / played[c]).toFixed(2)]));
    console.log(JSON.stringify({ civs: rates, versus, median: share(games.map(g => g.minutes), 0.5) }));
    for (const c of CIVS) { expect(rates[c]).toBeGreaterThanOrEqual(0.42); expect(rates[c]).toBeLessThanOrEqual(0.58); }
  });

  it('play better the higher their level, so that a player always has somebody near their own', async () => {
    const { levels, usual } = balance.bot, rates: number[] = [];
    for (let k = 0; k < levels.length; k++) {
      if (k === usual) { rates.push(0.5); continue; }
      const games = await settled({ matches: Number(process.env.LEVEL_MATCHES ?? 180), players: 2, levels: [k, usual] });
      rates.push(+(games.filter(g => g.result.winners.some(w => g.levels![w] === k)).length / games.length).toFixed(2));
    }
    console.log(JSON.stringify({ againstTheUsual: rates }));
    for (let k = 1; k < rates.length; k++) expect(rates[k]).toBeGreaterThan(rates[k - 1]);
    expect(rates[0]).toBeLessThan(0.35); expect(rates.at(-1)!).toBeGreaterThan(0.6);
  });

  it('give each of three and of four places a fair share of the wins', async () => {
    for (const players of [3, 4]) {
      const games = await settled({ matches: Math.round(MATCHES * 0.6), players }), wins = new Array<number>(players).fill(0), gold = new Array<number>(players).fill(0);
      for (const g of games) { for (const w of g.result.winners) wins[w]++; g.mined.forEach((n, i) => { gold[i] += n / games.length; }); }
      const rates = wins.map(n => +(n / games.length).toFixed(2)), lengths = games.map(g => g.minutes);
      console.log(JSON.stringify({ players, rates, gold: gold.map(Math.round), minutes: { p5: share(lengths, 0.05), median: share(lengths, 0.5) }, conquest: games.filter(g => g.result.reason === 'conquest').length / games.length }));
      expect(Math.max(...rates)).toBeLessThan(1.6 / players);
    }
  });
});
