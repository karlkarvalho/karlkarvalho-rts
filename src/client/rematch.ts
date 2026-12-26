// Whether there will be another match against the same opponent, told by the server or, when
// the opponent is the computer, played out as people do: some ask, some take a moment, some leave.

import data from '../../data/progress.json' with { type: 'json' };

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

const D = data.rematch;
/** `played` true when the other side is to be played here. */
export function createRematch(played: boolean, rng: () => number = Math.random): Rematch {
  let state: RematchState = 'open', answer = Infinity;
  const between = ([a, b]: number[]): number => a + rng() * (b - a), kind = rng();
  let asks = played && kind < D.asks_first ? between(D.asks_after) : Infinity, leaves = played && kind >= 1 - D.leaves ? between(D.leaves_after) : Infinity;
  return {
    get state() { return state; },
    ask() { if (state === 'wanted') state = 'on'; else if (state === 'open') { state = 'asked'; if (played) { if (rng() < D.refuses) leaves = between(D.answer); else { answer = between(D.answer); leaves = Infinity; } } } },
    hear(what) { if (state === 'on') return; if (what === 'alone') state = 'alone'; else state = state === 'asked' ? 'on' : 'wanted'; },
    update(dt) {
      answer -= dt; asks -= dt; leaves -= dt;
      if (state === 'asked' && answer <= 0) state = 'on'; else if ((state === 'open' || state === 'asked') && leaves <= 0) state = 'alone'; else if (state === 'open' && asks <= 0) state = 'wanted';
    },
  };
}
