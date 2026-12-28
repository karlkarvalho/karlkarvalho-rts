// The league as the player reads it: the emblems, and what a match did to their points.
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { emblem, leagueGain, leagueLine } from '../../../src/client/league';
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
