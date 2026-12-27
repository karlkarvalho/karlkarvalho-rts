import { describe, expect, it } from 'vitest';
import { balance, TICK } from '../../../src/sim/balance';
import { roleOf } from '../../../src/sim/civs';
import { placeBuilding, removeBuilding } from '../../../src/sim/construction';
import { spotOf } from '../../../src/sim/formation';
import { addUnit, middle } from '../../../src/sim/map';
import { placeOf, startMarch } from '../../../src/sim/march';
import { invalidatePaths } from '../../../src/sim/movement';
import { eliminate } from '../../../src/sim/scoring';
import { step } from '../../../src/sim/step';
import type { Building, GameState, March, PlayerId, Unit, UnitKind, Vec } from '../../../src/sim/types';
import { arena, rich, snapshot, unitsOf } from './helpers';

const KINDS: UnitKind[] = ['spearman', 'archer', 'knight', 'ram', 'catapult'];
const USUAL = [8, 6, 4, 1, 1];
const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
const mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
/** How far ahead of the guide a point is, along the way it faces. */
const ahead = (m: March, p: Vec): number => (p.x - m.guide.x) * m.heading.x + (p.y - m.guide.y) * m.heading.y;

/** Soldiers strewn up to three tiles from a point: spearmen, archers, knights, rams, catapults. */
function army(s: GameState, owner: PlayerId, at: Vec, counts: number[]): Unit[] {
  const kinds = counts.flatMap((n, i) => Array<UnitKind>(n).fill(KINDS[i]));
  return kinds.map((kind, i) => { const r = 3 * Math.sqrt((i + 0.5) / kinds.length), a = i * 2.4; return addUnit(s, owner, kind, { x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r }); });
}
/** Lets time go by, until something is true if given; tells how many seconds went. */
function run(s: GameState, seconds: number, until?: () => boolean): number {
  let n = 0;
  for (; n < Math.round(seconds / TICK) && !until?.(); n++) step(s, []);
  return n * TICK;
}
const shut = (s: GameState, cells: Vec[]): void => { for (const c of cells) s.blocked[c.y * s.size + c.x] = 1; invalidatePaths(s); };
/** The eight tiles round one. */
const ring = (x: number, y: number): Vec[] => [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dy => ({ x: x + dx, y: y + dy }))).filter(c => c.x !== x || c.y !== y);
const allIdle = (us: Unit[]) => (): boolean => us.every(u => u.order.t === 'idle');

