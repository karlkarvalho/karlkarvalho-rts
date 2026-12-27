// What happens in the middle of a match, so that no two go the same way: a cart of gold crosses
// the map, chests appear, or the relic pays more for a while. First two of the three, then
// one more every few minutes for as long as it lasts, told to everyone, and never nearer to one base than to another.

import { balance, TICK } from './balance';
import { groundOf } from './ground';
import { moveToward } from './movement';
import { alone, present } from './relic';
import { makeRng } from './rng';
import type { FortuneKind, GameState, Vec } from './types';

const KINDS: readonly FortuneKind[] = ['cart', 'chest', 'blessing'];
const SHORE = 0.42, HALFWAY = 0.3; // how far from the middle the cart comes in, and the chests lie, as shares of the map
const SALT = 5381;

/** What a map holds in store: which things, and at what second each begins. No two alike follow each other. */
export function fortunesOf(seed: number, many = 2): { kind: FortuneKind; at: number }[] {
  const rng = makeRng(seed ^ SALT), first = Math.floor(rng() * 3), second = (first + 1 + Math.floor(rng() * 2)) % 3, { times, again, spread } = balance.fortune;
  const out = [first, second].map((k, i) => ({ kind: KINDS[k], at: Math.round(times[i] + (rng() * 2 - 1) * spread) }));
  for (let i = 2, k = second; i < many; i++) { k = (k + 1 + Math.floor(rng() * 2)) % 3; out.push({ kind: KINDS[k], at: Math.round(times[1] + (i - 1) * again + (rng() * 2 - 1) * spread) }); }
  return out;
}

/** One step of what is going on. */
export function stepFortune(s: GameState): void {
  const f = s.fortune;
  if (f.blessed > 0) f.blessed = Math.max(0, f.blessed - TICK) < 1e-6 ? 0 : f.blessed - TICK;
  const t = s.tick * TICK, { times, again } = balance.fortune;
  for (const x of fortunesOf(s.seed, 3 + Math.max(0, Math.ceil((t - times[1]) / again)))) if (s.tick === Math.round(x.at / TICK)) begin(s, x.kind);
  for (const p of [...f.prizes]) {
    const { radius, seconds, gold, points, speed } = balance.fortune[p.kind];
    p.left -= TICK;
    if (p.way && !present(s, p.at, radius).size) { // it stops for whoever stands in its way
      const to = p.way[0]; if (to && moveToward(s, { pos: p.at, speed }, to, 0.6)) p.way.shift();
      if (!p.way.length) p.left = 0;
    }
    const by = alone(s, p.at, radius);
    if (by === null) p.claim = null;
    else {
      if (!p.claim || s.players[p.claim.by].team !== s.players[by].team) p.claim = { by, left: seconds };
      p.claim.left -= TICK;
      if (p.claim.left <= 1e-9) {
        const team = s.players.filter(o => o.alive && o.team === s.players[by].team);
        for (const o of team) o.res.gold += gold / team.length;
        s.players[by].score.relic += points; p.left = 0;
        s.events.push({ t: 'prize', what: p.kind, at: { ...p.at }, player: by });
      }
    }
    if (p.left <= 0 && !p.claim || p.claim && p.claim.left <= 1e-9) f.prizes.splice(f.prizes.indexOf(p), 1);
  }
}

function begin(s: GameState, kind: FortuneKind): void {
  if (kind === 'blessing') { s.fortune.blessed = balance.fortune.blessing.seconds; s.events.push({ t: 'fortune', what: kind, at: { ...s.relic.at } }); return; }
  const n = Math.max(2, s.players.length), mid = s.size / 2, b = s.players[0].base, first = Math.atan2(b.y - mid, b.x - mid) + Math.PI / n;
  /** Between a base and the next, so far from the middle. */
  const between = (i: number, far: number): Vec => open(s, { x: mid + Math.cos(first + i * 2 * Math.PI / n) * s.size * far, y: mid + Math.sin(first + i * 2 * Math.PI / n) * s.size * far });
  const add = (at: Vec, way?: Vec[]): void => { s.fortune.prizes.push({ id: s.nextId++, kind, at, claim: null, left: balance.fortune[kind].lasts, ...(way ? { way } : {}) }); };
  if (kind === 'chest') for (let i = 0; i < n; i++) add(between(i, HALFWAY));
  else { // in by one shore, past the relic and out by another
    const rng = makeRng(s.seed ^ SALT + 1), i = Math.floor(rng() * n), o = (i + 1 + Math.floor(rng() * (n - 1))) % n;
    add(between(i, SHORE), [open(s, s.relic.at), between(o, SHORE)]);
  }
  s.events.push({ t: 'fortune', what: kind, at: { ...s.fortune.prizes.at(-1)!.at } });
}

/** The middle of the open tile nearest to a point. */
function open(s: GameState, v: Vec): Vec {
  const g = groundOf(s); let best = v, far = Infinity;
  for (let i = 0; i < g.part.length; i++) if (g.part[i] === g.main) {
    const p = { x: i % s.size + 0.5, y: Math.floor(i / s.size) + 0.5 }, d = Math.hypot(p.x - v.x, p.y - v.y);
    if (d < far) { far = d; best = p; }
  }
  return best;
}
