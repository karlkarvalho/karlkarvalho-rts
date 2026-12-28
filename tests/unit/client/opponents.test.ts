import { describe, expect, it } from 'vitest';
import { createOpponents, FOUND_FOR, LONGEST_SEARCH } from '../../../src/client/opponents';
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
    for (let i = 0; i < 400; i++) { const n = o.name(); expect(n).toMatch(/^[A-Za-z][A-Za-z0-9_.]{2,13}$/); expect(n).not.toMatch(/bot|cpu|jogador/i); }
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
