// All that a player has done and chosen, as their account keeps it: cleaned when it comes from outside, and joined
// when a phone and the account each have their own. It opens looks for the town and nothing else, so a phone that
// lies about it wins nothing. The points of the league are not here: they never come from a phone.

import { balance } from '../sim/balance';
import { CIVS, cleanCiv } from '../sim/civs';
import type { Civ } from '../sim/types';
import { cleanLook, type Look } from './look';
import { cleanName } from './names';

/** The challenge of the day: the last day met and how many in a row; the last day played and its best points. */
export interface DailyKept { last: number; run: number; day: number; best: number }
/** `skill`: how good the opponents should be, from 0 up, in parts of a level. */
export interface Progress {
  xp: number; played: number; won: number; challenges: number; best: number; fastest: number | null; run: number; longestRun: number;
  look: Look; civ: Civ; name: string; skill: number; daily: DailyKept;
}

/** A count from outside: whole, and within reason. */
export const count = (x: unknown): number => typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.min(1e9, Math.floor(x)) : 0;
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** The progress in what came from outside, with whatever makes no sense put back to the start; null when it is none at all. */
export function cleanProgress(raw: unknown): Progress | null {
  if (!isObject(raw)) return null;
  const d = isObject(raw.daily) ? raw.daily : {}, top = balance.bot.levels.length - 1;
  return {
    xp: count(raw.xp), played: count(raw.played), won: count(raw.won), challenges: count(raw.challenges), best: count(raw.best),
    fastest: count(raw.fastest) || null, run: count(raw.run), longestRun: count(raw.longestRun),
    look: cleanLook(raw.look), civ: cleanCiv(raw.civ) ?? CIVS[0], name: cleanName(raw.name),
    skill: typeof raw.skill === 'number' && Number.isFinite(raw.skill) ? Math.max(0, Math.min(top, raw.skill)) : 0,
    daily: { last: count(d.last), run: count(d.run), day: count(d.day), best: count(d.best) },
  };
}

/** The later of the two days, and what goes with it; on the same day, the most. */
function daily(a: DailyKept, b: DailyKept): DailyKept {
  const met = a.last === b.last ? { last: a.last, run: Math.max(a.run, b.run) } : a.last > b.last ? { last: a.last, run: a.run } : { last: b.last, run: b.run };
  const played = a.day === b.day ? { day: a.day, best: Math.max(a.best, b.best) } : a.day > b.day ? { day: a.day, best: a.best } : { day: b.day, best: b.best };
  return { ...met, ...played };
}

/**
 * The progress of an account and of a phone made one: the best of each number, so that nobody loses any. What was
 * chosen, and what goes up and down, cannot be the best of two: it is the account's, or the phone's when `mine`,
 * that is, when the phone was already of this account and has news for it.
 */
export function mergeProgress(account: Progress | null, phone: Progress, mine: boolean): Progress {
  if (!account) return structuredClone(phone);
  const most = (k: 'xp' | 'played' | 'won' | 'challenges' | 'best' | 'longestRun'): number => Math.max(account[k], phone[k]);
  const { look, civ, run, skill } = mine ? phone : account, [first, second] = mine ? [phone, account] : [account, phone];
  return {
    xp: most('xp'), played: most('played'), won: most('won'), challenges: most('challenges'), best: most('best'), longestRun: most('longestRun'),
    fastest: account.fastest === null || phone.fastest === null ? account.fastest ?? phone.fastest : Math.min(account.fastest, phone.fastest),
    run, skill, civ, look: { ...look }, name: first.name || second.name, daily: daily(account.daily, phone.daily),
  };
}
