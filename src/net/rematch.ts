// How the computer takes a rematch, as people do: some ask for one, some take a moment, some leave.
// The server plays it so in a match from Jogar, and the page in one without a server.

import data from '../../data/progress.json' with { type: 'json' };

const D = data.rematch;
const between = ([a, b]: number[], rng: () => number): number => a + rng() * (b - a);

/** Seconds from the end of the match until it asks for another by itself, or leaves; never both. */
export function unasked(rng: () => number): { asks: number; leaves: number } {
  const kind = rng();
  return { asks: kind < D.asks_first ? between(D.asks_after, rng) : Infinity, leaves: kind >= 1 - D.leaves ? between(D.leaves_after, rng) : Infinity };
}
/** The same once the player has asked: seconds until it agrees, or leaves. */
export function asked(rng: () => number): { agrees: number; leaves: number } {
  const no = rng() < D.refuses, after = between(D.answer, rng);
  return { agrees: no ? Infinity : after, leaves: no ? after : Infinity };
}
