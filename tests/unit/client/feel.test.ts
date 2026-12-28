import { describe, expect, it } from 'vitest';
import { answerOf, cheers, createCharges, createEncounter, dustLeft, dying, flinch, flinches, freeArmy, gate, leap, marchers, oneIn, rallySeen, strike, tread } from '../../../src/client/feel';
import { balance } from '../../../src/sim/balance';
import type { GameEvent, Order, Unit, UnitKind, Vec } from '../../../src/sim/types';
import type { PlayerView } from '../../../src/sim/vision';

const ear: Vec = { x: 20, y: 20 };
const unit = (id: number, kind: UnitKind, pos: Vec = ear, order: Order = { t: 'idle' }, owner = 0): Unit => ({ id, owner, kind, pos: { ...pos }, hp: 10, order, cooldown: 0, carry: null, guard: { ...pos } });
const view = (units: Unit[], tick = 0): PlayerView => ({ tick, size: 64, units, me: { id: 0, base: { x: 10, y: 10 } } }) as unknown as PlayerView;
const hit = (u: Unit, to: Vec = u.pos): GameEvent => ({ t: 'hit', at: { ...u.pos }, to, entity: u.id, player: u.owner, kind: u.kind });

describe('what a blow and a death sound like', () => {
  it('goes by who gave the blow', () => {
    expect(strike('hit', 'ram')).toBe('ram');
    expect(strike('hit', 'knight')).toBe('hit');
    expect(strike('shot', 'catapult')).toBe('launch');
    expect(strike('shot', 'tower')).toBe('bow');
    expect(strike('hit', undefined)).toBe('hit');
  });
  it('goes by who died', () => {
    for (const k of ['knight', 'paladin', 'horseArcher'] as const) expect(dying(k)).toEqual(['death', 'cry', 'neigh']);
    for (const k of ['ram', 'catapult'] as const) expect(dying(k)).toEqual(['wreck']);
    expect(dying('villager')).toEqual(['death', 'cry']);
    expect(dying(undefined)).toEqual(['death', 'cry']);
  });
});

describe('how often a sound may come', () => {
  it('lets one of ten at the same instant through, and the next after the gap', () => {
    const g = gate(0.25);
    expect(Array.from({ length: 10 }, () => g(5)).filter(Boolean)).toHaveLength(1);
    expect(g(5.26)).toBe(true);
  });
  it('lets no burst through when the clock jumps, and does not stick when it goes back', () => {
    const g = gate(0.3);
    expect(g(5)).toBe(true);
    expect([g(900), g(900), g(900.1)]).toEqual([true, false, false]);
    expect([g(2), g(2), g(2.1)]).toEqual([true, false, false]);
    expect(g(2.31)).toBe(true);
  });
  it('counts one in four', () => {
    const one = oneIn(4);
    expect(Array.from({ length: 40 }, () => one()).filter(Boolean)).toHaveLength(10);
  });
});

describe('an army on the move', () => {
  const walking = (kind: UnitKind, n: number, at: Vec = ear, heat = 0, from = 0.1) => {
    const units = Array.from({ length: n }, (_, i) => unit(i + 1, kind, at));
    return tread(units, new Map(units.map(u => [u.id, { x: at.x - from, y: at.y }])), ear, heat);
  };
  it('is heard marching from three on foot, no louder past twelve', () => {
    expect(walking('spearman', 2).step).toBeNull();
    expect(walking('spearman', 3).step).toEqual({ every: 0.3, volume: 0.18 });
    expect(walking('archer', 12).step).toEqual({ every: 0.3, volume: 0.5 });
    expect(walking('spearman', 30).step).toEqual(walking('spearman', 12).step);
  });
  it('gallops closer together the more horses there are, up to six', () => {
    expect(walking('knight', 1)).toEqual({ hoof: { every: 0.26, volume: 0.5 }, step: null, creak: null });
    expect(walking('paladin', 6).hoof!.every).toBeCloseTo(0.11);
    expect(walking('horseArcher', 20).hoof!.every).toBeCloseTo(0.11);
  });
  it('creaks with a siege engine', () => {
    expect(walking('ram', 1)).toEqual({ hoof: null, step: null, creak: { every: 0.9, volume: 0.3 } });
    expect(walking('catapult', 1).creak).not.toBeNull();
  });
  it('is quieter farther off and silent out of earshot', () => {
    expect(walking('knight', 1, { x: 25.5, y: 20 }).hoof!.volume).toBeCloseTo(0.25);
    expect(walking('knight', 6, { x: 32, y: 20 })).toEqual({ hoof: null, step: null, creak: null });
  });
  it('is half as loud in the heat of a fight', () => {
    expect(walking('knight', 1, ear, 1).hoof!.volume).toBeCloseTo(0.25);
    expect(walking('spearman', 12, ear, 1).step!.volume).toBeCloseTo(0.25);
  });
  it('counts only those who have moved, and never villagers', () => {
    const silent = { hoof: null, step: null, creak: null };
    expect(walking('villager', 8)).toEqual(silent);
    expect(walking('knight', 4, ear, 0, 0)).toEqual(silent);
    expect(walking('knight', 4, ear, 0, 0.005)).toEqual(silent);
    expect(tread([unit(1, 'knight')], new Map(), ear, 0)).toEqual(silent);
  });
});

