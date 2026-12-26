import { describe, expect, it } from 'vitest';
import { TICK } from '../../../src/sim/balance';
import { addUnit } from '../../../src/sim/map';
import { stepRelic } from '../../../src/sim/relic';
import type { GameState } from '../../../src/sim/types';
import { arena } from './helpers';

const run = (s: GameState, seconds: number): void => { for (let i = 0; i < Math.round(seconds / TICK); i++) stepRelic(s); };
const near = (s: GameState, d = 2): { x: number; y: number } => ({ x: s.relic.at.x + d, y: s.relic.at.y });

describe('the relic', () => {
  it('is taken after 8 seconds alone within 4 tiles, and kept after leaving', () => {
    const s = arena(), u = addUnit(s, 0, 'spearman', near(s));
    run(s, 7.8);
    expect(s.relic.owner).toBeNull();
    run(s, 0.4);
    expect(s.relic.owner).toBe(0);
    u.pos = { x: 5, y: 5 };
    run(s, 10);
    expect(s.relic.owner).toBe(0);
  });
  it('is not taken from too far, by villagers, or with an enemy there, who also restarts the count', () => {
    const s = arena(); addUnit(s, 0, 'spearman', near(s, 4.5)); addUnit(s, 0, 'villager', near(s));
    run(s, 10);
    expect(s.relic.owner).toBeNull();
    addUnit(s, 0, 'spearman', near(s));
    run(s, 6);
    const foe = addUnit(s, 1, 'spearman', near(s, -2));
    run(s, 1);
    s.units.delete(foe.id);
    run(s, 7);
    expect(s.relic.owner).toBeNull();
    run(s, 1.2);
    expect(s.relic.owner).toBe(0);
  });
  it('gives 1 gold a second and 1 point every 2', () => {
    const s = arena(); s.relic.owner = 0;
    run(s, 10);
    expect(s.players[0].res.gold).toBeCloseTo(10);
    expect(s.players[0].score.relic).toBeCloseTo(5);
  });
  it('gives each of a pair half the gold, and the team one lot of points', () => {
    const s = arena({ teams: [0, 0, 1, 1] }); s.relic.owner = 1;
    run(s, 10);
    expect(s.players.map(p => Math.round(p.res.gold))).toEqual([5, 5, 0, 0]);
    expect(s.players[0].score.relic + s.players[1].score.relic).toBeCloseTo(5);
  });
});
