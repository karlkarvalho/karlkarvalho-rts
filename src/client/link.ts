// The page's line to the server. While it is wanted it keeps itself up: a phone that was
// locked, or went to another app to share the link, finds its place again by itself.

import type { ToPage, ToServer } from '../net/protocol';

const RETRY = [300, 1000, 2000, 4000], SILENCE = 11_000, WORRY = 4_000; // milliseconds; the server speaks at least every four seconds
/** How a line is going. */
export type LineState = 'off' | 'opening' | 'open' | 'lost';
/** One line to the server. */
export interface Link {
  readonly state: LineState;
  start(): void;
  stop(): void;
  /** Says something; false when the line is down. */
  send(m: ToServer): boolean;
  /** Looks at once whether the line still lives, as when the page comes back to sight. */
  wake(): void;
  /** Drops the line and opens another, whose first words are new. */
  renew(): void;
}

/** `greet` gives the first words of every new line, at once or in a moment; `hear` gets all the server says. */
export function createLink(url: string, greet: () => ToServer | Promise<ToServer>, hear: (m: ToPage) => void, changed: (s: LineState) => void, Socket: typeof WebSocket = WebSocket): Link {
  let socket: WebSocket | null = null, state: LineState = 'off', tries = 0, heard = 0, timer: ReturnType<typeof setTimeout> | undefined, watch: ReturnType<typeof setInterval> | undefined;
  const become = (s: LineState): void => { if (s !== state) { state = s; changed(s); } };
  function drop(): void {
    const old = socket; socket = null;
    if (old) { old.onopen = old.onmessage = old.onclose = null; old.close(); }
  }
  function open(): void {
    clearTimeout(timer); drop(); heard = Date.now();
    const s = socket = new Socket(url);
    s.onopen = () => {
      heard = Date.now();
      const say = (m: ToServer): void => { if (s === socket && s.readyState === 1) s.send(JSON.stringify(m)); }, first = greet();
      if (first instanceof Promise) void first.then(say); else say(first);
    };
    s.onmessage = e => {
      heard = Date.now(); let m: ToPage; try { m = JSON.parse(String(e.data)) as ToPage; } catch { return; }
      if (m.t === 'hi') { tries = 0; become('open'); }
      if (m.t !== 'beat') hear(m);
    };
    s.onclose = again;
  }
  function again(): void {
    drop(); if (state === 'off') return;
    become('lost'); clearTimeout(timer); timer = setTimeout(open, RETRY[Math.min(tries++, RETRY.length - 1)]);
  }
  return {
    get state() { return state; },
    start() { if (state !== 'off') return; tries = 0; become('opening'); watch = setInterval(() => { if (socket && Date.now() - heard > SILENCE) again(); }, 1000); open(); },
    renew() { if (state === 'off') this.start(); else { tries = 0; become('opening'); open(); } },
    stop() { clearTimeout(timer); clearInterval(watch); drop(); become('off'); },
    send(m) { if (state !== 'open' || socket?.readyState !== 1) return false; socket.send(JSON.stringify(m)); return true; },
    wake() { if (state === 'lost' || (state === 'open' && Date.now() - heard > WORRY)) { tries = 0; become('lost'); open(); } },
  };
}
