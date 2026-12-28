// Whether there will be another match against the same opponent, told by the server or, when
// the opponent is the computer, played out as people do: some ask, some take a moment, some leave.

import { asked, unasked } from '../net/rematch';

/** Nobody has asked; I have; they have; they are gone; it begins. */
export type RematchState = 'open' | 'asked' | 'wanted' | 'alone' | 'on';
/** The rematch of one match. */
export interface Rematch {
  readonly state: RematchState;
  /** I want one. */
  ask(): void;
  /** They want one, or have left. */
  hear(what: 'wants' | 'alone'): void;
  update(dt: number): void;
}

/** `played` true when the other side is to be played here. */
export function createRematch(played: boolean, rng: () => number = Math.random): Rematch {
  let state: RematchState = 'open', answer = Infinity, { asks, leaves } = played ? unasked(rng) : { asks: Infinity, leaves: Infinity };
  return {
    get state() { return state; },
    ask() { if (state === 'wanted') state = 'on'; else if (state === 'open') { state = 'asked'; if (played) ({ agrees: answer, leaves } = asked(rng)); } },
    hear(what) { if (state === 'on') return; if (what === 'alone') state = 'alone'; else state = state === 'asked' ? 'on' : 'wanted'; },
    update(dt) {
      answer -= dt; asks -= dt; leaves -= dt;
      if (state === 'asked' && answer <= 0) state = 'on'; else if ((state === 'open' || state === 'asked') && leaves <= 0) state = 'alone'; else if (state === 'open' && asks <= 0) state = 'wanted';
    },
  };
}
