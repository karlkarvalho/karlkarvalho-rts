import { describe, expect, it } from 'vitest';
import { balance, TICK } from '../../../src/sim/balance';
import { damage } from '../../../src/sim/combat';
import { applyCommand, checkCommand } from '../../../src/sim/commands';
import { addBuilding, addUnit } from '../../../src/sim/map';
import { startMarch } from '../../../src/sim/march';
import { eliminate } from '../../../src/sim/scoring';
import { step } from '../../../src/sim/step';
import type { GameState, PlayerId, Reason, Unit, Vec } from '../../../src/sim/types';
import { crying, speedOf } from '../../../src/sim/warcry';
import { arena, snapshot, unitsOf } from './helpers';

const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
const run = (s: GameState, steps: number): void => { for (let i = 0; i < steps; i++) step(s, []); };
/** One step with a war cry in it; gives the answer. */
const cry = (s: GameState, player: PlayerId): Reason | null => step(s, [{ player, command: { t: 'warCry' } }])[0];
/** How far a unit walks in some steps. */
function walked(s: GameState, u: Unit, steps: number): number {
  const from = { ...u.pos };
  run(s, steps);
  return dist(from, u.pos);
}
/** An arena where player 0 has one spearman, far from everything, to give the cry. */
function withSoldier(opts: Parameters<typeof arena>[0] = {}): GameState {
  const s = arena(opts);
  addUnit(s, 0, 'spearman', { x: 10, y: 50 });
  return s;
}

