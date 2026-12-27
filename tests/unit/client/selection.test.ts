import { describe, expect, it } from 'vitest';
import { groupAround, orderFor, pick, sameKind } from '../../../src/client/selection';
import { addBuilding, addUnit } from '../../../src/sim/map';
import { updateVision, viewFor } from '../../../src/sim/vision';
import type { GameState } from '../../../src/sim/types';
import { arena } from '../sim/helpers';

const see = (s: GameState) => { updateVision(s); return viewFor(s, 0); };

describe('choosing with a finger', () => {
  it('a tap takes the nearest unit within reach, before any building', () => {
    const s = arena(), b = addBuilding(s, 0, 'house', { x: 20, y: 20 }), near = addUnit(s, 0, 'spearman', { x: 21.9, y: 22.3 });
    addUnit(s, 0, 'spearman', { x: 21.9, y: 23 });
    const v = see(s);
    expect(pick(v, { x: 21.8, y: 21.9 }, 0.8)).toEqual({ t: 'unit', id: near.id, mine: true });
    expect(pick(v, { x: 20.5, y: 20.5 }, 0.8)).toEqual({ t: 'building', id: b.id, mine: true });
    expect(pick(v, { x: 25, y: 25 }, 0.8)).toEqual({ t: 'ground', at: { x: 25, y: 25 } });
  });
  it('a soldier brings the soldiers round it and no villagers; a villager comes alone', () => {
    const s = arena(), a = addUnit(s, 0, 'spearman', { x: 20, y: 20 }), b = addUnit(s, 0, 'archer', { x: 24, y: 20 });
    addUnit(s, 0, 'archer', { x: 27, y: 20 }); addUnit(s, 1, 'spearman', { x: 21, y: 21 });
    const w = addUnit(s, 0, 'villager', { x: 21, y: 20 }), v = see(s);
    expect(groupAround(v, a).sort()).toEqual([a.id, b.id].sort());
    expect(groupAround(v, w)).toEqual([w.id]);
  });
  it('a double tap takes every one of that kind on the screen', () => {
    const s = arena(), a = addUnit(s, 0, 'archer', { x: 20, y: 20 }), b = addUnit(s, 0, 'archer', { x: 30, y: 20 });
    addUnit(s, 0, 'archer', { x: 45, y: 20 }); addUnit(s, 0, 'spearman', { x: 21, y: 20 });
    expect(sameKind(see(s), 'archer', p => p.x < 40).sort()).toEqual([a.id, b.id].sort());
  });
});

describe('ordering with a finger', () => {
  it('sends the chosen to open ground, and at an enemy', () => {
    const s = arena(), a = addUnit(s, 0, 'spearman', { x: 20, y: 20 }), foe = addUnit(s, 1, 'spearman', { x: 23, y: 20 }), keep = addBuilding(s, 1, 'house', { x: 20, y: 24 });
    const v = see(s), sel = new Set([a.id]);
    expect(orderFor(v, sel, { x: 21, y: 17 })).toEqual({ t: 'move', units: [a.id], to: { x: 21, y: 17 } });
    expect(orderFor(v, sel, { x: 23, y: 20.2 })).toEqual({ t: 'attack', units: [a.id], target: foe.id });
    expect(orderFor(v, sel, { x: 21, y: 25 })).toEqual({ t: 'attack', units: [a.id], target: keep.id });
  });
  it('orders nothing with nobody chosen, or only the dead', () => {
    const s = arena(), v = see(s);
    expect(orderFor(v, new Set(), { x: 21, y: 17 })).toBeNull();
    expect(orderFor(v, new Set([999]), { x: 21, y: 17 })).toBeNull();
  });
  it('puts villagers to work on what is touched', () => {
    const s = arena(), a = addUnit(s, 0, 'villager', { x: 20, y: 20 }), house = addBuilding(s, 0, 'house', { x: 22, y: 22 }), farm = addBuilding(s, 0, 'farm', { x: 15, y: 15 });
    s.nodes.set(500, { id: 500, kind: 'tree', at: { x: 18, y: 22 }, left: 100 });
    house.hp = 10;
    const v = see(s), sel = new Set([a.id]);
    expect(orderFor(v, sel, { x: 23, y: 23 })).toEqual({ t: 'repair', building: house.id, units: [a.id] });
    expect(orderFor(v, sel, { x: 16, y: 16 })).toEqual({ t: 'gather', units: [a.id], node: farm.id });
    expect(orderFor(v, sel, { x: 18.6, y: 22.4 })).toEqual({ t: 'gather', units: [a.id], node: 500 });
  });
  it('sends chosen villagers to help on a building site', () => {
    const s = arena(), a = addUnit(s, 0, 'villager', { x: 20, y: 20 }), site = addBuilding(s, 0, 'house', { x: 22, y: 22 }, 0.4);
    expect(orderFor(see(s), new Set([a.id]), { x: 23, y: 23 })).toEqual({ t: 'repair', building: site.id, units: [a.id] });
  });
  it('a touch beyond the edge of the map sends them to the edge', () => {
    const s = arena(), a = addUnit(s, 0, 'spearman', { x: 3, y: 3 }), o = orderFor(see(s), new Set([a.id]), { x: -4, y: s.size + 9 });
    expect(o?.t).toBe('move');
    if (o?.t === 'move') { expect(o.to.x).toBeCloseTo(0.5); expect(o.to.y).toBeCloseTo(s.size - 0.5); }
  });
  it('leaves a sound building of one\'s own to be chosen, not ordered', () => {
    const s = arena(), a = addUnit(s, 0, 'spearman', { x: 20, y: 20 });
    addBuilding(s, 0, 'house', { x: 22, y: 22 });
    expect(orderFor(see(s), new Set([a.id]), { x: 23, y: 23 })).toBeNull();
  });
});
