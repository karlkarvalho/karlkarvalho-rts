import { describe, expect, it } from 'vitest';
import { localSession } from '../../../src/session/localSession';
import type { Session } from '../../../src/session/session';
import type { Command, GameState, ResourceNode } from '../../../src/sim/types';

describe('localSession', () => {
  it('can seat the player second, as the server does', () => {
    const s = localSession(1, undefined, undefined, ['norse', 'moors'], 1), v = s.view(); expect(s.me).toBe(1); expect(v.me).toMatchObject({ id: 1, civ: 'moors' }); expect(s.send({ t: 'train', kind: 'villager' })).toBeNull();
    for (let i = 0; i < 300; i++) s.update(0.1); expect(s.view().units.filter(u => u.owner === 1).length).toBe(6);
  });
  it('moves at 10 steps a second, never more than a quarter second at a time', () => {
    const s = localSession(1);
    s.update(0.1); expect(s.view().tick).toBe(1);
    s.update(5); expect(s.view().tick).toBe(3);
    expect(s.alpha()).toBeGreaterThanOrEqual(0); expect(s.alpha()).toBeLessThan(1);
    expect(s.prevView().tick).toBe(2);
  });
  it('stands still while paused and goes on from the same moment', () => {
    const s = localSession(1);
    s.update(0.1); s.pause(true);
    for (let i = 0; i < 600; i++) s.update(0.1);
    expect(s.view().tick).toBe(1);
    s.pause(false); s.update(0.1);
    expect(s.view().tick).toBe(2);
  });
  it('checks without sending, and carries out at the next step', () => {
    const s = localSession(1);
    expect(s.check({ t: 'train', kind: 'villager' })).toBeNull();
    expect(s.view().me.res.food).toBe(200);
    expect(s.send({ t: 'train', kind: 'villager' })).toBeNull();
    s.update(0.1);
    expect(s.view().me.res.food).toBe(150);
    expect(s.send({ t: 'train', kind: 'knight' })).toBe('age');
  });
  it('refuses the second of two quick orders the money does not cover', () => {
    const s = localSession(1);
    for (let i = 0; i < 4; i++) expect(s.send({ t: 'train', kind: 'villager' })).toBeNull();
    expect(s.send({ t: 'train', kind: 'villager' })).not.toBeNull();
    expect(s.view().me.res.food).toBe(0);
  });
  it('gives the other side to a bot, who grows while the person does nothing', () => {
    const s = localSession(1);
    for (let i = 0; i < 2400; i++) s.update(0.1);
    expect(s.view().others[0].score).toBeGreaterThan(2 * s.view().me.score.economy);
  });
  it('hands over each event once', () => {
    const s = localSession(1);
    s.send({ t: 'resign' }); s.update(0.2);
    expect(s.takeEvents().some(e => e.t === 'collapse')).toBe(true);
    expect(s.takeEvents()).toEqual([]);
    expect(s.view().result!.winners).toEqual([1]);
  });

  it('leaves a tree in the dark as it was last seen', () => {
    let darkest!: ResourceNode, world!: GameState;
    const changed = localSession(1, g => { darkest = [...g.nodes.values()].find(n => !g.players[0].visible[n.at.y * g.size + n.at.x])!; world = g; });
    changed.view(); const was = darkest.left; darkest.left = 3; changed.update(0.1);
    expect(changed.view().nodes.find(n => n.id === darkest.id)!.left).toBe(was);
    world.nodes.delete(darkest.id); changed.update(0.1);
    expect(changed.view().nodes.some(n => n.id === darkest.id)).toBe(true);
  });
  it('goes on exactly where it was, from the orders given so far', () => {
    const told: [number, Command][] = [], a = localSession(5, undefined, undefined, ['lusos', 'norse'], 1, { told: (t, c) => told.push([t, c]) });
    const run = (s: Session, n: number): void => { for (let i = 0; i < n; i++) s.update(0.1); };
    a.send({ t: 'train', kind: 'villager' }); run(a, 400); a.send({ t: 'buildFarm' }); a.send({ t: 'priority', value: 'wood' }); run(a, 700);
    const b = localSession(5, undefined, undefined, ['lusos', 'norse'], 1, { past: { orders: told, until: a.view().tick } });
    expect(b.view()).toEqual(a.view());
    expect(b.takeEvents()).toEqual([]);
    run(a, 50); run(b, 50);
    expect(b.view()).toEqual(a.view());
  });
});
