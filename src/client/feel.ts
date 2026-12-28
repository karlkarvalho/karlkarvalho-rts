// What a battle sounds and feels like at each moment, decided apart from whatever plays or draws it.
// No sound, no picture and no clock of its own: the time is handed in.

import feel from '../../data/sound_feel.json';
import { balance, TICK } from '../sim/balance';
import { attacking } from '../sim/commands';
import type { BuildingKind, EntityId, GameEvent, PlayerId, Result, Unit, UnitKind, Vec } from '../sim/types';
import type { PlayerView } from '../sim/vision';

const RIDERS = new Set<UnitKind>(['knight', 'paladin', 'horseArcher']); // MOUNTED in ./assets would bring three.js along
const ENGINES = new Set<UnitKind>(['ram', 'catapult']);

export type Voice = 'hit' | 'ram' | 'bow' | 'launch' | 'thunk' | 'death' | 'cry' | 'neigh' | 'wreck' | 'grunt';

const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
const middleOf = (at: readonly Vec[]): Vec => ({ x: at.reduce((n, p) => n + p.x, 0) / at.length, y: at.reduce((n, p) => n + p.y, 0) / at.length });
/** Seconds since `then`; a clock gone back has waited long enough. */
const since = (now: number, then: number): number => now < then ? Infinity : now - then;

/** What a blow or a shot sounds like, by who gave it. */
export function strike(t: 'hit' | 'shot', kind: UnitKind | BuildingKind | undefined): Voice {
  if (t === 'hit') return kind === 'ram' ? 'ram' : 'hit';
  return kind === 'catapult' ? 'launch' : 'bow';
}

/** What a death sounds like. */
export function dying(kind: UnitKind | undefined): Voice[] {
  if (kind && ENGINES.has(kind)) return ['wreck'];
  return kind && RIDERS.has(kind) ? ['death', 'cry', 'neigh'] : ['death', 'cry'];
}

/** Lets one through every so often; `now` in seconds. A jump back or forward in time never lets a burst through. */
export function gate(every: number): (now: number) => boolean {
  let last = -Infinity;
  return now => { if (since(now, last) < every) return false; last = now; return true; };
}

/** One in `n`, counted. */
export function oneIn(n: number): () => boolean {
  let i = 0;
  return () => i++ % n === 0;
}

export interface Tread { hoof: { every: number; volume: number } | null; step: { every: number; volume: number } | null; creak: { every: number; volume: number } | null }

/** From `[a, b]`: `a` with `least` of them, `b` with `most` or more. */
export const by = ([a, b]: number[], n: number, least: number, most: number): number => a + (b - a) * (Math.min(n, most) - least) / (most - least);

/** What an army on the move sounds like from `ear`. `was` is each unit's place one step before. */
export function tread(units: readonly Pick<Unit, 'id' | 'kind' | 'pos'>[], was: ReadonlyMap<EntityId, Vec>, ear: Vec, heat: number): Tread {
  const hoof: number[] = [], step: number[] = [], creak: number[] = []; // how far off each one walking is
  for (const u of units) {
    const from = was.get(u.id), d = dist(u.pos, ear);
    if (u.kind === 'villager' || !from || d >= feel.near || dist(u.pos, from) <= feel.tread.walks * TICK) continue;
    (RIDERS.has(u.kind) ? hoof : ENGINES.has(u.kind) ? creak : step).push(d);
  }
  // The nearest of them sets how loud; a hot fight keeps its place for the blows.
  const loud = (ds: number[], volume: number): number => volume * (1 - Math.min(...ds) / feel.near) * (1 + (feel.hot - 1) * heat);
  const { hoof: h, step: s, creak: c } = feel.tread;
  return {
    hoof: hoof.length ? { every: by(h.every, hoof.length, 1, h.most), volume: loud(hoof, h.volume) } : null,
    step: step.length >= s.least ? { every: s.every, volume: loud(step, by(s.volume, step.length, s.least, s.most)) } : null,
    creak: creak.length ? { every: c.every, volume: loud(creak, c.volume) } : null,
  };
}

/** True the moment an attack of ours meets the enemy: a blow by one of ours who is attacking, after `calm` seconds without one, at most once every `every`. */
export function createEncounter(): (now: number, events: readonly GameEvent[], v: PlayerView) => boolean {
  let blow = -Infinity, told = -Infinity;
  return (now, events, v) => {
    const ours = events.some(e => (e.t === 'hit' || e.t === 'shot') && v.units.some(u => u.id === e.entity && u.owner === v.me.id && attacking(u)));
    if (!ours) return false;
    const met = since(now, blow) >= feel.encounter.calm && since(now, told) >= feel.encounter.every;
    blow = now; if (met) told = now;
    return met;
  };
}

/** Our troops that are not yet attacking, and the middle of them; null when there are none. */
export function freeArmy(v: PlayerView): { units: Unit[]; middle: Vec } | null {
  const units = v.units.filter(u => u.owner === v.me.id && u.kind !== 'villager' && !attacking(u));
  return units.length ? { units, middle: middleOf(units.map(u => u.pos)) } : null;
}

