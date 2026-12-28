// One match on the server: the same rules as in the page, for people who may come and go.

import { type Bot, botOrders, newBot, PLANS } from '../src/bot/bot';
import data from '../data/online.json' with { type: 'json' };
import { cleanCommand } from '../src/net/protocol';
import { createPacker, type Delta, type Packer } from '../src/net/wire';
import { TICK } from '../src/sim/balance';
import { makeRng } from '../src/sim/rng';
import { startGame, step } from '../src/sim/step';
import type { Civ, Command, GameState, PlayerId, Reason } from '../src/sim/types';
import { viewFor } from '../src/sim/vision';

/** One step's news for one person: the last order seen, what changed, and the orders refused. */
export interface News { a: number; d: Delta; x?: [number, Reason][] }

/** A match being played. */
export interface ServerMatch {
  readonly state: GameState;
  /** Nobody will see any more of it. */
  readonly over: boolean;
  /** True while the computer plays that place. */
  botPlays(p: PlayerId): boolean;
  /** The person has the match on the screen. */
  loaded(p: PlayerId): void;
  /** An order as it came, with its number. */
  order(p: PlayerId, n: number, raw: unknown): void;
  away(p: PlayerId): void;
  back(p: PlayerId): void;
  /** Leaves for good. */
  quit(p: PlayerId): void;
  /** Seconds in a row that a person who has not quit has been away; 0 when there. */
  awayFor(p: PlayerId): number;
  /** The person was away when the result came, or a stand-in still had their place. */
  awayAtEnd(p: PlayerId): boolean;
  /** A tenth of a second of real time. */
  step(): void;
  /** What a person must be told now; null when they are not there. */
  news(p: PlayerId): News | null;
}

interface Person { ready: boolean; here: boolean; gone: boolean; away: number; seen: number; waiting: { n: number; c: Command | null }[]; refused: [number, Reason][]; packer: Packer }

/**
 * Sets a match up; it stands still until everyone has loaded it. A `rated` one counts for the league, and goes on
 * even with nobody there. A computer's place plays at its `level`; a stand-in, at the usual one.
 */
export function createMatch(o: { seed: number; rated?: boolean; seats: { team: number; bot: boolean; civ?: Civ | null; level?: number }[] }): ServerMatch {
  const s = startGame({ seed: o.seed, players: o.seats }), rng = makeRng(o.seed), bots = new Map<PlayerId, Bot>(), people = new Map<PlayerId, Person>();
  const brain = (p: PlayerId, level?: number): void => { if (!bots.has(p)) bots.set(p, newBot(PLANS[Math.floor(rng() * PLANS.length)], o.seed + p, level)); };
  o.seats.forEach((seat, p) => { if (seat.bot) brain(p, seat.level); else people.set(p, { ready: false, here: true, gone: false, away: 0, seen: 0, waiting: [], refused: [], packer: createPacker() }); });
  let started = false, waited = 0, empty = 0, over = false;
  let absent: ReadonlySet<PlayerId> | null = null; // who was away when the result came, or had a stand-in
  const resigning: PlayerId[] = [];

  return {
    state: s,
    get over() { return over; },
    botPlays: p => bots.has(p),
    awayFor(p) { const x = people.get(p); return x && !x.here && !x.gone ? Math.round(x.away / TICK) * TICK : 0; },
    awayAtEnd: p => absent?.has(p) ?? false,
    loaded(p) { const x = people.get(p); if (!x || x.gone) return; x.ready = true; if (x.here) { x.away = 0; bots.delete(p); } },
    order(p, n, raw) {
      const x = people.get(p); if (!x || x.gone || !x.here || !Number.isSafeInteger(n)) return;
      if (x.waiting.length >= data.ordersWaiting) x.waiting.pop(); // a flood costs only whoever makes it
      x.waiting.push({ n, c: cleanCommand(raw) });
    },
    away(p) { const x = people.get(p); if (x) { x.here = false; x.waiting = []; x.packer.reset(); } },
    back(p) { const x = people.get(p); if (!x || x.gone) return; x.here = true; x.away = 0; x.packer.reset(); if (x.ready) bots.delete(p); },
    quit(p) { const x = people.get(p); if (!x || x.gone) return; x.gone = true; x.here = false; if (s.players[p].alive) { resigning.push(p); } },
    step() {
      if (over) return;
      const all = [...people.values()], here = all.some(x => x.here);
      if (all.every(x => x.gone)) { over = true; return; }
      // Where it counts, the seconds away run even while others are still loading.
      if (o.rated) for (const x of all) if (!x.here && !x.gone) x.away += TICK;
      if (!started) {
        waited += TICK;
        if (!all.every(x => x.ready || !x.here) && waited < data.loading) return;
        started = true;
        for (const [p, x] of people) if (!x.ready) brain(p);
      }
      if (!here && !o.rated) { empty += TICK; if (empty >= data.pauseFor) over = true; return; }
      empty = 0;
      const orders = botOrders(s, bots), given: { x: Person; n: number }[] = [], first = orders.length;
      for (const p of resigning.splice(0)) { orders.push({ player: p, command: { t: 'resign' } }); given.push({ x: people.get(p)!, n: 0 }); }
      for (const [p, x] of people) {
        if (!x.here && !x.gone) { if (!o.rated) x.away += TICK; if (x.away >= data.botAfter && s.players[p].alive) brain(p); }
        for (const { n, c } of x.waiting.splice(0, data.ordersPerStep)) {
          x.seen = n;
          if (!c) { x.refused.push([n, 'invalid']); continue; }
          // Some of the chosen may have fallen since the finger touched the screen.
          if ('units' in c && c.units) { const left = c.units.filter(id => s.units.get(id)?.owner === p); if (left.length) c.units = left; }
          orders.push({ player: p, command: c }); given.push({ x, n });
        }
      }
      step(s, orders).slice(first).forEach((bad, i) => { if (bad) given[i].x.refused.push([given[i].n, bad]); });
      if (s.result) absent ??= new Set([...people].filter(([p, x]) => !x.here || bots.has(p)).map(([p]) => p));
      for (const p of s.players) if (p.bot && p.alive) brain(p.id); // gave up on a partner
      for (const [p, x] of people) if (s.players[p].bot && s.players[p].alive) x.gone = true;
    },
    news(p) {
      const x = people.get(p); if (!x || !x.here || x.gone) return null;
      const out: News = { a: x.seen, d: x.packer.pack(viewFor(s, p)) };
      if (x.refused.length) { out.x = x.refused.sort((a, b) => a[0] - b[0]); x.refused = []; }
      return out;
    },
  };
}
