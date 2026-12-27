// Small helpers for building the interface.

/** Makes an element with a class, a text and children. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '', ...kids: (Node | null)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  for (const k of kids) if (k) e.append(k);
  return e;
}

/** A button that never takes the keyboard's focus ring from a touch, and names itself. */
export function button(cls: string, label: string, act: () => void, ...kids: Node[]): HTMLButtonElement {
  const b = el('button', cls, '', ...kids);
  b.type = 'button'; b.setAttribute('aria-label', label);
  b.addEventListener('click', act);
  return b;
}

/** Opens a window in the middle of the screen, with none of its buttons marked as if it had been chosen. */
export function show(d: HTMLDialogElement): void {
  if (d.open) return;
  d.tabIndex = -1; d.showModal(); d.focus({ preventScroll: true });
  // A phone's keyboard covers most of the screen: a window one writes in goes to the top of what is left, and where not even its title fits, the field does.
  const seen = window.visualViewport, field = d.querySelector('input'); if (!seen || !field) return;
  const move = (): void => {
    d.style.translate = ''; const r = d.getBoundingClientRect(), f = field.getBoundingClientRect(), up = seen.pageTop - scrollY; // offsetTop, but right in Safari too, which scrolls the page as well
    d.style.translate = `0 ${up + 4 - (f.bottom - r.top + 4 > seen.height ? f.top : r.top)}px`;
  };
  move();
  seen.addEventListener('resize', move); seen.addEventListener('scroll', move);
  d.addEventListener('close', () => { seen.removeEventListener('resize', move); seen.removeEventListener('scroll', move); d.style.translate = ''; }, { once: true });
}

let ids = 0;
/** A small window with a title, which goes by itself when a choice is made. Tells which button was used, '' for none. */
export function ask(root: HTMLElement, title: string, body: (Node | null)[], done: (choice: string) => void): HTMLDialogElement {
  const h = el('h1', 'ask-title', title), form = el('form', 'page', '', h, ...body), d = el('dialog', 'panel ask', '', form);
  h.id = `ask-${++ids}`; d.setAttribute('aria-labelledby', h.id); form.method = 'dialog'; form.noValidate = true;
  d.addEventListener('close', () => { const c = d.returnValue; d.returnValue = ''; done(c); });
  root.append(d);
  return d;
}
/** A button that closes the window it is in and says which it was. */
export function choice(value: string, text: string, cls = 'primary'): HTMLButtonElement { const b = el('button', cls, '', el('span', '', text)); b.type = 'submit'; b.value = value; return b; }
/** Changes a text only when it differs, so the page is not laid out again for nothing. */
export function say(e: HTMLElement, text: string): void { if (e.textContent !== text) e.textContent = text; }

