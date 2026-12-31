// The window with what the player has done, and the looks it has opened.

import { CHOICES, colorsOf, type Look, LOOK_PARTS, PLAIN, tintOf } from '../net/look';
import { button, el, icon, say, show } from './hud/dom';
import { ask, choice } from './room';
import type { Level, Profile } from './profile';
import { realmOf } from './realm';
import { flagCells } from './scene/flags';
import { T } from './strings';

/** The profile's window and its way in. */
export interface ProfileScreen { readonly chip: HTMLElement; /** Something changed. */ refresh(): void; open(): void; close(): void }

/** The player's account, as the profile shows it. */
export interface ProfileAccount { signed(): boolean; /** '' until known. */ email(): string; /** Opens the window for signing in. */ enter(): void; leave(): void; /** Opens the window for erasing it. */ erase(): void; /** Out of the league table. */ leaveTable(): void }

/** The bar of a level. */
export function levelBar(l: Level): HTMLElement { const fill = el('i'), bar = el('span', 'xp-bar', '', fill); fill.style.width = `${Math.round(l.into / l.need * 100)}%`; return bar; }

const STONE = [201, 178, 142], clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
/** A small drawing of a choice. */
export function swatch(part: keyof Look, id: string, look: Look): HTMLElement {
  const mine = colorsOf([{ ...look, ...(part === 'color' ? { color: id } : {}) }])[0], s = el('span', 'swatch'); s.setAttribute('aria-hidden', 'true');
  if (part === 'color') s.style.background = id === 'seat' ? `conic-gradient(${colorsOf([PLAIN, PLAIN, PLAIN, PLAIN]).map((c, i) => `${c} ${i * 25}% ${i * 25 + 25}%`).join(',')})` : mine;
  else if (part === 'flag') s.innerHTML = `<svg viewBox="0 0 9 6" preserveAspectRatio="none" shape-rendering="crispEdges">${flagCells(id).map(c => `<rect x="${c.x}" y="${c.y}" width="1.02" height="1.02" fill="${c.cell === 'team' ? mine : c.cell === 'white' ? '#fff8ea' : '#ffcf3d'}"/>`).join('')}</svg>`;
  else { const [r, g, b] = tintOf(id).map((k, i) => Math.min(255, Math.round(STONE[i] * k))); s.innerHTML = `<svg viewBox="0 0 24 20"><path d="M4 9v10h16V9" fill="rgb(${r},${g},${b})"/><path d="M1.500 10 12 1l10.500 9Z" fill="${mine}"/><path d="M10 19v-6h4v6Z" fill="#4a2f1b"/></svg>`; }
  return s;
}

/** Builds the window; `name` gives '' until one is chosen, `changed` hears each new look, `rename` opens the window for the name.
 * `account` is what there is to do with one; without it, there are none here. */
export function createProfileScreen(root: HTMLElement, p: Profile, name: () => string, changed: () => void, rename: () => void, account?: ProfileAccount): ProfileScreen {
  const chipLevel = el('b'), chipNote = el('small'), chipBar = el('span', 'chip-bar'), chip = button('chip panel', '', () => open(), icon('star'), el('span', '', '', el('span', 'chip-words', '', chipLevel, chipNote), chipBar));
  const change = el('span'), rechristen = button('quiet', '', rename, change), who = el('b', 'who-name'), level = el('b'), bar = el('div'), next = el('small'), figures = el('dl'), rows = el('div', 'look-rows');
  const act = (text: string, go: () => void): HTMLButtonElement => button('quiet', text, go, el('span', '', text)), mail = el('b'), way = button('secondary', T.account.way, () => account?.enter(), el('span', '', T.account.way));
  const mine = [mail, act(T.account.leave, () => account?.leave()), act(T.leaveTable, () => { if (sure) show(sure); }), act(T.account.erase, () => account?.erase())], foot = el('div', 'profile-account', '', way, ...mine);
  const box = el('dialog', 'panel profile', '', el('div', 'profile-side', '', el('div', 'profile-head', '', who, rechristen), level, bar, next, figures), el('div', 'profile-main', '', rows, el('small', '', T.lookNote)), account ? foot : null, button('round close', T.close, () => box.close(), icon('close')));
  // It wipes what the server has of them: keeping it is the button to the fore.
  const sure = account && ask(root, T.leaveTable, [el('p', '', T.leaveSure), el('div', 'ask-buttons', '', choice('no', T.cancel), choice('yes', T.leaveYes, 'secondary danger'))], c => { if (c === 'yes') { box.close(); account.leaveTable(); } });
  box.setAttribute('aria-label', T.profile); box.addEventListener('click', e => { if (e.target === box) box.close(); }); root.append(box);
  function refresh(): void {
    const { now, level: l } = p, signed = !!account?.signed(); way.hidden = signed; for (const e of mine) e.hidden = !signed; if (signed) say(mail, account!.email());
    const realm = realmOf(l.level); say(chipLevel, T.realms[realm.now.id]); say(chipNote, T.level(l.level)); chipBar.replaceChildren(levelBar(l)); chip.setAttribute('aria-label', `${T.profile}: ${T.realms[realm.now.id]}, ${T.level(l.level)}`);
    const called = name(); say(who, called); who.hidden = !called; say(change, called ? T.change : T.pickName); rechristen.setAttribute('aria-label', called ? `${T.change}: ${T.nickname}` : T.pickName);
    say(level, T.realms[realm.now.id]); bar.replaceChildren(levelBar(l)); say(next, `${T.level(l.level)}. ${T.toNext(l.need - l.into)}.${realm.next ? ` ${T.realmNext(T.realms[realm.next.id], realm.next.level)}.` : ''}`);
    const list: [string, string][] = [[T.record.played, String(now.played)], [T.record.won, String(now.won)], [T.record.best, now.best.toLocaleString('pt-PT')], [T.record.fastest, now.fastest === null ? '–' : clock(now.fastest)], [T.record.run, String(now.longestRun)], [T.record.challenges, String(now.challenges)]];
    figures.replaceChildren(...list.map(([k, v]) => el('div', '', '', el('dt', '', k), el('dd', '', v))));
    rows.replaceChildren(...LOOK_PARTS.map(part => {
      const row = el('div', 'look-row', '', ...CHOICES[part].map(c => {
        const can = p.open(part, c.id), words = T.looks[part][c.id], b = button('look-choice', can ? words : `${words}: ${T.opensAt(c.level)}`, () => { if (p.wear(part, c.id)) { refresh(); changed(); } }, swatch(part, c.id, now.look), can ? el('small', '', words) : el('small', '', '', icon('lock'), el('span', '', String(c.level))));
        b.setAttribute('aria-pressed', String(now.look[part] === c.id)); if (!can) b.setAttribute('aria-disabled', 'true');
        return b;
      }));
      row.setAttribute('role', 'group'); row.setAttribute('aria-label', T.parts[part]);
      return el('div', '', '', el('p', '', T.parts[part]), row);
    }));
  }
  function open(): void { refresh(); show(box); }
  refresh();
  return { chip, refresh, open, close() { for (const d of [sure, box]) if (d?.open) d.close(); } };
}
