// The window with the league table, as the server gives it: nothing in a line says who is who.

import type { Row, Standing } from '../net/protocol';
import { button, el, icon, say, show } from './hud/dom';
import { emblem } from './league';
import { swatch } from './profilescreen';
import { T } from './strings';

/** The table's window. */
export interface TableScreen {
  /** Opens it, and asks for the table. */
  open(): void;
  /** `mine`: how the player stands, for whoever is still to be placed. */
  show(t: { top: Row[]; near: Row[]; me: number | null }, mine: Standing | null): void;
  /** No table is to be had; one that comes later is shown all the same. */
  failed(): void;
  close(): void;
}

const PATIENCE = 5000; // milliseconds without an answer before it is said that there is no line

/** Builds the window; `ask` asks for the table, `closed` hears that it is no longer wanted. */
export function createTableScreen(root: HTMLElement, ask: () => void, closed: () => void = () => {}): TableScreen {
  const note = el('p', 'table-note'), list = el('ol', 'rows'), left = el('p', 'table-left'); note.setAttribute('role', 'status');
  const box = el('dialog', 'panel league-table', '', el('h2', '', T.table), note, list, left, button('round close', T.close, () => box.close(), icon('close')));
  box.setAttribute('aria-label', T.table); box.addEventListener('click', e => { if (e.target === box) box.close(); }); box.addEventListener('close', () => { clearTimeout(late); if (!box.open) closed(); }); root.append(box);
  let late: ReturnType<typeof setTimeout> | undefined;
  const tell = (text: string): void => { say(note, text); note.hidden = !text; };
  function row(r: Row): HTMLLIElement {
    const li = el('li', r.me ? 'me' : '', '', el('span', 'pos', String(r.pos)), emblem(r.league), swatch('flag', r.look.flag, r.look), el('span', 'who', r.me ? `${T.tableYou} (${r.name})` : r.name), el('span', 'points', r.points.toLocaleString('pt-PT')));
    li.value = r.pos; li.children[1].setAttribute('aria-label', T.leagues[r.league]); li.children[1].setAttribute('role', 'img'); li.children[1].removeAttribute('aria-hidden');
    return li;
  }
  /** Brings the player's own line to the middle of the list. The list alone moves: `scrollIntoView` would move all that is behind it too. */
  function find(): void {
    const mine = list.querySelector('.me'); if (!mine) return;
    const l = list.getBoundingClientRect(), r = mine.getBoundingClientRect(); list.scrollTop += r.top + r.height / 2 - l.top - l.height / 2;
  }
  function failed(): void { clearTimeout(late); if (!list.children.length) tell(T.tableOffline); }
  return {
    open() {
      list.replaceChildren(); left.hidden = true; tell(T.tableLoading); show(box);
      clearTimeout(late); late = setTimeout(failed, PATIENCE); ask();
    },
    show({ top, near }, mine) {
      if (!box.open) return;
      // A table always has somebody in it: without a row, the server could not read it.
      clearTimeout(late); tell(top.length ? '' : T.tableDown);
      // Around the player only what the head does not already show, with the places passed over made plain.
      const last = top.at(-1)?.pos ?? 0, below = near.filter(r => r.pos > last), rows = below.map(row);
      if (below[0] && below[0].pos > last + 1) rows[0].classList.add('jump');
      list.replaceChildren(...top.map(row), ...rows);
      left.hidden = !top.length || !mine || !!mine.league; if (mine && !mine.league) say(left, T.unplaced(mine.left)); find();
    },
    failed,
    close() { if (box.open) box.close(); },
  };
}
