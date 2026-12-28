import { describe, expect, it } from 'vitest';
import { createMatch, type ServerMatch } from '../../../server/match';
import { unpack } from '../../../src/net/wire';
import { addUnit } from '../../../src/sim/map';
import type { PlayerView } from '../../../src/sim/vision';

const SECOND = 10;
const make = (teams = [0, 1], people = teams.map(() => true)): ServerMatch => createMatch({ seed: 4, seats: teams.map((team, i) => ({ team, bot: !people[i] })) });
const run = (m: ServerMatch, steps: number): void => { for (let i = 0; i < steps; i++) m.step(); };
const begun = (teams?: number[], people?: boolean[]): ServerMatch => { const m = make(teams, people); m.state.players.forEach(p => m.loaded(p.id)); m.step(); return m; };
const see = (m: ServerMatch, p: number): PlayerView => { m.away(p); m.back(p); return unpack(null, JSON.parse(JSON.stringify(m.news(p)!.d))); };
const villagers = (m: ServerMatch, p: number): number[] => [...m.state.units.values()].filter(u => u.owner === p && u.kind === 'villager').map(u => u.id);

describe('a match on the server', () => {
  it('waits until everyone has it on the screen', () => {
    const m = make(); m.loaded(0); run(m, 5 * SECOND);
    expect(m.state.tick).toBe(0);
    m.loaded(1); run(m, 5);
    expect(m.state.tick).toBe(5);
  });
  it('starts after thirty seconds without whoever is still loading, and lets them in later', () => {
    const m = make(); m.loaded(0); run(m, 31 * SECOND);
    expect(m.state.tick).toBeGreaterThan(5); expect(m.botPlays(1)).toBe(true);
    m.loaded(1);
    expect(m.botPlays(1)).toBe(false);
  });
  it('carries orders out on the next step and says which it has seen', () => {
    const m = begun(), [v] = villagers(m, 0);
    m.order(0, 1, { t: 'move', units: [v], to: { x: 20, y: 20 } }); m.step();
    expect(m.state.units.get(v)!.order.t).toBe('move');
    expect(m.news(0)).toMatchObject({ a: 1 });
  });
  it('gives the reason for a refused order, and takes no order for another\'s units', () => {
    const m = begun(), [v] = villagers(m, 1);
    m.order(0, 1, { t: 'move', units: [v], to: { x: 20, y: 20 } }); m.order(0, 2, { t: 'train', kind: 'knight' }); m.order(0, 3, { nonsense: true }); m.step();
    expect(m.news(0)!.x).toEqual([[1, 'notYours'], [2, 'age'], [3, 'invalid']]);
    expect(m.state.units.get(v)!.order.t).not.toBe('move');
  });
  it('sends the living on when one of the chosen has fallen meanwhile', () => {
    const m = begun(), [a, b] = villagers(m, 0); m.state.units.delete(b);
    m.order(0, 1, { t: 'move', units: [a, b], to: { x: 20, y: 20 } }); m.step();
    expect(m.state.units.get(a)!.order.t).toBe('move');
  });
  it('a war cry from the page is carried out, and one too soon comes back refused as notReady', () => {
    const m = begun(), [v] = villagers(m, 0); addUnit(m.state, 0, 'spearman', m.state.units.get(v)!.pos);
    m.order(0, 1, { t: 'warCry' }); m.step();
    expect(m.state.players[0].cry.left).toBeGreaterThan(0);
    expect(m.news(0)!.x).toBeUndefined();
    m.order(0, 2, { t: 'warCry' }); m.step();
    expect(m.news(0)!.x).toEqual([[2, 'notReady']]);
  });
  it('spends the money once when two orders come together', () => {
    const m = begun(); m.state.players[0].res = { food: 50, wood: 0, gold: 0 };
    m.order(0, 1, { t: 'train', kind: 'villager' }); m.order(0, 2, { t: 'train', kind: 'villager' }); m.step();
    expect(m.news(0)!.x).toEqual([[2, 'resources']]);
  });
  it('is not choked by a flood of orders', () => {
    const m = begun(); for (let n = 1; n <= 5000; n++) m.order(0, n, { t: 'priority', value: 'food' });
    m.step(); expect(m.news(0)!.a).toBeLessThan(20);
    run(m, 20); m.order(0, 5001, { t: 'priority', value: 'gold' }); m.step();
    expect(m.state.players[0].priority).toBe('gold'); expect(m.news(0)!.a).toBe(5001);
  });
  it('gives the place to a bot after ten seconds away, and back on return', () => {
    const m = begun(); m.away(1); run(m, 9 * SECOND); expect(m.botPlays(1)).toBe(false);
    run(m, 2 * SECOND); expect(m.botPlays(1)).toBe(true);
    m.back(1); expect(m.botPlays(1)).toBe(false);
    expect(see(m, 1).me.id).toBe(1);
  });
  it('stands still while nobody is there, and is given up after three minutes', () => {
    const m = begun([0, 1], [true, false]); m.away(0); m.step(); const at = m.state.tick; run(m, 60 * SECOND);
    expect(m.state.tick).toBe(at); expect(m.over).toBe(false);
    m.back(0); m.step(); expect(m.state.tick).toBe(at + 1);
    m.away(0); run(m, 181 * SECOND); expect(m.over).toBe(true);
  });
  it('ends when one of two gives up, and is over at once when all have left', () => {
    const m = begun(); m.quit(0); m.step();
    expect(m.state.result).toMatchObject({ winners: [1], reason: 'resign' }); expect(m.news(1)!.d.end).toBeTruthy();
    const n = begun([0, 1, 2]); n.quit(0); n.quit(1); n.quit(2); n.step(); expect(n.over).toBe(true);
    const bots = begun([0, 1, 2], [true, false, false]); bots.quit(0); bots.step(); expect(bots.over).toBe(true);
  });
  it('leaves a bot in the place of whoever gives up on a partner, for good', () => {
    const m = begun([0, 0, 1, 1]); m.quit(0); run(m, 5);
    expect(m.state.result).toBeNull(); expect(m.botPlays(0)).toBe(true); expect(m.state.players[0].alive).toBe(true);
    m.back(0); expect(m.botPlays(0)).toBe(true); expect(m.news(0)).toBeNull();
  });
  it('shows the whole map to whoever is out, and to everyone at the end', () => {
    const m = begun([0, 1, 2]); m.order(0, 1, { t: 'resign' }); run(m, 6);
    const v = see(m, 0); expect(v.me.alive).toBe(false); expect(v.result).toBeNull(); expect(v.visible.every(x => x === 1)).toBe(true);
    expect(see(m, 1).visible.every(x => x === 1)).toBe(false);
    m.order(1, 1, { t: 'resign' }); m.step(); expect(see(m, 1).visible.every(x => x === 1)).toBe(true);
  });
});

