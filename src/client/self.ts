// Who this phone is to the server, and what its owner is called.

import { cleanName } from '../net/names';
import { createOpponents } from './opponents';

const KEY = 'tres-eras.eu', NAME = 'tres-eras.alcunha', BUSY = 'tres-eras.em-jogo', RECENT = 20 * 60_000;
type Store = Pick<Storage, 'getItem' | 'setItem'>;
/** The player on this phone. */
export interface Self {
  /** A secret that gets them back into their match, never shown to anyone. */
  readonly token: string;
  readonly name: string;
  /** Takes a new name; false when it cannot be used. */
  rename(raw: string): boolean;
  /** Notes that a room or match is under way, so that a page opened anew goes back to it; `room` is the code of the room, if there is one. */
  busy(on: boolean, room?: string): void;
  wasBusy(): boolean;
  /** The code of the room they were in a little while ago, or ''. */
  lastRoom(): string;
}

/** Reads who this phone is, or makes them up the first time. */
export function createSelf(store: Store, now: () => number = Date.now): Self {
  const read = (k: string): string => { try { return store.getItem(k) ?? ''; } catch { return ''; } }, write = (k: string, v: string): void => { try { store.setItem(k, v); } catch { /* kept for this visit only */ } };
  let token = read(KEY), name = cleanName(read(NAME));
  if (token.length !== 32) { token = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); write(KEY, token); }
  if (!name) { name = createOpponents({ getItem: () => null, setItem() {} }).name(); write(NAME, name); }
  const recent = (): boolean => now() - (parseInt(read(BUSY), 10) || 0) < RECENT;
  return {
    token, get name() { return name; },
    rename(raw) { const n = cleanName(raw); if (!n) return false; name = n; write(NAME, n); return true; },
    busy(on, room = '') { write(BUSY, on ? `${now()} ${room}` : ''); },
    wasBusy: recent, lastRoom: () => recent() ? read(BUSY).split(' ')[1] ?? '' : '',
  };
}
