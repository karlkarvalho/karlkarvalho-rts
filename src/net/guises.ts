// A made-up player: a username as they are in any game online, and a town dressed as theirs would be. Pure: the caller brings the luck.

import data from '../../data/opponents.json' with { type: 'json' };
import { CHOICES, type Look, LOOK_PARTS, PLAIN } from './look';
import { cleanName } from './names';

/** The longest name one goes by; `guiseName` can write longer ones, for the caller to turn down with `goodGuise`. */
export const LONGEST_GUISE = 14;
const DRESSED = 0.55; // how many of them have changed something

const of = <T>(list: readonly T[], rng: () => number): T => list[Math.floor(rng() * list.length)];
const LEET: Record<string, string> = { a: '4', e: '3', i: '1', o: '0', s: '5', t: '7' };
const bare = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const upper = (s: string): string => s[0].toUpperCase() + s.slice(1);

/** Whether somebody could go by it: short enough, one a person could take, and nobody famous. */
export const goodGuise = (n: string): boolean => n.length <= LONGEST_GUISE && cleanName(n) === n && !data.famous.includes(bare(n).toLowerCase().replace(/[^a-z]/g, ''));

export function guiseName(rng: () => number): string {
  const some = (p: number): boolean => rng() < p, two = (n: number): string => String(n % 100).padStart(2, '0');
  const first = (): string => of(data.first, rng), surname = (): string => of(data.surname, rng), low = (s: string): string => bare(s).toLowerCase();
  // Typed on a phone: some with care, most without accents, many all in small letters.
  const typed = (s: string): string => some(0.4) ? low(s) : some(0.5) ? s : bare(s);
  const number = (): string => { const year = 1976 + Math.floor(rng() * 37); return some(0.35) ? two(year) : some(0.25) ? String(year) : String(1 + Math.floor(rng() * (some(0.5) ? 12 : 99))); };
  const ways: Record<keyof typeof data.ways, () => string> = {
    first: () => typed(first()),
    pet: () => typed(of(data.pet, rng)) + (some(0.3) ? number() : ''),
    number: () => typed(first()) + (some(0.25) ? '_' : '') + number(),
    full: () => some(0.6) ? `${some(0.6) ? first() : bare(first())} ${upper(surname())}` : `${first()} ${upper(surname())[0]}${some(0.5) ? '.' : ''}`,
    joined: () => low(first()) + of(['', '', '.', '_'], rng) + surname() + (some(0.25) ? number() : ''),
    initial: () => some(0.6) ? low(first())[0] + surname() + (some(0.4) ? number() : '') : low(first()) + of(['.', '_', ''], rng) + surname()[0] + (some(0.4) ? number() : ''),
    double: () => of(data.double, rng) + (some(0.4) ? number() : ''),
    word: () => { const w = of(data.word, rng); return (some(0.5) ? upper(w) : w) + (some(0.45) ? number() : some(0.5) ? of(['', '_', '.'], rng) + of(data.tail, rng) : ''); },
    phrase: () => { const p = of(data.phrase, rng), sep = of([' ', '', '_', '.'], rng), n = some(0.35) ? number() : ''; return (some(0.4) ? upper(p) : p).replaceAll(' ', sep) + n; },
    stretched: () => { const n = low(some(0.5) ? first() : of(data.pet, rng)); return n + n.at(-1)!.repeat(1 + Math.floor(rng() * 3)); },
    title: () => some(0.5) ? of(data.called, rng) + (some(0.3) ? number() : '') : of(data.title, rng) + of(['.', '_', ' '], rng) + of(data.word, rng),
    pair: () => { const a = of(data.front, rng), b = of(data.back, rng), n = some(0.4) ? number() : ''; return (some(0.5) ? upper(a) + upper(b) : some(0.3) ? a + upper(b) : a + of(['', '_', '.'], rng) + b) + n; },
    leet: () => { const w = low(of([data.word, data.pet, data.back, data.first][Math.floor(rng() * 4)], rng)), all = some(0.4); let done = false; const t = w[0] + w.slice(1).replace(/[aeiost]/g, c => { if (done && !all) return c; done = true; return LEET[c]; }); return (some(0.4) ? upper(t) : t) + (some(0.2) ? number() : ''); },
    clad: () => { const w = low(of([data.word, data.pet, data.first, data.back][Math.floor(rng() * 4)], rng)), [a, b] = of([['xX', 'Xx'], ['xX_', '_Xx'], ['x', 'x'], ['_', '_'], ['', '_'], ['', 'zz'], ['i', ''], ['its', ''], ['im', ''], ['the', ''], ['', 'HD'], ['', 'TV'], ['', '__']], rng); return a + (some(0.5) ? upper(w) : w) + b; },
    coined: () => { const [a, b, c] = data.syllable, w = of(a, rng) + (some(0.6) ? of(b, rng) : '') + of(c, rng); return (some(0.5) ? upper(w) : w) + (some(0.4) ? number() : ''); },
    squad: () => of(data.squad, rng) + of(['_', '.', ' '], rng) + (some(0.5) ? upper : low)(low(of([data.word, data.pet, data.back][Math.floor(rng() * 3)], rng))),
    short: () => { const w = Array.from({ length: 3 }, () => of([...'zkrvxtnmsldjy'], rng)).join(''); return (some(0.4) ? w.toUpperCase() : w) + (some(0.5) ? number() : ''); },
  };
  const shares = Object.entries(data.ways) as [keyof typeof data.ways, number][];
  let roll = rng() * shares.reduce((n, [, x]) => n + x, 0);
  return ways[(shares.find(([, x]) => (roll -= x) < 0) ?? shares[0])[0]]();
}

/** How a town looks: most have changed nothing yet. */
export function guiseLook(rng: () => number): Look {
  const out = { ...PLAIN };
  if (rng() < DRESSED) for (const p of LOOK_PARTS) if (rng() < 0.6) out[p] = of(CHOICES[p].map((c) => c.id), rng);
  return out;
}
