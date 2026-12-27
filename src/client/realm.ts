// What a player's realm has grown to: from a camp to an empire, by their level alone. It is only
// a name to be proud of; no rule looks at it.

import data from '../../data/progress.json' with { type: 'json' };

/** Every size a realm can have, from the smallest. */
export type RealmId = 'camp' | 'hamlet' | 'town' | 'stronghold' | 'city' | 'county' | 'duchy' | 'kingdom' | 'empire';
/** A size, and the level it takes. */
export interface Realm { id: RealmId; level: number }
/** The realm of a level, and what it grows to next; null for the largest. */
export function realmOf(level: number): { now: Realm; next: Realm | null } {
  const all = data.realms as Realm[], i = all.findLastIndex(r => r.level <= level);
  return { now: all[Math.max(0, i)], next: all[i + 1] ?? null };
}
