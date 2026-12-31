// The challenge of the day: one map, one commander to beat and one aim, the same for everyone and worked out
// from the date alone, so that it needs no server. The phone keeps how many days in a row it was met.

import commanders from '../../data/commanders.json' with { type: 'json' };
import data from '../../data/progress.json' with { type: 'json' };
import type { Plan } from '../bot/bot';
import { CIVS } from '../sim/civs';
import { planOf } from '../session/localSession';
import { makeRng } from '../sim/rng';
import type { Civ } from '../sim/types';
import type { Goal } from './challenges';
import { CHOICES, type Look, PLAIN } from '../net/look';
import type { DailyKept } from '../net/progress';

const KEY = 'tres-eras.diario';
/** Every commander, each civilization's in turn. They are the game's own, and say so: nobody should take them for a person. */
const COMMANDERS = [0, 1, 2].flatMap(i => CIVS.map(civ => ({ civ, name: commanders[civ][i] }))), PACE = 5; // no two days in a row alike, all of them within twelve
const MONDAY = 4; // the first of all days was a Thursday
/** What a day asks for. */
export interface DayChallenge { day: number; date: Date; seed: number; goal: Goal; civ: Civ; /** How well the commander plays: harder towards Sunday. */ level: number; foe: { name: string; look: Look; civ: Civ; /** How the commander goes about it. */ plan: Plan } }
/** How the player stands with a day's challenge. */
export interface DayStanding { met: boolean; /** Days in a row, not yet lost. */ run: number; /** The day's best points. */ best: number }
/** What is kept of all of them. */
export interface Daily { of(day: number): DayStanding; /** Counts a match over. */ add(day: number, o: { met: boolean; points: number }): void; now(): DailyKept; /** Becomes what an account has kept. */ set(d: DailyKept): void }

/** A date's number, by the player's own calendar. */
export function dayOf(d: Date): number { return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000); }

/** The challenge of a day. */
export function dailyOf(day: number): DayChallenge {
  const rng = makeRng(day * 7919), utc = new Date(day * 86_400_000), { goals, levels } = data.daily;
  const seed = 1 + Math.floor(rng() * 1e9), civ = CIVS[Math.floor(rng() * CIVS.length)], who = COMMANDERS[day * PACE % COMMANDERS.length], flags = CHOICES.flag;
  return { day, date: new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate()), seed, civ, level: levels[(day - MONDAY) % 7], goal: goals[day * 3 % goals.length] as Goal, foe: { ...who, look: { ...PLAIN, flag: flags[Math.floor(rng() * flags.length)].id }, plan: planOf(seed) } };
}

/** Reads what is kept on this phone. */
export function createDaily(store: Pick<Storage, 'getItem' | 'setItem'>): Daily {
  const now = { last: 0, run: 0, day: 0, best: 0 };
  try { const raw = JSON.parse(store.getItem(KEY) ?? '{}') as Record<string, unknown>; for (const k of ['last', 'run', 'day', 'best'] as const) { const x = raw[k]; if (typeof x === 'number' && Number.isSafeInteger(x) && x > 0) now[k] = x; } } catch { /* starts afresh */ }
  const save = (): void => { try { store.setItem(KEY, JSON.stringify(now)); } catch { /* kept for this visit only */ } };
  return {
    now: () => ({ ...now }), set({ last, run, day, best }) { Object.assign(now, { last, run, day, best }); save(); },
    of: day => ({ met: now.last === day, run: day - now.last <= 1 ? now.run : 0, best: now.day === day ? now.best : 0 }),
    add(day, o) {
      if (day > now.day) { now.day = day; now.best = 0; }
      if (day === now.day) now.best = Math.max(now.best, o.points);
      if (o.met && day > now.last) { now.run = day - now.last === 1 ? now.run + 1 : 1; now.last = day; }
      save();
    },
  };
}
