// The standing cast the computer plays as: the same opponents for everyone, each with a strength and points of its own. Pure.

import names from '../data/opponents.json' with { type: 'json' };
import data from '../data/ranking.json' with { type: 'json' };
import { CHOICES, type Look, LOOK_PARTS, PLAIN } from '../src/net/look';
import { cleanName } from '../src/net/names';
import { CIVS } from '../src/sim/civs';
import { makeRng } from '../src/sim/rng';
import type { Civ } from '../src/sim/types';

export interface Member { id: string; name: string; look: Look; civ: Civ; level: number; points: number }
/** `day`: the last day the points have drifted to. */
export interface CastDoc { day: number; members: Member[] }

const cast = data.cast;
// As in src/client/opponents.ts: how many have changed something of their town, and the longest name they go by.
const DRESSED = 0.55, LONGEST_NAME = 14;

/** The same cast every time, as it stands on `day`. */
export function newCast(day: number): CastDoc {
  const rng = makeRng(cast.seed), taken = new Set<string>();
  const of = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)], number = (): string => String(1 + Math.floor(rng() * 99));
  // The ways people write their names, the same eight as in src/client/opponents.ts.
  const ways: (() => string)[] = [
    () => of(names.first) + number(), () => `${of(names.first)}_${number()}`, () => (of(names.first) + of(names.surname)).toLowerCase(),
    () => `${of(names.first).toLowerCase()}.${of(names.surname)}`, () => `${of(names.first).toLowerCase()}${number()}`,
    () => of(names.nick) + of(names.tail), () => of(names.nick) + number(), () => `${of(names.nick)}_${of(names.first)}`,
  ];
  const name = (): string => {
    for (;;) {
      const n = of(ways)();
      if (n.length <= LONGEST_NAME && cleanName(n) === n && !taken.has(n.toLowerCase())) { taken.add(n.toLowerCase()); return n; }
    }
  };
  const look = (): Look => {
    const out = { ...PLAIN };
    if (rng() < DRESSED) for (const p of LOOK_PARTS) if (rng() < 0.6) out[p] = of(CHOICES[p]).id;
    return out;
  };
  const members = Array.from({ length: cast.size }, (_, i): Member => {
    const level = i % cast.home.length;
    return { id: `c${i}`, name: name(), look: look(), civ: of(CIVS), level, points: cast.home[level] + Math.round((rng() * 2 - 1) * cast.spread) };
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

/** One of those nearest in points that `me` has not met lately; the first match ever is against the weakest. */
export function pick(c: CastDoc, me: { points: number; counted: number; met: { id: string }[] }, rng: () => number): Member {
  const far = (m: Member) => Math.abs(m.points - me.points);
  const near = c.members.filter((m) => (me.counted > 0 || m.level === 0) && !me.met.some((x) => x.id === m.id))
    .sort((a, b) => far(a) - far(b)).slice(0, cast.nearest);
  return near[Math.floor(rng() * near.length)];
}
