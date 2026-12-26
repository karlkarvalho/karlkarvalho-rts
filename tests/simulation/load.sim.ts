// What a match of four costs the server and the network, from its start to its end.
import { expect, it } from 'vitest';
import data from '../../data/online.json' with { type: 'json' };
import { createMatch } from '../../server/match';
import { newBot, PLANS } from '../../src/bot/bot';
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
  // A processor in the cloud is taken to be half as fast as this one.
  expect(mean * 2 * data.matches).toBeLessThan(100);
});
