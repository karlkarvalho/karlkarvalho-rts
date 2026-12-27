// The three small aims of each match: one of the town, one of war, one against the clock.

import data from '../../data/progress.json' with { type: 'json' };
import { TICK } from '../sim/balance';
import type { Stats } from '../sim/types';
import type { PlayerView } from '../sim/vision';

/** A challenge's id, as in data/progress.json. */
export type ChallengeId = 'villagers' | 'gathered' | 'built' | 'castle' | 'soldiers' | 'defeated' | 'razed' | 'hold' | 'relicBy' | 'feudalBy' | 'castleBy' | 'winBy';
/** An aim, as in data/progress.json: how much of it, and by what second. */
export interface Goal { id: ChallengeId; goal: number; by?: number }
/** How one stands. `gone` when its time has passed. */
export interface Standing { id: ChallengeId; goal: number; by: number | null; value: number; done: boolean; gone: boolean }
/** Follows the three of a match. */
export interface Challenges {
  readonly list: readonly Standing[];
  /** Looks at the match again; gives those just met. */
  look(v: PlayerView): Standing[];
}

const GROUPS = ['town', 'war', 'pace'] as const;

/** Picks three with `rng`, none of those in `last`, and follows them; `only` names the three instead. */
export function createChallenges(rng: () => number, last: readonly ChallengeId[] = [], only: readonly ChallengeId[] = []): Challenges {
  return follow(GROUPS.map((g, i) => {
    const all = data.challenges.filter(c => c.group === g && !last.includes(c.id as ChallengeId));
    return (data.challenges.find(x => x.id === only[i]) ?? all[Math.floor(rng() * all.length)]) as Goal;
  }));
}

/** Follows the aims given. */
export function follow(goals: readonly Goal[]): Challenges {
  const list: Standing[] = goals.map(c => ({ id: c.id, goal: c.goal, by: c.by ?? null, value: 0, done: false, gone: false }));
  let held = 0, before = 0;
  const value = (id: ChallengeId, v: PlayerView): number => {
    const s: Stats = v.me.stats;
    switch (id) {
      case 'gathered': return s.gathered.food + s.gathered.wood + s.gathered.gold;
      case 'castle': return v.buildings.some(b => b.owner === v.me.id && b.kind === 'castle' && b.progress >= 1) ? 1 : 0;
      case 'hold': return held;
      case 'relicBy': return v.relic.owner === v.me.id ? 1 : 0;
      case 'feudalBy': return v.me.age >= 1 ? 1 : 0;
      case 'winBy': return v.result?.winners.includes(v.me.id) ? 1 : 0;
      case 'castleBy': return v.me.age >= 2 ? 1 : 0;
      default: return s[id];
    }
  };
  return {
    list,
    look(v) {
      const t = v.tick * TICK; if (v.relic.owner === v.me.id) held += Math.max(0, t - before); before = t;
      const met: Standing[] = [];
      for (const c of list) {
        if (c.done || c.gone) continue;
        c.value = Math.min(c.goal, Math.floor(value(c.id, v)));
        if (c.value >= c.goal && (c.by === null || t <= c.by)) { c.done = true; met.push(c); } else if (c.by !== null && t > c.by || v.result || !v.me.alive) c.gone = true;
      }
      return met;
    },
  };
}
