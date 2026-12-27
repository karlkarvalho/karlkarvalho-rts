// The way into the challenge of the day, and its window: what it asks and how the player stands.

import type { DayChallenge, DayStanding } from './daily';
import { button, el, icon, say, show } from './hud/dom';
import type { Pictures } from './pictures';
import { ask, choice } from './room';
import { ownKind } from '../sim/civs';
import { T } from './strings';

/** The window and its way in. */
export interface DailyScreen { readonly button: HTMLElement; pictures(p: Pictures): void; refresh(): void; close(): void }

/** Builds it; `today` is asked each time, for a page may stay open past midnight. */
export function createDailyScreen(root: HTMLElement, today: () => { c: DayChallenge; s: DayStanding }, start: () => void): DailyScreen {
  const state = el('small'), way = button('secondary daily-way', '', () => { fill(); show(box); }, el('span', '', '', el('b', '', T.daily), state));
  const date = el('p', 'daily-date'), goal = el('p', 'daily-goal'), rows = el('dl'), go = choice('go', T.dailyGo);
  const face = el('img'), name = el('b'), from = el('span'), how = el('p', 'commander-way'); face.alt = ''; face.hidden = true; let pics: Pictures | null = null;
  const box = ask(root, T.daily, [date, el('div', 'commander', '', face, name, from, how), el('div', 'daily-asks', '', goal, el('p', '', T.dailyRules), rows), el('div', 'page-row', '', choice('no', T.close, 'secondary'), go)], c => { if (c === 'go') start(); });
  box.classList.add('daily');
  function fill(): void {
    const { c, s } = today();
    say(date, T.dailyDate(c.date)); goal.replaceChildren(icon(s.met ? 'check' : 'star'), el('span', '', T.challenge[c.goal.id](c.goal.goal, c.goal.by ?? 0))); goal.classList.toggle('done', s.met);
    say(name, c.foe.name); say(from, T.dailyFoe[c.foe.civ]); say(how, T.dailyWay[c.foe.plan]); if (pics) { face.src = pics.units[ownKind(c.foe.civ)]; face.hidden = false; }
    const row = (k: string, v: string): HTMLElement => el('div', '', '', el('dt', '', k), el('dd', '', v));
    rows.replaceChildren(row(T.dailyCiv, T.civs[c.civ]), row(T.dailyLevel, T.dailyLevels[c.level]), row(T.dailyRun, String(s.run)), ...(s.best ? [row(T.dailyBest, `${s.best.toLocaleString('pt-PT')} ${T.points.toLowerCase()}`)] : []));
  }
  function refresh(): void { const { s } = today(), t = T.dailyState(s.met, s.run); say(state, t); way.setAttribute('aria-label', `${T.daily}: ${t}`); way.classList.toggle('done', s.met); }
  refresh();
  return { button: way, refresh, pictures(p) { pics = p; if (box.open) fill(); }, close() { if (box.open) box.close('no'); } };
}
