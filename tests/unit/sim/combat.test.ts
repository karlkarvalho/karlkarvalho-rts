import { describe, expect, it } from 'vitest';
import { balance, TICK } from '../../../src/sim/balance';
import { damage, stepCombat } from '../../../src/sim/combat';
import { addBuilding, addUnit } from '../../../src/sim/map';
import { invalidatePaths, separate } from '../../../src/sim/movement';
import type { GameState, Unit, UnitKind, Vec } from '../../../src/sim/types';
import { arena, unitsOf } from './helpers';

const run = (s: GameState, seconds: number, until?: () => boolean): void => {
  for (let i = 0; i < Math.round(seconds / TICK) && !until?.(); i++) { stepCombat(s, new Map()); separate(s); s.tick++; }
};
const plain = { attack: false };

describe('damage', () => {
  it.each([
    ['spearman', 'knight', 16], ['archer', 'spearman', 14], ['knight', 'archer', 21], ['spearman', 'spearman', 8],
    ['spearman', 'house', 2], ['archer', 'house', 2], ['ram', 'townCenter', 50], ['catapult', 'house', 108], ['archer', 'ram', 2.4], ['tower', 'ram', 2.4], ['townCenter', 'spearman', 20],
  ] as const)('%s on %s does %d', (a, b, n) => expect(damage(a, b, plain)).toBeCloseTo(n));
  it('grows by a fifth with the smith, for soldiers only', () => {
    expect(damage('spearman', 'knight', { attack: true })).toBeCloseTo(19.2);
    expect(damage('tower', 'knight', { attack: true })).toBe(8);
  });
});

/** Two groups meet in the open; gives the survivors of each side. */
function battle(seed: number, a: [UnitKind, number], b: [UnitKind, number]): [number, number] {
  const s = arena({ seed });
  [a, b].forEach(([kind, n], side) => {
    for (let i = 0; i < n; i++) {
      const u = addUnit(s, side, kind, { x: (side ? 36 : 24) + Math.floor(i / 7) * (side ? 0.8 : -0.8) + s.rng() * 0.2, y: 27 + (i % 7) * 0.8 + s.rng() * 0.2 });
      u.order = { t: 'attackMove', to: { x: side ? 24 : 36, y: 30 } };
    }
  });
  run(s, 120, () => !unitsOf(s, 0).length || !unitsOf(s, 1).length);
  return [unitsOf(s, 0).length, unitsOf(s, 1).length];
}

describe('counters at the same cost', () => {
  it.each([
    [['spearman', 12], ['knight', 7]], [['knight', 7], ['archer', 13]], [['archer', 13], ['spearman', 12]],
  ] as [[UnitKind, number], [UnitKind, number]][])('%j beat %j on five seeds, from either side', (win, lose) => {
    for (let seed = 1; seed <= 5; seed++) {
      const [w, l] = battle(seed, win, lose);
      expect(w).toBeGreaterThan(0); expect(l).toBe(0);
      const [l2, w2] = battle(seed, lose, win);
      expect(w2).toBeGreaterThan(0); expect(l2).toBe(0);
    }
  });
});

describe('attacking a Town Centre', () => {
  const siege = (army: [UnitKind, number][]): GameState => {
    const s = arena({ keepBases: true }), tc = [...s.buildings.values()].find(b => b.owner === 1)!;
    for (const [kind, n] of army) for (let i = 0; i < n; i++) addUnit(s, 0, kind, { x: 42 + i * 0.6, y: 42 }).order = { t: 'attackMove', to: { x: tc.at.x + 2, y: tc.at.y + 2 } };
    run(s, 150, () => !unitsOf(s, 0).length || !s.buildings.has(tc.id));
    return s;
  };
  it('10 spearmen die at an undefended one', () => {
    const s = siege([['spearman', 10]]);
    expect(unitsOf(s, 0)).toHaveLength(0);
    expect([...s.buildings.values()].some(b => b.owner === 1)).toBe(true);
  });
  it('3 rams with 6 spearmen bring it down', () => {
    expect([...siege([['ram', 3], ['spearman', 6]]).buildings.values()].some(b => b.owner === 1)).toBe(false);
  });
});

