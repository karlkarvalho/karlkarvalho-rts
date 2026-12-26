// The civilizations. Each has a small advantage of its own, and one kind of soldier that
// takes the place of a common one: it is trained in the same building and beats, and is
// beaten by, the same kinds. The numbers are in data/game_balance.json.

import { balance } from './balance';
import type { Civ, UnitKind } from './types';
import { UNIT_KINDS } from './types';

/** Every civilization, in the order they are shown. */
export const CIVS: readonly Civ[] = ['lusos', 'norse', 'franks', 'moors'];

/** A civilization named from outside, or null when there is none of that name. */
export function cleanCiv(raw: unknown): Civ | null { return CIVS.find(c => c === raw) ?? null; }

/** The common kind that a kind fights as. */
export function roleOf(kind: UnitKind): UnitKind { return balance.units[kind].standsFor ?? kind; }

/** What a civilization trains when a common kind is asked for. */
export function kindFor(civ: Civ | null, kind: UnitKind): UnitKind {
  return UNIT_KINDS.find(k => balance.units[k].civ !== undefined && balance.units[k].civ === civ && balance.units[k].standsFor === kind) ?? kind;
}

/** Everything a civilization can train, villagers included. */
export function trainable(civ: Civ | null): UnitKind[] { return UNIT_KINDS.filter(k => balance.units[k].civ === undefined).map(k => kindFor(civ, k)); }

/** The seconds a unit takes to train. */
export function trainingTime(civ: Civ | null, kind: UnitKind): number {
  return balance.units[kind].time * (kind === 'villager' || !civ ? 1 : balance.civs[civ].training ?? 1);
}

/** The one kind that only a civilization has. */
export function ownKind(civ: Civ): UnitKind { return UNIT_KINDS.find(k => balance.units[k].civ === civ)!; }