/** Drawn signs, on a grid of 24. */
const ICONS = {
  food: '<path d="M8 11c-3.6.8-5 4-3.6 7.2C5.6 21 8 22 9.8 21.300c.8-.3 1.600-.3 2.400 0C15 22.400 18 20.500 19 16.500c.9-3.600-1-6-4-6-1.500 0-2 .7-3.300.7S9.500 10.700 8 11Z" fill="#ef4f45"/><path d="M12 10c0-3 1-5 3.500-6" stroke="#7b4a21" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M12.500 7c-3 .3-4.500-1-5-3 2.700-.4 4.600.7 5 3Z" fill="#6cc04a"/>',
  wood: '<rect x="3" y="12.500" width="15" height="7" rx="3.500" fill="#8d5a2e"/><circle cx="17.500" cy="16" r="3.500" fill="#e3b77e"/><circle cx="17.500" cy="16" r="1.500" fill="#b17b43"/><rect x="5" y="5" width="13" height="7" rx="3.500" fill="#a86d39"/><circle cx="17.500" cy="8.500" r="3.500" fill="#f0c88f"/><circle cx="17.500" cy="8.500" r="1.500" fill="#b17b43"/>',
  gold: '<ellipse cx="9" cy="16.500" rx="6.500" ry="4" fill="#c98a12"/><ellipse cx="9" cy="14.500" rx="6.500" ry="4" fill="#ffcf3d"/><ellipse cx="15" cy="10.500" rx="6.500" ry="4" fill="#c98a12"/><ellipse cx="15" cy="8.500" rx="6.500" ry="4" fill="#ffdc63"/><path d="M12 8.500c1-1.300 4-1.600 6-.6" stroke="#fff4c0" stroke-width="1.400" fill="none" stroke-linecap="round"/>',
  people: '<circle cx="12" cy="7.500" r="4" fill="#ffe0b5"/><path d="M4.500 21c0-5 3-8 7.500-8s7.500 3 7.500 8Z" fill="#8ec5ff"/>',
  hammer: '<path d="m13 10-8.500 9a1.800 1.800 0 0 0 2.600 2.500L15.500 12.500" fill="#b77a41"/><path d="M8.500 6.500 13 2.500l2.500 1.200 5 5-1 2.800-2 1.500-3.700-3.300-1.800.4-1.500-1.600.2-1.400Z" fill="#dfe6ec"/>',
  pick: '<path d="m12.500 9-8 9.500a1.700 1.700 0 0 0 2.500 2.300L15 11.500" fill="#b77a41"/><path d="M5 5.500C10 1.500 17 3 20.500 7c1.500 2.500 1.500 6 .3 9-.9-4-2.300-6.500-5.300-8.700C12.500 5.300 9.500 5 5 5.500Z" fill="#dfe6ec"/>',
  helmet: '<path d="M4.500 13C4.500 7 7.500 3 12 3s7.500 4 7.500 10v6.500L14.500 21v-6h-5v6l-5-1.500Z" fill="#dfe6ec"/><path d="M12 3v11" stroke="#7d8b97" stroke-width="2"/><path d="M7 12.500h10" stroke="#39434d" stroke-width="2.200" stroke-linecap="round"/>',
  swords: '<path d="M4 3.500 15.500 15l-2 2L3.500 6Z" fill="#fff"/><path d="M20 3.500 8.500 15l2 2L20.500 6Z" fill="#e6ecf1"/><path d="m5 14 5 5M19 14l-5 5" stroke="#ffcf3d" stroke-width="2.400" stroke-linecap="round"/><path d="m6.500 17.500-3 3M17.500 17.500l3 3" stroke="#6b3a1c" stroke-width="2.800" stroke-linecap="round"/>',
  flag: '<path d="M5 2.500v19" stroke="#e3b77e" stroke-width="2.400" stroke-linecap="round"/><path d="M6.200 4c4-2 7 2 13 0v9c-6 2-9-2-13 0Z" fill="#3d8bff"/>',
  crown: '<path d="M3 8l4.500 4L12 4.500 16.500 12 21 8l-1.800 10.500H4.800Z" fill="currentColor"/>',
  close: '<path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  check: '<path d="m4.500 12.500 5 5 10-11" stroke="currentColor" stroke-width="3.600" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  menu: '<path d="M5 7h14M5 12h14M5 17h14" stroke="currentColor" stroke-width="2.600" stroke-linecap="round"/>',
  minus: '<path d="M5 12h14" stroke="currentColor" stroke-width="3.400" stroke-linecap="round"/>',
  plus: '<path d="M5 12h14M12 5v14" stroke="currentColor" stroke-width="3.400" stroke-linecap="round"/>',
  balance: '<path d="M12 4v16M7 20h10M4 8h16" stroke="#e3b77e" stroke-width="2.200" stroke-linecap="round"/><path d="M1.500 14.500 5 8l3.500 6.500a3.600 3.600 0 0 1-7 0ZM15.500 14.500 19 8l3.500 6.500a3.600 3.600 0 0 1-7 0Z" fill="#ffcf3d"/>',
  alarm: '<path d="M12 2.500 22.500 21h-21Z" fill="#fff"/><path d="M12 9v5.500" stroke="#c0392b" stroke-width="2.600" stroke-linecap="round"/><circle cx="12" cy="17.800" r="1.500" fill="#c0392b"/>',
  sound: '<path d="M3 9.500h4l5-4.500v14l-5-4.500H3Z" fill="currentColor"/><path d="M15.500 8.500a5 5 0 0 1 0 7M18 5.500a9 9 0 0 1 0 13" stroke="currentColor" stroke-width="2.200" fill="none" stroke-linecap="round"/>',
  talk: '<path d="M4 4.500h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-5 4.500v-4.500H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z" fill="currentColor"/>',
  star: '<path d="m12 2.500 2.900 6.200 6.800.8-5 4.600 1.300 6.700L12 17.500l-6 3.300 1.300-6.700-5-4.600 6.800-.8Z" fill="currentColor"/>',
  lock: '<path d="M7.500 11V8a4.500 4.500 0 0 1 9 0v3" stroke="currentColor" stroke-width="2.400" fill="none"/><rect x="5" y="10.500" width="14" height="10" rx="2" fill="currentColor"/>',
  music: '<path d="M9 17.500V5.500l10-2v11" stroke="currentColor" stroke-width="2.200" fill="none" stroke-linejoin="round"/><ellipse cx="6.500" cy="17.500" rx="3" ry="2.400" fill="currentColor"/><ellipse cx="16.500" cy="14.800" rx="3" ry="2.400" fill="currentColor"/>',
  mute: '<path d="M3 9.500h4l5-4.500v14l-5-4.500H3Z" fill="currentColor"/><path d="m16 9 6 6M22 9l-6 6" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>',
};
/** The name of a drawn sign. */
export type Icon = keyof typeof ICONS;
/** A drawn sign; the words beside it say what it means. */
export function icon(name: Icon): HTMLSpanElement { const s = el('span', 'icon'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[name]}</svg>`; return s; }