describe('catapults', () => {
  it('hurt every enemy within 1.5 tiles of the shot and no friend', () => {
    const s = arena();
    const c = addUnit(s, 0, 'catapult', { x: 20, y: 20 });
    const foes = [0, 0.6, 1.2].map(d => addUnit(s, 1, 'villager', { x: 27 + d, y: 20 })), far = addUnit(s, 1, 'villager', { x: 29.5, y: 20 }), friend = addUnit(s, 0, 'villager', { x: 27, y: 20.8 });
    c.order = { t: 'attack', target: foes[0].id };
    stepCombat(s, new Map());
    for (const f of foes) expect(f.hp).toBe(4);
    expect(far.hp).toBe(40);
    expect(friend.hp).toBe(40);
  });
});

describe('blows during a war cry', () => {
  it('are a quarter harder, the splash of a shot too', () => {
    const s = arena();
    const c = addUnit(s, 0, 'catapult', { x: 20, y: 20 }), spear = addUnit(s, 0, 'spearman', { x: 20, y: 40 });
    const foes = [0, 1.2].map(d => addUnit(s, 1, 'knight', { x: 27 + d, y: 20 })), near = addUnit(s, 1, 'villager', { x: 20.8, y: 40 });
    c.order = { t: 'attack', target: foes[0].id }; spear.order = { t: 'attack', target: near.id };
    s.players[0].cry = { left: 8, ready: 60 };
    stepCombat(s, new Map());
    expect(near.hp).toBe(balance.units.villager.hp - 10);
    for (const f of foes) expect(f.hp).toBeCloseTo(balance.units.knight.hp - damage('catapult', 'knight', plain) * 1.25);
  });
});

describe('soldiers left alone', () => {
  it('attack who comes into sight, give up 8 tiles away, and come back', () => {
    const s = arena(), a = addUnit(s, 0, 'spearman', { x: 30, y: 30 }), bait = addUnit(s, 1, 'knight', { x: 35, y: 30 });
    bait.order = { t: 'move', to: { x: 60, y: 30 } };
    let furthest = 0;
    for (let i = 0; i < 200; i++) { run(s, TICK); furthest = Math.max(furthest, a.pos.x - 30); }
    expect(furthest).toBeGreaterThan(2);
    expect(furthest).toBeLessThan(8.5);
    expect(Math.hypot(a.pos.x - 30, a.pos.y - 30)).toBeLessThan(1);
  });
});

describe('attack move', () => {
  it('fights what it meets, then goes on', () => {
    const s = arena(), army = Array.from({ length: 4 }, (_, i) => addUnit(s, 0, 'spearman', { x: 20, y: 20 + i * 0.7 }));
    addUnit(s, 1, 'villager', { x: 27, y: 24 });
    for (const u of army) u.order = { t: 'attackMove', to: { x: 40, y: 20 } };
    run(s, 25);
    expect(unitsOf(s, 1)).toHaveLength(0);
    for (const u of army) expect(Math.hypot(u.pos.x - 40, u.pos.y - 20)).toBeLessThan(3);
  });
});

describe('a target that goes away', () => {
  function chase(): { s: GameState; a: Unit; t: Unit } {
    const s = arena(), a = addUnit(s, 0, 'spearman', { x: 20, y: 20 }), t = addUnit(s, 1, 'villager', { x: 30, y: 20 });
    a.order = { t: 'attack', target: t.id };
    run(s, 1);
    return { s, a, t };
  }
  it('dies on the way: attacks the nearest enemy in sight, or stops', () => {
    const { s, a, t } = chase();
    s.units.delete(t.id);
    run(s, 1);
    expect(a.order.t).toBe('idle');
    const two = chase(), other = addUnit(two.s, 1, 'villager', { x: 26, y: 20 });
    two.s.units.delete(two.t.id);
    run(two.s, 15);
    expect(two.s.units.has(other.id)).toBe(false);
  });
  it('leaves sight: goes to where it was last seen and stops', () => {
    const { s, a, t } = chase();
    s.players[0].visible.fill(0);
    t.pos = { x: 50, y: 50 };
    run(s, 15);
    expect(Math.hypot(a.pos.x - 30, a.pos.y - 20)).toBeLessThan(1);
    expect(a.order.t).toBe('idle');
  });
  it('a building that falls is let go of too', () => {
    const s = arena(), a = addUnit(s, 0, 'spearman', { x: 20, y: 20 }), h = addBuilding(s, 1, 'house', { x: 26, y: 20 });
    a.order = { t: 'attack', target: h.id };
    run(s, 1);
    s.buildings.delete(h.id);
    run(s, 1);
    expect(a.order.t).toBe('idle');
  });
});

