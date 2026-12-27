// What a match of four costs the server and the network, from its start to its end.
import { expect, it } from 'vitest';
import data from '../../data/online.json' with { type: 'json' };
import { createMatch } from '../../server/match';
import { newBot, PLANS } from '../../src/bot/bot';
import { balance } from '../../src/sim/balance';
import { addUnit } from '../../src/sim/map';
import { viewFor } from '../../src/sim/vision';

it('twelve matches of four fit in one processor', () => {
  const m = createMatch({ seed: 9, seats: [0, 1, 2, 3].map(team => ({ team, bot: false })) }), players = m.state.players.map(p => newBot(PLANS[p.id % 3], p.id)), took: number[] = []; let bytes = 0, n = 0;
  m.state.players.forEach(p => m.loaded(p.id));
  while (!m.state.result && took.length < 7300) {
    // Played by bots from outside, so that the server is measured with four people and no bots.
    if (m.state.tick % 10 === 0) players.forEach((b, p) => { if (m.state.players[p].alive) for (const c of b.think(viewFor(m.state, p))) m.order(p, ++n, c); });
    const t = performance.now(); m.step(); const texts = m.state.players.map(p => JSON.stringify(m.news(p.id))); took.push(performance.now() - t); bytes += texts.reduce((a, x) => a + x.length, 0);
  }
  const sorted = [...took].sort((a, b) => a - b), mean = took.reduce((a, b) => a + b, 0) / took.length, high = sorted[Math.floor(took.length * 0.99)];
  console.log(`${took.length} steps: ${mean.toFixed(2)} ms each, 99% under ${high.toFixed(2)} ms, longest ${sorted.at(-1)!.toFixed(1)} ms; ${(bytes / 4 / took.length * 10 / 1024).toFixed(1)} KB a second to each phone`);
  expect(bytes / 4 / took.length * 10 / 1024).toBeLessThan(15);
  // A processor in the cloud is taken to be half as fast as this one.
  expect(mean * 2 * data.matches).toBeLessThan(100);
});

it('nor does everybody with every place taken, half of them fighting, ask for more', () => {
  const m = createMatch({ seed: 9, seats: [0, 1, 2, 3].map(team => ({ team, bot: false })) }), s = m.state, half = balance.popMax / 2, took: number[] = []; let bytes = 0;
  const kinds = ['spearman', 'archer', 'knight'] as const, middle = s.size / 2;
  for (const p of s.players) for (let i = 0; i < balance.popMax; i++) {
    if (i < half) addUnit(s, p.id, 'villager', { x: p.base.x - 4 + (i % 8), y: p.base.y + 3 + Math.floor(i / 8) });
    else addUnit(s, p.id, kinds[i % 3], { x: middle + (p.id % 2 ? 4 : -4) + (i % 8) * 0.6, y: middle + (p.id > 1 ? 4 : -4) + Math.floor(i / 8) * 0.6 }).order = { t: 'attackMove', to: { x: middle, y: middle } };
  }
  s.players.forEach(p => m.loaded(p.id));
  for (let i = 0; i < 600 && !s.result; i++) { const t = performance.now(); m.step(); const texts = s.players.map(p => JSON.stringify(m.news(p.id))); took.push(performance.now() - t); bytes += texts.reduce((a, x) => a + x.length, 0); }
  const mean = took.reduce((a, b) => a + b, 0) / took.length;
  console.log(`full: ${took.length} steps, ${mean.toFixed(2)} ms each, longest ${Math.max(...took).toFixed(1)} ms; ${(bytes / 4 / took.length * 10 / 1024).toFixed(1)} KB a second to each phone`);
  expect(mean * 2 * data.matches).toBeLessThan(100);
});
