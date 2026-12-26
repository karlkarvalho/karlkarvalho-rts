import { describe, expect, it } from 'vitest';
import { localSession } from '../../../src/session/localSession';

describe('localSession', () => {
  it('can seat the player second, as the server does', () => {
    const s = localSession(1, undefined, false, ['norse', 'moors'], 1), v = s.view(); expect(s.me).toBe(1); expect(v.me).toMatchObject({ id: 1, civ: 'moors' }); expect(s.send({ t: 'train', kind: 'villager' })).toBeNull();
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
});
