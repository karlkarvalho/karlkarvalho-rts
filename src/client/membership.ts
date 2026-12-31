// Who is signed in on this page, and what follows from it: when progress goes to their account, and what signing out
// or erasing takes with it. The windows are in accountscreen.ts; the line, and what is drawn, in main.ts.

import type { Progress } from '../net/progress';
import type { ToServer } from '../net/protocol';
import type { Keeping } from './keeping';
import type { Account, Accounts } from './signing';

const PATIENCE = 5000, FOR_PASS = 3000; // milliseconds for the server to answer; and for Firebase to load when a pass is wanted
/** What it needs of the page. */
export interface Around {
  /** Whether there are accounts here at all. */
  on: boolean;
  keeping: Keeping;
  open(): Promise<Accounts>;
  /** Whether the first screen is up, with nothing under way. */
  home(): boolean;
  /** Says something; false when it could not, and then a line is on its way. */
  reach(m: ToServer): boolean;
  /** The same, over the line there is. */
  send(m: ToServer): boolean;
  /** The line is no longer wanted for this. */
  spare(): void;
  /** Asks what to do with another's progress; '' for no answer. */
  whose(): Promise<'only' | 'both' | ''>;
  /** Asks whether to sign out all the same, with progress left to send. */
  unsent(): Promise<boolean>;
  /** They have just signed in: any line there is knows them as somebody else. */
  entered(): void;
  /** The account or the progress is other. */
  changed(): void;
  /** They are out, and the phone is as new. */
  left(): void;
}
/** The account on this page. */
export interface Membership {
  /** Whether there are accounts here at all. */
  readonly on: boolean;
  /** Whether they play with an account. */
  readonly signed: boolean;
  /** Theirs; null until Firebase is loaded. */
  readonly account: Account | null;
  /** The line is wanted for something of this. */
  readonly asking: boolean;
  load(): Promise<Accounts>;
  /** The page has opened. */
  begin(): void;
  /** '' when there is none to be had. */
  pass(): Promise<string>;
  /** Signs in by `way`; fails as it does. Google needs it called right from the touch, with all loaded. */
  enter(way: (a: Accounts) => Promise<void>): Promise<void>;
  /** The first screen is up: whoever signed in meanwhile goes in now. */
  welcome(): void;
  /** The progress may have changed. */
  owe(): void;
  /** The server greets them on a new line, or no longer hears them on the old one. */
  hello(account: boolean): void;
  cut(): void;
  /** The server turned the line away, or gave their place to another phone. */
  dropped(): void;
  kept(p: Progress | null): void;
  erased(): void;
  leave(): Promise<void>;
  /** Fails when it is not them, or nobody answers; then nothing here is gone. */
  erase(password?: string): Promise<void>;
}

/** Starts with whoever the phone's progress belongs to. */
export function createMembership(o: Around): Membership {
  const { keeping } = o;
  let accounts: Accounts | null = null, opening: Promise<Accounts> | null = null, uid = o.on ? keeping.owner : '', arrived: Account | null = null;
  // `due`: the account is to hear from the phone; `flying`: it was told, and has yet to answer.
  let due = false, flying = false, late: ReturnType<typeof setTimeout> | undefined, waiting: (() => void)[] = [], erasing: ((done: boolean) => void) | null = null;

  const load = (): Promise<Accounts> => opening ??= o.open().then(a => accounts = a, e => { opening = null; throw e; });
  /** At once when all is loaded: a phone opens Google's window only right after a touch. */
  const withThem = <T>(go: (a: Accounts) => Promise<T>): Promise<T> => accounts ? go(accounts) : load().then(go);

  /** Another signed in on another page, or this one was signed out there: from then on they are here as nobody, until they say what to do with this progress. */
  function strayed(): boolean {
    if (!accounts || !uid || accounts.now?.uid === uid) return false;
    uid = ''; arrived = accounts.now; if (due) rest(); o.changed(); welcome(); return true;
  }
  function send(): void { if (strayed()) return; const k = keeping.bring(uid); if (k !== 'ask') flying = o.reach(k); }
  function owe(): void { if (!uid || erasing) return; due = true; clearTimeout(late); late = setTimeout(rest, PATIENCE); if (!flying) send(); }
  /** Done with it, or enough of trying: what is left goes with the next line. */
  function rest(): void { clearTimeout(late); due = flying = false; const all = waiting; waiting = []; for (const go of all) go(); o.spare(); }
  function out(): void { uid = ''; rest(); keeping.clear(); o.left(); }

  async function enterAs(a: Account): Promise<void> {
    if (keeping.bring(a.uid) === 'ask') {
      const c = await o.whose(); if (!c) { await accounts!.leave(); o.changed(); return; }
      keeping.settle(a.uid, c === 'both');
    }
    uid = a.uid; o.entered(); o.changed(); owe();
  }
  function welcome(): void { if (!arrived || !o.home()) return; const a = arrived; arrived = null; void enterAs(a); }

  return {
    on: o.on, get signed() { return !!uid; }, get account() { return uid ? accounts?.now ?? null : null; }, get asking() { return due || !!erasing; },
    load, welcome, owe,
    begin() {
      if (!uid) return;
      load().then(() => {
        if (!uid || strayed()) return; // the line may have found it out first
        o.changed(); owe();
      }, () => { /* without a line it goes on as it was, with no pass */ });
    },
    async pass() {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try { const a = accounts ?? await Promise.race([load(), new Promise<null>(ok => { timer = setTimeout(ok, FOR_PASS, null); })]); return a && uid && !strayed() ? await a.pass() : ''; } catch { return ''; } finally { clearTimeout(timer); }
    },
    async enter(way) { await withThem(way); arrived = accounts!.now; welcome(); },
    hello(account) { if (!account || !uid) return; if (erasing) o.send({ t: 'erase' }); else if (due) { if (!flying) send(); } else if (keeping.unsent || !keeping.met) owe(); },
    cut() { flying = false; },
    dropped() { if (due) rest(); erasing?.(false); },
    kept(p) { if (!flying) return; flying = false; keeping.take(uid, p); o.changed(); if (keeping.unsent) send(); else rest(); },
    erased() { erasing?.(true); },
    async leave() {
      if (strayed()) return;
      if (keeping.unsent) { const tried = new Promise<void>(go => { waiting.push(go); }); owe(); await tried; }
      if (!uid || keeping.unsent && !await o.unsent()) return;
      await withThem(async a => { if (!strayed()) await a.leave(); }); if (uid) out();
    },
    async erase(password) {
      await withThem(a => strayed() ? Promise.reject(new Error('another is signed in')) : a.again(password)); if (due) rest();
      const done = await new Promise<boolean>(answer => { late = setTimeout(answer, PATIENCE, false); erasing = answer; o.reach({ t: 'erase' }); });
      clearTimeout(late); erasing = null; o.spare(); if (!done) throw new Error('the server did not erase it');
      await accounts!.erase(); out();
    },
  };
}