describe('a march', () => {
  it('keeps everyone within 6 tiles of the guide all the way', () => {
    const s = arena(), us = army(s, 0, { x: 10, y: 10 }, USUAL), m = startMarch(s, us, { x: 50, y: 50 }, 'stand')!;
    run(s, 3);
    let steps = 0;
    for (; steps < 900 && s.marches.size; steps++) { step(s, []); for (const u of us) expect(dist(u.pos, m.guide)).toBeLessThanOrEqual(6); }
    expect(steps).toBeLessThan(900); expect(dist(m.guide, { x: 50, y: 50 })).toBeLessThan(0.4);
  });

  it('no knight runs ahead', () => {
    const s = arena(), us = army(s, 0, { x: 10, y: 10 }, USUAL), m = startMarch(s, us, { x: 50, y: 50 }, 'stand')!;
    run(s, 3);
    while (s.marches.size && s.tick < 900) {
      step(s, []);
      const front = Math.max(...us.filter(u => u.kind === 'spearman').map(u => ahead(m, u.pos)));
      for (const u of us) if (u.kind === 'knight') expect(ahead(m, u.pos)).toBeLessThanOrEqual(front + 1);
    }
    expect(s.marches.size).toBe(0);
  });

  it('arrives with spearmen in front of archers, and archers in front of siege', () => {
    const s = arena(), us = army(s, 0, { x: 10, y: 10 }, USUAL), m = startMarch(s, us, { x: 50, y: 50 }, 'stand')!;
    run(s, 90, () => !s.marches.size);
    expect(allIdle(us)()).toBe(true);
    const of = (...kinds: UnitKind[]): number => mean(us.filter(u => kinds.includes(roleOf(u.kind))).map(u => ahead(m, u.pos)));
    expect(of('spearman')).toBeGreaterThan(of('archer') + 0.5); expect(of('archer')).toBeGreaterThan(of('ram', 'catapult') + 0.5);
    for (const u of us) expect(dist(u.pos, u.guard)).toBeLessThan(0.8);
  });

  it('moves at nine tenths of the slowest', () => {
    const s = arena(), us = army(s, 0, { x: 10, y: 30 }, USUAL), goal = { x: 50, y: 30 }, m = startMarch(s, us, goal, 'stand')!;
    const due = dist(m.guide, goal) / (balance.units.catapult.speed * balance.formation.pace), took = run(s, 90, () => dist(m.guide, goal) <= 0.35);
    expect(took).toBeGreaterThan(due * 0.85); expect(took).toBeLessThan(due * 1.15);
  });

  it('threads a gap two tiles wide and opens out again', () => {
    const s = arena(); shut(s, Array.from({ length: s.size }, (_, y) => ({ x: 30, y })).filter(c => c.y !== 29 && c.y !== 30));
    const us = army(s, 0, { x: 15, y: 20 }, USUAL), m = startMarch(s, us, { x: 48, y: 36 }, 'stand')!;
    run(s, 90, () => !s.marches.size);
    expect(s.marches.size).toBe(0);
    for (const u of us) { expect(u.pos.x).toBeGreaterThan(31); expect(dist(u.pos, m.guide)).toBeLessThanOrEqual(6); }
    const across = us.map(u => (u.pos.y - m.guide.y) * m.heading.x - (u.pos.x - m.guide.x) * m.heading.y);
    expect(Math.max(...across) - Math.min(...across)).toBeGreaterThan(5);
  });

  it('gets eighty through a long narrow way', () => {
    const s = arena(); shut(s, Array.from({ length: s.size * 12 }, (_, i) => ({ x: 26 + i % 12, y: Math.floor(i / 12) })).filter(c => c.y !== 29 && c.y !== 30));
    const us = army(s, 0, { x: 14, y: 30 }, [30, 30, 20, 0, 0]);
    startMarch(s, us, { x: 50, y: 30 }, 'stand');
    run(s, 90, () => !s.marches.size);
    expect(s.marches.size).toBe(0); for (const u of us) expect(u.pos.x).toBeGreaterThan(38);
  });

  it('sets off after 8 seconds even if one of them is shut in', () => {
    const s = arena(), us = army(s, 0, { x: 10, y: 10 }, [2]), held = addUnit(s, 0, 'spearman', { x: 20.5, y: 20.5 });
    shut(s, ring(20, 20));
    const m = startMarch(s, [...us, held], { x: 10, y: 50 }, 'stand', { muster: true })!, from = { ...m.guide };
    run(s, 7.8); expect(m.guide).toEqual(from); expect(m.phase).toBe('muster');
    run(s, 1.2); expect(dist(m.guide, from)).toBeGreaterThan(0.5); expect(m.phase).toBe('march');
    run(s, 60, () => !s.marches.size); // the one shut in ends its march too, where it stands
    expect(s.marches.size).toBe(0); expect(dist(held.pos, { x: 20.5, y: 20.5 })).toBeLessThan(1);
    for (const u of us) expect(dist(u.pos, { x: 10, y: 50 })).toBeLessThan(2);
  });

  it('never waits more than 8 seconds on the way either', () => {
    const s = arena(), us = army(s, 0, { x: 10, y: 10 }, [2]), held = [addUnit(s, 0, 'spearman', { x: 20.5, y: 10.5 }), addUnit(s, 0, 'spearman', { x: 2.5, y: 10.5 })];
    shut(s, [...ring(20, 10), ...ring(2, 10)]); // one on each side, so that the guide starts with the free ones
    const m = startMarch(s, [...us, ...held], { x: 10, y: 50 }, 'stand')!, from = { ...m.guide };
    run(s, 7.8); expect(m.guide).toEqual(from);
    run(s, 0.5); expect(m.guide).not.toEqual(from);
    run(s, 40); expect(dist(m.guide, { x: 10, y: 50 })).toBeLessThan(0.4); expect(s.marches.size).toBe(0);
    for (const u of us) expect(dist(u.pos, { x: 10, y: 50 })).toBeLessThan(2);
  });

  it('waits for most of them before setting off', () => {
    const s = arena(), us = [0, 1, 2, 3, 4, 5].map(i => addUnit(s, 0, 'spearman', { x: 30 + Math.cos(i * Math.PI / 3) * 12, y: 30 + Math.sin(i * Math.PI / 3) * 12 }));
    const m = startMarch(s, us, { x: 50, y: 50 }, 'stand', { muster: true })!, from = { ...m.guide };
    run(s, 1); expect(m.guide).toEqual(from); expect(m.phase).toBe('muster');
    run(s, 60, () => !s.marches.size); expect(s.marches.size).toBe(0);
  });

  it('sets off as soon as most are in place', () => {
    const s = arena(), us = army(s, 0, { x: 10, y: 10 }, [8]), m = startMarch(s, us, { x: 50, y: 50 }, 'stand', { muster: true })!;
    run(s, 2); expect(m.phase).toBe('march');
  });

  it('falls in behind the guide when a house is built on its place', () => {
    const s = arena(), us = army(s, 0, { x: 10, y: 30 }, USUAL), m = startMarch(s, us, { x: 45, y: 30 }, 'stand')!;
    rich(s, 0); run(s, 10);
    const u = us.find(x => x.kind === 'spearman' && x.order.t === 'march' && Math.abs(x.order.slot.y) > 2)!, spot = u.order.t === 'march' ? spotOf(m.guide, m.heading, u.order.slot) : u.pos;
    placeBuilding(s, 0, 'house', { x: Math.floor(spot.x), y: Math.floor(spot.y) });
    run(s, 60, () => !s.marches.size);
    expect(s.marches.size).toBe(0); expect(dist(m.guide, { x: 45, y: 30 })).toBeLessThan(0.4);
    for (const x of us) expect(dist(x.pos, m.guide)).toBeLessThanOrEqual(6);
  });

  it('comes to rest where there is no room to form up', () => {
    const s = arena(); shut(s, Array.from({ length: 400 }, (_, i) => ({ x: 40 + i % 20, y: 20 + Math.floor(i / 20) })).filter(c => c.y !== 29 && c.y !== 30));
    const us = army(s, 0, { x: 20, y: 30 }, USUAL);
    startMarch(s, us, { x: 50, y: 30 }, 'stand'); run(s, 60, () => !s.marches.size);
    expect(s.marches.size).toBe(0);
    const before = us.map(u => ({ ...u.pos })); run(s, 5); us.forEach((u, i) => expect(dist(u.pos, before[i])).toBeLessThan(1.5));
  });

  it('is over 8 seconds after the guide is there, however tight the crowd', () => {
    const wall = Array.from({ length: 400 }, (_, i) => ({ x: 40 + i % 20, y: 20 + Math.floor(i / 20) }));
    const corridor = wall.filter(c => c.y !== 29 && c.y !== 30), block = wall.filter(c => c.x < 50 && c.y >= 25 && c.y < 35);
    for (const [cells, goal, counts] of [[corridor, { x: 50, y: 30 }, [20, 20, 10, 5, 5]], [corridor, { x: 50, y: 30 }, [30, 30, 20]], [block, { x: 45, y: 30 }, [30, 30, 20]]] as const) {
      const s = arena(); shut(s, cells);
      const us = army(s, 0, { x: 20, y: 30 }, [...counts]), m = startMarch(s, us, goal, 'stand')!;
      run(s, 120, () => m.arrived); expect(m.arrived).toBe(true); expect(m.goal).toEqual(goal);
      run(s, 8.3); expect(s.marches.size).toBe(0);
      run(s, 30, allIdle(us)); expect(us.map(u => u.order.t).filter(t => t !== 'idle')).toEqual([]);
    }
  });

  it('leaves nobody who is still on the way behind', () => {
    for (const [goal, cells] of [[{ x: 40, y: 30 }, []], [{ x: 40, y: 30 }, Array.from({ length: 64 }, (_, x) => [{ x, y: 28 }, { x, y: 32 }]).flat()]] as const) for (const back of [20, 30]) {
      const s = arena(); shut(s, [...cells]);
      const us = [0, 1, 2, 3, 4, 5].map(i => addUnit(s, 0, 'spearman', { x: 34, y: 29.5 + i * 0.3 })), late = addUnit(s, 0, 'spearman', { x: 34 - back, y: 30.5 }); us.push(late);
      const m = startMarch(s, us, goal, 'stand')!, slot = late.order.t === 'march' ? late.order.slot : goal;
      run(s, 60, () => !s.marches.size); expect(late.order).toMatchObject({ t: 'move', to: placeOf(s, m, slot) });
      run(s, 60, allIdle(us)); expect(allIdle(us)()).toBe(true);
      expect(dist(late.pos, placeOf(s, m, slot))).toBeLessThanOrEqual(balance.formation.keepWithin);
    }
  });

  it('keeps soldiers in place walking, not stopping and starting', () => {
    const s = arena(), us = army(s, 0, { x: 10, y: 30 }, USUAL); startMarch(s, us, { x: 50, y: 30 }, 'stand');
    run(s, 10);
    const pace = balance.units.catapult.speed * balance.formation.pace * TICK, moved = new Map(us.map(u => [u.id, 0]));
    for (let i = 0; i < 100; i++) {
      const was = us.map(u => ({ ...u.pos })); step(s, []);
      us.forEach((u, k) => { const d = dist(u.pos, was[k]); if (d > pace * 0.5 && d < pace * 1.5) moved.set(u.id, moved.get(u.id)! + 1); });
    }
    for (const u of us) expect(moved.get(u.id), u.kind).toBeGreaterThanOrEqual(95);
  });

  it('goes when its owner falls', () => {
    const s = arena({ teams: [0, 1, 2], keepBases: true }), us = army(s, 0, { x: 30, y: 30 }, USUAL);
    startMarch(s, us, { x: 50, y: 50 }, 'stand'); startMarch(s, army(s, 1, { x: 60, y: 60 }, [3]), { x: 50, y: 60 }, 'stand');
    run(s, 1); eliminate(s, 0, 1); step(s, []);
    expect([...s.marches.values()].map(m => m.owner)).toEqual([1]); expect(unitsOf(s, 0)).toHaveLength(0);
  });

  it('needs three', () => {
    const s = arena(), us = army(s, 0, { x: 10, y: 10 }, [2]), v = addUnit(s, 0, 'villager', { x: 11, y: 10 }), before = snapshot(s);
    expect(startMarch(s, us, { x: 50, y: 50 }, 'stand')).toBeNull();
    expect(startMarch(s, [...us, v], { x: 50, y: 50 }, 'stand')).toBeNull(); // villagers do not march
    expect(snapshot(s)).toBe(before);
  });

  it('goes on to the end when only two are left', () => {
    const s = arena(), us = army(s, 0, { x: 10, y: 10 }, [3]), m = startMarch(s, us, { x: 30, y: 30 }, 'stand')!;
    const slots = new Map(us.map(u => [u.id, u.order.t === 'march' ? u.order.slot : null]));
    run(s, 5); s.units.delete(us[0].id); run(s, 40, () => !s.marches.size);
    expect(s.marches.size).toBe(0);
    for (const u of us.slice(1)) { expect(u.order.t).toBe('idle'); expect(dist(u.pos, spotOf(m.guide, m.heading, slots.get(u.id)!))).toBeLessThan(0.5); }
    expect(dist(m.guide, { x: 30, y: 30 })).toBeLessThan(0.4);
  });

  it('a new order takes a soldier out of its march', () => {
    const s = arena(), us = army(s, 0, { x: 10, y: 10 }, [5]);
    startMarch(s, us, { x: 30, y: 30 }, 'stand'); run(s, 5);
    const [out, ...rest] = us, at = { ...out.pos }; out.order = { t: 'idle' }; out.guard = { ...at };
    run(s, 40, () => !s.marches.size);
    expect(s.marches.size).toBe(0); expect(dist(out.pos, at)).toBeLessThan(1); for (const u of rest) expect(dist(u.pos, { x: 30, y: 30 })).toBeLessThan(3);
  });

  it('a second march takes them over, and the first is gone', () => {
    const s = arena(), us = army(s, 0, { x: 10, y: 10 }, [5]);
    startMarch(s, us, { x: 30, y: 30 }, 'stand'); run(s, 1); const m = startMarch(s, us, { x: 10, y: 30 }, 'stand')!;
    step(s, []); expect([...s.marches.keys()]).toEqual([m.id]);
  });

  it('is the same match from the same orders', () => {
    const play = (): string => { const s = arena(); startMarch(s, army(s, 0, { x: 10, y: 10 }, USUAL), { x: 50, y: 50 }, 'stand', { muster: true }); startMarch(s, army(s, 1, { x: 50, y: 12 }, USUAL), { x: 12, y: 50 }, 'stand'); run(s, 20); return snapshot(s); };
    expect(play()).toBe(play());
  });
});

