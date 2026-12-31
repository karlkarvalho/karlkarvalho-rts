import { generateKeyPairSync, sign as seal } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { firebasePass } from '../../../server/pass';

const NOW = 1_800_000_000, HOUR = 3600;
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }), pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
const text = (x: object): string => Buffer.from(JSON.stringify(x)).toString('base64url');
const pass = (body: object, head: object = {}): string => { const t = `${text({ alg: 'RS256', kid: 'k1', typ: 'JWT', ...head })}.${text(body)}`; return `${t}.${seal('RSA-SHA256', Buffer.from(t), privateKey).toString('base64url')}`; };
const good = { aud: 'treseras', iss: 'https://securetoken.google.com/treseras', sub: 'u1', iat: NOW - 10, auth_time: NOW - 10, exp: NOW + HOUR };

function setup() {
  const s = { at: NOW, asked: 0, down: false };
  const ask = (async () => { s.asked++; if (s.down) throw new Error('down'); return new Response(JSON.stringify({ k1: pem }), { headers: { 'Cache-Control': `public, max-age=${HOUR}, must-revalidate` } }); }) as unknown as typeof fetch;
  return { s, verify: firebasePass({ project: 'treseras', fetch: ask, now: () => s.at * 1000 }) };
}

describe('a pass from Firebase', () => {
  it('says whose it is', async () => { expect(await setup().verify(pass(good))).toBe('u1'); });
  it.each([
    ['is out of date', { exp: NOW - 120 }], ['is from the future', { iat: NOW + 600 }], ['signed in later than now', { auth_time: NOW + 600 }],
    ['is for another project', { aud: 'outro' }], ['is from another issuer', { iss: 'https://securetoken.google.com/outro' }],
    ['names nobody', { sub: '' }], ['names somebody without end', { sub: 'x'.repeat(129) }], ['has no end', { exp: undefined }],
  ])('is refused when it %s', async (_, more) => { expect(await setup().verify(pass({ ...good, ...more }))).toBeNull(); });
  it('is refused with another algorithm, an unknown key, a changed body, or when it is nonsense', async () => {
    const { verify } = setup(), [head, , sealed] = pass(good).split('.');
    const bad = [pass(good, { alg: 'none' }), pass(good, { alg: 'HS256' }), pass(good, { kid: 'k9' }), pass(good, { kid: 'constructor' }), `${head}.${text({ ...good, sub: 'u2' })}.${sealed}`, '', 'a.b.c', 'bnVsbA.bnVsbA.x', 'x'.repeat(5000)];
    for (const x of bad) expect(await verify(x)).toBeNull();
  });
  it('is checked with keys read once while they last, and again after', async () => {
    const { s, verify } = setup(); await Promise.all([verify(pass(good)), verify(pass(good))]); await verify(pass(good)); expect(s.asked).toBe(1);
    s.at += 2 * HOUR; expect(await verify(pass({ ...good, exp: s.at + HOUR }))).toBe('u1'); expect(s.asked).toBe(2);
  });
  it('is nobody\'s when the keys cannot be read, which is tried again next time', async () => {
    const { s, verify } = setup(); s.down = true; expect(await verify(pass(good))).toBeNull(); s.down = false; expect(await verify(pass(good))).toBe('u1');
  });
});
