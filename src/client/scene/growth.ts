// A town coming into a new age: its buildings change one by one, from the Town Centre outwards.
// Which age each is shown in, and how high it hops, worked out from the view and the match's time.

import feel from '../../../data/town_feel.json';
import { balance } from '../../sim/balance';
import type { Age, Building, EntityId, PlayerId } from '../../sim/types';
import type { PlayerView } from '../../sim/vision';

type Seen = PlayerView['buildings'][number];
/** Follows every town of a match. */
export interface Growth {
  /** Looks at the match again; gives the buildings that have just changed. */
  look(v: PlayerView, seconds: number): Seen[];
  /** The age a building is shown in, and how far into its hop it is, 0 to 1 and back. */
  of(b: Pick<Building, 'id' | 'owner'>, seconds: number): { age: Age; hop: number };
}

/** `calm` when the player asked for less movement: nothing hops then. */
export function createGrowth(calm: () => boolean): Growth {
  const ages = new Map<PlayerId, Age>(), due = new Map<EntityId, { at: number; from: Age; told: boolean }>();
  const { seconds: whole, hop, away } = feel.growth;
  let last = NaN;
  return {
    look(v, seconds) {
      const back = !(seconds >= last && seconds - last < away); last = seconds; // just come, or come back: all is as it is
      if (back) due.clear();
      for (const p of [v.me, ...v.others]) {
        const was = ages.get(p.id); ages.set(p.id, p.age);
        if (back || was === undefined || p.age <= was) continue;
        const town = v.buildings.filter(b => b.owner === p.id && b.progress >= 1), far = (b: Seen): number => b.kind === 'townCenter' ? 0 : Math.hypot(b.at.x + balance.buildings[b.kind].size / 2 - p.base.x, b.at.y + balance.buildings[b.kind].size / 2 - p.base.y);
        const most = Math.max(1, ...town.map(far));
        for (const b of town) due.set(b.id, { at: seconds + far(b) / most * (whole - hop), from: was, told: false });
      }
      const changed: Seen[] = [];
      if (due.size) for (const b of v.buildings) { const d = due.get(b.id); if (d && !d.told && seconds >= d.at) { d.told = true; changed.push(b); } }
      for (const [id, d] of due) if (seconds > d.at + hop) due.delete(id);
      return changed;
    },
    of(b, seconds) {
      const age = ages.get(b.owner) ?? 0, d = due.get(b.id); if (!d) return { age, hop: 0 };
      if (seconds < d.at) return { age: d.from, hop: 0 };
      const t = (seconds - d.at) / hop; return { age, hop: calm() || t >= 1 ? 0 : Math.sin(t * Math.PI) };
    },
  };
}
