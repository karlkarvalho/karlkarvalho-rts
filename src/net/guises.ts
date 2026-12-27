// A made-up player: a name written as people write theirs, and a town dressed as theirs would be. Pure: the caller brings the luck.

import data from '../../data/opponents.json' with { type: 'json' };
import { CHOICES, type Look, LOOK_PARTS, PLAIN } from './look';

/** The longest name one goes by; `guiseName` can write longer ones, for the caller to turn down. */
export const LONGEST_GUISE = 14;
const DRESSED = 0.55; // how many of them have changed something

const of = (list: readonly string[], rng: () => number): string => list[Math.floor(rng() * list.length)];

export function guiseName(rng: () => number): string {
  const first = () => of(data.first, rng), surname = () => of(data.surname, rng), nick = () => of(data.nick, rng), number = () => String(1 + Math.floor(rng() * 99));
  // The ways people write their names: plain with a number, with a surname, a nickname, all in small letters.
  const ways: (() => string)[] = [
    () => first() + number(), () => `${first()}_${number()}`, () => (first() + surname()).toLowerCase(),
    () => `${first().toLowerCase()}.${surname()}`, () => `${first().toLowerCase()}${number()}`,
    () => nick() + of(data.tail, rng), () => nick() + number(), () => `${nick()}_${first()}`,
  ];
  return ways[Math.floor(rng() * ways.length)]();
}

/** How a town looks: most have changed nothing yet. */
export function guiseLook(rng: () => number): Look {
  const out = { ...PLAIN };
  if (rng() < DRESSED) for (const p of LOOK_PARTS) if (rng() < 0.6) out[p] = of(CHOICES[p].map((c) => c.id), rng);
  return out;
}
