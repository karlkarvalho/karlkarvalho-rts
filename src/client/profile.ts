// What a player has done over all their matches, kept on the phone alone. What it opens is
// only for show: a player at level one plays with exactly the same rules as any other.

import data from '../../data/progress.json' with { type: 'json' };
import { CHOICES, cleanLook, type Look, LOOK_PARTS, PLAIN } from '../net/look';
import { CIVS, cleanCiv } from '../sim/civs';
import type { Civ, Result } from '../sim/types';

const KEY = 'tres-eras.perfil';
/** What is kept. */
export interface Kept { xp: number; played: number; won: number; challenges: number; best: number; fastest: number | null; run: number; longestRun: number; look: Look; civ: Civ }
/** One match, as the profile counts it. */
export interface Outcome { won: boolean; resigned: boolean; points: number; seconds: number; challenges: number }
/** What a match gave. */
export interface Gain { xp: number; from: Level; to: Level; /** What the new levels opened. */ opened: { part: keyof Look; id: string }[]; /** Records just beaten. */ records: ('best' | 'fastest')[] }
/** A level, how far into it, and how much it takes to the next. */
export interface Level { level: number; into: number; need: number }
/** The player's profile. */
export interface Profile {
  readonly now: Readonly<Kept>;
  readonly level: Level;
  /** Counts a match that is over. */
  add(o: Outcome): Gain;
  /** Becomes what an account has kept. */
  set(k: Kept): void;
  /** Whether a choice is open at this level. */
  open(part: keyof Look, id: string): boolean;
  /** Takes a choice; false when it is still closed. */
  wear(part: keyof Look, id: string): boolean;
  /** Takes a civilization for the next matches; all are open from the start. */
  side(civ: Civ): void;
}

/** The level that so many points of experience make. */
export function levelOf(xp: number): Level {
  let level = 1, left = Math.max(0, xp), need = data.level.first;
  while (left >= need) { left -= need; level++; need = data.level.first + data.level.more * (level - 1); }
  return { level, into: left, need };
}
/** The experience a match gives. One given up at once gives nothing for having been played. */
export function worth(o: Outcome): number {
  const played = o.seconds >= data.xp.shortest;
  return Math.round(o.points / data.xp.points_per_xp) + (played ? data.xp.challenge * o.challenges : 0) + (played && !o.resigned ? data.xp.play : 0) + (played && o.won ? data.xp.win : 0);
}

/** Why a match ended, for this player: only whoever gave up is told so. */
export function endedBy(reason: Result['reason'], won: boolean, gaveUp: boolean): Result['reason'] { return reason === 'resign' && !won && !gaveUp ? 'conquest' : reason; }

const fresh = (): Kept => ({ xp: 0, played: 0, won: 0, challenges: 0, best: 0, fastest: null, run: 0, longestRun: 0, look: { ...PLAIN }, civ: CIVS[0] });

/** Reads the profile kept on this phone, or starts one. */
export function createProfile(store: Pick<Storage, 'getItem' | 'setItem'>): Profile {
  const now = fresh();
  try {
    const raw = JSON.parse(store.getItem(KEY) ?? '{}') as Record<string, unknown>, count = (x: unknown): number => typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.min(1e9, Math.floor(x)) : 0;
    for (const k of ['xp', 'played', 'won', 'challenges', 'best', 'run', 'longestRun'] as const) now[k] = count(raw[k]);
    now.fastest = count(raw.fastest) || null; now.look = cleanLook(raw.look); now.civ = cleanCiv(raw.civ) ?? CIVS[0];
  } catch { /* unreadable: start afresh */ }
  const save = (): void => { try { store.setItem(KEY, JSON.stringify(now)); } catch { /* kept for this visit only */ } };
  const open = (part: keyof Look, id: string): boolean => { const c = CHOICES[part].find(x => x.id === id); return !!c && c.level <= levelOf(now.xp).level; };
  const dress = (): void => { for (const p of LOOK_PARTS) if (!open(p, now.look[p])) now.look[p] = PLAIN[p]; };
  dress();
  return {
    now, open, get level() { return levelOf(now.xp); },
    add(o) {
      const from = levelOf(now.xp), xp = worth(o), records: Gain['records'] = [];
      now.xp += xp; now.played++; now.challenges += o.challenges;
      if (o.won) { now.won++; now.run++; now.longestRun = Math.max(now.longestRun, now.run); } else now.run = 0;
      if (o.points > now.best) { if (now.best) records.push('best'); now.best = o.points; }
      if (o.won && o.seconds >= data.xp.shortest && (now.fastest === null || o.seconds < now.fastest)) { if (now.fastest !== null) records.push('fastest'); now.fastest = Math.floor(o.seconds); }
      save();
      const to = levelOf(now.xp);
      return { xp, from, to, records, opened: LOOK_PARTS.flatMap(part => CHOICES[part].filter(c => c.level > from.level && c.level <= to.level).map(c => ({ part, id: c.id }))) };
    },
    set({ xp, played, won, challenges, best, fastest, run, longestRun, look, civ }) { Object.assign(now, { xp, played, won, challenges, best, fastest, run, longestRun, look: { ...look }, civ }); dress(); save(); },
    wear(part, id) { if (!open(part, id)) return false; now.look = { ...now.look, [part]: id }; save(); return true; },
    side(civ) { now.civ = civ; save(); },
  };
}
