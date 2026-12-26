// The cards of the menus: a picture, a name, a price, and what is missing when it cannot be had.

import type { Cost, Resource } from '../../sim/types';
import { button, el, icon, say } from './dom';

/** What a card shows at a moment. `off` is why it cannot be had, or null. */
export interface CardState { off: string | null; note: string; badge?: string }

/** One choice in a menu. */
export interface Card { el: HTMLButtonElement; set(s: CardState): void }

/** Makes a card; `act` runs only when it can be had, `refused` when it cannot. */
export function card(o: { name: string; pic: Node; cost?: Cost; act(): void; refused(why: string): void }): Card {
  const note = el('span', 'note'), badge = el('span', 'badge'), price = el('span', 'price');
  for (const [r, n] of Object.entries(o.cost ?? {}) as [Resource, number][]) price.append(el('span', '', '', icon(r), el('b', '', String(n))));
  let off: string | null = null;
  const b = button('card', o.name, () => { if (off === null) o.act(); else o.refused(`${o.name}: ${off}`); }, el('span', 'pic', '', o.pic), badge, el('span', 'name', o.name), price, note);
  b.removeAttribute('aria-label'); // its own words say more
  return {
    el: b,
    set(s) {
      off = s.off;
      if (b.getAttribute('aria-disabled') !== String(off !== null)) b.setAttribute('aria-disabled', String(off !== null));
      say(note, off ?? s.note); say(badge, s.badge ?? ''); badge.hidden = !s.badge;
    },
  };
}
