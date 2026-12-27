// The first match teaches by doing: one thing at a time, each gone as soon as it is done,
// however it was done. Nothing is locked meanwhile, and it can be sent away.

import { roleOf } from '../sim/civs';
import { attacking } from '../sim/commands';
import type { BuildingKind, UnitKind } from '../sim/types';
import type { PlayerView } from '../sim/vision';

/** What the player is being shown, in order. */
export const LESSONS = ['villager', 'house', 'barracks', 'spearmen', 'feudal', 'relic', 'attack', 'cry'] as const;
/** One of them. */
export type Lesson = typeof LESSONS[number];
/** The guide of one match. */
export interface Guide {
  /** What is being shown; null when there is no more. */
  readonly now: Lesson | null;
  /** Looks at the match again; true when it moved on. */
  look(v: PlayerView): boolean;
}

const SPEARMEN = 3;
const mine = (v: PlayerView, k: BuildingKind): number => v.buildings.filter(b => b.owner === v.me.id && b.kind === k).length;
const waiting = (v: PlayerView, k: UnitKind): number => v.buildings.reduce((n, b) => n + (b.owner === v.me.id ? b.queue.filter(q => roleOf(q.kind) === k).length : 0), 0);
const LEARNT: Record<Lesson, (v: PlayerView) => boolean> = {
  villager: v => v.me.stats.villagers + waiting(v, 'villager') >= 1,
  house: v => mine(v, 'house') >= 1,
  barracks: v => mine(v, 'barracks') >= 1,
  spearmen: v => v.me.stats.soldiers + waiting(v, 'spearman') >= SPEARMEN,
  feudal: v => v.me.age >= 1 || v.me.ageLeft !== null,
  relic: v => v.relic.owner === v.me.id,
  attack: v => v.me.stats.defeated + v.me.stats.razed > 0 || v.units.some(u => u.owner === v.me.id && attacking(u) && Math.hypot(u.pos.x - v.me.base.x, u.pos.y - v.me.base.y) > 14),
  cry: v => v.me.cry.ready > 0,
};

/** Begins at the first lesson. */
export function createGuide(): Guide {
  let at = 0, cried = false; // a cry leaves no trace once it has recharged
  return {
    get now() { return LESSONS[at] ?? null; },
    look(v) {
      const was = at; cried ||= LEARNT.cry(v);
      while (at < LESSONS.length && (LESSONS[at] === 'cry' ? cried : LEARNT[LESSONS[at]](v))) at++;
      return at !== was;
    },
  };
}
