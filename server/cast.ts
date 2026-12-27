// The standing cast the computer plays as: the same opponents for everyone, each with a strength and points of its own. Pure.

import data from '../data/ranking.json' with { type: 'json' };
import { guiseLook, guiseName, LONGEST_GUISE } from '../src/net/guises';
import type { Look } from '../src/net/look';
import { cleanName } from '../src/net/names';
import { CIVS } from '../src/sim/civs';
import { makeRng } from '../src/sim/rng';
import type { Civ } from '../src/sim/types';

export interface Member { id: string; name: string; look: Look; civ: Civ; level: number; points: number }
/** `day`: the last day the points have drifted to. */
export interface CastDoc { day: number; members: Member[] }

const cast = data.cast;

/** The same cast every time: `day` is only where its drift starts counting from, the points are not moved up to it. */
export function newCast(day: number): CastDoc {
  const rng = makeRng(cast.seed), taken = new Set<string>();
  const name = (): string => {
    for (;;) {
      const n = guiseName(rng);
      if (n.length <= LONGEST_GUISE && cleanName(n) === n && !taken.has(n.toLowerCase())) { taken.add(n.toLowerCase()); return n; }
    }
  };
  const members = Array.from({ length: cast.size }, (_, i): Member => {
    const level = i % cast.home.length;
    return { id: `c${i}`, name: name(), look: guiseLook(rng), civ: CIVS[Math.floor(rng() * CIVS.length)], level, points: cast.home[level] + Math.round((rng() * 2 - 1) * cast.spread) };
  });
  return { day, members };
}

/** Moves everyone's points for each day gone by, a little at random and back towards their strength; says whether any had. */
export function drift(c: CastDoc, today: number): boolean {
  if (today <= c.day) return false;
  while (c.day < today) {
    const rng = makeRng(cast.seed + ++c.day);
    for (const m of c.members) m.points += Math.round((cast.home[m.level] - m.points) * cast.pull + (rng() * 2 - 1) * cast.drift);
  }
  return true;
}

/** One of those nearest in points that `me` has not met lately, or of the nearest of all when met them all; the first match ever is against the weakest. */
export function pick(c: CastDoc, me: { points: number; counted: number; met: { id: string }[] }, rng: () => number): Member {
  const far = (m: Member) => Math.abs(m.points - me.points);
  const open = c.members.filter((m) => me.counted > 0 || m.level === 0), unmet = open.filter((m) => !me.met.some((x) => x.id === m.id));
  const near = (unmet.length ? unmet : open).sort((a, b) => far(a) - far(b)).slice(0, cast.nearest);
  return near[Math.floor(rng() * near.length)];
}
