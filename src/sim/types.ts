// The vocabulary of a match: plain data, no browser and no network, so the same
// rules run in the page, in the tests and, later, on the server.

export type PlayerId = number;
export type EntityId = number;
export type Resource = 'food' | 'wood' | 'gold';
export const RESOURCES: readonly Resource[] = ['food', 'wood', 'gold'];
export type Cost = Partial<Record<Resource, number>>;
/** 0 Aldeia, 1 Feudal, 2 Castelos. */
export type Age = 0 | 1 | 2;
/** The last four are each of one civilization alone. */
export type UnitKind = 'villager' | 'spearman' | 'archer' | 'knight' | 'ram' | 'catapult' | 'crossbow' | 'berserker' | 'paladin' | 'horseArcher';
export const UNIT_KINDS: readonly UnitKind[] = ['villager', 'spearman', 'archer', 'knight', 'ram', 'catapult', 'crossbow', 'berserker', 'paladin', 'horseArcher'];
/** Lusos, Nórdicos, Francos, Mouros. */
export type Civ = 'lusos' | 'norse' | 'franks' | 'moors';
export type BuildingKind = 'townCenter' | 'house' | 'farm' | 'warehouse' | 'barracks' | 'range'
  | 'stable' | 'smith' | 'tower' | 'workshop' | 'castle';
export const BUILDING_KINDS: readonly BuildingKind[] = ['townCenter', 'house', 'farm', 'warehouse', 'barracks',
  'range', 'stable', 'smith', 'tower', 'workshop', 'castle'];
export type NodeKind = 'bush' | 'tree' | 'mine';
export type Upgrade = 'attack' | 'health' | 'gather1' | 'gather2';
export const UPGRADES: readonly Upgrade[] = ['attack', 'health', 'gather1', 'gather2'];
export type Priority = 'balanced' | Resource | Split;
/** How many villagers the player wants on each resource; with more or fewer of them, the shares stay the same. */
export type Split = Record<Resource, number>;

/** A point in tiles: x to the right, y down. */
export interface Vec { x: number; y: number }

/** What a march does once there: attacks the base, attacks one building, or stands. */
export type MarchEnd = 'base' | 'target' | 'stand';
/** Soldiers who go together, each at a place beside or behind the guide, a point that walks. */
export interface March {
  id: number; owner: PlayerId; guide: Vec; /** A unit vector. */ heading: Vec; goal: Vec; end: MarchEnd;
  /** The building to attack, with `end` 'target'. */
  target?: EntityId;
  phase: 'muster' | 'march' | 'fight';
  /** The guide is at the goal, or as near as it gets: one inside a wood is never reached. */
  arrived: boolean;
  /** Seconds spent waiting for those behind, or of calm in a fight. */
  clock: number;
}

/** How a walk is getting on: the least way left so far, in tiles, and the seconds since it last grew less. */
export interface Headway { left: number; still: number }

/** What a unit is doing. */
export type Order =
  | { t: 'idle' }
  /** With a `prize`, wherever it has got to. `by`: the point a whole army makes for, until each sees its own place. */
  | { t: 'move'; to: Vec; prize?: EntityId; by?: Vec; headway?: Headway }
  | { t: 'attack'; target: EntityId; last?: Vec }
  | { t: 'attackMove'; to: Vec; headway?: Headway }
  /** In a march, at a place seen from its guide: x tiles ahead, y to the right. */
  | { t: 'march'; march: number; slot: Vec; end: MarchEnd }
  | { t: 'gather'; node: EntityId; manual?: boolean }
  | { t: 'deliver'; building: EntityId; back?: EntityId; manual?: boolean }
  | { t: 'build' | 'repair'; building: EntityId }
  | { t: 'flee'; from: Vec; safeSince: number | null };

/** A villager, soldier or siege engine. */
export interface Unit {
  id: EntityId; owner: PlayerId; kind: UnitKind; pos: Vec; hp: number; order: Order;
  /** Seconds until the next blow. */
  cooldown: number;
  carry: { res: Resource; amount: number } | null;
  /** Where an idle soldier returns to after a chase. */
  guard: Vec;
}

/** A building; `at` is its top-left tile. */
export interface Building {
  id: EntityId; owner: PlayerId; kind: BuildingKind; at: Vec; hp: number;
  /** 0 to 1; only at 1 does it do anything. */
  progress: number;
  queue: { kind: UnitKind; left: number }[];
  cooldown: number;
}

/** Something villagers gather from, on one tile. */
export interface ResourceNode { id: EntityId; kind: NodeKind; at: Vec; left: number }

