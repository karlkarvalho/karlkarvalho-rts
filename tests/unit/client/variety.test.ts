import { describe, expect, it } from 'vitest';
import catalog from '../../../data/model_catalog.json';
import { houseAt, REEF_FROM, reefs, treeAt } from '../../../src/client/scene/variety';
import { trainable } from '../../../src/sim/civs';
import type { Civ } from '../../../src/sim/types';

const spots = Array.from({ length: 64 * 64 }, (_, i) => ({ x: i % 64, y: Math.floor(i / 64) }));
const shares = (pick: (at: { x: number; y: number }) => number, of: number): number[] => { const n = new Array(of).fill(0); for (const s of spots) n[pick(s)]++; return n.map(k => k / spots.length); };

describe('houses and trees that differ', () => {
  it('come in the shares the catalogue asks for', () => {
    shares(houseAt, catalog.houses.length).forEach((s, i) => expect(s).toBeCloseTo(catalog.houses[i].share, 1));
    shares(treeAt, catalog.trees.length).forEach((s, i) => expect(s).toBeCloseTo(catalog.trees[i].share, 1));
  });
  it('are always the same in the same place, whoever looks', () => {
    for (const s of spots.slice(0, 200)) { expect(houseAt({ ...s })).toBe(houseAt(s)); expect(treeAt({ ...s })).toBe(treeAt(s)); }
  });
  it('differ between neighbours: no row of twelve houses is all alike', () => {
    for (let y = 0; y < 60; y += 5) expect(new Set(Array.from({ length: 12 }, (_, i) => houseAt({ x: 4 + i * 4, y }))).size).toBeGreaterThan(1);
  });
});

describe('rocks in the sea', () => {
  it('stand clear of the beach on every side, the same every time', () => {
    const all = reefs(64), out = (r: { x: number; y: number }) => Math.max(-r.x, -r.y, r.x - 64, r.y - 64);
    expect(all.length).toBeGreaterThan(8); expect(reefs(64)).toEqual(all);
    for (const r of all) expect(out(r)).toBeGreaterThanOrEqual(REEF_FROM);
    for (const side of [all.some(r => r.x < 0), all.some(r => r.y < 0), all.some(r => r.x > 64), all.some(r => r.y > 64)]) expect(side).toBe(true);
  });
});

describe('what each civilization wears', () => {
  const civs = Object.entries(catalog.civs) as [Civ, Record<string, { head?: string; shield?: string }>][];
  it('is worn by troops it can train, from pieces that exist', () => {
    for (const [civ, looks] of civs) for (const [kind, look] of Object.entries(looks)) {
      expect(trainable(civ)).toContain(kind);
      for (const part of [look.head, look.shield]) if (part) expect(Object.keys(catalog.parts)).toContain(part);
    }
  });
  it('sets its villagers apart from everyone else\'s', () => { expect(new Set(civs.map(([, l]) => JSON.stringify(l.villager))).size).toBe(civs.length); });
});
