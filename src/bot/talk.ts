// What the opponent of Jogar says, when it says anything. It knows only what its own PlayerView shows. Nothing is
// certain: each match draws afresh how much it talks, what it cares about and what it likes to say, or a few matches would give it away.

import data from '../../data/talk.json' with { type: 'json' };
import type { Saying } from '../net/protocol';
import { balance, TICK } from '../sim/balance';
import { makeRng } from '../sim/rng';
import type { GameEvent, GameState, PlayerId, Vec } from '../sim/types';
import { type PlayerView, viewFor } from '../sim/vision';

/** Somebody who may speak. Times are seconds of the match. */
export interface Talker {
  /** The other said something. */
  hear(what: Saying, now: number): void;
  /** Sees the match as it stands. */
  look(v: PlayerView): void;
  /** What it says now, if anything. */
  due(now: number): Saying | null;
}
type Moment = keyof typeof data.moments;
type Weights = Partial<Record<Saying, number>>;

const SECOND = Math.round(1 / TICK);
const TELLING = new Set<GameEvent['t']>(['death', 'collapse', 'age', 'relic', 'prize']);
const BIG = new Set<string>(data.big);
const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Somebody new for a match; the same seed always says the same. */
export function newTalker(seed: number): Talker {
  const rng = makeRng(seed + 104729), between = ([a, b]: number[]): number => a + rng() * (b - a);
  for (let i = 0; i < 3; i++) rng(); // seeds near each other begin alike
  const draw = <T extends { share: number }>(from: T[]): T => { let roll = rng(); return from.find(k => (roll -= k.share) < 0) ?? from[0]; };
  // Some never answer, some do once and no more, some a few times.
  const kind = draw(data.kinds), replies = draw(data.replies).most;
  // Even how likely it is to speak at all, of each thing, is another in each match.
  const cares = new Set((Object.keys(data.moments) as Moment[]).filter(() => rng() < data.cares));
  const whims = new Map((Object.keys(data.moments) as Moment[]).map(m => [m, between(data.whim)])), open = between(data.whim);
  const taste = new Map<string, number>(), pace = between(data.pace);
  // Whether it speaks first, when, and whether it has a second thing to say: of its own, or quiet ones would never begin.
  const { opening } = data, first = between(opening.at), greets = rng() < between(opening.chance) ? rng() < opening.more ? [first, first + between(opening.after)] : [first] : [];
  const liking = (w: string): number => { if (!taste.has(w)) taste.set(w, between(data.taste)); return taste.get(w)!; };
  const rests = new Map<Moment, number>();
  let coming: { what: Saying; at: number } | null = null, last: Saying | null = null, quiet = 0, spoke = -1e9, heard = -1e9, count = 0, patience = 1, answered = 0, crying = false;
  let mood: Weights = {};
  let fallen: { t: number; mine: boolean }[] = [];

  function choose(says: Weights, swayed: Weights): Saying {
    const from = (Object.entries(says) as [Saying, number][]).filter(([w]) => w !== last).map(([w, n]) => [w, n * liking(w) * (swayed[w] ?? 1)] as const);
    let left = rng() * from.reduce((n, [, x]) => n + x, 0);
    return (from.find(([, x]) => (left -= x) < 0) ?? from[0])[0];
  }
  function think(says: Weights, at: number, swayed: Weights = {}): void { coming = { what: choose(says, swayed), at }; }
  /** Something worth a word has happened. Whether or not it gets one, the same thing gets none for a while. */
  function feel(m: Moment, now: number): void {
    const { chance, rest, says } = data.moments[m]; if (now < (rests.get(m) ?? 0)) return;
    rests.set(m, now + rest * between(data.whim));
    if (coming || !cares.has(m) || count >= kind.most || now < quiet || rng() >= chance * kind.talks * whims.get(m)!) return;
    think(says, now + between(data.think) * pace);
  }

  return {
    hear(what, now) {
      if (now >= heard + data.reply.least) heard = now; // whoever goes on and on does not silence it
      const says: Weights | undefined = (data.answers as Partial<Record<Saying, Weights>>)[what];
      if (!says || coming || answered >= replies || count >= kind.most || now < spoke + data.answer_gap) return;
      const yes = rng() < kind.answers * open * patience; patience *= data.tires;
      if (yes) { answered++; think(says, now + data.reply.least + between(data.reply.more) * pace, mood); } // to read, open the panel and choose; as the match goes for it
    },
    look(v) {
      const now = v.tick * TICK, me = v.me.id, foe = v.others.find(o => o.team !== v.me.team); if (!foe) return;
      if (greets.length && now >= greets[0]) { const late = now > greets.shift()! + 5; if (!late && !coming && count < kind.most) think(opening.says, now); } // not in a match gone on with
      const mine = Object.values(v.me.score).reduce((n, x) => n + x, 0), { edge, ahead, behind } = data.mood;
      mood = mine > foe.score * edge ? ahead : foe.score > mine * edge ? behind : {};
      const heart = (o: PlayerId): number => { const b = v.buildings.find(x => x.owner === o && x.kind === 'townCenter' && !x.stale); return b ? b.hp / balance.buildings.townCenter.hp : 1; };
      if (heart(me) < data.weak) feel('weak', now);
      if (heart(foe.id) < data.weak) feel('strong', now);
      for (const e of v.events) {
        const own = e.player === me;
        if (e.t === 'death') fallen.push({ t: now, mine: own });
        else if (e.t === 'collapse' && BIG.has(e.kind ?? '')) feel(own ? 'lost' : 'broke', now);
        else if (e.t === 'age' || e.t === 'relic' || e.t === 'prize') feel(own ? 'mine' : 'theirs', now);
      }
      fallen = fallen.filter(x => x.t > now - data.window);
      const ours = fallen.filter(x => x.mine).length, theirs = fallen.length - ours, { least, times } = data.fight;
      if (ours >= least && ours >= theirs * times) feel('beaten', now); else if (theirs >= least && theirs >= ours * times) feel('won', now);
      if (foe.crying && !crying) feel('cry', now);
      crying = foe.crying;
      const army = v.units.filter(u => u.owner === me && u.kind !== 'villager');
      if (army.length >= data.march.least && army.filter(u => dist(u.pos, foe.base) < dist(u.pos, v.me.base)).length >= army.length * data.march.share) feel('march', now);
    },
    due(now) {
      // Nor what was on its mind already: said right after the other's words, it would seem an answer no hand could give.
      if (!coming || now < coming.at || now < heard + data.reply.least || now < spoke + data.answer_gap) return null;
      const { what } = coming; coming = null; last = what; spoke = now; quiet = now + between(data.gap); count++;
      return what;
    },
  };
}

/** What a player of the computer's says after a step, if anything: nothing once it has fallen or the match is over, when nobody can. */
export function speakUp(s: GameState, p: PlayerId, talker: Talker): Saying | null {
  if (s.result || !s.players[p].alive) return null;
  if (s.tick % SECOND === 0 || s.events.some(e => TELLING.has(e.t))) talker.look(viewFor(s, p));
  return talker.due(s.tick * TICK);
}