/** What a player did in a match, for the summary at its end. */
export interface Stats {
  gathered: Record<Resource, number>;
  /** Trained; those there from the start are not counted. */
  villagers: number; soldiers: number;
  /** Enemy units brought down, and own units lost to an enemy. */
  defeated: number; lost: number;
  built: number; razed: number;
}
/** The figures of somebody who has done nothing yet. */
export const noStats = (): Stats => ({ gathered: { food: 0, wood: 0, gold: 0 }, villagers: 0, soldiers: 0, defeated: 0, lost: 0, built: 0, razed: 0 });

/** One side's own state. */
export interface Player {
  id: PlayerId; team: number; bot: boolean;
  /** None has no advantage and only the common soldiers. */
  civ: Civ | null;
  res: Record<Resource, number>;
  age: Age; ageLeft: number | null; upgrades: Upgrade[]; researching: { up: Upgrade; left: number }[];
  priority: Priority; alive: boolean;
  /** The war cry: seconds of its effect left, and seconds until it can be given again. */
  cry: { left: number; ready: number };
  /** The middle of the starting Town Centre; everyone knows where the bases are. */
  base: Vec;
  score: { economy: number; military: number; ages: number; relic: number };
  stats: Stats;
  explored: Uint8Array; visible: Uint8Array; seenBuildings: Map<EntityId, Building>;
}

/** What can happen in the middle of a match: a cart of gold crosses the map, chests appear, or the relic pays more for a while. */
export type FortuneKind = 'cart' | 'chest' | 'blessing';
/** Something on the map for whoever holds the ground round it; `left` is how long it stays. */
export interface Prize { id: EntityId; kind: 'cart' | 'chest'; at: Vec; claim: { by: PlayerId; left: number } | null; left: number }
/** What happened in a step, for sounds and effects. */
export interface GameEvent {
  t: 'hit' | 'shot' | 'death' | 'built' | 'collapse' | 'age' | 'relic' | 'underAttack' | 'fortune' | 'prize' | 'cry';
  at: Vec; to?: Vec; player?: PlayerId; entity?: EntityId; kind?: UnitKind | BuildingKind;
  /** What began, or what somebody took. */
  what?: FortuneKind;
}

/** How a match ended; no winners is a draw. */
export interface Result { winners: PlayerId[]; reason: 'conquest' | 'resign' }

/** A whole match. */
export interface GameState {
  tick: number; size: number; seed: number; theme: 'meadow' | 'autumn' | 'snow';
  /** 1 where nothing can walk. */
  blocked: Uint8Array;
  players: Player[]; units: Map<EntityId, Unit>; buildings: Map<EntityId, Building>; nodes: Map<EntityId, ResourceNode>;
  /** Never shown to anyone: a player sees only the orders of their own soldiers. */
  marches: Map<number, March>;
  relic: { at: Vec; owner: PlayerId | null; claim: { by: PlayerId; left: number } | null };
  /** `blessed` is how much longer the relic pays more; a cart goes along its `way`. */
  fortune: { prizes: (Prize & { way?: Vec[] })[]; blessed: number };
  nextId: number; rng: () => number; events: GameEvent[]; result: Result | null;
}

/** Why an order was refused. */
export type Reason = 'resources' | 'age' | 'requirement' | 'population' | 'villagers' | 'queueFull' | 'blocked'
  | 'limit' | 'notYours' | 'notVisible' | 'alreadyDone' | 'notReady' | 'gameOver' | 'invalid';

/** Everything a player can ask for. */
export type Command =
  | { t: 'move'; units: EntityId[]; to: Vec; prize?: EntityId }
  | { t: 'attack'; units: EntityId[]; target: EntityId }
  | { t: 'attackNearest' }
  /** The whole army back to its own base, without stopping to fight. */
  | { t: 'retreat' }
  /** For a while the whole army hits harder and goes faster. */
  | { t: 'warCry' }
  | { t: 'gather'; units: EntityId[]; node: EntityId }
  | { t: 'build'; kind: BuildingKind; at: Vec }
  | { t: 'buildFarm' }
  | { t: 'cancelBuild'; building: EntityId }
  /** `units` go themselves, to finish a site or to repair; without them the nearest villagers repair. */
  | { t: 'repair'; building: EntityId; units?: EntityId[] }
  | { t: 'train'; kind: UnitKind }
  | { t: 'priority'; value: Priority }
  | { t: 'advanceAge' }
  | { t: 'research'; up: Upgrade }
  /** Gives some food or wood away for gold. */
  | { t: 'trade'; give: 'food' | 'wood' }
  | { t: 'resign' };
