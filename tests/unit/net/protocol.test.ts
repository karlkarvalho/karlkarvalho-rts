import { describe, expect, it } from 'vitest';
import ranking from '../../../data/ranking.json' with { type: 'json' };
import { cleanName } from '../../../src/net/names';
import { cleanCommand, LEAGUES, PROTOCOL } from '../../../src/net/protocol';

describe('what comes from outside', () => {
  it('keeps every kind of order as it was given', () => {
    for (const c of [{ t: 'move', units: [1, 2], to: { x: 3.5, y: 4 } }, { t: 'attack', units: [1], target: 9 }, { t: 'gather', units: [4], node: 7 }, { t: 'build', kind: 'house', at: { x: 3, y: 4 } },
      { t: 'cancelBuild', building: 3 }, { t: 'repair', building: 3 }, { t: 'repair', building: 3, units: [4, 5] }, { t: 'train', kind: 'knight' }, { t: 'priority', value: 'gold' }, { t: 'priority', value: { food: 3, wood: 0, gold: 2 } }, { t: 'research', up: 'attack' }, { t: 'trade', give: 'wood' }, { t: 'attackNearest' }, { t: 'retreat' }, { t: 'buildFarm' }, { t: 'advanceAge' }, { t: 'warCry' }, { t: 'resign' }]) expect(cleanCommand(c)).toEqual(c);
  });
  it('is at version 10', () => { expect(PROTOCOL).toBe(10); });
  it('lets an order to retreat through and nothing else with it', () => { expect(cleanCommand({ t: 'retreat', units: [1] })).toEqual({ t: 'retreat' }); });
  it('lets a war cry through and nothing else with it', () => { expect(cleanCommand({ t: 'warCry', units: [1] })).toEqual({ t: 'warCry' }); });
  it('names the leagues as the numbers do, from the lowest up', () => { expect(LEAGUES).toEqual(ranking.leagues.map((l) => l.id)); });
  it('refuses what is not an order', () => {
    for (const c of [null, 3, 'move', [], {}, { t: 'win' }, { t: 'move', units: [], to: { x: 1, y: 1 } }, { t: 'move', units: ['1'], to: { x: 1, y: 1 } }, { t: 'move', units: [1], to: null }, { t: 'move', units: [1], to: { x: NaN, y: 1 } }, { t: 'move', units: Array.from({ length: 5000 }, (_, i) => i), to: { x: 1, y: 1 } },
      { t: 'build', kind: '__proto__', at: { x: 1, y: 1 } }, { t: 'build', kind: 'house', at: { x: 1.5, y: 1 } }, { t: 'train', kind: 'constructor' }, { t: 'research', up: 'toString' }, { t: 'priority', value: 'all' }, { t: 'trade', give: 'gold' }, { t: 'trade' }, { t: 'attack', units: [1], target: -1 }]) expect(cleanCommand(c)).toBeNull();
  });
  it('drops what an order does not have, and units named twice', () => {
    expect(cleanCommand({ t: 'move', units: [1], to: { x: 1, y: 2 }, prize: 9 })).toEqual({ t: 'move', units: [1], to: { x: 1, y: 2 }, prize: 9 }); expect(cleanCommand({ t: 'move', units: [1], to: { x: 1, y: 2 }, prize: 'x' })).not.toHaveProperty('prize');
    expect(cleanCommand({ t: 'priority', value: { food: 1, wood: 2, gold: 3, stone: 4 } })).toEqual({ t: 'priority', value: { food: 1, wood: 2, gold: 3 } }); expect(cleanCommand({ t: 'priority', value: { food: 1, wood: 2 } })).toBeNull(); expect(cleanCommand({ t: 'priority', value: null })).toBeNull();
    expect(cleanCommand({ t: 'move', units: [1, 1], to: { x: 1, y: 2, z: 3 }, extra: 1 })).toEqual({ t: 'move', units: [1], to: { x: 1, y: 2 } });
  });
  it('shows a name of at most sixteen letters, without what cannot be seen', () => {
    expect(cleanName('  Zé   do\u202e Pipo ')).toBe('Zé do Pipo');
    expect(cleanName('João Conceição Silva Santos')).toBe('João Conceição S');
    for (const n of ['', '   ', '---', 7, null, '<>']) expect(cleanName(n)).toBe('');
  });
  it('refuses insults, disguised ones too, and leaves ordinary names alone', () => {
    for (const n of ['Merda', 'c4r4lh0', 'F.u.c.k', 'cabrão99', 'puta']) expect(cleanName(n)).toBe('');
    for (const n of ['Conan', 'Deputado', 'Francisco', 'Marcus', 'Picasso', 'Cuca', 'Rita7']) expect(cleanName(n)).toBe(n);
  });
});
