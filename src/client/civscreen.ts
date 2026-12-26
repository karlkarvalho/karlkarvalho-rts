// The choice of civilization: four cards, each with the soldier only it has. One is always
// chosen, so nobody has to open this to play.

import { CIVS, ownKind } from '../sim/civs';
import { button, el, icon, say } from './hud/dom';
import type { Pictures } from './pictures';
import type { Profile } from './profile';
import { T } from './strings';

/** The window and its way in. */
export interface CivScreen { readonly button: HTMLElement; pictures(p: Pictures): void; open(): void; close(): void }

/** Builds the window; `chosen` hears each new choice. */
export function createCivScreen(root: HTMLElement, p: Profile, chosen: () => void): CivScreen {
  const pics = new Map(CIVS.map(c => { const i = el('img'); i.alt = ''; i.draggable = false; i.hidden = true; return [c, i] as const; }));
  const face = el('img'), called = el('b'); face.alt = ''; face.hidden = true;
  const way = button('civ-way panel', '', () => open(), face, el('span', '', '', el('small', '', T.civ), called));
  const cards = CIVS.map(c => button('civ-card', `${T.civs[c]}: ${T.civGift[c]}. ${T.units[ownKind(c)]}`, () => { p.side(c); refresh(); chosen(); box.close(); },
    pics.get(c)!, el('b', '', T.civs[c]), el('span', 'gift', T.civGift[c]), el('span', 'own', '', el('b', '', T.units[ownKind(c)]), el('span', '', T.civUnit[c]))));
  const h = el('h2', '', T.chooseCiv), box = el('dialog', 'panel civs', '', h, el('div', 'civ-cards', '', ...cards), button('round close', T.close, () => box.close(), icon('close')));
  h.id = 'escolher-civilizacao'; box.setAttribute('aria-labelledby', h.id); box.addEventListener('click', e => { if (e.target === box) box.close(); }); root.append(box);
  function refresh(): void {
    const { civ } = p.now; say(called, T.civs[civ]); way.setAttribute('aria-label', `${T.civ}: ${T.civs[civ]}`);
    cards.forEach((b, i) => b.setAttribute('aria-pressed', String(CIVS[i] === civ)));
    const src = pics.get(civ)!.src; if (src) { face.src = src; face.hidden = false; }
  }
  function open(): void { refresh(); if (!box.open) box.showModal(); }
  refresh();
  return { button: way, open, close() { if (box.open) box.close(); }, pictures(x) { for (const [c, i] of pics) { i.src = x.units[ownKind(c)]; i.hidden = false; } refresh(); } };
}