describe('kills', () => {
  it('score a fifth of what the dead cost', () => {
    const s = arena(), a = addUnit(s, 0, 'knight', { x: 20, y: 20 }), t = addUnit(s, 1, 'archer', { x: 21, y: 20 });
    t.hp = 1; a.order = { t: 'attack', target: t.id };
    run(s, 0.2);
    expect(s.players[0].score.military).toBeCloseTo(13);
    expect(s.events.some(e => e.t === 'death')).toBe(true);
  });
  it('fall on both sides at once when both strike the last blow together', () => {
    const s = arena(), a = addUnit(s, 0, 'spearman', { x: 20, y: 20 }), b = addUnit(s, 1, 'spearman', { x: 20.8, y: 20 });
    a.hp = b.hp = 1;
    run(s, 0.1);
    expect(s.units.size).toBe(0);
  });
});

describe('preferred targets', () => {
  // Friends are at (30, 30); the enemy a soldier would take without a preference is always added first.
  const at = (s: GameState, p: number, kind: UnitKind, x: number): Unit => addUnit(s, p, kind, { x, y: 30 });
  const struck = (s: GameState, u: Unit) => s.events.flatMap(e => (e.t === 'hit' || e.t === 'shot') && e.entity === u.id ? [e.to] : []);

  it('a spearman picks the knight over an archer just as near', () => {
    const s = arena(), u = at(s, 0, 'spearman', 30);
    at(s, 1, 'archer', 29); const knight = at(s, 1, 'knight', 31);
    stepCombat(s, new Map());
    expect(struck(s, u)).toEqual([knight.pos]);
  });
  it('but not one 4 tiles further', () => {
    const s = arena(), u = at(s, 0, 'spearman', 30);
    at(s, 1, 'archer', 28); at(s, 1, 'knight', 36);
    stepCombat(s, new Map());
    expect(u.pos.x).toBeLessThan(30); // walks to the archer, away from the knight
  });
  it('a knight picks a catapult over a spearman just as near', () => {
    const s = arena(), u = at(s, 0, 'knight', 30);
    at(s, 1, 'spearman', 31); const catapult = at(s, 1, 'catapult', 29);
    stepCombat(s, new Map());
    expect(struck(s, u)).toEqual([catapult.pos]);
  });
  it('a ram still goes for the building', () => {
    const s = arena(), u = at(s, 0, 'ram', 30);
    at(s, 1, 'spearman', 28); addBuilding(s, 1, 'house', { x: 34, y: 29 });
    stepCombat(s, new Map());
    expect(u.pos.x).toBeGreaterThan(30);
  });
  it('a soldier at rest strikes the enemy beside it, not leaving it for a preferred one past its leash', () => {
    const s = arena(), u = at(s, 0, 'spearman', 37);
    u.guard = { x: 30, y: 30 };
    const archer = at(s, 1, 'archer', 36.5); at(s, 1, 'knight', 39.8);
    stepCombat(s, new Map());
    expect(struck(s, u)).toEqual([archer.pos]);
  });
  it('a paladin is preferred by a berserker as a knight is', () => {
    const s = arena(), u = at(s, 0, 'berserker', 30);
    at(s, 1, 'archer', 29); const paladin = at(s, 1, 'paladin', 31);
    stepCombat(s, new Map());
    expect(struck(s, u)).toEqual([paladin.pos]);
  });
});

