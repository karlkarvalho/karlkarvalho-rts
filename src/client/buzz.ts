// The phone shakes for what must not be missed. Only the page calls it; the patterns are in data.

import feel from '../../data/sound_feel.json';

const KEY = 'tres-eras.vibra';

/** The phone's shaking. */
export interface Buzz {
  /** False on a phone, or a browser, that cannot shake: then nothing offers it. */
  readonly able: boolean;
  readonly on: boolean;
  /** Turns it on or off, and remembers it. */
  turn(on: boolean): void;
  pulse(what: 'alarm' | 'collapse' | 'end'): void;
}

/** `nav` is the browser's navigator; `store` remembers under 'tres-eras.vibra' ('sim' | 'nao'), on by default. */
export function createBuzz(nav: { vibrate?: (p: number[]) => boolean } = navigator, store?: Pick<Storage, 'getItem' | 'setItem'>): Buzz {
  let on = true;
  try { store ??= localStorage; on = store.getItem(KEY) !== 'nao'; } catch { /* private browsing: it is simply on */ }
  return {
    able: typeof nav.vibrate === 'function',
    get on() { return on; },
    turn(to) { on = to; try { store?.setItem(KEY, to ? 'sim' : 'nao'); } catch { /* not remembered */ } },
    pulse(what) {
      if (!on || typeof document !== 'undefined' && document.hidden) return;
      try { nav.vibrate?.(feel.buzz[what]); } catch { /* a phone that refuses is left alone */ }
    },
  };
}
