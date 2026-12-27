// Who the player meets: a name for each match and how long the search for them takes.

import data from '../../data/opponents.json' with { type: 'json' };

import { CIVS } from '../sim/civs';
import type { Civ } from '../sim/types';
import { guiseLook, guiseName, LONGEST_GUISE } from '../net/guises';
import type { Look } from '../net/look';

/** The longest a search may take, in seconds. */
export const LONGEST_SEARCH = data.wait.longest;
/** Seconds the found opponent stays on the screen before the match. */
export const FOUND_FOR = data.found;
const KEY = 'tres-eras.adversarios', TRIES = 60;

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
  return {
    name() {
      let n = '';
      for (let i = 0; i < TRIES; i++) { n = guiseName(rng); if (n.length <= LONGEST_GUISE && !met.includes(n.toLowerCase())) break; }
      met.push(n.toLowerCase()); met = met.slice(-data.remember);
      try { store.setItem(KEY, JSON.stringify(met)); } catch { /* remembered for this visit only */ }
      return n;
    },
    look: () => guiseLook(rng),
    civ: () => CIVS[Math.floor(rng() * CIVS.length)],
    wait: () => data.wait.shortest + rng() * (data.wait.longest - data.wait.shortest),
  };
}
