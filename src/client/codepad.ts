// The window for a room's code. It has its own keys, for a phone's keyboard would cover what is written.

import { codeFrom, LETTERS } from '../net/code';
import { ask, button, choice, el, say, show } from './hud/dom';
import { T } from './strings';

/** Builds the window. `done` gets the four letters, and whether they are still just as they were pasted. */
export function createCodePad(root: HTMLElement, done: (code: string, pasted: boolean) => void): { open(): void; close(): void } {
  let code = '', pasted = false, turn = 0; // turn: goes up whenever a paste still on its way has come too late
  // The boxes are drawn; what is read aloud is the one word beside them.
  const boxes = Array.from({ length: 4 }, () => { const b = el('i'); b.setAttribute('aria-hidden', 'true'); return b; }), word = el('span'), out = el('output', 'code-boxes', '', ...boxes, word), told = el('p', 'wrong'); out.setAttribute('aria-label', T.roomCode); told.setAttribute('role', 'status');
  const enter = choice('ok', T.join), key = (text: string, act: () => void, cls: string): HTMLButtonElement => button(cls, text, act, el('span', '', text));
  const keys = el('div', 'code-keys', '', ...[...LETTERS].map(x => key(x, () => add(x), 'code-key')));
  const box = ask(root, T.enterCode, [out, keys, told, el('div', 'code-ways', '', choice('no', T.cancel, 'secondary'), key(T.erase, erase, 'secondary'), key(T.paste, () => void paste(), 'secondary'), enter)], c => {
    turn++; document.removeEventListener('keydown', typed); document.removeEventListener('paste', dropped); if (c === 'ok') done(code, pasted);
  });
  box.classList.add('code-pad');
  // A key that is touched does not keep the focus, or Enter would press it again.
  box.addEventListener('mousedown', e => e.preventDefault());

  function put(to: string, from = false, says = ''): void {
    code = to; pasted = from; turn++; say(word, code); say(told, says); enter.disabled = code.length < 4;
    boxes.forEach((b, i) => { b.dataset.letter = code[i] ?? ''; b.classList.toggle('next', i === code.length); });
  }
  function add(x: string): void { if (code.length < 4) put(code + x); }
  function erase(): void { if (code) put(code.slice(0, -1)); }
  function take(text: string): void { const c = codeFrom(text); if (c) put(c, true); else say(told, T.noCode); }
  async function paste(): Promise<void> {
    const mine = ++turn; let text: string | null = null;
    try { text = await navigator.clipboard.readText(); } catch { /* refused, or a page that may not ask */ }
    if (mine !== turn) return;
    if (text === null) say(told, T.noPaste); else take(text);
  }
  function dropped(e: ClipboardEvent): void { e.preventDefault(); turn++; take(e.clipboardData?.getData('text') ?? ''); }
  function typed(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const x = e.key.toUpperCase();
    if (x.length === 1 && LETTERS.includes(x)) add(x);
    else if (e.key === 'Backspace') { e.preventDefault(); erase(); }
    else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); enter.click(); } // on a button, Enter is that button's
  }
  return {
    open() { if (box.open) return; put(''); document.addEventListener('keydown', typed); document.addEventListener('paste', dropped); show(box); },
    close() { if (box.open) box.close(); },
  };
}
