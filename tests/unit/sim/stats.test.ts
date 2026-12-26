import { describe, expect, it } from 'vitest';
import { createPacker, unpack } from '../../../src/net/wire';
import { balance, TICK } from '../../../src/sim/balance';
import { addBuilding, addUnit } from '../../../src/sim/map';
import { startGame, step } from '../../../src/sim/step';
import type { GameState } from '../../../src/sim/types';
import { viewFor } from '../../../src/sim/vision';
import { arena, rich } from './helpers';

const run = (s: GameState, seconds: number): void => { for (let i = 0; i < seconds / TICK; i++) step(s, []); };

describe('the figures of a match', () => {
  it('counts what is brought home, by resource', () => {
    const s = startGame({ seed: 1, players: [{ team: 0, bot: false }, { team: 1, bot: false }] }), had = { ...s.players[0].res }; run(s, 60);
    const { gathered } = s.players[0].stats; expect(gathered.food).toBeGreaterThan(0); expect(gathered.food).toBeCloseTo(s.players[0].res.food - had.food, 5); expect(gathered.wood).toBeCloseTo(s.players[0].res.wood - had.wood, 5);
  });
  it('counts villagers and soldiers trained, not those there from the start', () => {
    const s = arena({ keepBases: true }); rich(s, 0); addBuilding(s, 0, 'barracks', { x: 20, y: 20 }); for (let i = 0; i < 4; i++) addBuilding(s, 0, 'house', { x: 26 + i * 3, y: 20 });
    step(s, [{ player: 0, command: { t: 'train', kind: 'villager' } }, { player: 0, command: { t: 'train', kind: 'spearman' } }, { player: 0, command: { t: 'train', kind: 'spearman' } }]); run(s, balance.units.villager.time + balance.units.spearman.time * 2 + 1);
    expect(s.players[0].stats).toMatchObject({ villagers: 1, soldiers: 2 }); expect(s.players[1].stats).toMatchObject({ villagers: 0, soldiers: 0 });
  });
  it('counts the fallen for both sides, and buildings put up and pulled down', () => {
    const s = arena({ keepBases: true }); rich(s, 0); addUnit(s, 1, 'villager', { x: 30, y: 30 }); for (let i = 0; i < 6; i++) addUnit(s, 0, 'spearman', { x: 30 + i * 0.5, y: 31 });
    const b = addBuilding(s, 1, 'house', { x: 33, y: 33 }); b.hp = 5; const h = addBuilding(s, 0, 'house', { x: 40, y: 40 }, 0.95); addUnit(s, 0, 'villager', { x: 39, y: 39 }).order = { t: 'build', building: h.id }; run(s, 25);
    expect(s.players[0].stats).toMatchObject({ defeated: 1, lost: 0, razed: 1, built: 1 }); expect(s.players[1].stats).toMatchObject({ defeated: 0, lost: 1, razed: 0 });
  });
  it('is nobody\'s to see before the end, and everybody\'s after, also over the network', () => {
    const s = startGame({ seed: 1, players: [0, 1, 2].map(team => ({ team, bot: false })) }), p = createPacker(); run(s, 5);
    const open = viewFor(s, 0); expect(open.me.stats).toEqual(s.players[0].stats); expect(JSON.stringify(open.others)).not.toContain('gathered'); const first = JSON.stringify(p.pack(open)), told = JSON.parse(first) as { me: { stats?: unknown } }; expect(told.me.stats).toBeDefined(); delete told.me.stats; const rest = JSON.stringify(told); expect(viewFor(s, 0).stats).toBeNull(); expect(rest).not.toContain('gathered'); expect(rest).not.toContain('razed');
    step(s, [{ player: 1, command: { t: 'resign' } }, { player: 2, command: { t: 'resign' } }]);
    const v = viewFor(s, 0), got = unpack(unpack(null, JSON.parse(first)), JSON.parse(JSON.stringify(p.pack(v)))); expect(v.stats).toHaveLength(3); expect(got.stats!.map(x => x.villagers)).toEqual(v.stats!.map(x => x.villagers)); expect(Number.isInteger(got.stats![0].gathered.food)).toBe(true);
  });
});
