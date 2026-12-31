// Signing in, with Firebase: by Google, or by an email and a password. Loaded only for whoever wants an account or
// has one, as it is large. The password goes from here to Google and nowhere else.

import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence, browserPopupRedirectResolver, createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, GoogleAuthProvider, indexedDBLocalPersistence, initializeAuth,
  reauthenticateWithCredential, reauthenticateWithPopup, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut, type User,
} from 'firebase/auth';
import type { Account, Accounts } from './signing';

const PATIENCE = 3000; // milliseconds for a pass
const accountOf = (u: User): Account => ({ uid: u.uid, email: u.email ?? '', google: u.providerData.some(p => p.providerId === GoogleAuthProvider.PROVIDER_ID) });

/** Opens Firebase, with what it is known by; ready once it is known whether anybody is signed in. */
export async function openAccounts(config: { projectId: string; apiKey: string; authDomain: string; appId: string }): Promise<Accounts> {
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
