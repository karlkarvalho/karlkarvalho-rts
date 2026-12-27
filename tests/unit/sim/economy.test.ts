import { describe, expect, it } from 'vitest';
import { balance, TICK } from '../../../src/sim/balance';
import { assignIdle, canAfford, gatherTargets, stepEconomy, workOf } from '../../../src/sim/economy';
import { addBuilding, addUnit } from '../../../src/sim/map';
import { separate } from '../../../src/sim/movement';
import type { GameState, NodeKind, Priority, Vec } from '../../../src/sim/types';
import { arena, unitsOf } from './helpers';

function node(s: GameState, kind: NodeKind, at: Vec, left = 1000): number {
  const id = s.nextId++;
  s.nodes.set(id, { id, kind, at, left });
  s.blocked[at.y * s.size + at.x] = 1;
  return id;
}
function run(s: GameState, seconds: number): void { for (let i = 0; i < Math.round(seconds / TICK); i++) { stepEconomy(s); separate(s); s.tick++; } }

describe('gathering', () => {
  it.each([[[], 1], [['gather1'], 1.2], [['gather1', 'gather2'], 1.4]] as const)('with %j works at %d times the usual pace', (ups, pace) => {
    const amount = balance.gather.rate * pace * 5;
    const s = arena(), id = node(s, 'bush', { x: 20, y: 20 });
    s.players[0].upgrades = [...ups];
    const u = addUnit(s, 0, 'villager', { x: 19.5, y: 20.5 });
    u.order = { t: 'gather', node: id };
    run(s, 5);
    expect(u.carry!.amount).toBeCloseTo(amount, 5);
    expect(s.nodes.get(id)!.left).toBeCloseTo(1000 - amount, 5);
  });

  it('carries 10 to the nearest finished drop-off and goes back to work', () => {
    const s = arena(), id = node(s, 'tree', { x: 20, y: 20 });
    addBuilding(s, 0, 'townCenter', { x: 40, y: 20 });
    addBuilding(s, 0, 'warehouse', { x: 24, y: 20 });
    addBuilding(s, 0, 'warehouse', { x: 21, y: 18 }, 0.5);
    s.players[0].res.wood = 0;
    addUnit(s, 0, 'villager', { x: 21.5, y: 20.5 }).order = { t: 'gather', node: id };
    run(s, 10 / balance.gather.rate + 4);
    expect(s.players[0].res.wood).toBe(10);
    expect(s.players[0].score.economy).toBeCloseTo(1);
    run(s, 10 / balance.gather.rate + 3.5);
    expect(s.players[0].res.wood).toBe(20);
  });

  it('moves on to another of the same kind when one runs out, and opens its tile', () => {
    const s = arena(), a = node(s, 'tree', { x: 20, y: 20 }, 3), b = node(s, 'tree', { x: 24, y: 20 });
    addBuilding(s, 0, 'townCenter', { x: 26, y: 24 });
    const u = addUnit(s, 0, 'villager', { x: 19.5, y: 20.5 });
    u.order = { t: 'gather', node: a };
    run(s, 12);
    expect(s.nodes.has(a)).toBe(false);
    expect(s.blocked[20 * s.size + 20]).toBe(0);
    expect(s.nodes.get(b)!.left).toBeLessThan(1000);
  });
});

