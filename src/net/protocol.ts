// What the page and the server say to each other, and the check of all that comes from outside.

import type { Civ, Command, PlayerId, Reason, Vec } from '../sim/types';
import { BUILDING_KINDS, RESOURCES, UNIT_KINDS, UPGRADES } from '../sim/types';
import type { Look } from './look';
import type { Progress } from './progress';
import type { Delta } from './wire';

/** Changes whenever an old page could no longer talk to a new server. */
export const PROTOCOL = 11;
/** The address of the server's socket. */
export const SOCKET_PATH = '/jogo';
/** How a room plays: everyone for themselves, or two against two. */
export type Mode = 'free' | 'teams';

/** One place in a room, in the order (and so the colours) of the match. */
export interface Seat { id: number; name: string; team: number; bot: boolean; ready: boolean; here: boolean; host: boolean; look: Look; /** Null for the computer: drawn at the start. */ civ: Civ | null }
/** A room as its people see it. */
export interface RoomView { code: string; mode: Mode; seats: Seat[]; me: number; /** Whole seconds to the start. */ count: number | null; playing: boolean }
/** Who plays, by player number. `league`: where their points fall, even while still to be placed; null only for a room's own computer. */
export interface Rival { name: string; team: number; look: Look; civ: Civ | null; league: League | null }

/** From the lowest up, as in data/ranking.json. */
export const LEAGUES = ['iron', 'bronze', 'silver', 'gold', 'diamond', 'legend'] as const;
export type League = typeof LEAGUES[number];
/** `league` null and `left` > 0 while still to be placed; `next`: the points of the league above, null in the last. */
export interface Standing { points: number; league: League | null; left: number; next: number | null }
/** One line of the table; `me` on the reader's own. */
export interface Row { pos: number; name: string; look: Look; league: League; points: number; me?: true }
/** Why a match did not move someone's points. */
export type Why = 'short' | 'same' | 'away' | 'off';

/** What can be said in a match, among friends or found by Jogar. The first ones are about the plan: only partners hear them, and they may point at a place. */
export const SAYINGS = ['help', 'attack', 'coming', 'luck', 'nice', 'warn', 'truce', 'game', 'happy', 'laugh', 'wow', 'sad', 'angry', 'cool', 'scared', 'clap'] as const;
/** One of the things that can be said. */
export type Saying = typeof SAYINGS[number];
/** Those meant for partners alone. */
export const PLAN: readonly Saying[] = ['help', 'attack', 'coming'];
/** Those that are a face, and not words. */
export const FACES = ['happy', 'laugh', 'wow', 'sad', 'angry', 'cool', 'scared', 'clap'] as const satisfies readonly Saying[];
/** One of the faces. */
export type Face = typeof FACES[number];
export const isFace = (w: Saying): w is Face => (FACES as readonly Saying[]).includes(w);
/** Those that point at a place. */
export const POINTING: readonly Saying[] = ['help', 'attack'];

/** From the page. */
export type ToServer =
  /** `then` is what they came for, if not to go back to where they were. */
  | {
    t: 'hi'; v: number; token: string; name: string; look?: Look; civ?: Civ; then?: ToServer;
    /** From Firebase, for whoever has an account; '' when there is one but no pass could be had. Left out by whoever has none. */
    pass?: string;
    /** How good the opponents should be, from 0 up, for whoever has no account. It only chooses among the cast. */
    level?: number;
  }
  | { t: 'name'; name: string } | { t: 'as'; look: Look; civ?: Civ }
  | { t: 'make' } | { t: 'leave' }
  /** `keep`: they came by the room's link, or were in it, so if it has closed it opens again with the same code. */
  | { t: 'join'; code: string; keep?: boolean }
  | { t: 'ready'; on: boolean } | { t: 'mode'; mode: Mode } | { t: 'swap'; id: number } | { t: 'bots'; add: boolean } | { t: 'drop'; id: number }
  | { t: 'find' } | { t: 'stop' }
  /** Once more against the same opponent, after a match from Jogar. */
  | { t: 'again' }
  /** To see the table; to have what is kept about them wiped. */
  | { t: 'table' } | { t: 'forget' }
  /** The progress of this phone, to be joined with the account's; without it, only asks for the account's. `mine`: it has news, and was of this account already. */
  | { t: 'keep'; progress?: Progress; mine: boolean }
  /** To have the account wiped, league and all. */
  | { t: 'erase' }
  | { t: 'say'; what: Saying; at?: Vec }
  | { t: 'loaded' } | { t: 'do'; n: number; c: Command };

