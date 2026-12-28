import { describe, expect, it } from 'vitest';
import feel from '../../../data/town_feel.json';
import { balance } from '../../../src/sim/balance';
import { addBuilding, newGame } from '../../../src/sim/map';
import { type Age, BUILDING_KINDS } from '../../../src/sim/types';
import { firstFarm, padShape, standardShape, trimShape } from '../../../src/client/scene/trim';

const AGES: readonly Age[] = [0, 1, 2];
const triangles = (g: { attributes: { position: { count: number } } }): number => g.attributes.position.count / 3;

describe('what each age adds to a building', () => {
  it('stays on the ground the building takes, and is light', () => {
    for (const kind of BUILDING_KINDS) for (const age of AGES) {
      const g = trimShape(kind, age); if (!g) continue;
      g.computeBoundingBox(); const { min, max } = g.boundingBox!, half = balance.buildings[kind].size / 2 + 1e-6;
      for (const v of [-min.x, -min.z, max.x, max.z]) expect(v, `${kind} ${age}`).toBeLessThanOrEqual(half);
      expect(min.y).toBeGreaterThanOrEqual(-1e-6);
      expect(triangles(g) + triangles(standardShape()) + triangles(padShape('stone')), `${kind} ${age}`).toBeLessThanOrEqual(500);
    }
  });
  it('leaves the fields as they are, for people walk on them', () => { for (const age of AGES) expect(trimShape('farm', age)).toBeNull(); });
  it('is richer in every age', () => {
    for (const kind of ['townCenter', 'house', 'barracks', 'warehouse'] as const) {
      const [a, b, c] = AGES.map(age => triangles(trimShape(kind, age)!));
      expect(b).toBeGreaterThan(a); expect(c).toBeGreaterThan(b);
    }
  });
  it('keeps the front door clear', () => {
    for (const kind of BUILDING_KINDS) for (const age of AGES) {
      const g = trimShape(kind, age); if (!g) continue;
      const p = g.attributes.position, half = balance.buildings[kind].size / 2;
      for (let i = 0; i < p.count; i++) if (p.getZ(i) > half * 0.8) expect(Math.abs(p.getX(i)), `${kind} ${age}`).toBeGreaterThan(half * 0.3);
    }
  });
});

describe('the well', () => {
  it('stands on the ground of the Town Centre', () => { const { at, scale } = feel.well, reach = 0.39 * scale, half = balance.buildings.townCenter.size / 2; for (const v of at) expect(Math.abs(v) * half * 2 + reach).toBeLessThanOrEqual(half); });
});

describe('the mill', () => {
  it('stands on the ground of its farm', () => { const { at, scale } = feel.mill, reach = 0.41 * scale, half = balance.buildings.farm.size / 2; for (const v of at) expect(Math.abs(v) * half * 2 + reach).toBeLessThanOrEqual(half + 0.05); });
  it('stands by the oldest finished farm of each player, and moves on when that one is gone', () => {
    const s = newGame({ seed: 1, players: [{ team: 0, bot: false }, { team: 1, bot: true }] });
    const building = addBuilding(s, 0, 'farm', { x: 5, y: 5 }, 0.5), old = addBuilding(s, 0, 'farm', { x: 9, y: 5 }), next = addBuilding(s, 0, 'farm', { x: 13, y: 5 }), theirs = addBuilding(s, 1, 'farm', { x: 40, y: 40 });
    const all = () => [...s.buildings.values()];
    expect(firstFarm(all(), 0)?.id).toBe(old.id); expect(firstFarm(all(), 1)?.id).toBe(theirs.id);
    s.buildings.delete(old.id); expect(firstFarm(all(), 0)?.id).toBe(next.id);
    s.buildings.delete(next.id); expect(firstFarm(all(), 0)).toBeNull(); expect(building.progress).toBe(0.5);
  });
});
