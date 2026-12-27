import { expect, it } from 'vitest';
import { at, playAll } from './play';

// With no time limit, a match must still come to an end by itself.
it.each([['two', { players: 2 }, 120], ['three', { players: 3 }, 36], ['four', { players: 4 }, 30], ['two pairs', { players: 4, teams: true }, 30], ['two of the gentlest', { players: 2, levels: [0, 0] as [number, number] }, 48]] as const)('a match of %s ends with somebody beaten', async (name, ask, matches) => {
  const games = await playAll({ ...ask, matches }), lengths = games.map(g => g.minutes);
  console.log(JSON.stringify({ name, unfinished: games.filter(g => !g.result).length / matches, minutes: { p5: at(lengths, 0.05), median: at(lengths, 0.5), p90: at(lengths, 0.9), longest: at(lengths, 1) } }));
  expect(games.filter(g => !g.result)).toHaveLength(0);
  expect(at(lengths, 0.9)).toBeLessThan(40);
});
