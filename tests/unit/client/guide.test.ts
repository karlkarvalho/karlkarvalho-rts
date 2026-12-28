import { describe, expect, it } from 'vitest';
import { newBot, PLANS } from '../../../src/bot/bot';
import { createGuide, LESSONS } from '../../../src/client/guide';
import { T } from '../../../src/client/strings';
import { CIVS, kindFor } from '../../../src/sim/civs';
import { addBuilding, addUnit } from '../../../src/sim/map';
import { step, startGame } from '../../../src/sim/step';
import { viewFor } from '../../../src/sim/vision';

const start = () => startGame({ seed: 3, players: [{ team: 0, bot: false }, { team: 1, bot: true }] });

describe('the guided first match', () => {
  it('goes on as each thing is done, through all of them', () => {
    const s = start(), g = createGuide(), seen: (string | null)[] = [], p = s.players[0], look = (): void => { g.look(viewFor(s, 0)); seen.push(g.now); }; look();
    p.stats.villagers = 1; look(); addBuilding(s, 0, 'house', { x: 4, y: 4 }); look(); addBuilding(s, 0, 'barracks', { x: 4, y: 8 }); look();
    p.stats.soldiers = 3; look(); p.ageLeft = 20; look(); s.relic.owner = 0; look(); p.stats.defeated = 1; look(); p.cry.ready = 60; look();
    expect(seen).toEqual([...LESSONS, null]);
  });
  it('passes over what was already done, and never goes back', () => {
    const s = start(), g = createGuide(); s.players[0].stats.villagers = 1; addBuilding(s, 0, 'house', { x: 4, y: 4 }); expect(g.look(viewFor(s, 0))).toBe(true); expect(g.now).toBe('barracks');
    for (const b of [...s.buildings.values()]) if (b.kind === 'house') s.buildings.delete(b.id); expect(g.look(viewFor(s, 0))).toBe(false); expect(g.now).toBe('barracks');
  });
  it.each([['march', 'base', 15, true], ['march', 'target', 15, true], ['march', 'stand', 15, false], ['march', 'base', 13, false], ['attackMove', '', 15, true], ['move', '', 15, false]] as const)('knows an attack once it is well away from home: %s %s at %i tiles', (t, end, far, learnt) => {
    const s = start(), g = createGuide(), p = s.players[0], to = { x: 32, y: 32 };
    p.stats.villagers = 1; p.stats.soldiers = 3; p.age = 1; s.relic.owner = 0; addBuilding(s, 0, 'house', { x: 4, y: 4 }); addBuilding(s, 0, 'barracks', { x: 4, y: 8 });
    const u = addUnit(s, 0, 'spearman', { x: p.base.x + (p.base.x < s.size / 2 ? far : -far), y: p.base.y });
    g.look(viewFor(s, 0)); expect(g.now).toBe('attack');
    u.order = t === 'march' ? { t, march: 1, slot: { x: 0, y: 0 }, end: end as 'base' | 'target' | 'stand' } : { t, to };
    g.look(viewFor(s, 0)); expect(g.now).toBe(learnt ? 'cry' : 'attack');
  });
  it('ends with what the war cry is for', () => {
    expect(LESSONS.at(-1)).toBe('cry');
    expect(T.lessons.cry).toBe('O Grito dá 8 segundos de força e velocidade às tuas tropas. Escolhe bem o momento: demora um minuto a voltar.');
  });
  it('does not teach the war cry to who gave it before its turn came, however long ago', () => {
    const s = start(), g = createGuide(), p = s.players[0]; p.cry.ready = 60; g.look(viewFor(s, 0)); p.cry.ready = 0;
    p.stats.villagers = 1; p.stats.soldiers = 3; p.age = 1; s.relic.owner = 0; p.stats.defeated = 1; addBuilding(s, 0, 'house', { x: 4, y: 4 }); addBuilding(s, 0, 'barracks', { x: 4, y: 8 });
    g.look(viewFor(s, 0)); expect(g.now).toBeNull();
  });
  /** When the other side's first soldier comes near, in seconds; the length of the look when none does. */
  const near = (level: number, plan: number, until = 3600): number => {
    const s = start(), bot = newBot(PLANS[plan], 5, level), home = s.players[0].base;
    while (!s.result && s.tick < until) {
      step(s, s.tick % 10 ? [] : bot.think(viewFor(s, 1)).map(command => ({ player: 1, command })));
      if (s.tick % 10 === 0) for (const u of s.units.values()) if (u.owner === 1 && u.kind !== 'villager' && Math.hypot(u.pos.x - home.x, u.pos.y - home.y) < 14) return s.tick / 10;
    }
    return Infinity;
  };
  it.each([0, 1, 2])('is played against somebody who leaves the player in peace for six minutes, plan %i', plan => expect(near(0, plan)).toBe(Infinity));
  it('is still a match: that somebody comes in the end', () => expect(near(0, 0, 7000)).toBeLessThan(700));
  it.each(CIVS)('speaks of the soldiers of %s', civ => {
    expect(T.lessons.spearmen(civ)).toContain(T.troops[kindFor(civ, 'spearman')]);
    for (const [b, k] of [['barracks', 'spearman'], ['range', 'archer'], ['stable', 'knight']] as const) expect(T.buildingUse(b, civ)).toBe(T.troops[kindFor(civ, k)]);
  });
  it('is gentler than a match after it, where an early strike comes sooner', () => expect(near(3, 0)).toBeLessThan(360));
});
