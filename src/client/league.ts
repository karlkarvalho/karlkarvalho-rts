// The league as the player reads it: an emblem for each, drawn here, and the words for points and matches.

import data from '../../data/ranking.json' with { type: 'json' };
import { type League, LEAGUES, type Standing, type Why } from '../net/protocol';
import { el } from './hud/dom';
import { T } from './strings';

// Each has an outline of its own, for those who do not tell the colours apart; drawn on a grid of 24.
const SHAPES: Record<League, { fill: string; rim: string; mark: string }> = {
  iron: { fill: '#8795a3', rim: 'M4 4h16v16H4Z', mark: 'M6.5 6.5h3v3h-3Zm8 0h3v3h-3Zm-8 8h3v3h-3Zm8 0h3v3h-3Z' },
  bronze: { fill: '#c8743a', rim: 'M12 2.5a9.5 9.5 0 1 1 0 19a9.5 9.5 0 1 1 0-19Z', mark: 'M12 7.5a4.5 4.5 0 1 1 0 9a4.5 4.5 0 1 1 0-9Z' },
  silver: { fill: '#dfe6ec', rim: 'M12 1.5 21 6.7v10.6L12 22.5 3 17.3V6.7Z', mark: 'm7 14 5-5 5 5-2 2-3-3-3 3Z' },
  gold: { fill: '#ffcf3d', rim: 'm12 1.5 3 6.8 7.5.8-5.6 5 1.6 7.4L12 17.7l-6.5 3.8 1.6-7.4-5.6-5 7.5-.8Z', mark: 'M12 9.5a2.5 2.5 0 1 1 0 5a2.5 2.5 0 1 1 0-5Z' },
  diamond: { fill: '#6fd6ff', rim: 'M6.5 3.5h11L23 9.5 12 22.5 1 9.5Z', mark: 'M8 9.5h8L12 15Z' },
  legend: { fill: '#cf8bff', rim: 'M2 6.5 7.5 11 12 2.5 16.5 11 22 6.5 20 21H4Z', mark: 'M7 15.5h10V18H7Z' },
};
/** For whoever has no league to show: a shield with nothing on it. */
const EMPTY = 'M3.5 3.5h17v8c0 5.5-4 9-8.5 11-4.5-2-8.5-5.5-8.5-11Z';

/** The emblem of a league; null is an empty shield. */
export function emblem(league: League | null): HTMLElement {
  const s = el('span', 'emblem'), x = league && SHAPES[league];
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<svg viewBox="0 0 24 24">${x ? `<path class="rim" d="${x.rim}" fill="${x.fill}" stroke="#241509" stroke-width="1.5" stroke-linejoin="round"/><path d="${x.mark}" fill="#241509" opacity=".55"/>` : `<path class="rim" d="${EMPTY}" fill="#0006" stroke="#cbb795" stroke-width="1.8" stroke-dasharray="3.5 2" stroke-linejoin="round"/>`}</svg>`;
  return s;
}

const KEPT = 'tres-eras.liga';
/** Where somebody stands with nothing kept of them. */
export const unplaced = (): Standing => ({ points: data.start, league: null, left: data.placement, next: null });
/** The last the server said of where the player stands, kept on the phone; null when not known. */
export function createStanding(store: Pick<Storage, 'getItem' | 'setItem'>): { read(): Standing | null; keep(s: Standing): void; clear(): void } {
  const whole = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;
  return {
    read() {
      try {
        const x = JSON.parse(store.getItem(KEPT) || 'null') as Standing | null;
        // Still to be placed: no league, and matches left; placed: a league, and none.
        if (!x || !whole(x.points) || !whole(x.left) || !(x.next === null || whole(x.next)) || !(x.league === null ? x.left > 0 : LEAGUES.includes(x.league) && x.left === 0)) return null;
        return { points: x.points, league: x.league, left: x.left, next: x.next };
      } catch { return null; }
    },
    clear() { try { store.setItem(KEPT, ''); } catch { /* known for this visit only */ } },
    keep(s) { try { store.setItem(KEPT, JSON.stringify(s)); } catch { /* known for this visit only */ } },
  };
}

/** Where somebody stands, in one line. */
export function leagueLine(s: Standing): string { return s.league ? `${T.leagues[s.league]} · ${T.leaguePoints(s.points)}` : T.unplaced(s.left); }

/** What a match did to their points. `words` is '' when there is nothing to show but the `note`; `share` fills the bar. */
export function leagueGain({ before, after, why }: { before: Standing; after: Standing; why?: Why }): { words: string; delta: string; note: string; moved: 'up' | 'down' | null; share: number } {
  // Nothing was kept, so the server's numbers stand for nobody.
  if (why === 'off') return { words: '', delta: '', note: T.leagueWhy.off, moved: null, share: 0 };
  const note = why ? T.leagueWhy[why] : '', { league, points, next, left } = after;
  if (!league) return { words: leagueLine(after), delta: '', note, moved: null, share: (data.placement - left) / data.placement };
  const rank = LEAGUES.indexOf(league), from = data.leagues[rank].from, d = points - before.points;
  const moved = !before.league || before.league === league ? null : rank > LEAGUES.indexOf(before.league) ? 'up' : 'down';
  return {
    words: moved === 'up' ? T.leagueUp(T.leagues[league]) : moved === 'down' ? T.leagueDown(T.leagues[league]) : leagueLine(after),
    delta: why ? '' : `${d < 0 ? '−' : '+'}${Math.abs(d).toLocaleString('pt-PT')}`,
    note: note || (next === null ? '' : T.toLeague(next - points, T.leagues[LEAGUES[rank + 1]])),
    moved, share: next === null ? 1 : Math.max(0, Math.min(1, (points - from) / (next - from))),
  };
}
