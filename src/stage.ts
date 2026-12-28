// Ready-made moments of a match, for the checks that need one: a big battle, a town of
// each age. Reached only through ?scene= in the address.

import { balance } from './sim/balance';
import { kindFor } from './sim/civs';
import { popCap } from './sim/construction';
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
      const u = addUnit(s, side, kindFor(s.players[side].civ, ARMY[i % ARMY.length]), { x, y });
      u.order = { t: 'attackMove', to: { x: x + (side ? -5 : 5), y: y + (side ? -5 : 5) } };
    }
  },
  /** Every place taken on both sides and two more: forty against forty before the first town, all the others at work round the second. */
  crowd(s) {
    town(s, 0, 2); town(s, 1, 2);
    const [near, far] = s.players.map(p => p.base);
    for (let i = 0; i < 40; i++) for (const side of [0, 1]) {
      const x = near.x + 7 + (i % 10) * 0.8 + side * 5.5, y = near.y + 7 - (i % 10) * 0.8 + side * 5.5 + Math.floor(i / 10) * (side ? 0.9 : -0.9);
      addUnit(s, side, kindFor(s.players[side].civ, ARMY[i % ARMY.length]), { x, y }).order = { t: 'attackMove', to: { x: x + (side ? -5 : 5), y: y + (side ? -5 : 5) } };
    }
    for (let i = 0; i < 240; i++) addUnit(s, i % 2, 'villager', { x: far.x - 9 + (i % 20) * 0.9, y: far.y - 9 + Math.floor(i / 20) * 1.5 });
  },
  /** A town that is being brought down: some of it burns, and a house falls within the first second. */
  siege(s) {
    town(s, 0, 2); town(s, 1, 2);
    const mine = [...s.buildings.values()].filter(b => b.owner === 0), of = (k: BuildingKind) => mine.filter(b => b.kind === k);
    for (const [k, share] of [['barracks', 0.25], ['townCenter', 0.5], ['castle', 0.3]] as const) for (const b of of(k)) b.hp *= share;
    of('house')[0].hp = 1;
    for (const [i, b] of mine.filter(x => x.kind !== 'farm').entries()) if (i < 7) { const u = addUnit(s, 1, i % 2 ? 'ram' : 'knight', { x: b.at.x - 0.8, y: b.at.y + 1 }); u.order = { t: 'attack', target: b.id }; }
    const h = of('house')[0], ram = addUnit(s, 1, 'ram', { x: h.at.x - 0.6, y: h.at.y + 1 }); ram.order = { t: 'attack', target: h.id };
  },
  /** A cart of gold and a chest within reach of some soldiers, and the relic paying more. */
  fortune(s) {
    town(s, 0, 1); const b = s.players[0].base, { cart, chest, blessing } = balance.fortune;
    s.fortune.blessed = blessing.seconds;
    s.fortune.prizes.push({ id: s.nextId++, kind: 'cart', at: { x: b.x + 9, y: b.y + 6 }, claim: null, left: cart.lasts, way: [{ x: b.x + 9, y: b.y + 30 }] }, { id: s.nextId++, kind: 'chest', at: { x: b.x + 6, y: b.y + 9.5 }, claim: null, left: chest.lasts });
  },
  /** The other's Town Centre about to fall to three rams and those who came with them, far from where the player is looking. */
  lastblow(s) {
    town(s, 0, 2); town(s, 1, 1);
    const tc = [...s.buildings.values()].find(b => b.owner === 1 && b.kind === 'townCenter')!; tc.hp = 30;
    for (let i = 0; i < 3; i++) { const u = addUnit(s, 0, 'ram', { x: tc.at.x - 0.7, y: tc.at.y + 0.6 + i }); u.order = { t: 'attack', target: tc.id }; }
    for (let i = 0; i < 9; i++) addUnit(s, 0, kindFor(s.players[0].civ, (['spearman', 'archer', 'knight'] as const)[i % 3]), { x: tc.at.x - 1 + (i % 5) * 1.1, y: tc.at.y + 5.2 + Math.floor(i / 5) * 1.2 });
  },
  /** Two dozen soldiers of every kind, out in the open on the way to the other side. */
  army(s) {
    town(s, 0, 2); const b = s.players[0].base, dx = Math.sign(s.size / 2 - b.x), dy = Math.sign(s.size / 2 - b.y);
    const open = Array.from({ length: 64 }, (_, i) => ({ x: b.x + dx * (8 + i % 8) + 0.5, y: b.y + dy * (8 + Math.floor(i / 8)) + 0.5 })).filter(p => !isBlocked(s, Math.floor(p.x), Math.floor(p.y)));
    open.slice(0, 24).forEach((p, i) => addUnit(s, 0, kindFor(s.players[0].civ, ARMY[i % ARMY.length]), p));
  },
  /** Every place taken: room for as many as there can ever be, and still no Castle. */
  full(s) {
    town(s, 0, 2, 'castle');
    for (let i = 0; i < balance.popMax && popCap(s, 0) < balance.popMax; i++) place(s, 0, 'house');
  },
  village(s) { town(s, 0, 0); }, feudal(s) { town(s, 0, 1); }, castles(s) { town(s, 0, 2); },
};

/** Builds a player's town up to an age, on the free ground round the Town Centre, leaving out one kind if asked. */
function town(s: GameState, p: number, age: Age, without?: BuildingKind): void {
  const me = s.players[p]; me.age = age; me.res = { food: 640, wood: 480, gold: 350 }; me.explored.fill(1);
  for (const kind of TOWNS.slice(0, age + 1).flat()) if (kind !== without) place(s, p, kind);
  for (let i = 0; i < 6 + age * 4; i++) addUnit(s, p, kindFor(me.civ, (['villager', 'villager', 'spearman', 'archer', 'knight'] as const)[i % (age ? 5 : 3)]), { x: me.base.x + 3 + (i % 5) * 0.8, y: me.base.y + 3 + Math.floor(i / 5) * 0.8 });
}
function place(s: GameState, p: number, kind: BuildingKind): void {
  const b = s.players[p].base;
  for (let r = 4; r < 14; r++) for (let k = 0; k < r * 8; k++) {
    const t = k / (r * 8) * Math.PI * 2 + r, at = { x: Math.round(b.x + Math.cos(t) * r - 1.5), y: Math.round(b.y + Math.sin(t) * r - 1.5) }, cells = footprint({ kind, at });
    const clash = [...s.buildings.values()].some(o => footprint(o).some(c => cells.some(d => Math.abs(c.x - d.x) <= 1 && Math.abs(c.y - d.y) <= 1)));
    if (!clash && cells.every(c => !isBlocked(s, c.x, c.y))) { addBuilding(s, p, kind, at); return; }
  }
}
