// A match that runs on the server. The page draws it a step behind, so that there is always
// a next moment to move towards, and shows its own orders at once: the same rules that the
// server will use are tried on a copy of what the player can see.

import type { ToServer } from '../net/protocol';
import { type Delta, unpack } from '../net/wire';
import { TICK } from '../sim/balance';
import { applyCommand, checkCommand } from '../sim/commands';
import { popCap, popUsed } from '../sim/construction';
import { setBlocked } from '../sim/map';
import type { Command, GameEvent, GameState, Player, PlayerId, Reason } from '../sim/types';
import { noStats } from '../sim/types';
import type { PlayerView } from '../sim/vision';
import type { Session } from './session';

/** One step's news, as the server sends it. */
export interface News { a: number; d: Delta; x?: [number, Reason][] }
/** An order the server did not take, though it had seemed fine here. */
export interface Refused { command: Command; reason: Reason }
/** The session of a match on the server. */
export interface RemoteSession extends Session {
  hear(n: News): void;
  /** What the server refused since the last call. */
  takeRefusals(): Refused[];
}

const CUSHION = 1; // steps kept in hand against an uneven network
const FAST = 1.5, FAR = 6; // how fast a delay is caught up, and beyond how many steps it is skipped
const NOT_YET = 1e9; // numbers for things the server has not numbered yet

/** Follows a match on the server; `first` holds the whole of it as it stands. */
export function remoteSession(me: PlayerId, tell: (m: ToServer) => void, first: News): RemoteSession {
  interface Moment { view: PlayerView; ack: number }
  let newest: Moment = { view: unpack(null, first.d), ack: first.a }, now = newest, before = now.view, next: Moment[] = [], acc = 0, count = first.a;
  let given: { n: number; c: Command }[] = [], events: GameEvent[] = [], refused: Refused[] = [];
  let trial: GameState | null = null, shown: PlayerView | null = null;

  /** What the player sees as a match of its own, with the orders still on their way carried out. */
  function tryOut(): GameState {
    if (trial) return trial;
    const v = now.view, blank = new Uint8Array(0);
    const s: GameState = {
      tick: v.tick, size: v.size, seed: 0, theme: v.theme, blocked: new Uint8Array(v.size * v.size), players: [], nextId: NOT_YET, rng: () => 0.5, events: [], result: v.result, relic: v.relic,
      units: new Map(v.units.map(u => [u.id, { ...u, pos: { ...u.pos }, order: { ...u.order }, carry: u.carry && { ...u.carry } }])),
      buildings: new Map(v.buildings.map(b => [b.id, { ...b, queue: b.queue.map(q => ({ ...q })) }])), nodes: new Map(v.nodes.map(n => [n.id, n])),
    };
    for (const n of v.nodes) s.blocked[n.at.y * v.size + n.at.x] = 1;
    for (const b of v.buildings) setBlocked(s, b, true);
    s.players[me] = { ...v.me, bot: false, stats: noStats(), res: { ...v.me.res }, upgrades: [...v.me.upgrades], researching: v.me.researching.map(r => ({ ...r })), score: { ...v.me.score } };
    for (const o of v.others) s.players[o.id] = { ...s.players[me], id: o.id, team: o.team, age: o.age, alive: o.alive, base: o.base, explored: blank, visible: blank, seenBuildings: new Map() } satisfies Player;
    for (const g of given) if (g.n > now.ack && g.c.t !== 'resign') applyCommand(s, me, g.c);
    return trial = s;
  }
  function view(): PlayerView {
    if (shown) return shown;
    if (!given.some(g => g.n > now.ack)) return shown = now.view;
    const s = tryOut(), { bot: _, stats: __, ...mine } = s.players[me], v = now.view, stale = new Map(v.buildings.map(b => [b.id, b.stale]));
    return shown = { ...v, me: mine, popCap: popCap(s, me), pop: popUsed(s, me), units: [...s.units.values()], buildings: [...s.buildings.values()].map(b => ({ ...b, stale: stale.get(b.id) ?? false })) };
  }
  function turn(m: Moment): void {
    before = view(); now = m; trial = shown = null; events.push(...m.view.events);
    if (given.length) given = given.filter(g => g.n > m.ack);
  }

  return {
    me, view,
    prevView: () => before,
    alpha: () => Math.min(acc / TICK, 0.999),
    check: c => checkCommand(tryOut(), me, c),
    send(c) {
      const bad = checkCommand(tryOut(), me, c); if (bad) return bad;
      const n = ++count, copy = structuredClone(c); given.push({ n, c: copy }); tell({ t: 'do', n, c: copy });
      if (c.t !== 'resign') applyCommand(tryOut(), me, c);
      shown = null;
      return null;
    },
    takeEvents() { const out = events; events = []; return out; },
    takeRefusals() { const out = refused; refused = []; return out; },
    hear(n) {
      for (const [k, reason] of n.x ?? []) { const g = given.find(x => x.n === k); if (g) refused.push({ command: g.c, reason }); }
      if (n.d.size) { // the whole match afresh: what came before no longer leads to it
        newest = { view: unpack(null, n.d), ack: n.a }; next = []; acc = 0; 
        // Orders given while the line was down never arrived. Only giving up still stands.
        const last = given.find(g => g.n > n.a && g.c.t === 'resign'); given = last ? [last] : []; if (last) tell({ t: 'do', ...last });
        turn(newest); before = now.view; return;
      }
      newest = { view: unpack(newest.view, n.d), ack: n.a }; next.push(newest);
    },
    update(dt) {
      while (next.length > FAR) turn(next.shift()!);
      acc += dt * (next.length > CUSHION + 1 ? FAST : 1);
      while (acc >= TICK - 1e-9) {
        const m = next.shift();
        if (!m) { acc = TICK; break; } // nothing new yet: stay where we are
        acc = Math.max(0, acc - TICK); turn(m);
      }
    },
    pause() { /* it goes on for the others */ },
    dispose() { next = []; events = []; given = []; },
  };
}
