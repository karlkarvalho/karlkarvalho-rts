// The league as the player reads it: the emblems, and what a match did to their points.
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { createStanding, emblem, leagueGain, leagueLine, unplaced } from '../../../src/client/league';
import { T } from '../../../src/client/strings';
import { LEAGUES, type Standing } from '../../../src/net/protocol';
import { standing } from '../../../server/rating';

// No page here: an element is only its attributes and what is drawn in it.
beforeAll(() => { vi.stubGlobal('document', { createElement: () => { const at = new Map<string, string>(); return { className: '', innerHTML: '', setAttribute: (k: string, v: string) => at.set(k, v), getAttribute: (k: string) => at.get(k) ?? null }; } }); });
afterAll(() => { vi.unstubAllGlobals(); });

const at = (points: number): Standing => standing({ points, counted: 9 });
const toPlace = (left: number, points = 1000): Standing => ({ points, league: null, left, next: null });

test('the line says the league and the points, or how many matches are still to be placed', () => {
  expect(leagueLine(at(1132))).toBe(`Prata · ${T.leaguePoints(1132)}`);
  expect(leagueLine(toPlace(3))).toBe('Por classificar: faltam 3 partidas');
  expect(leagueLine(toPlace(1))).toBe('Por classificar: falta 1 partida');
});

test('points won inside a league show what is left to the next', () => {
  const g = leagueGain({ before: at(1114), after: at(1132) });
  expect(g).toMatchObject({ words: leagueLine(at(1132)), delta: '+18', note: 'faltam 68 para Ouro', moved: null });
  expect(g.share).toBeCloseTo(0.55, 1);
});

test('a league gained or lost is said, and points lost carry a true minus sign', () => {
  expect(leagueGain({ before: at(1195), after: at(1213) })).toMatchObject({ words: 'Subiste a Ouro!', delta: '+18', moved: 'up' });
  expect(leagueGain({ before: at(1213), after: at(1195) })).toMatchObject({ words: 'Desceste a Prata', delta: '−18', moved: 'down' });
});

test('the last league has nothing left to climb', () => { expect(leagueGain({ before: at(1500), after: at(1512) })).toMatchObject({ note: '', share: 1 }); });

test('whoever is still to be placed sees how far along they are, and no points', () => {
  expect(leagueGain({ before: toPlace(4), after: toPlace(3, 1020) })).toEqual({ words: 'Por classificar: faltam 3 partidas', delta: '', note: '', moved: null, share: 0.4 });
});

test('the fifth match gives the league without calling it a promotion', () => {
  expect(leagueGain({ before: toPlace(1, 1100), after: standing({ points: 1120, counted: 5 }) })).toMatchObject({ delta: '+20', moved: null, note: 'faltam 80 para Ouro' });
});

test('a match that moved nothing says why', () => {
  for (const why of ['short', 'same', 'away'] as const) expect(leagueGain({ before: at(1132), after: at(1132), why })).toMatchObject({ words: leagueLine(at(1132)), delta: '', note: T.leagueWhy[why] });
});

test('nothing is made of the numbers when nothing could be kept', () => {
  expect(leagueGain({ before: at(1000), after: at(1000), why: 'off' })).toEqual({ words: '', delta: '', note: T.leagueWhy.off, moved: null, share: 0 });
});

test('every league, and none, has its own drawing, hidden from screen readers', () => {
  const all = [...LEAGUES, null].map(emblem);
  for (const e of all) expect(e.getAttribute('aria-hidden')).toBe('true');
  const shapes = all.map(e => e.innerHTML.match(/<path class="rim" d="([^"]+)"/)![1]);
  expect(new Set(shapes).size).toBe(LEAGUES.length + 1); // told apart by outline, not by colour alone
});

const shelf = (kept: string | null = null) => { let v = kept; return { getItem: () => v, setItem: (_: string, x: string) => { v = x; } }; };

test('where somebody stands is kept for the next page', () => {
  const store = shelf();
  expect(createStanding(store).read()).toBeNull();
  for (const s of [at(1132), at(1600), toPlace(3, 980), unplaced()]) { createStanding(store).keep(s); expect(createStanding(store).read()).toEqual(s); }
  expect(unplaced()).toEqual(standing({ points: 1000, counted: 0 }));
});

test('what is damaged or missing on the phone is not known', () => {
  for (const kept of ['', 'x', 'null', '7', '[]', '{}', '{"points":"9","league":null,"left":5,"next":null}', '{"points":1000,"league":"tin","left":0,"next":null}', '{"points":1000,"league":null,"left":-1,"next":null}', '{"points":1000,"league":null,"left":0,"next":null}', '{"points":1000,"league":"gold","left":2,"next":null}', '{"points":1000,"league":"gold","left":0,"next":"x"}'])
    expect(createStanding(shelf(kept)).read(), kept).toBeNull();
  const broken = createStanding({ getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } });
  expect(broken.read()).toBeNull(); expect(() => broken.keep(at(1132))).not.toThrow();
});
