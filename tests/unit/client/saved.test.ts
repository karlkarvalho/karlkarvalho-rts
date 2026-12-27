import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createSaved, type Setup } from '../../../src/client/saved';
import { PLAIN } from '../../../src/net/look';
import { balance } from '../../../src/sim/balance';

const setup: Setup = { seed: 7, level: 3, aims: ['villagers', 'razed', 'hold'], foe: { name: 'Rui', look: PLAIN, civ: 'norse', seat: 1 }, civ: 'lusos' };
function phone() { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; }

describe('a match to go back to', () => {
  it('is not gone back to under other rules, which would make another match of the same orders', () => {
    const store = phone(), a = createSaved(store, () => 1); a.start(setup); a.order(4, { t: 'buildFarm' }); expect(createSaved(store, () => 1).find()).not.toBeNull();
    const kept = JSON.parse(store.getItem('tres-eras.partida')!); for (const rules of [undefined, 1, 4]) { store.setItem('tres-eras.partida', JSON.stringify({ ...kept, rules })); expect(createSaved(store, () => 1).find()).toBeNull(); }
  });
  it('goes by the version of the rules, not by how the page and the server talk', () => {
    const store = phone(), a = createSaved(store, () => 1); a.start(setup); expect(JSON.parse(store.getItem('tres-eras.partida')!).rules).toBe(balance.rules);
    expect(readFileSync('src/client/saved.ts', 'utf8')).not.toContain('PROTOCOL');
  });
  it('is found when it was kept before the two versions were told apart', () => {
    const store = phone(); store.setItem('tres-eras.partida', JSON.stringify({ rules: 5, setup, orders: [[4, { t: 'buildFarm' }]] })); store.setItem('tres-eras.partida-passo', '1 30');
    expect(createSaved(store, () => 1).find()).toEqual({ setup, orders: [[4, { t: 'buildFarm' }]], until: 30, late: false });
  });
  it('is found again with every order, up to where it was', () => {
    const store = phone(); let t = 1000;
    const a = createSaved(store, () => t); a.start(setup); a.order(4, { t: 'buildFarm' }); a.beat(30); t += 60_000;
    expect(createSaved(store, () => t).find()).toEqual({ setup, orders: [[4, { t: 'buildFarm' }]], until: 30, late: false });
  });
  it('never goes back to before the last order', () => {
    const store = phone(), a = createSaved(store, () => 1); a.start(setup); a.beat(10); a.order(14, { t: 'buildFarm' });
    expect(createSaved(store, () => 1).find()!.until).toBe(14);
  });
  it('is too late after twenty minutes, and gone once it is over', () => {
    const store = phone(); let t = 1; const a = createSaved(store, () => t); a.start(setup); t += 21 * 60_000;
    expect(createSaved(store, () => t).find()!.late).toBe(true);
    a.clear(); expect(createSaved(store, () => t).find()).toBeNull();
  });
  it('goes on being kept once gone back to', () => {
    const store = phone(), a = createSaved(store, () => 1); a.start(setup); a.order(4, { t: 'buildFarm' });
    const b = createSaved(store, () => 1), u = b.find()!; b.clear(); b.resume(u); b.order(9, { t: 'advanceAge' });
    expect(createSaved(store, () => 1).find()).toMatchObject({ until: 9, orders: [[4, { t: 'buildFarm' }], [9, { t: 'advanceAge' }]] });
  });
  it('survives a phone that keeps nothing, or keeps nonsense', () => {
    expect(createSaved({ getItem: () => '{"setup":3', setItem() {} }).find()).toBeNull();
    expect(createSaved({ getItem: () => JSON.stringify({ setup: { ...setup, level: undefined, gentle: false }, orders: [] }), setItem() {} }).find()).toBeNull(); // from before the rules changed
    expect(createSaved({ getItem: () => '{"setup":{}}', setItem() {} }).find()).toBeNull();
    const a = createSaved({ getItem() { throw new Error(); }, setItem() { throw new Error(); } }); a.start(setup); a.order(1, { t: 'buildFarm' }); a.beat(2); a.clear();
    expect(a.find()).toBeNull();
  });
});
