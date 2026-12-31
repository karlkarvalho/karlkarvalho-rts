// Firebase, imitated: the real library in the page talks to this instead of to Google, and the game's server checks
// the passes made here with a key handed out here.
import type { BrowserContext, Route } from '@playwright/test';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

const PROJECT = 'treseras', KEYS = { projectId: PROJECT, apiKey: 'imitated', authDomain: 'localhost', appId: '1:1:web:1' };
interface User { uid: string; email: string; password: string }
export interface Firebase {
  /** Where the game's server gets its keys: PASS_KEYS. */
  readonly keys: string;
  readonly users: Map<string, User>;
  /** Everything asked of it, by the last part of its address. */
  readonly asked: string[];
  /** Nothing of it can be reached. */
  down: boolean;
  /** Milliseconds each answer takes. */
  slow: number;
  add(email: string, password?: string): User;
  pass(u: User): string;
  /** This phone reaches it; with somebody, they are already signed in there. */
  serve(c: BrowserContext, who?: User): Promise<void>;
  close(): void;
}

export async function imitateFirebase(): Promise<Firebase> {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }), users = new Map<string, User>(), asked: string[] = [];
  const http = createServer((_, a) => { a.setHeader('Cache-Control', 'public, max-age=3600'); a.end(JSON.stringify({ k: publicKey.export({ type: 'spki', format: 'pem' }) })); }); await new Promise<void>(ok => { http.listen(0, 'localhost', ok); });
  const text = (x: object): string => Buffer.from(JSON.stringify(x)).toString('base64url');
  // So short a life that the page asks for another each time.
  const pass = (u: User): string => { const at = Math.floor(Date.now() / 1000), t = `${text({ alg: 'RS256', kid: 'k', typ: 'JWT' })}.${text({ iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: u.uid, user_id: u.uid, email: u.email, auth_time: at, iat: at, exp: at + 20 })}`; return `${t}.${sign('RSA-SHA256', Buffer.from(t), privateKey).toString('base64url')}`; };
  const add = (email: string, password = 'segredo-1'): User => { const u = { uid: randomBytes(14).toString('hex'), email, password }; users.set(email, u); return u; };
  const byPass = (t: unknown): User | undefined => { const { sub } = JSON.parse(Buffer.from(String(t).split('.')[1], 'base64url').toString()) as { sub: string }; return [...users.values()].find(u => u.uid === sub); };
  const f: Firebase = {
    keys: `http://localhost:${(http.address() as AddressInfo).port}/`, users, asked, down: false, slow: 0, add, pass, close() { http.close(); },
    async serve(c, who) {
      await c.addInitScript(([keys, u]) => {
        window.GAME_FIREBASE = keys; if (!u || localStorage.getItem('tres-eras.conta')) return;
        localStorage.setItem('tres-eras.conta', JSON.stringify({ owner: u.uid, last: null }));
        localStorage.setItem(`firebase:authUser:${keys.apiKey}:[DEFAULT]`, JSON.stringify({ uid: u.uid, email: u.email, emailVerified: false, isAnonymous: false, providerData: [{ providerId: 'password', uid: u.email, email: u.email, displayName: null, phoneNumber: null, photoURL: null }], stsTokenManager: { refreshToken: u.uid, accessToken: u.pass, expirationTime: 0 }, createdAt: '1', lastLoginAt: '1', apiKey: keys.apiKey, appName: '[DEFAULT]' }));
      }, [KEYS, who ? { uid: who.uid, email: who.email, pass: pass(who) } : null] as const);
      await c.route(/^https:\/\/(identitytoolkit|securetoken)\.googleapis\.com\//, async (r: Route) => {
        const what = new URL(r.request().url()).pathname.split(/[:/]/).at(-1)!; if (r.request().method() !== 'OPTIONS') asked.push(what);
        if (f.down) { await r.abort('internetdisconnected'); return; } if (f.slow) await new Promise(ok => { setTimeout(ok, f.slow); });
        const say = (x: object, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, body: JSON.stringify(x) }), no = (message: string) => say({ error: { code: 400, message, errors: [{ message }] } }, 400);
        const raw = r.request().postData() ?? '', got = what === 'token' ? Object.fromEntries(new URLSearchParams(raw)) : JSON.parse(raw || '{}') as Record<string, unknown>;
        const enter = (u: User) => say({ localId: u.uid, email: u.email, idToken: pass(u), refreshToken: u.uid, expiresIn: '20', registered: true });
        switch (what) {
          case 'signUp': { const email = String(got.email); if (users.has(email)) return no('EMAIL_EXISTS'); if (String(got.password).length < 6) return no('WEAK_PASSWORD : Password should be at least 6 characters'); return enter(add(email, String(got.password))); }
          case 'signInWithPassword': { const u = users.get(String(got.email)); return u?.password === got.password ? enter(u!) : no('INVALID_LOGIN_CREDENTIALS'); }
          case 'lookup': { const u = byPass(got.idToken); return u ? say({ users: [{ localId: u.uid, email: u.email, emailVerified: false, providerUserInfo: [{ providerId: 'password', rawId: u.email, email: u.email, federatedId: u.email }], createdAt: '1', lastLoginAt: '1' }] }) : no('USER_NOT_FOUND'); }
          case 'token': { const u = [...users.values()].find(x => x.uid === got.refresh_token); return u ? say({ id_token: pass(u), access_token: pass(u), refresh_token: u.uid, expires_in: '20', token_type: 'Bearer', user_id: u.uid, project_id: '1' }) : no('TOKEN_EXPIRED'); }
          case 'sendOobCode': return say({ email: got.email });
          case 'delete': { const u = byPass(got.idToken); if (u) users.delete(u.email); return say({}); }
          default: return say({});
        }
      });
    },
  };
  return f;
}
