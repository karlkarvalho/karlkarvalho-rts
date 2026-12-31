// Whose a pass from Firebase is. It is checked here, against the keys Google publishes, with no secret of ours and
// nothing asked about the person: https://firebase.google.com/docs/auth/admin/verify-id-tokens

import { createPublicKey, type KeyObject, verify as fits } from 'node:crypto';

/** The account a pass is of; null when it is not good, or the keys cannot be read. Never fails. */
export type Verify = (pass: string) => Promise<string | null>;
export const KEYS = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

/** The longest pass and account name; how long the keys may take, in milliseconds; how far apart two clocks may be, in seconds. */
const LONGEST = 4096, LONGEST_ID = 128, PATIENCE = 2000, SLACK = 60;
const read = (part: string): Record<string, unknown> => { const x = JSON.parse(Buffer.from(part, 'base64url').toString()) as unknown; if (typeof x !== 'object' || x === null) throw new Error('not a pass'); return x as Record<string, unknown>; };

/** `keys` answers with a certificate, or a public key, under each name. `now` is in milliseconds. */
export function firebasePass(o: { project: string; fetch: typeof fetch; now?: () => number; keys?: string }): Verify {
  const now = o.now ?? Date.now, issuer = `https://securetoken.google.com/${o.project}`;
  let held: { until: number; keys: Promise<Map<string, KeyObject>> } | null = null;
  function keys(): Promise<Map<string, KeyObject>> {
    if (held && now() < held.until) return held.keys;
    // While they are on their way, everyone waits for the same ones.
    const mine = held = { until: Infinity, keys: fresh() };
    async function fresh(): Promise<Map<string, KeyObject>> {
      const a = await o.fetch(o.keys ?? KEYS, { signal: AbortSignal.timeout(PATIENCE) });
      if (!a.ok) { await a.body?.cancel(); throw new Error(`keys ${a.status}`); }
      const all = new Map(Object.entries(await a.json() as Record<string, string>).map(([k, pem]) => [k, createPublicKey(pem)]));
      mine.until = now() + Number(/max-age=(\d+)/.exec(a.headers.get('cache-control') ?? '')?.[1] ?? 0) * 1000;
      return all;
    }
    mine.keys.catch(() => { if (held === mine) held = null; });
    return mine.keys;
  }
  return async pass => {
    try {
      const parts = pass.split('.'); if (pass.length > LONGEST || parts.length !== 3) return null;
      const head = read(parts[0]), body = read(parts[1]), at = now() / 1000;
      if (head.alg !== 'RS256' || typeof head.kid !== 'string') return null;
      const past = (x: unknown): boolean => typeof x === 'number' && x <= at + SLACK;
      if (body.aud !== o.project || body.iss !== issuer || !past(body.iat) || !past(body.auth_time) || typeof body.exp !== 'number' || body.exp <= at - SLACK) return null;
      if (typeof body.sub !== 'string' || !body.sub || body.sub.length > LONGEST_ID) return null;
      const key = (await keys()).get(head.kid);
      return key && fits('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], 'base64url')) ? body.sub : null;
    } catch { return null; }
  };
}