/** Why a room, or the server itself, cannot be entered; `name`: they brought none. */
export type Refusal = 'unknown' | 'full' | 'playing' | 'busy' | 'version' | 'name';
/** From the server. */
export type ToPage =
  /** Whether a room or a match (`back`), and whether a match (`playing`), was waiting for them. `rank` null: they have no account, or the database is down. */
  | { t: 'hi'; name: string; back: boolean; playing: boolean; rank: Standing | null; /** Whether they are here with their account. */ account: boolean }
  /** What a match from Jogar did to their points; `why` it did nothing. */
  | { t: 'rated'; before: Standing; after: Standing; why?: Why }
  /** The head of the table and the lines around their own; `me`: their place, null when they have none. */
  | { t: 'table'; top: Row[]; near: Row[]; me: number | null }
  /** What was kept about them is gone. */
  | { t: 'forgot' }
  /** The account's progress, as it now is; null when it has none. */
  | { t: 'kept'; progress: Progress | null }
  /** Nothing is left of the account here. */
  | { t: 'erased' }
  | { t: 'beat' }
  | { t: 'room'; room: RoomView } | { t: 'out' }
  /** `back`: they stay where they were. */
  | { t: 'no'; why: Refusal; back: boolean }
  | { t: 'stopped' }
  /** The opponent of the match just played wants another; or is no longer there for one. */
  | { t: 'wants' } | { t: 'alone' }
  | { t: 'said'; by: PlayerId; what: Saying; at?: Vec }
  | { t: 'go'; id: number; me: PlayerId; players: Rival[]; friends: boolean; mode: Mode }
  | { t: 's'; a: number; d: Delta; x?: [number, Reason][] }
  /** The match goes on without them, or was given up by everyone. */
  | { t: 'left' }
  /** The same person opened the game elsewhere. */
  | { t: 'moved' };

const MOST_UNITS = 200;
const isId = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const ids = (x: unknown): number[] | null => Array.isArray(x) && x.length > 0 && x.length <= MOST_UNITS && x.every(isId) ? [...new Set(x)] : null;
/** A place on the map from outside, or null. */
export const point = (x: unknown): Vec | null => {
  const v = x as Vec | null;
  return typeof v === 'object' && v !== null && Number.isFinite(v.x) && Number.isFinite(v.y) ? { x: v.x, y: v.y } : null;
};
const one = <T>(list: readonly T[], x: unknown): T | null => list.includes(x as T) ? x as T : null;

/** The order rebuilt from only what an order has, or null when it is not one. */
export function cleanCommand(raw: unknown): Command | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  switch (r.t) {
    case 'move': { const units = ids(r.units), to = point(r.to); return units && to && { t: 'move', units, to, ...(Number.isSafeInteger(r.prize) ? { prize: r.prize as number } : {}) }; }
    case 'attack': { const units = ids(r.units); return units && isId(r.target) ? { t: 'attack', units, target: r.target } : null; }
    case 'gather': { const units = ids(r.units); return units && isId(r.node) ? { t: 'gather', units, node: r.node } : null; }
    case 'build': { const kind = one(BUILDING_KINDS, r.kind), at = point(r.at); return kind && at && Number.isInteger(at.x) && Number.isInteger(at.y) ? { t: 'build', kind, at } : null; }
    case 'cancelBuild': return isId(r.building) ? { t: 'cancelBuild', building: r.building } : null;
    case 'repair': {
      if (!isId(r.building)) return null;
      if (r.units === undefined) return { t: 'repair', building: r.building };
      const units = ids(r.units); return units && { t: 'repair', building: r.building, units };
    }
    case 'train': { const kind = one(UNIT_KINDS, r.kind); return kind && { t: 'train', kind }; }
    case 'priority': {
      if (typeof r.value === 'object') { const v = r.value as Record<string, unknown> | null; return v && isId(v.food) && isId(v.wood) && isId(v.gold) ? { t: 'priority', value: { food: v.food, wood: v.wood, gold: v.gold } } : null; }
      const value = one(['balanced', ...RESOURCES] as const, r.value); return value && { t: 'priority', value };
    }
    case 'research': { const up = one(UPGRADES, r.up); return up && { t: 'research', up }; }
    case 'trade': { const give = one(['food', 'wood'] as const, r.give); return give && { t: 'trade', give }; }
    case 'attackNearest': case 'retreat': case 'buildFarm': case 'advanceAge': case 'warCry': case 'resign': return { t: r.t };
    default: return null;
  }
}
