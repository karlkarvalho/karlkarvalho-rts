// What the page asks of whatever signs players in, and how it reads what went wrong. Apart from it, as that is large and seldom loaded.

/** What can go wrong, as far as the player can do something about it. */
export type Problem = 'wrong' | 'taken' | 'weak' | 'email' | 'offline' | 'often' | 'closed' | 'blocked' | 'other';
const PROBLEMS: Record<string, Problem> = {
  'invalid-credential': 'wrong', 'wrong-password': 'wrong', 'user-not-found': 'wrong', 'user-mismatch': 'wrong', 'email-already-in-use': 'taken', 'weak-password': 'weak', 'password-does-not-meet-requirements': 'weak', 'missing-password': 'wrong',
  'invalid-email': 'email', 'missing-email': 'email', 'network-request-failed': 'offline', 'too-many-requests': 'often', 'popup-closed-by-user': 'closed', 'cancelled-popup-request': 'closed', 'popup-blocked': 'blocked', 'operation-not-supported-in-this-environment': 'blocked',
};
/** Reads an error from Firebase. */
export function problemOf(e: unknown): Problem { const code = (e as { code?: unknown } | null | undefined)?.code; return typeof code === 'string' ? PROBLEMS[code.replace('auth/', '')] ?? 'other' : 'other'; }

/** Who is signed in; `google` when that is how. */
export interface Account { uid: string; email: string; google: boolean }
/** The ways in and out. Whatever fails does so with an error that `problemOf` reads. */
export interface Accounts {
  readonly now: Account | null;
  google(): Promise<void>;
  enter(email: string, password: string): Promise<void>;
  create(email: string, password: string): Promise<void>;
  reset(email: string): Promise<void>;
  /** A pass that still holds; '' when none is to be had in three seconds. */
  pass(): Promise<string>;
  /** Makes sure it is them, before wiping; with no password, by Google. */
  again(password?: string): Promise<void>;
  leave(): Promise<void>;
  erase(): Promise<void>;
}