/** Gives an army order by `send`, and answers as it does. `called` hears where its horn sounds from: never for one refused, nor for an attack with nobody left to send. */
export function armyCall<R>(kind: 'attack' | 'retreat', v: PlayerView, send: () => R | null, called?: (kind: 'attack' | 'retreat', at: Vec) => void): R | null {
  const at = kind === 'attack' ? freeArmy(v)?.middle : rallySeen(v); // looked at before the order changes who is free
  const bad = send();
  if (!bad && at) called?.(kind, at);
  return bad;
}

/** The first blow of a rider who has just ridden `run` tiles: where it landed. Fed every step. */
export function createCharges(): (now: number, v: PlayerView, events: readonly GameEvent[]) => Vec[] {
  let riders = new Map<EntityId, { at: Vec; run: number; moved: number }>();
  const due = gate(feel.charge.every);
  return (now, v, events) => {
    const seen: typeof riders = new Map(); // one gone from sight is forgotten
    for (const u of v.units) if (RIDERS.has(u.kind)) {
      const r = riders.get(u.id);
      const step = r ? dist(r.at, u.pos) : 0, run = r && since(now, r.moved) <= feel.charge.still ? r.run : 0; // a ride left standing is over
      const walked = step > feel.tread.walks * TICK;
      seen.set(u.id, { at: { ...u.pos }, run: walked ? run + step : run, moved: walked || !r ? now : r.moved });
    }
    riders = seen;
    const landed: Vec[] = [];
    for (const e of events) {
      const r = e.t === 'hit' && e.entity !== undefined ? riders.get(e.entity) : undefined;
      if (!r) continue;
      if (r.run >= feel.charge.run && due(now)) landed.push({ ...(e.to ?? e.at) });
      r.run = 0;
    }
    return landed;
  };
}

/** Which of those walking on foot do so in a group: ids. */
export function marchers(walking: readonly { id: EntityId; at: Vec }[]): Set<EntityId> {
  const { least, apart } = feel.march_dust, left = new Set(walking), found = new Set<EntityId>();
  for (const first of left) {
    left.delete(first);
    const group = [first]; // grows as it is walked: whoever is near any of them belongs
    for (const a of group) for (const b of left) if (dist(a.at, b.at) < apart) { left.delete(b); group.push(b); }
    if (group.length >= least) for (const u of group) found.add(u.id);
  }
  return found;
}

/** How many more specks of march dust may be born. */
export function dustLeft(alive: number): number {
  return Math.max(0, feel.march_dust.most - alive);
}

/** Where a retreat gathers, as seen from the page: `rally` tiles from the base towards the middle of the map. */
// Mirrors `outwards` and `rallyOf` in src/sim/commands.ts, without the step aside from blocked ground, which a view does not hold.
export function rallySeen(v: PlayerView): Vec {
  const { base } = v.me, x = v.size / 2 - base.x, y = v.size / 2 - base.y, d = Math.hypot(x, y), far = balance.formation.rally;
  return d ? { x: base.x + x / d * far, y: base.y + y / d * far } : { x: base.x + far, y: base.y };
}

/** The players whose war cry is having its effect, as far as this view tells. */
export function cryers(v: PlayerView): Set<number> {
  const all = new Set<number>(v.others.filter(o => o.crying).map(o => o.id)); if (v.me.cry.left > 0) all.add(v.me.id); return all;
}

/** How far a struck body gives way, 0 to 1 and back, so many seconds after the blow. */
export function flinch(after: number): number {
  const t = after / feel.flinch.seconds;
  return t > 0 && t < 1 ? Math.sin(Math.sqrt(t) * Math.PI) : 0;
}
/** Whether a blow moves this kind at all: engines are too heavy. */
export function flinches(kind: UnitKind): boolean { return !ENGINES.has(kind); }

/** What the troops sent somewhere answer with. */
export type Answer = 'foot' | 'bow' | 'horse' | 'siege';
/** Who answers an order: the sort there is most of; null when no troops were sent. */
export function answerOf(sent: readonly { kind: UnitKind }[]): Answer | null {
  const many: Record<Answer, number> = { foot: 0, bow: 0, horse: 0, siege: 0 };
  for (const { kind } of sent) if (kind !== 'villager') many[ENGINES.has(kind) ? 'siege' : RIDERS.has(kind) ? 'horse' : balance.units[kind].arrow ? 'bow' : 'foot']++;
  const most = (Object.keys(many) as Answer[]).reduce((a, b) => many[b] > many[a] ? b : a);
  return many[most] ? most : null;
}

/** How high whoever cheers has jumped, in tiles, `t` seconds in. */
export function leap(t: number): number { return Math.abs(Math.sin(t / feel.cheer.beat * Math.PI)) * feel.cheer.jump; }
/** Whether a player's people cheer: the match is over, and it was won by their side. */
export function cheers(result: Result | null, player: PlayerId): boolean { return !!result?.winners.includes(player); }
