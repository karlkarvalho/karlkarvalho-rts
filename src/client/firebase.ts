// Signing in, with Firebase: by Google, or by an email and a password. Loaded only for whoever wants an account or
// has one, as it is large. The password goes from here to Google and nowhere else.

import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence, browserPopupRedirectResolver, createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, GoogleAuthProvider, indexedDBLocalPersistence, initializeAuth,
  reauthenticateWithCredential, reauthenticateWithPopup, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut, type User,
} from 'firebase/auth';
import config from '../../data/firebase.json';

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

const PATIENCE = 3000; // milliseconds for a pass
const accountOf = (u: User): Account => ({ uid: u.uid, email: u.email ?? '', google: u.providerData.some(p => p.providerId === GoogleAuthProvider.PROVIDER_ID) });

/** Opens Firebase; ready once it is known whether anybody is signed in. */
export async function openAccounts(): Promise<Accounts> {
  const auth = initializeAuth(initializeApp(config), { persistence: [indexedDBLocalPersistence, browserLocalPersistence], popupRedirectResolver: browserPopupRedirectResolver });
  auth.languageCode = 'pt-PT'; await auth.authStateReady();
  const them = (): User => { if (!auth.currentUser) throw new Error('nobody is signed in'); return auth.currentUser; };
  return {
    get now() { return auth.currentUser && accountOf(auth.currentUser); },
    async google() { await signInWithPopup(auth, new GoogleAuthProvider()); },
    async enter(email, password) { await signInWithEmailAndPassword(auth, email, password); },
    async create(email, password) { await createUserWithEmailAndPassword(auth, email, password); },
    async reset(email) { await sendPasswordResetEmail(auth, email); },
    async pass() {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try { return await Promise.race([them().getIdToken(), new Promise<string>(ok => { timer = setTimeout(ok, PATIENCE, ''); })]); } catch { return ''; } finally { clearTimeout(timer); }
    },
    async again(password) { const u = them(); if (password === undefined) await reauthenticateWithPopup(u, new GoogleAuthProvider()); else await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email ?? '', password)); },
    async leave() { await signOut(auth); },
    async erase() { await deleteUser(them()); },
  };
}