/** Enemies in a file across the way, who stay where they are; tough ones outlast the test. */
const foes = (s: GameState, at: Vec, n: number, hp?: number): Unit[] => Array.from({ length: n }, (_, i) => { const u = addUnit(s, 1, 'spearman', { x: at.x, y: at.y + i - (n - 1) / 2 }); if (hp) u.hp = hp; return u; });
/** Whether one of these struck a blow in the last step. */
const struck = (s: GameState, us: Unit[]): boolean => s.events.some(e => (e.t === 'hit' || e.t === 'shot') && us.some(u => u.id === e.entity));
const baseOf = (s: GameState, p: PlayerId): Building => [...s.buildings.values()].find(b => b.kind === 'townCenter' && b.owner === p)!;
/** A point so many tiles from a base, on the side of the middle of the map. */
const before = (s: GameState, at: Vec, far: number): Vec => { const c = { x: s.size / 2, y: s.size / 2 }, d = dist(at, c); return { x: at.x + (c.x - at.x) / d * far, y: at.y + (c.y - at.y) / d * far }; };
const house = (s: GameState, at: Vec): Building => { rich(s, 1); const b = placeBuilding(s, 1, 'house', at); b.progress = 1; b.hp = balance.buildings.house.hp; return b; };

describe('a march that attacks', () => {
  it('fights what it meets and then goes on', () => {
    const s = arena(), us = army(s, 0, { x: 10, y: 30 }, USUAL), them = foes(s, { x: 30, y: 30 }, 4), m = startMarch(s, us, { x: 55, y: 30 }, 'base')!;
    run(s, 40, () => m.phase === 'fight'); expect(m.phase).toBe('fight');
    const held = { ...m.guide };
    run(s, 40, () => them.every(u => !s.units.has(u.id))); expect(unitsOf(s, 1)).toHaveLength(0); expect(m.guide).toEqual(held);
    run(s, 1.8); expect(m.guide).toEqual(held); expect(m.phase).toBe('fight'); // a moment of calm first
    run(s, 0.4); expect(m.phase).toBe('march');
    run(s, 9); expect(m.guide.x).toBeGreaterThan(held.x + 0.5);
    run(s, 60, () => !s.marches.size); expect(s.marches.size).toBe(0); expect(dist(m.guide, m.goal)).toBeGreaterThan(9.5);
  });

  it('falls in again after a fight', () => {
    const s = arena(), us = army(s, 0, { x: 10, y: 30 }, USUAL); foes(s, { x: 25, y: 30 }, 4);
    const m = startMarch(s, us, { x: 60, y: 30 }, 'base')!;
    run(s, 40, () => m.phase === 'fight'); expect(m.phase).toBe('fight'); run(s, 40, () => m.phase === 'march'); expect(m.phase).toBe('march');
    run(s, 60, () => !s.marches.size); expect(s.marches.size).toBe(0);
    const left = us.filter(u => s.units.has(u.id)); expect(left.length).toBeGreaterThan(15);
    for (const u of left) expect(dist(u.pos, m.guide)).toBeLessThanOrEqual(6);
  });

  it('hits back in the very step it would today', () => {
    for (const muster of [false, true]) {
      const first = (marching: boolean): number => {
        const s = arena(), us = army(s, 0, { x: 20, y: 30 }, USUAL), archer = us.find(u => u.kind === 'archer')!, goal = { x: 55, y: 30 };
        if (marching) startMarch(s, us, goal, 'base', { muster }); else for (const u of us) u.order = { t: 'attackMove', to: goal };
        addUnit(s, 1, 'spearman', { x: archer.pos.x + 0.6, y: archer.pos.y });
        return run(s, 5, () => struck(s, [archer]));
      };
      expect(first(true)).toBe(first(false)); expect(first(true)).toBeLessThanOrEqual(1);
    }
  });

  it('an archer at the back who sees nothing walks up until it has someone in reach', () => {
    const s = arena(), front = [-1, 0, 1].map(y => addUnit(s, 0, 'spearman', { x: 30, y: 30 + y })), archer = addUnit(s, 0, 'archer', { x: 22, y: 30 });
    const [foe] = foes(s, { x: 31, y: 30 }, 1, 1e5); for (const u of front) u.hp = 1e5;
    startMarch(s, [...front, archer], { x: 55, y: 30 }, 'base'); expect(dist(archer.pos, foe.pos)).toBe(9);
    let still = 0, was = { ...archer.pos };
    const took = run(s, 10, () => { still = dist(archer.pos, was) > 0.01 || !s.tick ? 0 : still + TICK; was = { ...archer.pos }; expect(still).toBeLessThan(2); return struck(s, [archer]); });
    expect(took).toBeLessThan(5); expect(dist(archer.pos, foe.pos)).toBeLessThanOrEqual(5.1);
  });

  it('goes for whom it beats among those the others see', () => {
    const s = arena(), front = [-2, 0, 2].map(y => addUnit(s, 0, 'archer', { x: 30, y: 30 + y })), back = addUnit(s, 0, 'spearman', { x: 22, y: 30 });
    const knight = addUnit(s, 1, 'knight', { x: 32, y: 36 }), archer = addUnit(s, 1, 'archer', { x: 32, y: 26 });
    for (const u of [...front, knight, archer]) u.hp = 1e5;
    for (const u of [knight, archer]) u.order = { t: 'move', to: { ...u.pos } };
    startMarch(s, [...front, back], { x: 55, y: 30 }, 'base'); run(s, 1);
    expect(back.pos.y).toBeGreaterThan(30.1); expect(back.pos.x).toBeGreaterThan(22.5);
  });

  it('nobody walks on to the goal alone while the front fights', () => {
    const s = arena(), us = army(s, 0, { x: 10, y: 30 }, USUAL), them = foes(s, { x: 30, y: 30 }, 4, 1e5), m = startMarch(s, us, { x: 55, y: 30 }, 'base')!;
    run(s, 40, () => m.phase === 'fight');
    for (let i = 0; i < 300; i++) {
      step(s, []); expect(m.phase).toBe('fight');
      const x = mean(them.map(u => u.pos.x)); for (const u of us) expect(u.pos.x).toBeLessThanOrEqual(x + 8);
    }
    const busy = us.filter(u => s.units.has(u.id)); for (const u of busy) expect(Math.min(...them.map(e => dist(e.pos, u.pos)))).toBeLessThanOrEqual(balance.units[u.kind].vision);
  });

  it('breaks up 10 tiles from the enemy Town Centre and attacks it', () => {
    const s = arena({ keepBases: true }), tc = baseOf(s, 1), goal = middle(tc), us = army(s, 0, before(s, goal, 25), USUAL), m = startMarch(s, us, goal, 'base')!, hp = tc.hp;
    run(s, 60, () => !s.marches.size); expect(s.marches.size).toBe(0);
    expect(dist(m.guide, goal)).toBeLessThanOrEqual(10); expect(dist(m.guide, goal)).toBeGreaterThan(9.5);
    for (const u of us) expect(u.order).toMatchObject({ t: 'attackMove', to: goal });
    run(s, 15); expect(tc.hp).toBeLessThan(hp);
  });

  it('goes and sees when the Town Centre fell on the way', () => {
    const s = arena({ teams: [0, 1, 2], keepBases: true }), tc = baseOf(s, 1), goal = middle(tc), us = army(s, 0, before(s, goal, 25), USUAL);
    startMarch(s, us, goal, 'base'); run(s, 5); expect(s.marches.size).toBe(1);
    eliminate(s, 1, 2); expect(s.buildings.has(tc.id)).toBe(false);
    run(s, 90, allIdle(us)); expect(us.map(u => u.order.t).filter(t => t !== 'idle')).toEqual([]); expect(s.marches.size).toBe(0);
    for (const u of us) expect(dist(u.pos, goal)).toBeLessThan(4);
  });

  it('on a building: breaks up 10 tiles away with the order to attack it', () => {
    const s = arena(), home = house(s, { x: 45, y: 29 }), goal = middle(home), us = army(s, 0, { x: 15, y: 30 }, USUAL), m = startMarch(s, us, goal, 'target', { target: home.id })!;
    run(s, 60, () => !s.marches.size); expect(s.marches.size).toBe(0); expect(dist(m.guide, goal)).toBeLessThanOrEqual(10); expect(dist(m.guide, goal)).toBeGreaterThan(9.5);
    for (const u of us) expect(u.order).toEqual({ t: 'attack', target: home.id });
    run(s, 60, () => !s.buildings.has(home.id)); expect(s.buildings.has(home.id)).toBe(false);
  });

  it('on a building that falls first: attacks its way to the place', () => {
    const s = arena(), home = house(s, { x: 45, y: 29 }), goal = middle(home), us = army(s, 0, { x: 15, y: 30 }, USUAL), m = startMarch(s, us, goal, 'target', { target: home.id })!;
    run(s, 3); removeBuilding(s, home); step(s, []);
    expect(m.end).toBe('base'); expect(m.goal).toEqual(goal); for (const u of us) expect(u.order).toMatchObject({ t: 'march', end: 'base' });
    const [foe] = foes(s, { x: 46, y: 30 }, 1);
    run(s, 60, () => !s.marches.size); for (const u of us) expect(u.order).toMatchObject({ t: 'attackMove', to: goal });
    run(s, 60, allIdle(us)); expect(s.units.has(foe.id)).toBe(false);
    for (const u of us) expect(dist(u.pos, goal)).toBeLessThan(4);
  });

  it('breaks up where it is when the guide can get no further', () => {
    const s = arena(), us = army(s, 0, { x: 20, y: 30 }, [6]), far = addUnit(s, 0, 'spearman', { x: 20, y: 40 });
    shut(s, [...Array.from({ length: s.size }, (_, y) => ({ x: 30, y }))]);
    startMarch(s, [...us, far], { x: 55, y: 30 }, 'base');
    run(s, 40, () => !s.marches.size); expect(s.marches.size).toBe(0);
    for (const u of [...us, far]) expect(u.order.t).not.toBe('march');
  });

  it('one far behind with an enemy in sight does not turn the army round', () => {
    const s = arena(), us = army(s, 0, { x: 15, y: 30 }, [12]), late = addUnit(s, 0, 'spearman', { x: 5, y: 60 }), goal = { x: 60, y: 10 };
    house(s, { x: 7, y: 58 });
    const far = (): number => dist({ x: mean(us.map(u => u.pos.x)), y: mean(us.map(u => u.pos.y)) }, goal), start = far();
    const m = startMarch(s, [...us, late], goal, 'base', { muster: true })!;
    run(s, 20); expect(far()).toBeLessThan(start - 10); expect(m.phase).toBe('march');
  });

  it('nor does it stop a march under way', () => {
    const s = arena(), us = army(s, 0, { x: 20, y: 20 }, [12]), late = addUnit(s, 0, 'spearman', { x: 20, y: 48 }), m = startMarch(s, [...us, late], { x: 60, y: 10 }, 'base')!;
    run(s, 2); const home = house(s, { x: Math.floor(late.pos.x) + 2, y: Math.floor(late.pos.y) });
    const took = run(s, 40, () => { if (s.marches.size) expect(m.phase).toBe('march'); return !s.marches.size; });
    expect(took).toBeLessThan(25); expect(home.hp).toBeLessThan(balance.buildings.house.hp); // it had a go at it all the same
  });

  it('one far behind still strikes whoever reaches it, and then catches up', () => {
    const s = arena(), us = army(s, 0, { x: 20, y: 20 }, [12]), late = addUnit(s, 0, 'spearman', { x: 20, y: 48 }), m = startMarch(s, [...us, late], { x: 60, y: 10 }, 'base')!;
    late.hp = 1e5; run(s, 1);
    const foe = addUnit(s, 1, 'spearman', { x: late.pos.x + 0.9, y: late.pos.y }); foe.order = { t: 'attack', target: late.id };
    step(s, []); expect(struck(s, [late])).toBe(true);
    run(s, 15, () => !s.units.has(foe.id)); expect(s.units.has(foe.id)).toBe(false); expect(m.phase).toBe('march');
    const gap = dist(late.pos, m.guide), at = { ...late.pos }; run(s, 1); expect(dist(late.pos, at)).toBeGreaterThan(1.5); expect(dist(late.pos, m.guide)).toBeLessThan(gap);
  });

  it('a march that only moves does not stop to fight', () => {
    const s = arena(), us = army(s, 0, { x: 10, y: 30 }, USUAL), goal = { x: 55, y: 30 }; foes(s, { x: 30, y: 30 }, 4); for (const u of us) u.hp = 1e5;
    const m = startMarch(s, us, goal, 'stand')!; run(s, 3);
    while (!m.arrived && s.tick < 900) {
      const was = { ...m.guide }; step(s, []);
      expect(struck(s, us)).toBe(false); expect(m.phase).toBe('march'); if (!m.arrived) expect(m.guide).not.toEqual(was);
    }
    expect(m.arrived).toBe(true);
  });

  it('is the same fight from the same orders', () => {
    const play = (): string => { const s = arena(); startMarch(s, army(s, 0, { x: 12, y: 30 }, USUAL), { x: 55, y: 30 }, 'base', { muster: true }); startMarch(s, army(s, 1, { x: 50, y: 30 }, USUAL), { x: 5, y: 30 }, 'base'); run(s, 40); return snapshot(s); };
    expect(play()).toBe(play());
  });
});