describe('our attack meeting the enemy', () => {
  const to = { x: 30, y: 30 };
  const ours = unit(1, 'spearman', ear, { t: 'attackMove', to }), mate = unit(2, 'archer', ear, { t: 'attackMove', to });
  const v = view([ours, mate]);
  it('is told once, then not before twelve seconds nor without four of calm', () => {
    const met = createEncounter();
    expect(met(10, [hit(ours)], v)).toBe(true);
    expect(met(15, [hit(ours)], v)).toBe(false);
    for (let t = 16; t <= 30; t++) expect(met(t, [hit(mate)], v)).toBe(false);
    expect(met(33, [hit(ours)], v)).toBe(false);
    expect(met(37, [{ ...hit(mate), t: 'shot' }], v)).toBe(true);
  });
  it('takes no notice of those who are not attacking, nor of the enemy', () => {
    const moving = unit(3, 'spearman', ear, { t: 'move', to }), still = unit(4, 'spearman'), foe = unit(5, 'spearman', ear, { t: 'attackMove', to }, 1);
    const all = view([moving, still, foe]);
    for (const u of [moving, still, foe]) expect(createEncounter()(10, [hit(u)], all)).toBe(false);
  });
});

describe('our troops not yet attacking', () => {
  const to = { x: 30, y: 30 };
  const busy = unit(1, 'spearman', ear, { t: 'attackMove', to });
  it('are none when all are on the attack', () => {
    expect(freeArmy(view([busy, unit(2, 'villager'), unit(3, 'knight', ear, { t: 'idle' }, 1)]))).toBeNull();
  });
  it('are those left, with the middle of them', () => {
    const a = unit(4, 'knight', { x: 4, y: 6 }), b = unit(5, 'archer', { x: 8, y: 10 }, { t: 'move', to });
    const free = freeArmy(view([busy, a, b, unit(2, 'villager')]))!;
    expect(free.units.map(u => u.id)).toEqual([4, 5]);
    expect(free.middle).toEqual({ x: 6, y: 8 });
  });
});

describe('a charge', () => {
  const target = { x: 30, y: 30 };
  /** Feeds the riders' places and then their blows, after `tiles` ridden. */
  const ride = (tiles: number, kind: UnitKind = 'knight') => {
    const charges = createCharges(), u = unit(1, kind, { x: 10, y: 10 });
    charges(1, view([u], 1), []);
    for (let i = 1; i <= 7; i++) charges(1 + i / 10, view([{ ...u, pos: { x: 10 + tiles * i / 7, y: 10 } }], 1 + i), []);
    const at = { ...u, pos: { x: 10 + tiles, y: 10 } };
    return { charges, at, blow: (now: number) => charges(now, view([at], 20), [hit(at, target)]) };
  };
  it('lands with the first blow after a long ride, and not with the next', () => {
    const { blow } = ride(3.5);
    expect(blow(1.8)).toEqual([target]);
    expect(blow(5)).toEqual([]);
  });
  it('needs a ride, and a rider', () => {
    expect(ride(1).blow(1.8)).toEqual([]);
    expect(ride(3.5, 'spearman').blow(1.8)).toEqual([]);
  });
  it('is one only when two arrive within a second and a half', () => {
    const charges = createCharges(), a = unit(1, 'knight', { x: 10, y: 10 }), b = unit(2, 'paladin', { x: 10, y: 12 });
    charges(1, view([a, b], 1), []);
    const units = [{ ...a, pos: { x: 14, y: 10 } }, { ...b, pos: { x: 14, y: 12 } }];
    expect(charges(5, view(units, 2), [hit(units[0], target)])).toHaveLength(1);
    expect(charges(5.5, view(units, 3), [hit(units[1], target)])).toEqual([]);
  });
  it('forgets the ride of one who went out of sight', () => {
    const { charges, at, blow } = ride(3.5);
    charges(1.8, view([], 10), []);
    charges(1.9, view([at], 11), []);
    expect(blow(2)).toEqual([]);
  });
  it('still counts when the rider pulls up just before striking', () => {
    const { charges, at, blow } = ride(3.5);
    for (let i = 1; i <= 8; i++) charges(1.7 + i / 10, view([at], 8 + i), []);
    expect(blow(2.6)).toEqual([target]);
  });
  it('is lost once the rider has stood a while', () => {
    const { charges, at, blow } = ride(3.5);
    for (let i = 1; i <= 50; i++) charges(1.7 + i / 10, view([at], 8 + i), []);
    expect(blow(6.8)).toEqual([]);
  });
});

