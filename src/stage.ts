// Ready-made moments of a match, for the checks that need one: a big battle, a town of
// each age. Reached only through ?scene= in the address.

import { addBuilding, addUnit, footprint, isBlocked } from './sim/map';
import type { Age, BuildingKind, GameState, UnitKind } from './sim/types';

const ARMY: readonly UnitKind[] = ['spearman', 'archer', 'knight', 'spearman', 'archer', 'catapult', 'spearman', 'knight', 'archer', 'ram'];
const TOWNS: readonly (readonly BuildingKind[])[] = [['house', 'house', 'barracks', 'farm', 'farm', 'warehouse'], ['range', 'stable', 'smith', 'tower', 'house'], ['castle', 'workshop', 'tower', 'house']];

/** What the checks can start from. */
export const STAGES: Record<string, (s: GameState) => void> = {
  /** Fifty a side, met before the first player's town. */
  battle(s) {
    town(s, 0, 2); town(s, 1, 2);
    const b = s.players[0].base;
    for (let i = 0; i < 50; i++) for (const side of [0, 1]) {
      const x = b.x + 7 + (i % 10) * 0.8 + side * 5.500, y = b.y + 7 - (i % 10) * 0.8 + side * 5.500 + Math.floor(i / 10) * (side ? 0.9 : -0.9);
      const u = addUnit(s, side, ARMY[i % ARMY.length], { x, y });
      u.order = { t: 'attackMove', to: { x: x + (side ? -5 : 5), y: y + (side ? -5 : 5) } };
    }
  },
  village(s) { town(s, 0, 0); }, feudal(s) { town(s, 0, 1); }, castles(s) { town(s, 0, 2); },
};

/** Builds a player's town up to an age, on the free ground round the Town Centre. */
function town(s: GameState, p: number, age: Age): void {
  const me = s.players[p]; me.age = age; me.res = { food: 640, wood: 480, gold: 350 }; me.explored.fill(1);
  for (const kind of TOWNS.slice(0, age + 1).flat()) place(s, p, kind);
  for (let i = 0; i < 6 + age * 4; i++) addUnit(s, p, (['villager', 'villager', 'spearman', 'archer', 'knight'] as const)[i % (age ? 5 : 3)], { x: me.base.x + 3 + (i % 5) * 0.8, y: me.base.y + 3 + Math.floor(i / 5) * 0.8 });
}
function place(s: GameState, p: number, kind: BuildingKind): void {
  const b = s.players[p].base;
  for (let r = 4; r < 14; r++) for (let k = 0; k < r * 8; k++) {
    const t = k / (r * 8) * Math.PI * 2 + r, at = { x: Math.round(b.x + Math.cos(t) * r - 1.5), y: Math.round(b.y + Math.sin(t) * r - 1.5) }, cells = footprint({ kind, at });
    const clash = [...s.buildings.values()].some(o => footprint(o).some(c => cells.some(d => Math.abs(c.x - d.x) <= 1 && Math.abs(c.y - d.y) <= 1)));
    if (!clash && cells.every(c => !isBlocked(s, c.x, c.y))) { addBuilding(s, p, kind, at); return; }
  }
}