describe('the war cry', () => {
  it('is refused without soldiers, and while it recharges', () => {
    const s = arena();
    addUnit(s, 0, 'villager', { x: 10, y: 10 });
    expect(cry(s, 0)).toBe('requirement');
    expect(s.players[0].cry).toEqual({ left: 0, ready: 0 });
    addUnit(s, 0, 'spearman', { x: 12, y: 10 });
    expect(cry(s, 0)).toBeNull();
    const was = snapshot(s);
    expect(applyCommand(s, 0, { t: 'warCry' })).toBe('notReady');
    expect(snapshot(s)).toBe(was);
  });

  it('lasts 80 steps and not one more', () => {
    const s = withSoldier();
    cry(s, 0);
    run(s, 78);
    expect(crying(s.players[0])).toBe(true);
    run(s, 1);
    expect(crying(s.players[0])).toBe(false);
    expect(s.players[0].cry.left).toBe(0);
  });

  it('can be given again after 600 steps and not after 599', () => {
    const s = withSoldier();
    cry(s, 0);
    run(s, 598);
    expect(checkCommand(s, 0, { t: 'warCry' })).toBe('notReady');
    run(s, 1);
    expect(checkCommand(s, 0, { t: 'warCry' })).toBeNull();
    expect(s.players[0].cry.ready).toBe(0);
  });

  it('a spearman hits a villager for 8 * 1.25 during it', () => {
    expect(damage('spearman', 'villager', { attack: false, cry: true })).toBe(10);
    expect(damage('villager', 'spearman', { attack: false, cry: true })).toBe(balance.units.villager.damage);
  });

  it('counts after the smith and before the bonus', () => {
    expect(damage('spearman', 'knight', { attack: true, cry: true })).toBeCloseTo(8 * 1.2 * 1.25 * 2);
  });

  it('a ram hits a house harder during it, and a Town Centre\'s arrows are the same', () => {
    expect(damage('ram', 'house', { attack: false, cry: true })).toBeCloseTo(damage('ram', 'house', { attack: false }) * 1.25);
    expect(damage('townCenter', 'spearman', { attack: false, cry: true })).toBe(20);
    // In a match too: the arrows of a crying player's Town Centre take no more than ever.
    const s = arena({ keepBases: true }), tc = [...s.buildings.values()].find(b => b.owner === 1)!;
    addUnit(s, 1, 'spearman', { x: 10, y: 50 });
    const foe = addUnit(s, 0, 'spearman', { x: tc.at.x - 3, y: tc.at.y + 2 });
    foe.order = { t: 'move', to: { ...foe.pos } };
    const was = foe.hp;
    cry(s, 1);
    expect(was - foe.hp).toBe(20);
  });

  it('soldiers walk a fifth faster during it, villagers do not', () => {
    const go = (crier: boolean): { knight: number; villager: number } => {
      const s = arena();
      const k = addUnit(s, 0, 'knight', { x: 10, y: 20 }), v = addUnit(s, 0, 'villager', { x: 10, y: 30 });
      k.order = { t: 'move', to: { x: 20, y: 20 } }; v.order = { t: 'move', to: { x: 20, y: 30 } };
      if (crier) expect(cry(s, 0)).toBeNull(); else run(s, 1);
      expect(speedOf(s, k)).toBeCloseTo(crier ? 3.4 * 1.2 : 3.4);
      expect(speedOf(s, v)).toBeCloseTo(2);
      return { knight: walked(s, k, 10), villager: walked(s, v, 10) };
    };
    const calm = go(false), loud = go(true);
    expect(loud.knight / calm.knight).toBeCloseTo(1.2);
    expect(loud.villager / calm.villager).toBeCloseTo(1);
  });

  it('a march goes a fifth faster during it', () => {
    const go = (crier: boolean): number => {
      const s = arena(), us = [0, 1, 2].map(i => addUnit(s, 0, 'spearman', { x: 10, y: 20 + i }));
      const m = startMarch(s, us, { x: 50, y: 21 }, 'stand')!;
      run(s, 30); // fallen in, and on the way
      if (crier) expect(cry(s, 0)).toBeNull(); else run(s, 1);
      const from = { ...m.guide };
      run(s, 10);
      return dist(from, m.guide);
    };
    const calm = go(false);
    expect(calm).toBeGreaterThan(1);
    expect(go(true) / calm).toBeCloseTo(1.2);
  });

  it('a soldier trained during it has it only until it ends', () => {
    const s = withSoldier();
    addBuilding(s, 0, 'barracks', { x: 20, y: 20 }).queue.push({ kind: 'spearman', left: 4 });
    cry(s, 0);
    run(s, 45);
    const born = unitsOf(s, 0)[1];
    born.order = { t: 'move', to: { x: born.pos.x, y: born.pos.y + 20 } };
    const base = balance.units.spearman.speed * TICK;
    run(s, 79 - s.tick);
    expect(walked(s, born, 1)).toBeCloseTo(base * 1.2); // the 80th step, the last of the cry
    expect(walked(s, born, 1)).toBeCloseTo(base); // long before 8 seconds of its own
  });

  it('tells of it where the army is', () => {
    const s = arena();
    addUnit(s, 0, 'spearman', { x: 10, y: 10 });
    const middle = addUnit(s, 0, 'spearman', { x: 13, y: 10 });
    addUnit(s, 0, 'spearman', { x: 19, y: 10 });
    addUnit(s, 0, 'villager', { x: 60, y: 10 });
    const at = { ...middle.pos };
    cry(s, 0);
    expect(s.events).toContainEqual({ t: 'cry', player: 0, at });
    const e = s.events.find(x => x.t === 'cry')!;
    expect(e.at).not.toBe(middle.pos);
  });

  it('tells of it at the first soldier when two are as near the middle', () => {
    const s = arena();
    addUnit(s, 0, 'spearman', { x: 10, y: 10 });
    addUnit(s, 0, 'spearman', { x: 14, y: 10 });
    cry(s, 0);
    expect(s.events).toContainEqual({ t: 'cry', player: 0, at: { x: 10, y: 10 } });
  });

  it('is refused once the match is over, and a fallen player\'s running cry breaks nothing', () => {
    const s = withSoldier({ teams: [0, 1, 2] });
    addUnit(s, 1, 'spearman', { x: 40, y: 40 });
    expect(cry(s, 1)).toBeNull();
    eliminate(s, 1, 0);
    expect(() => run(s, 100)).not.toThrow();
    expect(s.players[1].cry.left).toBe(0);
    expect(checkCommand(s, 1, { t: 'warCry' })).toBe('gameOver');
    s.result = { winners: [0], reason: 'conquest' };
    expect(cry(s, 0)).toBe('gameOver');
  });

  it('a partner\'s soldiers are not touched by it', () => {
    const s = withSoldier({ teams: [0, 0, 1] });
    const partner = addUnit(s, 1, 'spearman', { x: 30, y: 30 }), foe = addUnit(s, 2, 'villager', { x: 30.8, y: 30 });
    foe.order = { t: 'move', to: { ...foe.pos } };
    partner.order = { t: 'attack', target: foe.id };
    cry(s, 0);
    expect(crying(s.players[1])).toBe(false);
    expect(speedOf(s, partner)).toBe(balance.units.spearman.speed);
    expect(foe.hp).toBe(balance.units.villager.hp - 8);
  });
});
