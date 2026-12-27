// The sums of the league: Elo points, the leagues they fall in, and what a match that counts moves.

import data from '../data/ranking.json' with { type: 'json' };

export type League = 'iron' | 'bronze' | 'silver' | 'gold' | 'diamond' | 'legend';
/** `league` null and `left` > 0 while still to be placed; `next`: the points of the league above, null in the last. */
export interface Standing { points: number; league: League | null; left: number; next: number | null }

/** Why a match did not move someone's points. */
export type Why = 'short' | 'same' | 'away' | 'off';
/** One side of a match as it stood before it; `weight` fixes how much it moves, for the cast. */
export interface Side { points: number; counted: number; met: { id: string; day: number }[]; id: string; weight?: number }
export interface Ended { winner: 0 | 1 | null; seconds: number; resigned: 0 | 1 | null; awayAtEnd: [boolean, boolean]; day: number }
/** One side after the match: its points, and whether the match counts for it. */
export interface Moved { points: number; counts: boolean; won: boolean; why?: Why }

const leagues = data.leagues as { id: League; from: number }[];

export function leagueOf(points: number): League {
  return (leagues.findLast((l) => points >= l.from) ?? leagues[0]).id;
}

export function standing({ points, counted }: { points: number; counted: number }): Standing {
  const left = Math.max(0, data.placement - counted);
  if (left) return { points, league: null, left, next: null };
  return { points, league: leagueOf(points), left, next: leagues.find((l) => l.from > points)?.from ?? null };
}

/** What a finished match moves, for each side; the sides themselves are left as they were. */
export function settle(two: [Side, Side], e: Ended): [Moved, Moved] {
  const today = (a: Side, b: Side) => a.met.filter((m) => m.id === b.id && m.day === e.day).length;
  const same = Math.max(today(two[0], two[1]), today(two[1], two[0])) >= data.sameADay;
  const short = e.resigned !== null && e.seconds < data.short;
  const move = (i: 0 | 1): Moved => {
    const me = two[i], other = two[1 - i];
    const won = e.winner === i;
    // Nothing for quitting early to hand over, nor for a win the stand-in got while the player was gone.
    const why: Why | undefined = same ? 'same' : short && e.resigned !== i ? 'short' : won && e.awayAtEnd[i] ? 'away' : undefined;
    if (why) return { points: me.points, counts: false, won: false, why };
    const expected = 1 / (1 + 10 ** ((other.points - me.points) / data.scale));
    const result = e.winner === null ? 0.5 : won ? 1 : 0;
    const weight = me.weight ?? (me.counted < data.placement ? data.weight.placement : data.weight.usual);
    return { points: Math.max(0, me.points + Math.round(weight * (result - expected))), counts: true, won };
  };
  return [move(0), move(1)];
}
