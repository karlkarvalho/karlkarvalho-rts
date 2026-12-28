import { describe, expect, it } from 'vitest';
import { createOpponents, FOUND_FOR, LONGEST_SEARCH } from '../../../src/client/opponents';
import data from '../../../data/opponents.json';
import { cleanName } from '../../../src/net/names';
import { makeRng } from '../../../src/sim/rng';

const shelf = () => { const kept = new Map<string, string>(); return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } }; };

describe('opponents', () => {
  it('gives a different name for every one of 150 matches, whatever the capitals', () => {
    const o = createOpponents(shelf(), makeRng(1)), names = Array.from({ length: 150 }, () => o.name().toLowerCase());
    expect(new Set(names).size).toBe(150);
  });
  it('does not repeat a name after the game is opened again', () => {
    const store = shelf(), first = createOpponents(store, makeRng(7)), before = Array.from({ length: 20 }, () => first.name());
    const again = createOpponents(store, makeRng(7)); // the same luck, so only the memory keeps them apart
    for (let i = 0; i < 20; i++) expect(before).not.toContain(again.name());
  });
  it('writes names that fit the screen and say nothing of a bot', () => {
    const o = createOpponents(shelf(), makeRng(3));
    for (let i = 0; i < 400; i++) { const n = o.name(); expect(n).toMatch(/^[\p{L}_][\p{L}0-9_. ]{1,13}$/u); expect(cleanName(n)).toBe(n); expect(n).not.toMatch(/bot|cpu|jogador/i); }
  });
  it('writes them in the many ways people do, none of them the usual one', () => {
    const o = createOpponents(shelf(), makeRng(9)), names = Array.from({ length: 1000 }, () => o.name()), share = (r: RegExp): number => names.filter(n => r.test(n)).length / names.length;
    for (const way of [/^\p{Lu}\p{Ll}+$/u, /^\p{Ll}+$/u, /\d$/, /[_.]/, / /, /\p{Ll}\p{Lu}/u, /\p{L}\d\p{L}/u]) { expect(share(way)).toBeGreaterThan(0.02); expect(share(way)).toBeLessThan(0.5); }
    const plain = new Set(data.first.map(n => n.toLowerCase())); expect(names.filter(n => plain.has(n.toLowerCase())).length / names.length).toBeLessThan(0.1); // usernames, not first names
    expect(new Set(names.map(n => n.toLowerCase())).size).toBeGreaterThan(900);
  });
  it('works when nothing can be kept', () => {
    const broken = { getItem: (): string => { throw new Error('no'); }, setItem: (): void => { throw new Error('no'); } }, o = createOpponents(broken, makeRng(2));
    expect(o.name()).not.toBe(o.name());
  });
  it('searches for a while that varies and never ends before ten seconds nor after eighteen', () => {
    const o = createOpponents(shelf(), makeRng(5)), times = Array.from({ length: 200 }, () => o.wait());
    expect(Math.min(...times)).toBeGreaterThanOrEqual(10); for (let s = 10; s < 18; s++) expect(times.some(t => t >= s && t < s + 1)).toBe(true);
    expect(Math.max(...times)).toBeLessThanOrEqual(LONGEST_SEARCH);
    expect(LONGEST_SEARCH).toBe(18); expect(FOUND_FOR).toBeLessThanOrEqual(3);
    expect(Math.max(...times) - Math.min(...times)).toBeGreaterThan(3);
  });
});