describe('a soldier who gets no nearer', () => {
  const far = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
  const crowd = (s: GameState, kinds: UnitKind[], t: 'move' | 'attackMove', to: Vec): Unit[] => kinds.map((k, i) => { const u = addUnit(s, 0, k, { x: 10 + i % 8 * 0.7, y: 28 + Math.floor(i / 8) * 0.7 }); u.order = { t, to: { ...to } }; return u; });
  const shut = (s: GameState, closed: (x: number, y: number) => boolean): void => { for (let i = 0; i < s.size ** 2; i++) if (closed(i % s.size, Math.floor(i / s.size))) s.blocked[i] = 1; invalidatePaths(s); };
  const kinds: UnitKind[] = ['spearman', 'archer', 'knight', 'ram', 'catapult'];

  it('rests, so that forty sent to one place all come to a stop', () => {
    for (const t of ['move', 'attackMove'] as const) for (const mixed of [false, true]) {
      const s = arena(), us = crowd(s, Array.from({ length: 40 }, (_, i) => mixed ? kinds[i % 5] : 'spearman'), t, { x: 45, y: 30 });
      run(s, 60, () => us.every(u => u.order.t === 'idle'));
      expect(us.filter(u => u.order.t !== 'idle')).toEqual([]);
      for (const u of us) { expect(far(u.pos, { x: 45, y: 30 })).toBeLessThan(5); expect(far(u.guard, u.pos)).toBeLessThan(2); }
    }
  });

  it('is not one who walks a long road, whatever their pace', () => {
    for (const kind of [...kinds, 'villager'] as const) for (const t of ['move', 'attackMove'] as const) {
      const s = arena(), [u] = crowd(s, [kind], t, { x: 60, y: 60 });
      run(s, 90, () => u.order.t === 'idle'); expect(far(u.pos, { x: 60, y: 60 })).toBeLessThanOrEqual(1);
    }
  });

  it('nor one who has to go a long way round, away from the place at first', () => {
    for (const kind of kinds) {
      const s = arena(); shut(s, (x, y) => x === 30 && y > 15 || y === 40 && x > 5 && x < 30);
      const u = addUnit(s, 0, kind, { x: 28, y: 38 }); u.order = { t: 'move', to: { x: 34.5, y: 38.5 } };
      run(s, 120, () => u.order.t === 'idle'); expect(far(u.pos, { x: 34.5, y: 38.5 })).toBeLessThan(0.5);
    }
  });

  it('nor one whose way is closed ahead and who must turn back', () => {
    for (const kind of kinds) for (const y of [20, 12, 9, 7]) { // the new way is longer by much, or by little
      const s = arena(); shut(s, (x, at) => x === 30 && at !== 22 && at !== y);
      const u = addUnit(s, 0, kind, { x: 20, y: 22.5 }); u.order = { t: 'move', to: { x: 40.5, y: 22.5 } };
      run(s, 4); shut(s, (x, at) => x === 30 && at === 22);
      run(s, 90, () => u.order.t === 'idle'); expect(far(u.pos, { x: 40.5, y: 22.5 })).toBeLessThan(0.5);
    }
  });

  it('is told in so many seconds, a villager too', () => {
    const s = arena(), u = addUnit(s, 0, 'villager', { x: 30, y: 30 }); u.order = { t: 'move', to: { x: 40, y: 30 } };
    const held = (n: number): void => { for (let i = 0; i < n; i++) { stepCombat(s, new Map()); u.pos = { x: 30, y: 30 }; } };
    held(balance.combat.giveUp / TICK - 1); expect(u.order.t).toBe('move'); held(3); expect(u.order.t).toBe('idle');
  });

  it('is not one who fights on the way: the count is for walking', () => {
    const s = arena(), u = addUnit(s, 0, 'spearman', { x: 30, y: 30 }), foe = addUnit(s, 1, 'spearman', { x: 30.8, y: 30 }), to = { x: 45, y: 30 };
    u.hp = 1e6; foe.hp = 1e6; u.order = { t: 'attackMove', to };
    run(s, balance.combat.giveUp * 3); expect(u.order).toEqual({ t: 'attackMove', to });
    s.units.delete(foe.id); run(s, 30, () => u.order.t === 'idle'); expect(far(u.pos, to)).toBeLessThanOrEqual(1);
  });

  it('is not one of many who queue at a narrow way', () => {
    for (const t of ['move', 'attackMove'] as const) {
      const s = arena(); shut(s, (x, y) => x >= 28 && x < 36 && y !== 30 && y !== 31);
      const us = crowd(s, Array(40).fill('spearman'), t, { x: 50, y: 30 });
      run(s, 90, () => us.every(u => u.order.t === 'idle')); for (const u of us) expect(u.pos.x).toBeGreaterThan(40);
    }
  });
});
