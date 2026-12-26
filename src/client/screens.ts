// The screens round a match: the first, the wait, the pause, the end, and the first tips.

import type { PlayerView } from '../sim/vision';
import { T } from './strings';
import { button, el, icon, say } from './hud/dom';

const TIPS_KEY = 'tres-eras.dicas';

/** Which screen is up. */
export type ScreenName = 'home' | 'search' | 'loading' | 'match' | 'end';
/** What the screens ask of the page. */
export interface ScreenActions { play(): void; home(): void; resign(): void; sound(on: boolean): void; soundOn(): boolean; retry(): void }
/** The page's screens. */
export interface Screens {
  showScreen(name: ScreenName): void;
  loading(share: number): void;
  failed(): void;
  /** Shows the search: how long it has gone on, and who was found once someone is. */
  search(seconds: number, found: string): void;
  end(v: PlayerView, foe: string): void;
  menu(): void;
  /** The first match's tips; nothing in later ones. */
  tips(): void;
  closeAll(): void;
}

/** Builds the screens. */
export function createScreens(root: HTMLElement, act: ScreenActions): Screens {
  const primary = (text: string, go: () => void): HTMLButtonElement => { const b = button('primary', text, go, el('span', '', text)); return b; };
  const plainButton = (text: string, go: () => void): HTMLButtonElement => button('secondary', text, go, el('span', '', text));
  const paints: (() => void)[] = []; // both sound buttons show the same state
  const soundButton = (cls: string): HTMLButtonElement => {
    const b = button(cls, '', () => { act.sound(!act.soundOn()); for (const p of paints) p(); }), paint = (): void => { const on = act.soundOn(); b.replaceChildren(icon(on ? 'sound' : 'mute'), ...(cls === 'secondary' ? [el('span', '', on ? T.soundOn : T.soundOff)] : [])); b.setAttribute('aria-label', on ? T.soundOn : T.soundOff); };
    paint(); paints.push(paint);
    return b;
  };

  const friends = el('button', 'secondary', '', el('span', '', T.friends), el('small', '', T.soon)); friends.disabled = true;
  const home = el('main', 'home', '', el('div', 'home-words', '', el('h1', '', T.title), el('p', '', T.tagline), el('div', 'home-buttons', '', primary(T.play, act.play), friends)), soundButton('round home-sound'));
  const fill = el('i'), waitText = el('p', '', T.loading), again = plainButton(T.retry, act.retry); again.hidden = true;
  const wait = el('div', 'wait', '', el('div', 'panel wait-box', '', waitText, el('div', 'wait-bar', '', fill), again));
  const lookText = el('h2'), clock = el('p', 'look-clock'), foeName = el('b', 'theirs'), versus = el('p', 'versus', '', el('b', 'mine', T.you), el('span', '', T.versus), foeName);
  const cancel = plainButton(T.cancel, act.home), look = el('div', 'wait', '', el('div', 'panel wait-box', '', lookText, el('div', 'look-dots', '', el('i'), el('i'), el('i')), clock, versus, cancel));
  lookText.setAttribute('role', 'status');
  const table = el('table'), result = el('h1'), reason = el('p');
  const end = el('div', 'end', '', el('div', 'panel end-box', '', el('div', 'end-words', '', result, reason, el('div', 'end-buttons', '', primary(T.again, act.play), plainButton(T.home, act.home))), table));
  const turn = el('div', 'turn', '', el('div', 'turn-phone'), el('h2', '', T.rotate), el('p', '', T.rotateWhy));
  for (const x of [home, look, wait, end]) x.hidden = true;

  // The match goes on behind the menu, as it must against somebody else.
  const resume = (): void => dialog.close();
  const dialog = el('dialog', 'panel'), pages = { menu: el('div', 'page'), sure: el('div', 'page') };
  pages.menu.append(el('h2', '', T.menu), primary(T.resume, resume), soundButton('secondary'), plainButton(T.resign, () => { pages.menu.hidden = true; pages.sure.hidden = false; }));
  pages.sure.append(el('h2', '', T.resignSure), el('p', '', T.resignWhy), primary(T.keepPlaying, resume), button('secondary danger', T.resign, () => { resume(); act.resign(); }, el('span', '', T.resign)));
  dialog.append(pages.menu, pages.sure);
  dialog.addEventListener('click', e => { if (e.target === dialog) resume(); });

  const tipText = el('p'), tip = el('div', 'tip panel', '', tipText, button('primary got', T.gotIt, () => next(), el('span', '', T.gotIt))); tip.hidden = true;
  let at = 0;
  function next(): void { if (++at < T.tips.length) tipText.textContent = T.tips[at]; else { tip.hidden = true; try { localStorage.setItem(TIPS_KEY, 'vistas'); } catch { /* shown again next time */ } } }
  root.append(home, look, wait, end, tip, dialog, turn);

  return {
    showScreen(name) { home.hidden = name !== 'home'; look.hidden = name !== 'search'; wait.hidden = name !== 'loading'; end.hidden = name !== 'end'; if (name !== 'match') tip.hidden = true; },
    loading(share) { fill.style.width = `${Math.round(share * 100)}%`; },
    failed() { waitText.textContent = T.loadFailed; again.hidden = false; },
    search(seconds, found) { say(lookText, found ? T.found : T.searching); say(clock, `0:${String(Math.floor(seconds)).padStart(2, '0')}`); say(foeName, found); look.classList.toggle('met', !!found); cancel.hidden = !!found; },
    end(v, foe) {
      const r = v.result!, won = r.winners.includes(v.me.id), draw = !r.winners.length;
      end.dataset.result = draw ? 'draw' : won ? 'won' : 'lost';
      result.textContent = draw ? T.draw : won ? T.victory : T.defeat;
      reason.textContent = draw ? T.drawWhy : T.ending[r.reason][won ? 'won' : 'lost'];
      const row = (name: string, mine: number | string, theirs: number | string, cls = ''): HTMLElement => { const h = el('th', '', name); h.scope = 'row'; return el('tr', cls, '', h, el('td', '', String(mine)), el('td', '', String(theirs))); };
      const other = v.others[0], total = Object.values(v.me.score).reduce((a, b) => a + b, 0);
      const column = (cls: string, text: string): HTMLElement => { const h = el('th', cls, text); h.scope = 'col'; return h; };
      table.replaceChildren(el('thead', '', '', el('tr', '', '', el('td', '', T.points), column('mine', T.you), column('theirs', foe))),
        el('tbody', '', '', ...(Object.keys(T.score) as (keyof typeof T.score)[]).map(k => row(T.score[k], Math.round(v.me.score[k]), '')), row(T.total, Math.round(total), other.score, 'total')));
      dialog.close(); this.showScreen('end');
    },
    menu() { pages.menu.hidden = false; pages.sure.hidden = true; dialog.showModal(); },
    tips() { let seen = false; try { seen = localStorage.getItem(TIPS_KEY) === 'vistas'; } catch { /* then show them */ } if (seen) return; at = 0; tipText.textContent = T.tips[0]; tip.hidden = false; },
    closeAll() { if (dialog.open) dialog.close(); tip.hidden = true; },
  };
}
