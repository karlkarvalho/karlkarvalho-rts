import { describe, expect, it } from 'vitest';
import { balance } from '../../../src/sim/balance';
import { applyCommand, attacking, checkCommand, rallyOf } from '../../../src/sim/commands';
import { addBuilding, addUnit, isBlocked, middle } from '../../../src/sim/map';
import { invalidatePaths } from '../../../src/sim/movement';
import { step } from '../../../src/sim/step';
import type { Command, GameState, March, Order, PlayerId, Reason, Unit, UnitKind, Vec } from '../../../src/sim/types';
import { arena, rich, snapshot, unitsOf } from './helpers';

describe('applyCommand', () => {
  it('takes only one of two quick orders when there is money for one', () => {
    const s = arena({ keepBases: true }); s.players[0].res.food = 50;
    expect(applyCommand(s, 0, { t: 'train', kind: 'villager' })).toBeNull();
    expect(applyCommand(s, 0, { t: 'train', kind: 'villager' })).toBe('resources');
    expect(s.players[0].res.food).toBe(0);
  });

  it('refuses bad orders and changes nothing', () => {
    const s = arena({ keepBases: true });
    const mine = addUnit(s, 0, 'spearman', { x: 20, y: 20 }), theirs = addUnit(s, 1, 'spearman', { x: 40, y: 40 });
    const tc = [...s.buildings.values()];
    s.players[0].visible.fill(0);
    const bad: [Command, Reason][] = [
      [{ t: 'move', units: [theirs.id], to: { x: 5, y: 5 } }, 'notYours'],
      [{ t: 'move', units: [mine.id, 99999], to: { x: 5, y: 5 } }, 'notYours'],
      [{ t: 'move', units: [], to: { x: 5, y: 5 } }, 'invalid'],
      [{ t: 'move', units: [mine.id], to: { x: NaN, y: 5 } }, 'invalid'],
      [{ t: 'move', units: [mine.id], to: { x: 500, y: 5 } }, 'invalid'],
      [{ t: 'attack', units: [mine.id], target: theirs.id }, 'notVisible'],
      [{ t: 'attack', units: [mine.id], target: tc[0].id }, 'invalid'],
      [{ t: 'gather', units: [mine.id], node: 1 }, 'invalid'],
      [{ t: 'attackNearest' }, null as never],
      [{ t: 'build', kind: 'house', at: tc[0].at }, 'blocked'],
      [{ t: 'cancelBuild', building: tc[1].id }, 'notYours'],
      [{ t: 'cancelBuild', building: tc[0].id }, 'alreadyDone'],
      [{ t: 'repair', building: tc[0].id }, 'alreadyDone'],
      [{ t: 'priority', value: 'stone' as never }, 'invalid'],
      [{ t: 'priority', value: { food: 0, wood: 0, gold: 0 } }, 'invalid'], [{ t: 'priority', value: { food: -1, wood: 5, gold: 0 } }, 'invalid'], [{ t: 'priority', value: { food: 1.5, wood: 5, gold: 0 } }, 'invalid'], [{ t: 'priority', value: { food: 1e9, wood: 5, gold: 0 } }, 'invalid'],
      [{ t: 'train', kind: 'dragon' as never }, 'invalid'],
      [{ t: 'research', up: 'laser' as never }, 'invalid'],
      [{ t: 'nonsense' } as never, 'invalid'],
    ];
    for (const [c, why] of bad) {
      if (why === null) continue;
      const before = snapshot(s);
      expect([c.t, applyCommand(s, 0, c)]).toEqual([c.t, why]);
      expect(snapshot(s)).toBe(before);
    }
  });

  it('refuses everything once the match is over or the player is out', () => {
    const s = arena({ keepBases: true });
    s.players[0].alive = false;
    expect(checkCommand(s, 0, { t: 'train', kind: 'villager' })).toBe('gameOver');
    expect(checkCommand(s, 1, { t: 'train', kind: 'villager' })).toBeNull();
    s.result = { winners: [1], reason: 'conquest' };
    expect(checkCommand(s, 1, { t: 'train', kind: 'villager' })).toBe('gameOver');
  });

  it('starts both countdowns of the war cry, and refuses another until it has recharged', () => {
    const s = arena({ keepBases: true });
    addUnit(s, 0, 'spearman', { x: 20, y: 20 });
    expect(applyCommand(s, 0, { t: 'warCry' })).toBeNull();
    expect(s.players[0].cry).toEqual({ left: balance.warCry.seconds, ready: balance.warCry.cooldown });
    const before = snapshot(s);
    expect(applyCommand(s, 0, { t: 'warCry' })).toBe('notReady');
    expect(snapshot(s)).toBe(before);
  });

  it('spreads a moving group of villagers out over different spots', () => {
    const s = arena(), us = Array.from({ length: 9 }, () => addUnit(s, 0, 'villager', { x: 20, y: 20 }));
    applyCommand(s, 0, { t: 'move', units: us.map(u => u.id), to: { x: 30, y: 30 } });
    const spots = us.map(u => u.order.t === 'move' ? `${u.order.to.x.toFixed(2)},${u.order.to.y.toFixed(2)}` : '');
    expect(new Set(spots).size).toBe(9);
    for (const u of us) if (u.order.t === 'move') expect(Math.hypot(u.order.to.x - 30, u.order.to.y - 30)).toBeLessThan(2);
  });

  it('sends the whole army, and no villager, at the nearest enemy base', () => {
    const s = arena({ teams: [0, 1, 2], keepBases: true });
    const army = [addUnit(s, 0, 'spearman', { x: 20, y: 20 }), addUnit(s, 0, 'ram', { x: 21, y: 20 })], v = addUnit(s, 0, 'villager', { x: 22, y: 20 });
    expect(applyCommand(s, 0, { t: 'attackNearest' })).toBeNull();
    const bases = [...s.buildings.values()].filter(b => b.kind === 'townCenter' && b.owner !== 0)
      .map(b => Math.hypot(b.at.x + 2 - 20, b.at.y + 2 - 20));
    for (const u of army) expect(u.order.t === 'attackMove' && Math.hypot(u.order.to.x - 20, u.order.to.y - 20)).toBeCloseTo(Math.min(...bases), -1);
    expect(v.order.t).toBe('idle');
    expect(applyCommand(arena({ keepBases: true }), 0, { t: 'attackNearest' })).toBe('requirement');
  });

  it('puts a farm down in one go, and starts a repair with nearby villagers', () => {
    const s = arena({ keepBases: true }); rich(s, 0);
    expect(applyCommand(s, 0, { t: 'buildFarm' })).toBeNull();
    expect([...s.buildings.values()].filter(b => b.kind === 'farm')).toHaveLength(1);
    const h = addBuilding(s, 0, 'house', { x: 30, y: 30 }); h.hp = 10;
    addUnit(s, 0, 'villager', { x: 28, y: 30 });
    expect(applyCommand(s, 0, { t: 'repair', building: h.id })).toBeNull();
    expect(unitsOf(s, 0)[0].order).toEqual({ t: 'repair', building: h.id });
  });

  it('sends exactly the villagers named to a site or a repair, and nobody else', () => {
    const s = arena({ keepBases: true }), site = addBuilding(s, 0, 'house', { x: 30, y: 30 }, 0.3), hurt = addBuilding(s, 0, 'house', { x: 36, y: 30 });
    hurt.hp = 10;
    const near = addUnit(s, 0, 'villager', { x: 29, y: 30 }), far = addUnit(s, 0, 'villager', { x: 24, y: 30 }), soldier = addUnit(s, 0, 'spearman', { x: 25, y: 30 });
    expect(applyCommand(s, 0, { t: 'repair', building: site.id, units: [far.id] })).toBeNull();
    expect([near.order.t, far.order]).toEqual(['idle', { t: 'build', building: site.id }]);
    expect(applyCommand(s, 0, { t: 'repair', building: hurt.id, units: [far.id] })).toBeNull();
    expect([near.order.t, far.order]).toEqual(['idle', { t: 'repair', building: hurt.id }]);
    expect(applyCommand(s, 0, { t: 'repair', building: site.id, units: [soldier.id] })).toBe('invalid');
    expect(applyCommand(s, 1, { t: 'repair', building: site.id, units: [far.id] })).toBe('notYours');
    expect(applyCommand(s, 0, { t: 'repair', building: site.id })).toBe('alreadyDone');
  });

  it('gives a farm to the nearest of the villagers sent, and to nobody else', () => {
    const s = arena({ keepBases: true }), farm = addBuilding(s, 0, 'farm', { x: 30, y: 30 });
    const far = addUnit(s, 0, 'villager', { x: 24, y: 30 }), near = addUnit(s, 0, 'villager', { x: 29, y: 31 }), old = addUnit(s, 0, 'villager', { x: 31, y: 31 });
    old.order = { t: 'gather', node: farm.id };
    expect(applyCommand(s, 0, { t: 'gather', units: [far.id, near.id], node: farm.id })).toBeNull();
    expect([far.order.t, near.order, old.order.t]).toEqual(['idle', { t: 'gather', node: farm.id, manual: true }, 'idle']);
    applyCommand(s, 0, { t: 'gather', units: [far.id, near.id], node: farm.id });
    expect([far.order.t, near.order.t]).toEqual(['idle', 'gather']);
  });

  it('refuses a repair that cannot be paid or that nobody can go to, and never takes too many', () => {
    const s = arena({ keepBases: true }), tower = addBuilding(s, 0, 'tower', { x: 30, y: 30 }); tower.hp = 10;
    s.players[0].res = { food: 0, wood: 500, gold: 0 };
    expect(applyCommand(s, 0, { t: 'repair', building: tower.id })).toBe('resources');
    rich(s, 0);
    expect(applyCommand(s, 0, { t: 'repair', building: tower.id })).toBe('requirement');
    for (let i = 0; i < 6; i++) addUnit(s, 0, 'villager', { x: 28, y: 30 + i * 0.3 });
    const crew = (): number => unitsOf(s, 0).filter(u => u.order.t === 'repair').length;
    for (let i = 0; i < 2; i++) expect(applyCommand(s, 0, { t: 'repair', building: tower.id })).toBeNull();
    expect(crew()).toBe(balance.build.maxBuilders);
    expect(applyCommand(s, 0, { t: 'repair', building: tower.id })).toBe('limit');
  });

  it('marches to where a building was last seen when it is no longer there', () => {
    const s = arena({ keepBases: true }), a = addUnit(s, 0, 'spearman', { x: 20, y: 20 }), house = addBuilding(s, 1, 'house', { x: 40, y: 40 });
    s.players[0].seenBuildings.set(house.id, { ...house }); s.buildings.delete(house.id);
    expect(applyCommand(s, 0, { t: 'attack', units: [a.id], target: house.id })).toBeNull();
    expect(a.order).toEqual({ t: 'attackMove', to: { x: 41, y: 41 } });
  });
});

