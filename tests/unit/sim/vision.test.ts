import { describe, expect, it } from 'vitest';
import { addBuilding, addUnit } from '../../../src/sim/map';
import { startGame } from '../../../src/sim/step';
import type { GameState } from '../../../src/sim/types';
import { updateVision, viewFor } from '../../../src/sim/vision';
import { arena } from './helpers';

const dark = (s: GameState): GameState => { for (const p of s.players) { p.explored.fill(0); p.visible.fill(0); } return s; };

describe('viewFor', () => {
  it('leaves out enemy units and events the player cannot see', () => {
    const s = dark(arena()); addUnit(s, 0, 'spearman', { x: 10, y: 10 });
    const near = addUnit(s, 1, 'spearman', { x: 14, y: 10 }), far = addUnit(s, 1, 'spearman', { x: 40, y: 40 });
    updateVision(s);
    s.events = [{ t: 'hit', at: { x: 40, y: 40 }, player: 1 }, { t: 'hit', at: { x: 14, y: 10 }, player: 1 }, { t: 'underAttack', at: { x: 50, y: 50 }, player: 0 }];
    const v = viewFor(s, 0), ids = v.units.map(u => u.id);
    expect(ids).toContain(near.id);
    expect(ids).not.toContain(far.id);
    expect(v.events).toHaveLength(2);
  });

  it('remembers an enemy building as it was last seen, until someone sees it gone', () => {
    const s = dark(arena()), scout = addUnit(s, 0, 'knight', { x: 20, y: 20 }), b = addBuilding(s, 1, 'house', { x: 24, y: 20 });
    updateVision(s);
    expect(viewFor(s, 0).buildings).toMatchObject([{ id: b.id, stale: false }]);
    scout.pos = { x: 50, y: 50 }; b.hp = 100;
    updateVision(s);
    expect(viewFor(s, 0).buildings).toMatchObject([{ id: b.id, stale: true, hp: 400 }]);
    s.buildings.delete(b.id);
    updateVision(s);
    expect(viewFor(s, 0).buildings).toHaveLength(1);
    scout.pos = { x: 20, y: 20 };
    updateVision(s);
    expect(viewFor(s, 0).buildings).toHaveLength(0);
  });

  it('shares sight between partners', () => {
    const s = dark(arena({ teams: [0, 0, 1, 1] })); addUnit(s, 1, 'spearman', { x: 40, y: 40 });
    const foe = addUnit(s, 2, 'spearman', { x: 43, y: 40 });
    updateVision(s);
    expect(viewFor(s, 0).units.map(u => u.id)).toContain(foe.id);
    const alone = addUnit(s, 0, 'spearman', { x: 10, y: 10 });
    updateVision(s);
    expect(viewFor(s, 1).units.map(u => u.id)).toContain(alone.id);
    expect(viewFor(s, 3).units.map(u => u.id)).toContain(foe.id);
    expect(viewFor(s, 3).units.map(u => u.id)).not.toContain(alone.id);
  });

  it('always shows trees, mines and where the other bases are', () => {
    const s = startGame({ seed: 3, players: [{ team: 0, bot: false }, { team: 1, bot: true }] }), v = viewFor(s, 0);
    expect(v.nodes).toHaveLength(s.nodes.size);
    const foe = [...s.buildings.values()].find(b => b.owner === 1)!;
    expect(v.others).toMatchObject([{ id: 1, base: { x: foe.at.x + 2, y: foe.at.y + 2 } }]);
    expect(v.buildings).toHaveLength(1);
    expect(v).toMatchObject({ pop: 5, popCap: 10 });
  });

  it('is a copy: a later step does not change an earlier view', () => {
    const s = dark(arena()), u = addUnit(s, 0, 'spearman', { x: 10, y: 10 });
    updateVision(s);
    const v = viewFor(s, 0);
    u.pos.x = 11; s.players[0].res.food = 1;
    expect(v.units[0].pos.x).toBe(10);
    expect(v.me.res.food).toBe(200);
  });

  it('sees next to nothing from a building that is not finished', () => {
    const s = dark(arena()), site = addBuilding(s, 0, 'house', { x: 20, y: 20 }, 0.1), foe = addUnit(s, 1, 'spearman', { x: 25, y: 21 });
    updateVision(s);
    const seen = (): boolean => viewFor(s, 0).units.some(u => u.id === foe.id);
    expect(seen()).toBe(false);
    expect(s.players[0].visible[21 * s.size + 21]).toBe(1);
    site.progress = 1; updateVision(s);
    expect(seen()).toBe(true);
  });

  it('shows an enemy\'s cry only while one of their soldiers is in sight', () => {
    const s = dark(arena({ teams: [0, 1, 1] }));
    addUnit(s, 0, 'spearman', { x: 10, y: 10 }); addUnit(s, 1, 'villager', { x: 13, y: 10 }); addUnit(s, 2, 'spearman', { x: 14, y: 10 });
    const soldier = addUnit(s, 1, 'spearman', { x: 40, y: 40 });
    const shown = (): boolean => { updateVision(s); return viewFor(s, 0).others.find(o => o.id === 1)!.crying; };
    s.players[1].cry = { left: 5, ready: 55 };
    expect(shown()).toBe(false); // a villager and a partner's soldier in sight tell nothing
    soldier.pos = { x: 12, y: 10 };
    expect(shown()).toBe(true);
    s.players[1].cry.left = 0;
    expect(shown()).toBe(false);
  });

  it('shows a partner\'s cry wherever they are', () => {
    const s = dark(arena({ teams: [0, 0, 1] }));
    s.players[1].cry = { left: 5, ready: 55 };
    updateVision(s);
    expect(viewFor(s, 0).others.find(o => o.id === 1)!.crying).toBe(true);
    expect(viewFor(s, 0).others.find(o => o.id === 2)!.crying).toBe(false);
  });

  it('never shows another player\'s countdowns', () => {
    const s = arena({ teams: [0, 0, 1] });
    for (const p of s.players) p.cry = { left: 5, ready: 55 };
    for (const o of viewFor(s, 0).others) expect(o).not.toHaveProperty('cry');
  });

  it('gives a copy of one\'s own countdowns', () => {
    const s = arena();
    s.players[0].cry = { left: 5, ready: 55 };
    const { cry } = viewFor(s, 0).me;
    expect(cry).toEqual({ left: 5, ready: 55 });
    expect(cry).not.toBe(s.players[0].cry);
  });

  it('the cry event reaches those who see its place and nobody else', () => {
    const s = dark(arena({ teams: [0, 1, 1] })); addUnit(s, 0, 'spearman', { x: 10, y: 10 });
    updateVision(s);
    const near = { t: 'cry' as const, player: 1, at: { x: 12, y: 10 } };
    s.events = [near, { t: 'cry', player: 2, at: { x: 40, y: 40 } }];
    expect(viewFor(s, 0).events).toEqual([near]);
    expect(viewFor(s, 1).events).toHaveLength(2); // one's own and a partner's, seen or not
  });
});
