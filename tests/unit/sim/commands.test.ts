import { describe, expect, it } from 'vitest';
import { balance } from '../../../src/sim/balance';
import { applyCommand, checkCommand } from '../../../src/sim/commands';
import { addBuilding, addUnit } from '../../../src/sim/map';
import type { Command, Reason } from '../../../src/sim/types';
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

  it('spreads a moving group out over different spots', () => {
    const s = arena(), us = Array.from({ length: 9 }, () => addUnit(s, 0, 'spearman', { x: 20, y: 20 }));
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