const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
const at = (n: number, from: Vec): Vec => ({ x: from.x + n % 4 * 0.8, y: from.y + Math.floor(n / 4) * 0.8 });
const squad = (s: GameState, owner: PlayerId, from: Vec, kinds: UnitKind[]): Unit[] => kinds.map((k, i) => addUnit(s, owner, k, at(i, from)));
const three: UnitKind[] = ['spearman', 'spearman', 'archer'], five: UnitKind[] = [...three, 'knight', 'catapult'];
const ids = (us: Unit[]): number[] => us.map(u => u.id);
const townOf = (s: GameState, p: PlayerId): Vec => middle([...s.buildings.values()].find(b => b.kind === 'townCenter' && b.owner === p)!);
const only = (s: GameState): March => { expect(s.marches.size).toBe(1); return [...s.marches.values()][0]; };
/** Lets time go by, until something is true if given. */
const run = (s: GameState, seconds: number, until?: () => boolean): void => { for (let i = 0; i < seconds * 10 && !until?.(); i++) step(s, []); };

describe('the orders of an army', () => {
  it('Attack forms up a march on the nearest enemy Town Centre', () => {
    const s = arena({ teams: [0, 1, 2], keepBases: true }), us = squad(s, 0, { x: 30, y: 30 }, five), v = addUnit(s, 0, 'villager', { x: 30, y: 28 });
    const near = [1, 2].map(p => townOf(s, p)).sort((a, b) => dist(a, us[0].pos) - dist(b, us[0].pos))[0];
    expect(applyCommand(s, 0, { t: 'attackNearest' })).toBeNull();
    const m = only(s); expect(m).toMatchObject({ owner: 0, end: 'base', phase: 'muster', goal: near });
    for (const u of us) expect(u.order).toMatchObject({ t: 'march', march: m.id, end: 'base' });
    expect(v.order.t).toBe('idle');
  });

  it('Attack again leaves those on their way alone and sends the newcomers', () => {
    const s = arena({ keepBases: true }), first = squad(s, 0, { x: 20, y: 20 }, five); applyCommand(s, 0, { t: 'attackNearest' }); run(s, 3);
    const m = only(s), was = JSON.stringify([first.map(u => u.order), m]), late = squad(s, 0, { x: 16, y: 20 }, three);
    expect(applyCommand(s, 0, { t: 'attackNearest' })).toBeNull();
    expect(JSON.stringify([first.map(u => u.order), m])).toBe(was); expect(s.marches.size).toBe(2);
    const other = [...s.marches.keys()].find(id => id !== m.id); for (const u of late) expect(u.order).toMatchObject({ t: 'march', march: other });
  });

  it('Attack twice in one step makes one march', () => {
    const s = arena({ keepBases: true }), us = squad(s, 0, { x: 20, y: 20 }, five), go = { player: 0, command: { t: 'attackNearest' } as Command };
    expect(step(s, [go, go])).toEqual([null, null]);
    const m = only(s); for (const u of us) expect(u.order).toMatchObject({ t: 'march', march: m.id });
  });

  it('Attack with nobody free changes nothing and is not refused', () => {
    const s = arena({ keepBases: true }), us = squad(s, 0, { x: 20, y: 20 }, [...five, 'spearman']);
    applyCommand(s, 0, { t: 'attackNearest' });
    us[0].order = { t: 'attackMove', to: { x: 40, y: 40 } }; us[1].order = { t: 'attack', target: 1 };
    const was = snapshot(s);
    expect(applyCommand(s, 0, { t: 'attackNearest' })).toBeNull(); expect(snapshot(s)).toBe(was);
  });

  it('Attack with two soldiers sends them as before', () => {
    const s = arena({ keepBases: true }), us = squad(s, 0, { x: 20, y: 20 }, ['spearman', 'ram']);
    expect(applyCommand(s, 0, { t: 'attackNearest' })).toBeNull(); expect(s.marches.size).toBe(0);
    for (const u of us) expect(u.order).toEqual({ t: 'attackMove', to: townOf(s, 1) });
  });

  it('moving three soldiers and two villagers: the soldiers march, the villagers walk', () => {
    const s = arena(), us = squad(s, 0, { x: 20, y: 20 }, three), vs = squad(s, 0, { x: 20, y: 23 }, ['villager', 'villager']), to = { x: 40, y: 40 };
    expect(applyCommand(s, 0, { t: 'move', units: ids([vs[0], ...us, vs[1]]), to })).toBeNull();
    const m = only(s); expect(m).toMatchObject({ end: 'stand', phase: 'march', goal: to });
    for (const u of us) expect(u.order).toMatchObject({ t: 'march', march: m.id, end: 'stand' });
    for (const v of vs) { expect(v.order.t).toBe('move'); if (v.order.t === 'move') expect(dist(v.order.to, to)).toBeLessThan(1); }
    run(s, 60, () => [...us, ...vs].every(u => u.order.t === 'idle')); for (const u of [...us, ...vs]) expect(dist(u.pos, to)).toBeLessThan(3);
  });

  it('moving two soldiers, or an army to a prize, makes no march', () => {
    const s = arena(), us = squad(s, 0, { x: 20, y: 20 }, three);
    applyCommand(s, 0, { t: 'move', units: ids(us.slice(1)), to: { x: 40, y: 40 } }); expect(us.map(u => u.order.t)).toEqual(['idle', 'move', 'move']);
    s.fortune.prizes.push({ id: 900, kind: 'chest', at: { x: 40, y: 20 }, claim: null, left: 90 });
    applyCommand(s, 0, { t: 'move', units: ids(us), to: { x: 40, y: 20 }, prize: 900 });
    for (const u of us) expect(u.order).toEqual({ t: 'move', to: { x: 40, y: 20 }, prize: 900 });
    expect(s.marches.size).toBe(0);
  });

  it('three soldiers on a house 20 tiles away march; on one 6 away they attack at once', () => {
    for (const [far, marches] of [[20, true], [6, false]] as const) {
      const s = arena(), us = squad(s, 0, { x: 20, y: 20 }, three), v = addUnit(s, 0, 'villager', { x: 20, y: 22 }), h = addBuilding(s, 1, 'house', { x: 20 + far, y: 19 });
      expect(applyCommand(s, 0, { t: 'attack', units: ids([...us, v]), target: h.id })).toBeNull();
      if (marches) { expect(only(s)).toMatchObject({ end: 'target', target: h.id, goal: middle(h), phase: 'march' }); for (const u of us) expect(u.order).toMatchObject({ t: 'march', end: 'target' }); }
      else { expect(s.marches.size).toBe(0); for (const u of us) expect(u.order).toEqual({ t: 'attack', target: h.id }); }
      expect(v.order).toEqual({ t: 'attack', target: h.id });
      run(s, 120, () => !s.buildings.has(h.id)); expect(s.buildings.has(h.id)).toBe(false);
    }
  });

  it('three soldiers on a villager 20 tiles away get today\'s order', () => {
    const s = arena(), us = squad(s, 0, { x: 20, y: 20 }, three), prey = addUnit(s, 1, 'villager', { x: 40, y: 20 });
    expect(applyCommand(s, 0, { t: 'attack', units: ids(us), target: prey.id })).toBeNull();
    for (const u of us) expect(u.order).toEqual({ t: 'attack', target: prey.id }); expect(s.marches.size).toBe(0);
  });

  it('a remembered building that is gone: they march to see', () => {
    const s = arena(), us = squad(s, 0, { x: 20, y: 20 }, three), v = addUnit(s, 0, 'villager', { x: 20, y: 22 }), h = addBuilding(s, 1, 'house', { x: 40, y: 19 });
    s.players[0].seenBuildings.set(h.id, { ...h }); s.buildings.delete(h.id); for (const y of [19, 20]) for (const x of [40, 41]) s.blocked[y * s.size + x] = 0;
    expect(applyCommand(s, 0, { t: 'attack', units: ids([...us, v]), target: h.id })).toBeNull();
    expect(only(s).goal).toEqual({ x: 41, y: 20 }); expect(v.order).toEqual({ t: 'move', to: { x: 41, y: 20 } });
    const foe = addUnit(s, 1, 'spearman', { x: 41, y: 20 });
    run(s, 60, () => us.every(u => u.order.t === 'idle')); expect(us.map(u => u.order.t)).toEqual(['idle', 'idle', 'idle']);
    expect(s.units.has(foe.id)).toBe(false); for (const u of us) expect(dist(u.pos, { x: 41, y: 20 })).toBeLessThan(3);
  });

  it('Retreat sends every soldier home, fighting or not, and they hit nobody on the way', () => {
    const s = arena({ keepBases: true }), home = townOf(s, 0), out = squad(s, 0, { x: 40, y: 40 }, [...five, 'spearman', 'archer', 'ram']), idle = addUnit(s, 0, 'spearman', { x: 20, y: 16 }), v = addUnit(s, 0, 'villager', { x: 8, y: 8 });
    for (const u of [...out, idle]) u.hp = 1e6;
    for (const p of [{ x: 41, y: 43 }, { x: 34, y: 34 }, { x: 31, y: 32 }]) addUnit(s, 1, 'spearman', p).hp = 1e5;
    applyCommand(s, 0, { t: 'attackNearest' }); run(s, 2); expect(out.some(attacking)).toBe(true);
    const us = [...out, idle], mine = new Set(ids(us));
    expect(step(s, [{ player: 0, command: { t: 'retreat' } }])).toEqual([null]); expect(s.marches.size).toBe(0); expect(v.order.t).toBe('idle');
    const going = new Set<number>(); for (const u of us) { expect(u.order.t).toBe('move'); going.add(u.id); }
    for (const u of out) expect(u.order).toMatchObject({ by: rallyOf(s, s.players[0]) }); // one way for all of them while they are far off
    for (let i = 0; i < 600 && going.size; i++) {
      for (const e of s.events) if ((e.t === 'hit' || e.t === 'shot') && mine.has(e.entity!)) expect(going.has(e.entity!)).toBe(false);
      for (const u of us) if (u.order.t !== 'move') going.delete(u.id);
      step(s, []);
    }
    expect(going.size).toBe(0); for (const u of [...s.units.values()]) if (u.owner === 1) s.units.delete(u.id);
    run(s, 10); for (const u of us) expect(dist(u.pos, home)).toBeLessThanOrEqual(7);
  });

  it('Retreat puts the spearmen outside and the siege nearest the walls', () => {
    const s = arena({ keepBases: true }), us = squad(s, 0, { x: 40, y: 40 }, five), home = townOf(s, 0); applyCommand(s, 0, { t: 'retreat' });
    const far = (k: UnitKind): number => { const o = us.find(u => u.kind === k)!.order; return o.t === 'move' ? dist(o.to, home) : NaN; };
    expect(far('spearman')).toBeGreaterThan(far('archer')); expect(far('archer')).toBeGreaterThan(far('catapult'));
    expect(dist(rallyOf(s, s.players[0]), s.players[0].base)).toBeCloseTo(balance.formation.rally);
  });

  it('Retreat with the rally point built over goes to the nearest open ground', () => {
    for (const r of [0, 1, 2]) for (const p of [0, 1]) {
      const s = arena({ keepBases: true }), us = squad(s, p, { x: 32, y: 32 }, five), home = townOf(s, p), was = rallyOf(s, s.players[p]);
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) s.blocked[(Math.floor(was.y) + y) * s.size + Math.floor(was.x) + x] = 1;
      invalidatePaths(s);
      const now = rallyOf(s, s.players[p]); expect(isBlocked(s, Math.floor(now.x), Math.floor(now.y))).toBe(false); expect(dist(now, home)).toBeLessThanOrEqual(7);
      expect(applyCommand(s, p, { t: 'retreat' })).toBeNull();
      for (const u of us) { expect(u.order.t).toBe('move'); if (u.order.t !== 'move') continue; const { to } = u.order; expect(isBlocked(s, Math.floor(to.x), Math.floor(to.y))).toBe(false); expect(dist(to, home)).toBeLessThanOrEqual(7); }
      run(s, 60, () => us.every(u => u.order.t === 'idle')); for (const u of us) { expect(u.order.t).toBe('idle'); expect(dist(u.pos, home)).toBeLessThanOrEqual(7.5); }
    }
  });

  it('Attack right after Retreat: one march, nobody left with the order to go home', () => {
    const s = arena({ keepBases: true }), us = squad(s, 0, { x: 30, y: 30 }, five); applyCommand(s, 0, { t: 'attackNearest' }); run(s, 3);
    const old = only(s).id, does = (t: 'retreat' | 'attackNearest'): { player: number; command: Command } => ({ player: 0, command: { t } });
    expect(step(s, [does('retreat'), does('attackNearest')])).toEqual([null, null]);
    const m = only(s); expect(m.id).not.toBe(old); for (const u of us) expect(u.order).toMatchObject({ t: 'march', march: m.id, end: 'base' });
  });

  it('Retreat is refused with no soldiers', () => {
    const s = arena({ keepBases: true }); addUnit(s, 0, 'villager', { x: 20, y: 20 }); const was = snapshot(s);
    expect(checkCommand(s, 0, { t: 'retreat' })).toBe('requirement'); expect(applyCommand(s, 0, { t: 'retreat' })).toBe('requirement'); expect(snapshot(s)).toBe(was);
  });

  it('checking an order never changes the match', () => {
    const s = arena({ keepBases: true }), us = squad(s, 0, { x: 20, y: 20 }, five), h = addBuilding(s, 1, 'house', { x: 40, y: 20 }), was = snapshot(s);
    for (const c of [{ t: 'attackNearest' }, { t: 'retreat' }, { t: 'move', units: ids(us), to: { x: 40, y: 40 } }, { t: 'attack', units: ids(us), target: h.id }] as Command[]) expect(checkCommand(s, 0, c)).toBeNull();
    expect(snapshot(s)).toBe(was);
  });

  it('knows who is attacking', () => {
    const place = { march: 1, slot: { x: 0, y: 0 } }, to = { x: 1, y: 1 };
    const yes: Order[] = [{ t: 'march', ...place, end: 'base' }, { t: 'march', ...place, end: 'target' }, { t: 'attackMove', to }, { t: 'attack', target: 1 }], no: Order[] = [{ t: 'march', ...place, end: 'stand' }, { t: 'move', to }, { t: 'idle' }];
    for (const order of yes) { expect(attacking({ kind: 'spearman', order })).toBe(true); expect(attacking({ kind: 'villager', order })).toBe(false); }
    for (const order of no) expect(attacking({ kind: 'spearman', order })).toBe(false);
  });
});
