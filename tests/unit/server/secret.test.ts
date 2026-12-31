// Nothing a player is sent may tell a person from one of the cast: the same evening, played against each.

import { beforeAll, describe, expect, it } from 'vitest';
import { createBook } from '../../../server/book';
import { newCast } from '../../../server/cast';
import { createLobby, type Line, type Lobby } from '../../../server/lobby';
import type { Rec } from '../../../server/store';
import { PLAIN } from '../../../src/net/look';
import { PROTOCOL, type ToPage, type ToServer } from '../../../src/net/protocol';
import { makeRng } from '../../../src/sim/rng';

const SECOND = 10;
/** How the opponent takes the end: agrees to a rematch, asks for one first, says no when asked, or leaves unasked. */
const ENDINGS = ['agrees', 'asks', 'refuses', 'leaves'] as const;
type Ending = typeof ENDINGS[number];
/** A message, and the tick it came in. */
interface ToldAt { at: number; m: ToPage }

class Page implements Line {
  heard: ToldAt[] = [];
  constructor(readonly lobby: Lobby, token: string, name: string, readonly clock: { at: number }) { lobby.hear(this, { t: 'hi', v: PROTOCOL, token, name }); }
  send(m: ToPage): void { this.heard.push({ at: this.clock.at, m: JSON.parse(JSON.stringify(m)) as ToPage }); }
  close(): void { /* nothing to close */ }
  say(m: ToServer): void { this.lobby.hear(this, m); }
}

/** What one of the cast draws for each ending: what it does unasked and when, then what it answers and when. */
const LUCK: Record<Ending, number[]> = { agrees: [0.5, 0.9, 0.3], asks: [0.1, 0.3], refuses: [0.5, 0.1, 0.3], leaves: [0.9, 0.3] };

/** Looks for an opponent for fifteen seconds, plays five minutes, resigns, and sees about a rematch. */
function evening(against: 'person' | 'cast', ending: Ending, known = true): ToldAt[] {
  const luck = [0.5, 0.99], usual = makeRng(3), clock = { at: 0 }, tokens = ['token-of-the-player', 'token-of-the-other'];
  const book = createBook(newCast(0), 0); if (known) for (const t of tokens) book.learn(t, { name: '', look: PLAIN, points: 1000, counted: 20, won: 9, day: 0, met: [] } satisfies Rec);
  const l = createLobby(() => luck.shift() ?? usual(), book), me = new Page(l, tokens[0], 'Ana', clock), other = against === 'person' ? new Page(l, tokens[1], 'Rui', clock) : null;
  const pass = (seconds: number): void => { for (let i = 0; i < seconds * SECOND; i++) { clock.at++; l.tick(); } };
  const both = (m: ToServer): void => { me.say(m); other?.say(m); };
  both({ t: 'find' }); if (!other) luck.length = 0; pass(15); both({ t: 'loaded' }); pass(300); expect(l.size.matches).toBe(1);
  if (!other) luck.push(...LUCK[ending]);
  me.say({ t: 'do', n: 1, c: { t: 'resign' } }); pass(1); expect(l.size.matches).toBe(0);
  if (ending === 'asks') { pass(1); other?.say({ t: 'again' }); pass(5); me.say({ t: 'again' }); }
  else if (ending === 'leaves') { pass(9); other?.say({ t: 'leave' }); pass(11); me.say({ t: 'again' }); }
  else { me.say({ t: 'again' }); pass(2); other?.say({ t: ending === 'agrees' ? 'again' : 'leave' }); pass(6); }
  both({ t: 'loaded' }); pass(10);
  return me.heard;
}

/** Every name of a field in it, with the way there; what is packed in `s.d` is left out. */
function fields(x: unknown, way = ''): string[] {
  if (Array.isArray(x)) return x.flatMap(y => fields(y, `${way}[]`));
  if (typeof x !== 'object' || x === null) return [];
  return Object.entries(x).flatMap(([k, y]) => [`${way}.${k}`, ...(way === 's' && k === 'd' ? [] : fields(y, `${way}.${k}`))]);
}
/** The names of the fields of each type of message. */
function shapes(heard: ToldAt[]): Record<string, string[]> {
  const out: Record<string, Set<string>> = {}; for (const { m } of heard) for (const f of fields(m, m.t)) (out[m.t] ??= new Set()).add(f);
  return Object.fromEntries(Object.entries(out).map(([t, all]) => [t, [...all].sort()]));
}
/** Every name of a field at any depth, what is packed included. */
const keys = (x: unknown): string[] => typeof x !== 'object' || x === null ? [] : Object.entries(x).flatMap(([k, y]) => Array.isArray(x) ? keys(y) : [k, ...keys(y)]);
const go = (heard: ToldAt[]) => heard.flatMap(({ at, m }) => m.t === 'go' ? [{ at, m }] : []);

describe.each(ENDINGS.flatMap(ending => [[ending, 'with an account', true], [ending, 'without one', false]] as const))('an evening against somebody who %s, %s', (ending, _, known) => {
  let person: ToldAt[], cast: ToldAt[]; beforeAll(() => { person = evening('person', ending, known); cast = evening('cast', ending, known); }, 30000);
  it('has the same messages, in the same order, with the same fields', () => {
    const order = (heard: ToldAt[]) => heard.map(x => x.m.t).filter(t => t !== 's');
    expect(order(cast)).toEqual(order(person)); expect(shapes(cast)).toEqual(shapes(person));
  });
  it('names nothing that only the server may know', () => {
    for (const heard of [person, cast]) { const all = new Set(heard.flatMap(x => keys(x.m))); for (const k of ['bot', 'cast', 'level']) expect(all).not.toContain(k); expect(JSON.stringify(heard)).not.toMatch(/"id":"c/); }
  });
  it('shows both players alike, each with a league', () => {
    for (const e of [person, cast]) for (const { m } of go(e)) for (const p of m.players) { expect(fields(p).sort()).toEqual(fields(go(person)[0].m.players[0]).sort()); expect(p.league).toEqual(expect.any(String)); }
  });
  it('says nothing of a rematch as soon as it ends', () => {
    for (const heard of [person, cast]) { const end = heard.findIndex(x => x.m.t === 'rated'); expect(heard[end + 1].at - heard[end].at).toBeGreaterThan(SECOND); }
  });
  it('begins at the same moment', () => { for (const heard of [person, cast]) expect(go(heard)[0].at).toBe(14 * SECOND); });
});
