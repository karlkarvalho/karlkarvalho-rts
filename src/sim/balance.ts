// Reads data/game_balance.json (snake_case, the project's data convention) into
// the camelCase shape the rules use. The numbers' meanings are in the design,
// docs/superpowers/specs/2026-12-26-rts-mobile-pwa-design.md, section 5.

import raw from '../../data/game_balance.json';
import type { Age, BuildingKind, Civ, Cost, NodeKind, Resource, UnitKind, Upgrade } from './types';

/** A unit's numbers. Times in seconds, distances in tiles. */
export interface UnitStats {
  cost: Cost; time: number; hp: number; damage: number; interval: number; range: number; speed: number;
  pop: number; vision: number; age: Age; trainedAt: BuildingKind;
  bonus?: Partial<Record<UnitKind, number>>; arrow?: boolean; vsBuildings?: number; arrowTaken?: number; splash?: number;
  /** Kinds it goes for first, besides those it hits harder. */
  prefers?: UnitKind[];
  /** Only this civilization trains it, in place of the common kind it stands for. */
  civ?: Civ; standsFor?: UnitKind;
}

/** A building's numbers. `max` caps how many a player can own; `size` is its side in tiles. */
export interface BuildingStats {
  cost: Cost; hp: number; time: number; size: number; vision: number; age: Age;
  pop?: number; damage?: number; range?: number; max?: number;
  /** What a full repair is worked out from, for a building that cannot be bought. */
  repairCost?: Cost; repairTime?: number;
}

/** What a civilization does a little better: a share more gathered, or a share of the time to train soldiers. */
export interface CivStats { gather?: Partial<Record<Resource, number>>; training?: number }

/** How well a bot plays: seconds to notice something, orders at a time, seconds between two thoughts, and how long it leaves the others in peace. Never anything others do not have. */
export interface BotLevel { reaction: number; orders: number; every: number; peace: number; moreFirstWave: number; moreVillagers: number; /** Whether it gives the war cry. */ cry: boolean }

/** One way for the bot to play. Counts of villagers or soldiers. */
export interface BotPlan {
  /** Villagers wanted in each age. */
  villagers: [number, number, number];
  /** Soldiers wanted before Feudal, and villagers wanted before each age. */
  soldiersBeforeFeudal: number; feudalAt: number; castleAt: number;
  /** Soldiers for the first attack, how many more each next one waits for, and the siege engines it needs. */
  firstWave: number; waveStep: number; siege: number;
}

/** A prize on the map; `lasts` is how long it stays. */
export interface PrizeStats { radius: number; seconds: number; gold: number; points: number; speed: number; lasts: number }

/** Every tuning value of the game. */
export interface Balance {
  /** Goes up whenever the same orders would make another match, so that those kept on phones are not gone back to. */
  rules: number;
  tickSeconds: number; popMax: number; /** Of those, the most who can be villagers: the rest is room only soldiers take. */ villagersMax: number; queueMax: number;
  start: { villagers: number; resources: Record<Resource, number> };
  units: Record<UnitKind, UnitStats>; buildings: Record<BuildingKind, BuildingStats>;
  civs: Record<Civ, CivStats>;
  ages: { cost: Cost; time: number }[]; castleAgeBuildings: number;
  upgrades: Record<Upgrade, { cost: Cost; time: number; at: BuildingKind; age: Age; bonus: number }>;
  gather: { rate: number; carry: number; balanced: Record<Resource, number>; focus: number; other: number; dangerRadius: number; calmSeconds: number; reach: Record<NodeKind, number> };
  build: { helperBonus: number; maxBuilders: number; cancelRefund: number; repairCost: number; farmRadius: number; autoBuilders: number };
  nodes: { bush: number; tree: number; baseMine: number; centerMine: number; sideMine: number; bushesPerBase: number };
  /** `prefer`: how many tiles further a soldier looks past a nearer enemy for one it beats. `giveUp`: seconds of getting no nearer before a walker rests where it is. */
  combat: { vsBuildings: number; chase: number; prefer: number; giveUp: number };
  /** How an army marches together. */
  formation: {
    /** The fewest soldiers that make a formation. */
    min: number;
    /** Tiles between soldiers in a line, tiles between lines, the most soldiers in a line, and files on each flank. */
    spacing: number; rowGap: number; width: number; flankFiles: number;
    /** The guide goes at this share of the slowest soldier's speed. */
    pace: number;
    /** How much of the way to a new heading is turned in one step, so that the line wheels instead of jumping. */
    turn: number;
    /** The march leaves when `musterReady` of them are in place, or after `musterSeconds`. */
    musterSeconds: number; musterReady: number;
    /** The guide waits while fewer than `keepReady` of them are within `keepWithin` tiles of their places. */
    keepReady: number; keepWithin: number;
    /** Only those within this of the guide stop it for an enemy, and share what they see. */
    shareWithin: number;
    /** A building further than this is marched on; seconds with no enemy in sight before falling in again; tiles from the Town Centre to where a retreat ends. */
    marchFrom: number; calmSeconds: number; rally: number;
    /** The roles from the front to the back, and those that go on the flanks. */
    rows: UnitKind[]; flanks: UnitKind[];
  };
  /** Units near their own Town Centre or Castle, with no enemy near, get this share of their health back each second. */
  heal: { rate: number; radius: number; calmRadius: number; at: BuildingKind[] };
  /** The war cry: how long it lasts, how long before it can be given again, and the share more damage and speed. */
  warCry: { seconds: number; cooldown: number; damage: number; speed: number };
  relic: { radius: number; seconds: number; goldPerSecond: number; pointsPerSecond: number };
  /** What happens in the middle of a match: when, and what each kind gives to whoever holds the ground round it for so many seconds. */
  /** What a warehouse gives in gold for so much food or wood: the mines run dry, and a match must not. */
  trade: { give: number; gold: number; at: BuildingKind; age: Age };
  fortune: { times: [number, number]; /** Seconds between those after the first two. */ again: number; spread: number; cart: PrizeStats; chest: PrizeStats; blessing: { seconds: number; times: number } };
  score: { perResource: number; perKillCost: number; perBuildingCost: number; perAge: number; townCenter: number };
  /** `levels` go from the gentlest to the strongest; `usual` is the one between friends. `cry`: the soldiers of its own and of the enemy, within so many tiles, that call for the war cry. `healed`: the share of health it counts as healed. `mendSeconds`: the longest it waits at home for that after a retreat. */
  bot: { levels: BotLevel[]; cry: { own: number; foes: number; within: number }; healed: number; mendSeconds: number; usual: number; pressAfter: number; /** From when even the gentlest grow to their full size. */ growAfter: number; /** Soldiers enough to strike with, whatever the plan. */ fullWave: number; /** When a bot sells: with less gold than this, and what it keeps of the rest. */ trade: { goldUnder: number; keep: number }; plans: Record<'rush' | 'fastCastle' | 'boom', BotPlan> };
}

const camel = (s: string): string => s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
function convert(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(convert);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [camel(k), convert(x)]));
  return v === 'town_center' ? 'townCenter' : v;
}

/** The game's numbers. */
export const balance = convert(raw) as Balance;

/** Seconds in one step of the rules. */
export const TICK = balance.tickSeconds;
