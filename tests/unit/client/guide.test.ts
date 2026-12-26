import { describe, expect, it } from 'vitest';
import { newBot, PLANS } from '../../../src/bot/bot';
import { createGuide, LESSONS } from '../../../src/client/guide';
import { T } from '../../../src/client/strings';
import { CIVS, kindFor } from '../../../src/sim/civs';
import { addBuilding } from '../../../src/sim/map';
import { step, startGame } from '../../../src/sim/step';
import { viewFor } from '../../../src/sim/vision';

const start = () => startGame({ seed: 3, players: [{ team: 0, bot: false }, { team: 1, bot: true }] });

describe('the guided first match', () => {
  it('goes on as each thing is done, through all of them', () => {
    const s = start(), g = createGuide(), seen: (string | null)[] = [], p = s.players[0], look = (): void => { g.look(viewFor(s, 0)); seen.push(g.now); }; look();
    p.stats.villagers = 1; look(); addBuilding(s, 0, 'house', { x: 4, y: 4 }); look(); addBuilding(s, 0, 'barracks', { x: 4, y: 8 }); look();
    p.stats.soldiers = 3; look(); p.ageLeft = 20; look(); s.relic.owner = 0; look(); p.stats.defeated = 1; look();
    expect(seen).toEqual([...LESSONS, null]);
  });
  it('passes over what was already done, and never goes back', () => {
    const s = start(), g = createGuide(); s.players[0].stats.villagers = 1; addBuilding(s, 0, 'house', { x: 4, y: 4 }); expect(g.look(viewFor(s, 0))).toBe(true); expect(g.now).toBe('barracks');
    for (const b of [...s.buildings.values()]) if (b.kind === 'house') s.buildings.delete(b.id); expect(g.look(viewFor(s, 0))).toBe(false); expect(g.now).toBe('barracks');
  });
  /** When the other side's first soldier comes near, in seconds; the length of the look when none does. */
  const near = (gentle: boolean, plan: number, until = 3600): number => {
    const s = start(), bot = newBot(PLANS[plan], 5, gentle), home = s.players[0].base;
    while (!s.result && s.tick < until) {
      step(s, s.tick % 10 ? [] : bot.think(viewFor(s, 1)).map(command => ({ player: 1, command })));
      if (s.tick % 10 === 0) for (const u of s.units.values()) if (u.owner === 1 && u.kind !== 'villager' && Math.hypot(u.pos.x - home.x, u.pos.y - home.y) < 14) return s.tick / 10;
    }
    return Infinity;
  };
  it.each([0, 1, 2])('is played against somebody who leaves the player in peace for six minutes, plan %i', plan => expect(near(true, plan)).toBe(Infinity));
  it('is still a match: that somebody comes in the end', () => expect(near(true, 0, 7000)).toBeLessThan(700));
  it.each(CIVS)('speaks of the soldiers of %s', civ => {
    expect(T.lessons.spearmen(civ)).toContain(T.troops[kindFor(civ, 'spearman')]);
    for (const [b, k] of [['barracks', 'spearman'], ['range', 'archer'], ['stable', 'knight']] as const) expect(T.buildingUse(b, civ)).toBe(T.troops[kindFor(civ, k)]);
  });
  it('is gentler than a match after it, where an early strike comes sooner', () => expect(near(false, 0)).toBeLessThan(360));
});
