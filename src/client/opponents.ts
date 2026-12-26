// Who the player meets: a name for each match and how long the search for them takes.

import data from '../../data/opponents.json' with { type: 'json' };

import { CIVS } from '../sim/civs';
import type { Civ } from '../sim/types';
import { CHOICES, type Look, LOOK_PARTS, PLAIN } from '../net/look';

/** The longest a search may take, in seconds. */
export const LONGEST_SEARCH = data.wait.longest;
/** Seconds the found opponent stays on the screen before the match. */
export const FOUND_FOR = data.found;
const DRESSED = 0.55; // how many of them have changed something
const KEY = 'tres-eras.adversarios', TRIES = 60, LONGEST_NAME = 14;

/** Finds opponents for one player. */
export interface Opponents {
  /** A name this player has not met lately. */
  name(): string;
  /** How this one's town looks: most have changed nothing yet. */
  look(): Look;
  /** Which civilization they play. */
  civ(): Civ;
  /** Seconds the next search takes. */
  wait(): number;
}

/** `store` remembers who was met between visits; `rng` gives numbers from 0 to 1. */
export function createOpponents(store: Pick<Storage, 'getItem' | 'setItem'>, rng: () => number = Math.random): Opponents {
  let met: string[] = [];
  try { const kept: unknown = JSON.parse(store.getItem(KEY) ?? '[]'); if (Array.isArray(kept)) met = kept.filter(x => typeof x === 'string'); } catch { /* nothing remembered: start afresh */ }
  const of = (list: readonly string[]): string => list[Math.floor(rng() * list.length)], number = (): string => String(1 + Math.floor(rng() * 99));
  // The ways people write their names: plain with a number, with a surname, a nickname, all in small letters.
  const ways: (() => string)[] = [
    () => of(data.first) + number(), () => `${of(data.first)}_${number()}`, () => (of(data.first) + of(data.surname)).toLowerCase(),
    () => `${of(data.first).toLowerCase()}.${of(data.surname)}`, () => `${of(data.first).toLowerCase()}${number()}`,
    () => of(data.nick) + of(data.tail), () => of(data.nick) + number(), () => `${of(data.nick)}_${of(data.first)}`,
  ];
  return {
    name() {
      let n = '';
      for (let i = 0; i < TRIES; i++) { n = ways[Math.floor(rng() * ways.length)](); if (n.length <= LONGEST_NAME && !met.includes(n.toLowerCase())) break; }
      met.push(n.toLowerCase()); met = met.slice(-data.remember);
      try { store.setItem(KEY, JSON.stringify(met)); } catch { /* remembered for this visit only */ }
      return n;
    },
    look() { const out = { ...PLAIN }; if (rng() < DRESSED) for (const p of LOOK_PARTS) if (rng() < 0.6) out[p] = of(CHOICES[p].map(c => c.id)); return out; },
    civ: () => CIVS[Math.floor(rng() * CIVS.length)],
    wait: () => data.wait.shortest + rng() * (data.wait.longest - data.wait.shortest),
  };
}