describe('a match that counts', () => {
  /** A person against the computer, both there from the start. */
  const solo = (rated: boolean, levels: (number | undefined)[] = []): ServerMatch => {
    const m = createMatch({ seed: 4, rated, seats: [{ team: 0, bot: false, level: levels[0] }, { team: 1, bot: true, level: levels[1] }] });
    m.loaded(0); m.step(); return m;
  };
  const two = (): ServerMatch => { const m = createMatch({ seed: 4, rated: true, seats: [{ team: 0, bot: false }, { team: 1, bot: false }] }); m.loaded(0); m.loaded(1); m.step(); return m; };
  /** What stands on the map after a while (the state also carries functions, never equal between two matches). */
  const after = (m: ServerMatch, seconds: number) => { run(m, seconds * SECOND); const { units, buildings, players } = m.state; return { units, buildings, players }; };

  it('goes on while its player is away', () => {
    const m = solo(true), at = m.state.tick; m.away(0); run(m, 30 * SECOND);
    expect(m.state.tick).toBe(at + 30 * SECOND); expect(m.over).toBe(false);
  });
  it('stands still as before when it does not count', () => {
    const m = solo(false), at = m.state.tick; m.away(0); run(m, 30 * SECOND);
    expect(m.state.tick).toBe(at);
  });
  it('gives the place to a stand-in after ten seconds, and counts the time away until the return', () => {
    const m = solo(true); expect(m.awayFor(0)).toBe(0);
    m.away(0); run(m, 9 * SECOND); expect(m.botPlays(0)).toBe(false); expect(m.awayFor(0)).toBe(9);
    run(m, 2 * SECOND); expect(m.botPlays(0)).toBe(true); expect(m.awayFor(0)).toBe(11);
    m.back(0); expect(m.botPlays(0)).toBe(false); expect(m.awayFor(0)).toBe(0); expect(m.awayFor(1)).toBe(0);
  });
  it('tells three minutes away as exactly that', () => {
    const m = solo(true); m.away(0); run(m, 180 * SECOND);
    expect(m.awayFor(0)).toBe(180);
  });
  it('counts the time away from before the match starts', () => {
    const m = createMatch({ seed: 4, rated: true, seats: [{ team: 0, bot: false }, { team: 1, bot: false }] });
    m.loaded(0); m.away(0); run(m, 20 * SECOND);
    expect(m.state.tick).toBe(0); expect(m.awayFor(0)).toBe(20);
  });
  it('is still over at once when its only person leaves for good', () => {
    const m = solo(true); m.quit(0); expect(m.awayFor(0)).toBe(0); m.step();
    expect(m.over).toBe(true);
  });
  it('plays the computer at the strength of its place', () => {
    const played = (level?: number) => after(solo(true, [undefined, level]), 60);
    expect(played(0)).not.toEqual(played(5));
  });
  it('stands in at the usual strength, whatever the place says', () => {
    const stoodIn = (level?: number) => { const m = solo(true, [level]); m.away(0); return after(m, 60); };
    expect(stoodIn(0)).toEqual(stoodIn());
  });
  it('remembers who was away when the result came', () => {
    const m = two(); m.away(0); m.step(); expect(m.awayAtEnd(0)).toBe(false);
    m.order(1, 1, { t: 'resign' }); m.step();
    expect(m.state.result).toBeTruthy(); expect(m.awayAtEnd(0)).toBe(true); expect(m.awayAtEnd(1)).toBe(false);
    m.back(0); m.away(1); m.step();
    expect(m.awayAtEnd(0)).toBe(true); expect(m.awayAtEnd(1)).toBe(false);
  });
  it('takes whoever never had the match on the screen for away, until they take their place', () => {
    for (const late of [false, true]) {
      const m = createMatch({ seed: 4, rated: true, seats: [{ team: 0, bot: false }, { team: 1, bot: false }] }); m.loaded(1); run(m, 31 * SECOND); expect(m.botPlays(0)).toBe(true);
      if (late) m.loaded(0);
      m.order(1, 1, { t: 'resign' }); m.step(); expect(m.state.result).toBeTruthy(); expect(m.awayAtEnd(0)).toBe(!late); expect(m.awayAtEnd(1)).toBe(false);
    }
  });
  it('never calls the computer away', () => {
    const m = solo(true); m.order(0, 1, { t: 'resign' }); m.step();
    expect(m.state.result).toBeTruthy(); expect(m.awayAtEnd(1)).toBe(false); expect(m.awayAtEnd(0)).toBe(false);
  });
});
