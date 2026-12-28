import { describe, expect, it } from 'vitest';
import { drift, newCast, pick } from '../../../server/cast';
import R from '../../../data/ranking.json' with { type: 'json' };
import { cleanLook } from '../../../src/net/look';
import { cleanName } from '../../../src/net/names';
import { CIVS } from '../../../src/sim/civs';
import { makeRng } from '../../../src/sim/rng';

describe('the standing cast', () => {
  it('600 membros, sempre os mesmos, com nomes diferentes e limpos', () => {
    const a = newCast(100), b = newCast(100); expect(a).toEqual(b); expect(a.members).toHaveLength(600);
    expect(new Set(a.members.map((m) => m.name.toLowerCase())).size).toBe(600);
    for (const m of a.members) { expect(cleanName(m.name)).toBe(m.name); expect(m.name.length).toBeLessThanOrEqual(14); }
  });
  it('cada um com o seu id, uma civilização e um aspeto que existem', () => {
    const { members } = newCast(100);
    expect(members.map((m) => m.id)).toEqual(members.map((_, i) => `c${i}`));
    for (const m of members) { expect(CIVS).toContain(m.civ); expect(cleanLook(m.look)).toEqual(m.look); }
  });
  it('há membros de todas as forças, e os pontos seguem a força', () => {
    const { members } = newCast(100);
    for (let l = 0; l <= 5; l++) { const of = members.filter((m) => m.level === l); expect(of.length).toBeGreaterThan(15); for (const m of of) expect(Math.abs(m.points - R.cast.home[l])).toBeLessThanOrEqual(R.cast.spread); }
  });
  it('oscila uma vez por dia e fica perto da força', () => {
    const c = newCast(100), before = c.members.map((m) => m.points);
    expect(drift(c, 100)).toBe(false); expect(drift(c, 101)).toBe(true); expect(c.day).toBe(101); expect(c.members.map((m) => m.points)).not.toEqual(before); expect(drift(c, 101)).toBe(false);
    for (let d = 102; d < 500; d++) drift(c, d);
    for (const m of c.members) expect(Math.abs(m.points - R.cast.home[m.level])).toBeLessThan(150);
  });
  it('muitos dias de uma vez dão o mesmo que um a um', () => { const a = newCast(100), b = newCast(100); drift(a, 130); for (let d = 101; d <= 130; d++) drift(b, d); expect(a).toEqual(b); });
  it('escolhe entre os 40 de pontos mais próximos que não encontrou', () => {
    const c = newCast(100), by = [...c.members].sort((x, y) => Math.abs(x.points - 1100) - Math.abs(y.points - 1100)), met = by.slice(0, 3).map((m) => ({ id: m.id }));
    const got = Array.from({ length: 50 }, (_, i) => pick(c, { points: 1100, counted: 9, met }, makeRng(i)));
    for (const m of got) expect(by.slice(3, 43)).toContain(m);
    expect(new Set(got).size).toBeGreaterThan(15);
  });
  it('já encontrou todos: volta aos mais próximos', () => {
    const c = newCast(100), met = c.members.map((m) => ({ id: m.id }));
    const by = [...c.members].sort((x, y) => Math.abs(x.points - 1100) - Math.abs(y.points - 1100));
    expect(by.slice(0, 40)).toContain(pick(c, { points: 1100, counted: 9, met }, makeRng(1)));
    expect(pick(c, { points: 1100, counted: 0, met }, makeRng(1)).level).toBe(0);
  });
  it('a primeira partida de sempre é contra a força 0', () => { for (let i = 0; i < 20; i++) expect(pick(newCast(100), { points: 1000, counted: 0, met: [] }, makeRng(i)).level).toBe(0); });
});
