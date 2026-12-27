// Keeps the match being played on this phone, so that a page opened anew goes back to it, as
// it does to a match on the server. The rules always give the same match for the same orders,
// so the orders are all there is to keep.

import type { Look } from '../net/look';
import { PROTOCOL } from '../net/protocol';
import type { Civ, Command } from '../sim/types';
import { balance } from '../sim/balance';
import type { ChallengeId } from './challenges';

const KEY = 'tres-eras.partida', BEAT = 'tres-eras.partida-passo', LATE = 20 * 60_000;
/** Everything a match began with. */
export interface Setup { seed: number; /** How well the other plays. */ level: number; /** The day, when it is the challenge of the day. */ day?: number; aims: ChallengeId[]; foe: { name: string; look: Look; civ: Civ | null; seat: 0 | 1 }; civ: Civ }
/** A match left in the middle; `late` when too long ago to go back to. */
export interface Unfinished { setup: Setup; orders: [number, Command][]; until: number; late: boolean }
/** The match kept on this phone. */
export interface Saved {
  start(setup: Setup): void;
  /** Goes on keeping a match that was found. */
  resume(u: Unfinished): void;
  /** Notes an order, and the step it came before. */
  order(tick: number, c: Command): void;
  /** Notes how far the match has gone. */
  beat(tick: number): void;
  clear(): void;
  find(): Unfinished | null;
}

/** Opens what is kept. */
export function createSaved(store: Pick<Storage, 'getItem' | 'setItem'>, now: () => number = Date.now): Saved {
  let kept: { setup: Setup; orders: [number, Command][] } | null = null;
  const write = (k: string, v: string): void => { try { store.setItem(k, v); } catch { /* then there is nothing to go back to */ } };
  const beat = (tick: number): void => { if (kept) write(BEAT, `${now()} ${tick}`); };
  const save = (): void => write(KEY, kept ? JSON.stringify({ rules: PROTOCOL, ...kept }) : '');
  return {
    beat,
    start(setup) { kept = { setup, orders: [] }; save(); beat(0); },
    resume(u) { kept = { setup: u.setup, orders: [...u.orders] }; save(); beat(u.until); },
    order(tick, c) { if (!kept) return; kept.orders.push([tick, structuredClone(c)]); save(); beat(tick); },
    clear() { kept = null; save(); },
    find() {
      try {
        const raw = JSON.parse(store.getItem(KEY) || 'null') as (NonNullable<typeof kept> & { rules?: number }) | null, [at, tick] = (store.getItem(BEAT) ?? '').split(' ').map(Number);
        // Under other rules the same orders would make another match.
        if (!raw || raw.rules !== PROTOCOL || !Number.isFinite(raw.setup.seed) || !balance.bot.levels[raw.setup.level] || !raw.setup.foe.name || !Array.isArray(raw.setup.aims) || !Array.isArray(raw.orders)) return null;
        return { setup: raw.setup, orders: [...raw.orders], until: Math.max(tick || 0, raw.orders.at(-1)?.[0] ?? 0), late: !(now() - at < LATE) };
      } catch { return null; }
    },
  };
}
