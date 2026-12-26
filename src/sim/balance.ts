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

/** One way for the bot to play. Counts of villagers or soldiers. */
export interface BotPlan {
  /** Villagers wanted in each age. */
  villagers: [number, number, number];
  /** Soldiers wanted before Feudal, and villagers wanted before each age. */
  soldiersBeforeFeudal: number; feudalAt: number; castleAt: number;
  /** Soldiers for the first attack, how many more each next one waits for, and the siege engines it needs. */
  firstWave: number; waveStep: number; siege: number;
}

/** Every tuning value of the game. */
export interface Balance {
  tickSeconds: number; matchSeconds: number; warningSeconds: number; popMax: number; queueMax: number;
  start: { villagers: number; resources: Record<Resource, number> };
  units: Record<UnitKind, UnitStats>; buildings: Record<BuildingKind, BuildingStats>;
  civs: Record<Civ, CivStats>;
  ages: { cost: Cost; time: number }[]; castleAgeBuildings: number;
  upgrades: Record<Upgrade, { cost: Cost; time: number; at: BuildingKind; age: Age; bonus: number }>;
  gather: { rate: number; carry: number; balanced: Record<Resource, number>; focus: number; other: number; dangerRadius: number; calmSeconds: number; reach: Record<NodeKind, number> };
  build: { helperBonus: number; maxBuilders: number; cancelRefund: number; repairCost: number; farmRadius: number; autoBuilders: number };
  nodes: { bush: number; tree: number; baseMine: number; centerMine: number; sideMine: number; bushesPerBase: number };
  combat: { vsBuildings: number; chase: number };
  relic: { radius: number; seconds: number; goldPerSecond: number; pointsPerSecond: number };
  score: { perResource: number; perKillCost: number; perBuildingCost: number; perAge: number; townCenter: number };
  bot: { reactionSeconds: number; ordersPerSecond: number; gentle: { peaceSeconds: number; moreFirstWave: number; ordersPerSecond: number }; plans: Record<'rush' | 'fastCastle' | 'boom', BotPlan> };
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
