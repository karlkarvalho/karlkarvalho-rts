// Who this phone is to the server, and what its owner is called.

import { cleanName } from '../net/names';

const KEY = 'tres-eras.eu', NAME = 'tres-eras.alcunha', CHOSEN = 'tres-eras.alcunha-escolhida', BUSY = 'tres-eras.em-jogo', RECENT = 20 * 60_000;
type Store = Pick<Storage, 'getItem' | 'setItem'>;
/** The player on this phone. */
export interface Self {
  /** A secret that gets them back into their match, never shown to anyone. */
  readonly token: string;
  /** What they are called, or '' when they have no name yet. */
  readonly name: string;
  /** Whether they chose that name: the game itself made some up, long ago. */
  readonly named: boolean;
  /** Takes a new name; false when it cannot be used. */
  rename(raw: string): boolean;
  /** Notes that a room or match is under way, so that a page opened anew goes back to it; `room` is the code of the room, if there is one. */
  busy(on: boolean, room?: string): void;
  /** Becomes somebody new, with another secret and no name. */
  forget(): void;
  wasBusy(): boolean;
  /** The code of the room they were in a little while ago, or ''. */
  lastRoom(): string;
}

/** Reads who this phone is, or makes them up the first time. */
export function createSelf(store: Store, now: () => number = Date.now): Self {
  const read = (k: string): string => { try { return store.getItem(k) ?? ''; } catch { return ''; } }, write = (k: string, v: string): void => { try { store.setItem(k, v); } catch { /* kept for this visit only */ } };
  let token = read(KEY), name = cleanName(read(NAME)), named = !!name && read(CHOSEN) === '1';
  const renew = (): void => { token = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); write(KEY, token); };
  if (token.length !== 32) renew();
  const recent = (): boolean => now() - (parseInt(read(BUSY), 10) || 0) < RECENT;
  return {
    get token() { return token; }, get name() { return name; }, get named() { return named; },
    rename(raw) { const n = cleanName(raw); if (!n) return false; name = n; named = true; write(NAME, n); write(CHOSEN, '1'); return true; },
    forget() { renew(); name = ''; named = false; for (const k of [NAME, CHOSEN, BUSY]) write(k, ''); },
    busy(on, room = '') { write(BUSY, on ? `${now()} ${room}` : ''); },
    wasBusy: recent, lastRoom: () => recent() ? read(BUSY).split(' ')[1] ?? '' : '',
  };
}
