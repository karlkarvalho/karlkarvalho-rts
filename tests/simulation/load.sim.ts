// What a match costs the server and the network, and what a step costs with every place taken.
import { expect, it, vi } from 'vitest';
import data from '../../data/online.json' with { type: 'json' };
import { createBook } from '../../server/book';
import { newCast } from '../../server/cast';
import { createLobby, type Line } from '../../server/lobby';
import { createMatch, type ServerMatch } from '../../server/match';
import { newBot, PLANS } from '../../src/bot/bot';
import { PLAIN } from '../../src/net/look';
import { PROTOCOL, type ToPage } from '../../src/net/protocol';
import { balance, TICK } from '../../src/sim/balance';
import { addUnit } from '../../src/sim/map';
import { makeRng } from '../../src/sim/rng';
import { viewFor } from '../../src/sim/vision';

/** The matches the lobby has set up, so that the person's side can be played from outside. */
const set = vi.hoisted((): ServerMatch[] => []);
vi.mock('../../server/match', async original => {
  const real = await original<typeof import('../../server/match')>();
  const { balance } = await import('../../src/sim/balance'), strongest = balance.bot.levels.length - 1;
  // Every computer in a rated match plays at its best, whoever of the cast it is.
  return { createMatch: (o: Parameters<typeof real.createMatch>[0]) => {
    const m = real.createMatch(o.rated ? { ...o, seats: o.seats.map(x => x.bot ? { ...x, level: strongest } : x) } : o);
    set.push(m); return m;
  } };
});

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

it('every place taken by a person against the strongest of the computer leaves room in each step', () => {
  const rng = makeRng(5), book = createBook(newCast(0), 0), many = data.matches, top = balance.bot.levels.length - 1;
  const lobby = createLobby(rng, book);
  const people = Array.from({ length: many }, (_, i) => {
    const token = `chave-de-carga-${i}-0000`, heard: { go?: Extract<ToPage, { t: 'go' }> } = {};
    const line: Line = { send: m => { JSON.stringify(m); if (m.t === 'go') heard.go = m; }, close: () => {} };
    // Nothing on record: a first match is never against a person, so every one of them gets the computer.
    book.learn(token, null);
    lobby.hear(line, { t: 'hi', v: PROTOCOL, token, name: `Pessoa${i}` });
    return { line, heard, n: 0 };
  });
  set.length = 0;
  for (const p of people) lobby.hear(p.line, { t: 'find' });
  for (let i = 0; i < 20 / TICK && people.some(p => !p.heard.go); i++) lobby.tick();
  expect(set).toHaveLength(many);
  // One person to a match: the bot that plays for them is matched to it by the order of the `go`.
  const sides = people.map((p, i) => ({ ...p, me: p.heard.go!.me, match: undefined as ServerMatch | undefined, brain: newBot(PLANS[i % 3], i + 1, top) }));
  const order = [...sides].sort((a, b) => a.heard.go!.id - b.heard.go!.id); order.forEach((x, i) => { x.match = set[i]; });
  for (const x of sides) lobby.hear(x.line, { t: 'loaded' });
  for (let i = 0; i < 20 / TICK && set.some(m => m.state.tick === 0); i++) lobby.tick();
  const took: number[] = [], steps = 300 / TICK;
  for (let i = 0; i < steps; i++) {
    for (const x of sides) { const s = x.match!.state; if (s.tick % 10 === 0 && !s.result) for (const c of x.brain.think(viewFor(s, x.me))) lobby.hear(x.line, { t: 'do', n: ++x.n, c }); }
    const t = performance.now(); lobby.tick(); took.push(performance.now() - t);
  }
  const sorted = [...took].sort((a, b) => a - b), mean = took.reduce((a, b) => a + b, 0) / took.length;
  console.log(`${many} matches against the computer: ${mean.toFixed(1)} ms a step, 99% under ${sorted[Math.floor(took.length * 0.99)].toFixed(1)} ms, longest ${sorted.at(-1)!.toFixed(1)} ms; ${lobby.size.matches} still going`);
  // Nobody's match ended: all of them were measured to the last step.
  expect(lobby.size.matches).toBe(many);
  expect(mean).toBeLessThan(TICK * 1000 * 0.4);
  expect(sorted.at(-1)).toBeLessThan(100);
});
