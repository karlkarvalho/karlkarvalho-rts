// Whose the progress on this phone is, and what of it their account has yet to hear. The server joins the two;
// what it answers is what both have from then on.

import { cleanProgress, mergeProgress, type Progress } from '../net/progress';
import type { ToServer } from '../net/protocol';
import type { Daily } from './daily';
import type { Profile } from './profile';
import type { Self } from './self';
import type { Skill } from './skill';

const KEY = 'tres-eras.conta';
/** What is said to the server about it. */
export type Keep = Extract<ToServer, { t: 'keep' }>;
/** The progress of this phone and the account it goes with. */
export interface Keeping {
  /** Whose the progress here is; '' for nobody's yet. */
  readonly owner: string;
  /** The account has answered: what it had is here. */
  readonly met: boolean;
  /** There is something here that the account has not. */
  readonly unsent: boolean;
  /** What to send for this account, whose the progress now is; 'ask', and nothing changes, when it is another's. Only the answer to the last one sent may be taken. */
  bring(uid: string): Keep | 'ask';
  /** The answer to that question: without `both`, what is here is wiped. */
  settle(uid: string, both: boolean): Keep;
  /** The account's progress, as the server gave it. */
  take(uid: string, p: Progress | null): void;
  /** The phone becomes as new. */
  clear(): void;
}

const text = (p: Progress): string => JSON.stringify(cleanProgress(p));
const BLANK = cleanProgress({})!;

/** Reads whose it is. */
export function createKeeping(store: Pick<Storage, 'getItem' | 'setItem'>, of: { self: Self; profile: Profile; daily: Daily; skill: Skill }): Keeping {
  const { self, profile, daily, skill } = of;
  // `last`: what was here when it was last the same as the account's; null until the account has answered once.
  let owner = '', last: string | null = null, sent: string | null = null;
  try { const raw = JSON.parse(store.getItem(KEY) || 'null') as { owner?: unknown; last?: unknown } | null; if (typeof raw?.owner === 'string') { ({ owner } = raw); last = typeof raw.last === 'string' ? raw.last : null; } } catch { /* nobody's */ }
  const save = (): void => { try { store.setItem(KEY, JSON.stringify({ owner, last })); } catch { /* known for this visit only */ } };
  const now = (): Progress => ({ ...profile.now, name: self.named ? self.name : '', skill: skill.exact, daily: daily.now() });
  const news = (): boolean => text(now()) !== (last ?? text(BLANK));
  const wear = (p: Progress): void => { profile.set(p); daily.set(p.daily); skill.set(p.skill); if (p.name) self.rename(p.name); };
  const wipe = (): void => { wear(BLANK); self.forget(); };
  function own(uid: string): void { owner = uid; last = null; }
  /** Before the account's first answer, what was chosen here gives way to what was chosen there. */
  function parcel(): Keep { const p = now(); sent = text(p); save(); return { t: 'keep', mine: last !== null, ...(news() ? { progress: p } : {}) }; }
  return {
    get owner() { return owner; }, get met() { return last !== null; }, get unsent() { return news(); },
    bring(uid) { if (owner && owner !== uid) return 'ask'; if (!owner) own(uid); return parcel(); },
    settle(uid, both) { if (!both) wipe(); own(uid); return parcel(); },
    take(uid, p) {
      if (uid !== owner || !p) return;
      // Whatever was done here since it was sent has yet to go, and wins over what comes back.
      const more = text(now()) !== sent; wear(mergeProgress(p, now(), more));
      last = more ? text(p) : text(now()); save();
    },
    clear() { wipe(); own(''); sent = null; save(); },
  };
}