describe('sharing out the work', () => {
  function village(priority: Priority): Record<string, number> {
    const s = arena();
    addBuilding(s, 0, 'townCenter', { x: 20, y: 20 });
    for (let i = 0; i < 12; i++) { node(s, 'bush', { x: 14 + i, y: 14 }); node(s, 'tree', { x: 14 + i, y: 30 }); }
    node(s, 'mine', { x: 30, y: 22 }, 5000);
    s.players[0].priority = priority;
    for (let i = 0; i < 20; i++) addUnit(s, 0, 'villager', { x: 25, y: 25 });
    run(s, 1);
    const count: Record<string, number> = { food: 0, wood: 0, gold: 0 };
    for (const u of unitsOf(s, 0)) count[workOf(s, u)!]++;
    return count;
  }
  it('splits 20 villagers 9/7/4 when balanced', () => expect(village('balanced')).toEqual({ food: 9, wood: 7, gold: 4 }));
  it('splits 20 villagers 14/3/3 when wood comes first', () => expect(village('wood')).toEqual({ food: 3, wood: 14, gold: 3 }));

  it.each([{ food: 10, wood: 6, gold: 4 }, { food: 0, wood: 1, gold: 19 }, { food: 20, wood: 0, gold: 0 }])('puts exactly as many on each as the player asked: %j', split => expect(village(split)).toEqual(split));
  it('keeps the same shares when there are more or fewer villagers than were shared out', () => {
    expect(gatherTargets({ food: 5, wood: 3, gold: 2 }, 20)).toEqual({ food: 10, wood: 6, gold: 4 });
    expect(gatherTargets({ food: 4, wood: 0, gold: 0 }, 5)).toEqual({ food: 5, wood: 0, gold: 0 });
    for (let n = 0; n < 40; n++) { const t = gatherTargets({ food: 7, wood: 1, gold: 5 }, n); expect(t.food + t.wood + t.gold).toBe(n); }
  });

  it('always adds up to every villager', () => {
    for (let n = 0; n < 40; n++) for (const p of ['balanced', 'food', 'wood', 'gold'] as const) {
      const t = gatherTargets(p, n);
      expect(t.food + t.wood + t.gold).toBe(n);
    }
  });

  it('puts one villager on a farm, for good, and the rest on wood when food runs short', () => {
    const s = arena();
    addBuilding(s, 0, 'townCenter', { x: 20, y: 20 });
    const farm = addBuilding(s, 0, 'farm', { x: 25, y: 20 });
    node(s, 'tree', { x: 18, y: 27 });
    s.players[0].res.food = 0;
    for (let i = 0; i < 4; i++) addUnit(s, 0, 'villager', { x: 24.5, y: 24.5 });
    s.players[0].priority = 'food';
    run(s, 2);
    expect(unitsOf(s, 0).filter(u => u.order.t === 'gather' && u.order.node === farm.id)).toHaveLength(1);
    expect(unitsOf(s, 0).filter(u => workOf(s, u) === 'wood')).toHaveLength(3);
    run(s, 60);
    expect(s.players[0].res.food).toBeGreaterThanOrEqual(20);
  });

  it('moves villagers over when the priority changes', () => {
    const s = arena();
    addBuilding(s, 0, 'townCenter', { x: 20, y: 20 });
    node(s, 'tree', { x: 18, y: 27 }); node(s, 'mine', { x: 27, y: 18 }, 5000);
    for (let i = 0; i < 10; i++) addUnit(s, 0, 'villager', { x: 24.5, y: 24.5 });
    s.players[0].priority = 'wood';
    run(s, 2);
    s.players[0].priority = 'gold';
    run(s, 2);
    expect(unitsOf(s, 0).filter(u => workOf(s, u) === 'gold').length).toBeGreaterThanOrEqual(7);
  });
});

describe('danger', () => {
  it('sends villagers to the Town Centre, and back to work 5 seconds after it passes', () => {
    const s = arena(), id = node(s, 'tree', { x: 34, y: 20 });
    addBuilding(s, 0, 'townCenter', { x: 20, y: 20 });
    const u = addUnit(s, 0, 'villager', { x: 33.5, y: 20.5 });
    u.order = { t: 'gather', node: id };
    const foe = addUnit(s, 1, 'spearman', { x: 36.5, y: 20.5 });
    run(s, 0.2);
    expect(u.order.t).toBe('flee');
    run(s, 5);
    expect(u.pos.x).toBeLessThan(26);
    s.units.delete(foe.id);
    run(s, 4.5);
    expect(u.order.t).toBe('flee');
    run(s, 1);
    expect(u.order.t).toBe('gather');
  });
});

describe('canAfford', () => {
  it('needs every resource of the cost', () => {
    const p = arena().players[0];
    expect(canAfford(p, { food: 200, wood: 200 })).toBe(true);
    expect(canAfford(p, { food: 200, gold: 1 })).toBe(false);
  });
  it('leaves a villager with nothing to gather idle instead of failing', () => {
    const s = arena(), u = addUnit(s, 0, 'villager', { x: 5, y: 5 });
    assignIdle(s, s.players[0]);
    expect(u.order.t).toBe('idle');
  });
});