describe('the dust of a march', () => {
  const at = (...xs: number[]) => xs.map((x, id) => ({ id, at: { x, y: 0 } }));
  it('is raised by those who walk three or more together', () => {
    expect(marchers(at(0, 1)).size).toBe(0);
    expect([...marchers(at(0, 1, 1.5))].sort()).toEqual([0, 1, 2]);
    expect([...marchers(at(0, 1.5, 3, 20))].sort()).toEqual([0, 1, 2]);
    expect(marchers(at(0, 5, 10)).size).toBe(0);
  });
  it('never passes forty specks alive', () => {
    expect([dustLeft(40), dustLeft(37), dustLeft(60)]).toEqual([0, 3, 0]);
  });
});

describe('where a retreat gathers', () => {
  it('is a little way from our base towards the middle of the map', () => {
    const p = rallySeen(view([])), far = balance.formation.rally / Math.SQRT2;
    expect(p.x).toBeCloseTo(10 + far);
    expect(p.y).toBeCloseTo(10 + far);
  });
});

describe('a body that is struck', () => {
  it('gives way and is back where it was in a fifth of a second', () => {
    expect(flinch(0)).toBe(0); expect(flinch(0.06)).toBeGreaterThan(0.8); expect(flinch(0.2)).toBe(0); expect(flinch(9)).toBe(0); expect(flinch(-1)).toBe(0);
  });
  it('is men and horses, not engines', () => { expect(['spearman', 'villager', 'knight'].every(k => flinches(k as UnitKind))).toBe(true); expect(['ram', 'catapult'].some(k => flinches(k as UnitKind))).toBe(false); });
});

describe('who answers an order', () => {
  const of = (...kinds: UnitKind[]) => answerOf(kinds.map(kind => ({ kind })));
  it('is the kind there is most of', () => {
    expect(of('spearman', 'spearman', 'archer')).toBe('foot'); expect(of('archer', 'crossbow', 'knight')).toBe('bow'); expect(of('knight', 'paladin', 'horseArcher', 'ram')).toBe('horse'); expect(of('ram', 'catapult')).toBe('siege');
  });
  it('is nobody when only villagers were sent', () => { expect(of('villager', 'villager')).toBeNull(); expect(of()).toBeNull(); expect(of('villager', 'villager', 'archer')).toBe('bow'); });
});

describe('who cheers when a match is over', () => {
  it('is everybody who won, and nobody before the end or in a draw', () => {
    expect(cheers({ winners: [0, 2], reason: 'conquest' }, 2)).toBe(true); expect(cheers({ winners: [0, 2], reason: 'resign' }, 1)).toBe(false);
    expect(cheers({ winners: [], reason: 'conquest' }, 0)).toBe(false); expect(cheers(null, 0)).toBe(false);
  });
});

describe('a jump for joy', () => {
  it('leaves the ground and comes back to it, never below', () => { const high = Array.from({ length: 60 }, (_, i) => leap(i * 0.02)); expect(Math.min(...high)).toBeGreaterThanOrEqual(0); expect(Math.max(...high)).toBeGreaterThan(0.2); expect(leap(0)).toBe(0); });
});
