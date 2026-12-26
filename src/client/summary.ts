// A finished match as figures: what the last screen lists and the card to share shows.

import { TICK } from '../sim/balance';
import type { PlayerId } from '../sim/types';
import type { PlayerView } from '../sim/vision';

/** The figures of a match, in the order they are listed. */
export const FIGURES = ['total', 'gathered', 'villagers', 'soldiers', 'defeated', 'lost', 'built', 'razed'] as const;
/** One figure's name. */
export type Figure = typeof FIGURES[number];
/** A finished match, the winners first. */
export interface Summary {
  players: { id: PlayerId; name: string; me: boolean; won: boolean; points: number }[];
  /** Each figure for every player, in the same order; `best` marks who did best, when somebody did. */
  rows: { key: Figure; values: number[]; best: boolean[] }[];
  /** Minutes and seconds. */
  length: string;
  draw: boolean;
}

/** Reads the figures of a match that is over; `names` by player number. */
export function summary(v: PlayerView, names: readonly string[]): Summary {
  const winners = v.result?.winners ?? [], own = Math.round(Object.values(v.me.score).reduce((a, b) => a + b, 0)), seconds = Math.floor(v.tick * TICK + 1e-6);
  const players = [{ id: v.me.id, score: own }, ...v.others].map(p => ({ id: p.id, name: names[p.id] ?? '', me: p.id === v.me.id, won: winners.includes(p.id), points: p.score }))
    .sort((a, b) => Number(b.won) - Number(a.won) || b.points - a.points || a.id - b.id);
  const rows = FIGURES.map(key => {
    const values = players.map(p => {
      const s = v.stats?.[p.id]; if (key === 'total' || !s) return key === 'total' ? p.points : 0;
      return key === 'gathered' ? Math.round(s.gathered.food + s.gathered.wood + s.gathered.gold) : s[key];
    });
    const top = key === 'lost' ? Math.min(...values) : Math.max(...values), told = new Set(values).size > 1; // all the same: nobody stands out
    return { key, values, best: values.map(x => told && x === top) };
  });
  return { players, rows, length: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`, draw: !winners.length };
}
