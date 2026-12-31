// How good the opponents from Jogar should be: a number that follows the player's own results,
// so that most matches are close. Nothing on the screen ever speaks of it.

import data from '../../data/progress.json' with { type: 'json' };
import { balance } from '../sim/balance';

const KEY = 'tres-eras.ritmo';
/** Follows how the player does. */
export interface Skill {
  /** The level of the next opponent, as in balance.bot.levels. */
  readonly level: number;
  /** The same, in parts of a level. */
  readonly exact: number;
  /** Becomes what an account has kept. */
  set(x: number): void;
  /** Counts a match that is over. */
  add(o: { won: boolean; seconds: number }): void;
}

/** Reads what is kept on this phone; `played` is how many matches there were before levels began. */
export function createSkill(store: Pick<Storage, 'getItem' | 'setItem'>, played = 0): Skill {
  const top = balance.bot.levels.length - 1, inside = (x: number): number => Math.max(0, Math.min(top, x)), { win, easyWin, easyBefore, loss } = data.skill;
  let now = played > 0 ? balance.bot.usual - 1 : 0;
  try { const raw = store.getItem(KEY); if (raw && Number.isFinite(Number(raw))) now = inside(Number(raw)); } catch { /* then it starts afresh */ }
  const save = (): void => { try { store.setItem(KEY, String(now)); } catch { /* kept for this visit only */ } };
  return {
    get exact() { return now; }, set(x) { now = inside(x); save(); },
    get level() { return Math.floor(now + 1e-9); },
    add(o) {
      now = inside(now + (!o.won ? -loss : o.seconds < easyBefore ? easyWin : win));
      save();
    },
  };
}
