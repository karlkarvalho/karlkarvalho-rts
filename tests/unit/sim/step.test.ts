import { describe, expect, it } from 'vitest';
import { addUnit } from '../../../src/sim/map';
import { startGame, step } from '../../../src/sim/step';
import type { Command, GameState } from '../../../src/sim/types';
import { snapshot } from './helpers';

const duel = (seed: number): GameState => startGame({ seed, players: [{ team: 0, bot: false }, { team: 1, bot: false }] });

describe('step', () => {
  it('gives the same match for the same seed and orders', () => {
    const play = (): string => {
      const s = duel(4);
      const army = [31, 33].map(x => addUnit(s, 0, 'spearman', { x, y: 32 }));
      for (const u of army) u.hp = 20;
      for (let i = 0; i < 3000; i++) {
        const orders: { player: number; command: Command }[] = [];
        if (i % 100 === 0) for (const player of [0, 1]) orders.push({ player, command: { t: 'train', kind: 'villager' } }, { player, command: { t: 'buildFarm' } });
        if (i === 100) orders.push({ player: 0, command: { t: 'retreat' } });
        if (i === 1500) orders.push({ player: 0, command: { t: 'priority', value: 'gold' } });
        step(s, orders);
      }
      for (const u of army) expect(u.hp).toBeGreaterThan(20); // home again, and healed there
      return snapshot(s);
    };
    expect(play()).toBe(play());
  });

  it('empties the events every step, and stops when the match is over', () => {
    const s = duel(1);
    s.events.push({ t: 'hit', at: { x: 1, y: 1 } });
    step(s, []);
    expect(s.events).toEqual([]);
    step(s, [{ player: 0, command: { t: 'resign' } }]);
    const at = s.tick;
    step(s, []);
    expect(s.result!.winners).toEqual([1]);
    expect(s.tick).toBe(at);
  });

  it('gathers on its own from the first second', () => {
    const s = duel(2);
    for (let i = 0; i < 600; i++) step(s, []);
    expect(s.players[0].score.economy).toBeGreaterThan(8);
    expect(s.players[0].score.economy).toBeCloseTo(s.players[1].score.economy, -1);
  });

  it('runs 1000 steps of a 100-unit battle in under 3 seconds', () => {
    const s = duel(1);
    for (let i = 0; i < 90; i++) addUnit(s, i % 2, (['spearman', 'archer', 'knight'] as const)[i % 3], { x: 24 + (i % 2) * 14 + (i % 5), y: 26 + (i % 9) });
    const t = performance.now();
    for (let i = 0; i < 1000; i++) step(s, i % 200 ? [] : [{ player: 0, command: { t: 'attackNearest' } }, { player: 1, command: { t: 'attackNearest' } }]);
    expect(performance.now() - t).toBeLessThan(3000);
  });
});
