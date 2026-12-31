import { beforeEach, describe, expect, it } from 'vitest';
import online from '../../../data/online.json' with { type: 'json' };
import ranking from '../../../data/ranking.json' with { type: 'json' };
import { type Book, createBook } from '../../../server/book';
import { newCast } from '../../../server/cast';
import { createLobby, type Line, type Lobby } from '../../../server/lobby';
import { leagueOf, standing } from '../../../server/rating';
import type { Rec } from '../../../server/store';
import { FOUND_FOR } from '../../../src/client/opponents';
import { PLAIN } from '../../../src/net/look';
import { PROTOCOL, type RoomView, type ToPage, type ToServer } from '../../../src/net/protocol';
import { makeRng } from '../../../src/sim/rng';

const SECOND = 10;
/** What the server knows a token by; the lobby need not know how it is made. */
const keyFor = (token: string): string => `key-of-${token}`;
/** A person with the page open, who remembers all they were told. */
class Friend implements Line {
  heard: ToPage[] = []; shut = false;
  constructor(readonly lobby: Lobby, readonly token: string, name: string, then?: ToServer) { lobby.hear(this, { t: 'hi', v: PROTOCOL, token, name, then }, keyFor(token)); }
  send(m: ToPage): void { this.heard.push(JSON.parse(JSON.stringify(m)) as ToPage); }
  close(): void { this.shut = true; }
  /** The same page, on a new connection. */
  back(): this { this.lobby.hear(this, { t: 'hi', v: PROTOCOL, token: this.token, name: '' }, keyFor(this.token)); return this; }
  say(m: ToServer): this { this.lobby.hear(this, m); return this; }
  last<K extends ToPage['t']>(t: K): Extract<ToPage, { t: K }> | undefined { return this.heard.filter(m => m.t === t).at(-1) as never; }
  get room(): RoomView { return this.last('room')!.room; }
  get names(): string[] { return this.room.seats.map(s => s.name); }
}
const token = (n: number): string => `chave-de-teste-${n}-0000`;
/** What the lobbies of these tests draw next, before their own luck. */
const draws: number[] = [];
beforeEach(() => { draws.length = 0; });
const lobby = (): Lobby => { const usual = makeRng(3); return createLobby(() => draws.shift() ?? usual()); };
const wait = (l: Lobby, steps: number): void => { for (let i = 0; i < steps; i++) l.tick(); };
/** So many friends in one room, the first its host. */
function party(n: number): { l: Lobby; f: Friend[] } {
  const l = lobby(), f = Array.from({ length: n }, (_, i) => new Friend(l, token(i), `Amigo${i}`));
  f[0].say({ t: 'make' }); for (const x of f.slice(1)) x.say({ t: 'join', code: f[0].room.code });
  return { l, f };
}
const begin = (l: Lobby, f: Friend[]): void => { for (const x of f) x.say({ t: 'ready', on: true }); wait(l, 4 * SECOND); for (const x of f) x.say({ t: 'loaded' }); wait(l, 1); };
const seek = (f: Friend): Friend => f.say({ t: 'find' });
/** Two look for an opponent at once, and find each other. */
const meet = (l: Lobby, a: Friend, b: Friend): void => { draws.push(0, 0.9); seek(a); seek(b); wait(l, 10.2 * SECOND); expect(a.last('go')!.id).toBe(b.last('go')!.id); };
const teams = (r: RoomView): string[] => [0, 1].map(t => r.seats.filter(s => s.team === t).map(s => s.bot ? 'bot' : s.name).join('+'));
const rec = (o: Partial<Rec> = {}): Rec => ({ name: '', look: PLAIN, points: 1000, counted: 20, won: 9, day: 0, met: [], ...o });
/** A lobby whose first searches last so many seconds, and what it knows of each token. */
function table(waits: number[], known: (Rec | null | undefined)[]): { l: Lobby; book: Book; f: Friend[] } {
  const drawn = waits.map(w => (w - 10) / 8), usual = makeRng(3), book = createBook(newCast(0), 0);
  known.forEach((r, i) => { book.learn(keyFor(token(i)), r); });
  const l = createLobby(() => draws.shift() ?? drawn.shift() ?? usual(), book);
  return { l, book, f: known.map((_, i) => new Friend(l, token(i), `Amigo${i}`)) };
}
const foe = (f: Friend) => { const { me, players } = f.last('go')!; return players[1 - me]; };
const member = (book: Book, name: string) => book.cast.members.find(m => m.name === name);
/** Nothing they were told names what only the server may know of an opponent. */
const secret = (f: Friend): void => { const all = JSON.stringify(f.heard); for (const key of ['level', 'bot', 'cast']) expect(all).not.toContain(`"${key}":`); expect(all).not.toMatch(/"id":"c/); };

describe('a room of friends', () => {
  it('opens with a code of four letters, and friends join by it in any case', () => {
    const { l, f: [a] } = party(1); expect(a.room.code).toMatch(/^[A-Z]{4}$/); expect(a.room.mode).toBe('free');
    const b = new Friend(l, token(9), 'Rita').say({ t: 'join', code: ` ${a.room.code.toLowerCase()} ` });
    expect(a.names).toEqual(['Amigo0', 'Rita']); expect(b.room.seats.find(s => s.id === b.room.me)!.name).toBe('Rita'); expect(a.room.seats.map(s => s.host)).toEqual([true, false]);
  });
  it('says why it cannot be entered', () => {
    const { l, f } = party(4), late = new Friend(l, token(9), 'Rita');
    late.say({ t: 'join', code: f[0].room.code }); expect(late.last('no')!.why).toBe('full');
    late.say({ t: 'join', code: 'ZZZZ' }); expect(late.last('no')!.why).toBe('unknown');
    const g = party(2); begin(g.l, g.f); const other = new Friend(g.l, token(8), 'Ana').say({ t: 'join', code: g.f[0].room.code }); expect(other.last('no')!.why).toBe('playing');
  });
  it('opens again, with the same code, for whoever comes by its link after it closed', () => {
    const { l, f: [a] } = party(1), code = a.room.code; l.gone(a); wait(l, 200 * SECOND);
    const b = new Friend(l, token(9), 'Rita').say({ t: 'join', code }); expect(b.last('no')!.why).toBe('unknown');
    b.say({ t: 'join', code: code.toLowerCase(), keep: true }); expect(b.room.code).toBe(code); expect(b.names).toEqual(['Rita']);
    const back = new Friend(l, token(0), 'Amigo0').say({ t: 'join', code, keep: true }); expect(back.names).toEqual(['Rita', 'Amigo0']); expect(b.names).toEqual(['Rita', 'Amigo0']);
  });
  it('is not opened by a link whose code could never be one', () => {
    const l = lobby(); for (const code of ['AEIO', 'BCD', 'BCDFG', '<b>x', '']) { const x = new Friend(l, token(7), 'Rita').say({ t: 'join', code, keep: true }); expect(x.last('no')!.why).toBe('unknown'); expect(x.last('room')).toBeUndefined(); }
  });
  it('starts three seconds after the last of them is ready, and not alone', () => {
    const { l, f: [a, b] } = party(2); a.say({ t: 'ready', on: true }); wait(l, 5 * SECOND); expect(a.last('go')).toBeUndefined();
    b.say({ t: 'ready', on: true }); expect(a.room.count).toBe(3); wait(l, 2 * SECOND); expect(a.last('go')).toBeUndefined(); expect(b.room.count).toBe(1);
    wait(l, 1.2 * SECOND); expect(a.last('go')).toMatchObject({ me: 0, friends: true, players: [{ name: 'Amigo0' }, { name: 'Amigo1' }] }); expect(b.last('go')!.me).toBe(1);
    const alone = party(1); alone.f[0].say({ t: 'ready', on: true }); wait(alone.l, 5 * SECOND); expect(alone.f[0].last('go')).toBeUndefined();
  });
  it('stops the count when somebody changes their mind, arrives or leaves', () => {
    const { l, f: [a, b, c] } = party(3); for (const x of [a, b, c]) x.say({ t: 'ready', on: true });
    b.say({ t: 'ready', on: false }); expect(a.room.count).toBeNull(); b.say({ t: 'ready', on: true }); expect(a.room.count).toBe(3);
    c.say({ t: 'leave' }); expect(a.room.count).toBeNull(); expect(a.room.seats.some(s => s.ready)).toBe(false); wait(l, 5 * SECOND); expect(a.last('go')).toBeUndefined();
  });
  it('lets only the host change how it is played, which clears who was ready', () => {
    const { f: [a, b] } = party(2); b.say({ t: 'ready', on: true }).say({ t: 'mode', mode: 'teams' }); expect(a.room.mode).toBe('free');
    a.say({ t: 'mode', mode: 'teams' }); expect(b.room.mode).toBe('teams'); expect(b.room.seats.some(s => s.ready && !s.bot)).toBe(false);
  });
  it('makes teams of two: two together against bots, a third with a bot, four in pairs', () => {
    for (const [n, want] of [[2, ['Amigo0+Amigo1', 'bot+bot']], [3, ['Amigo0+Amigo1', 'Amigo2+bot']], [4, ['Amigo0+Amigo1', 'Amigo2+Amigo3']]] as const) {
      const { f } = party(n); f[0].say({ t: 'mode', mode: 'teams' }); expect(teams(f[0].room)).toEqual(want);
    }
  });
  it('moves a player to the other team, trading places when it is full', () => {
    const { f } = party(3); f[0].say({ t: 'mode', mode: 'teams' }); const id = (n: string): number => f[0].room.seats.find(s => s.name === n)!.id;
    f[0].say({ t: 'swap', id: id('Amigo1') }); expect(teams(f[0].room)).toEqual(['Amigo0+bot', 'Amigo1+Amigo2']);
    f[0].say({ t: 'swap', id: id('Amigo0') }); expect(teams(f[0].room).map(t => t.split('+').length)).toEqual([2, 2]); expect(teams(f[0].room)[1]).toContain('Amigo0');
  });
  it('takes bots from the host up to four seats, and gives their seat to a friend who arrives', () => {
    const { l, f: [a, b] } = party(2); b.say({ t: 'bots', add: true }); expect(a.room.seats).toHaveLength(2);
    for (let i = 0; i < 5; i++) a.say({ t: 'bots', add: true }); expect(a.room.seats).toHaveLength(4);
    new Friend(l, token(9), 'Rita').say({ t: 'join', code: a.room.code }); expect(a.room.seats.filter(s => s.bot)).toHaveLength(1);
    a.say({ t: 'bots', add: false }); expect(a.names).toEqual(['Amigo0', 'Amigo1', 'Rita']);
  });
  it('passes to the next friend when the host leaves, and closes when empty', () => {
    const { l, f: [a, b] } = party(2), code = a.room.code; a.say({ t: 'leave' }); expect(a.last('out')).toBeTruthy(); expect(b.room.seats).toMatchObject([{ name: 'Amigo1', host: true }]);
    b.say({ t: 'leave' }); expect(new Friend(l, token(9), 'Rita').say({ t: 'join', code }).last('no')!.why).toBe('unknown');
  });
  it('keeps the seat of a friend who goes to another app to share the link', () => {
    const { l, f: [a, b] } = party(2); a.say({ t: 'ready', on: true }); l.gone(a); expect(b.room.seats[0]).toMatchObject({ here: false, ready: false });
    b.say({ t: 'ready', on: true }); wait(l, 60 * SECOND); expect(b.last('go')).toBeUndefined();
    const again = new Friend(l, a.token, 'Amigo0'); expect(again.last('hi')!.back).toBe(true); expect(again.room.code).toBe(b.room.code); expect(b.room.seats[0].here).toBe(true);
    l.gone(again); wait(l, 181 * SECOND); expect(b.names).toEqual(['Amigo1']); expect(b.room.seats[0].host).toBe(true);
  });
  it('lets the host free the seat of somebody absent, and of nobody else', () => {
    const { l, f: [a, b, c] } = party(3); const id = b.room.me; a.say({ t: 'drop', id }); expect(a.names).toHaveLength(3);
    l.gone(b); c.say({ t: 'drop', id }); expect(a.names).toHaveLength(3); a.say({ t: 'drop', id }); expect(a.names).toEqual(['Amigo0', 'Amigo2']);
  });
  it('shows a new name to everyone, and never an insult', () => {
    const { f: [a, b] } = party(2); b.say({ t: 'name', name: 'Zé' }); expect(a.names[1]).toBe('Zé'); b.say({ t: 'name', name: 'merda' }); expect(a.names[1]).toBe('Zé');
  });
  it('tells the first page when the same person opens a second', () => {
    const { l, f: [a, b] } = party(2), again = new Friend(l, b.token, 'Amigo1'); expect(b.last('moved')).toBeTruthy(); expect(b.shut).toBe(true);
    l.gone(b); expect(a.room.seats[1].here).toBe(true); expect(again.room.code).toBe(a.room.code);
  });
});

describe('a match of friends', () => {
  it('sends each their own news every step, and stops when it ends, back in the same room', () => {
    const { l, f } = party(3); begin(l, f); const before = f[2].heard.length; wait(l, 10); expect(f[2].heard.length - before).toBe(10);
    f[0].say({ t: 'do', n: 1, c: { t: 'resign' } }); wait(l, 1); f[1].say({ t: 'do', n: 1, c: { t: 'resign' } }); wait(l, 1);
    for (const x of f) { expect(x.last('s')!.d.end).toMatchObject({ winners: [2] }); expect(x.room.playing).toBe(false); expect(x.room.seats.some(s => s.ready)).toBe(false); }
    const quiet = f[2].heard.filter(m => m.t === 's').length; wait(l, 20); expect(f[2].heard.filter(m => m.t === 's')).toHaveLength(quiet);
    begin(l, f); expect(f[0].heard.filter(m => m.t === 'go')).toHaveLength(2);
  });
  it('is found again by whoever lost the connection, whole', () => {
    const { l, f: [a, b] } = party(2); begin(l, [a, b]); l.gone(b); wait(l, 30 * SECOND);
    const again = new Friend(l, b.token, 'Amigo1'); expect(again.last('go')!.me).toBe(1); const whole = again.last('s')!; expect(whole.d.size).toBe(64); wait(l, 1); expect(again.last('s')!.d.k).toBe(whole.d.k + 1); expect(a.last('s')!.d.end).toBeUndefined();
  });
  it('lets go of whoever leaves the loading, without holding the others up', () => {
    const { l, f } = party(3); for (const x of f) x.say({ t: 'ready', on: true }); wait(l, 3.2 * SECOND);
    f[2].say({ t: 'leave' }); f[0].say({ t: 'loaded' }); f[1].say({ t: 'loaded' }); wait(l, 3); expect(f[0].last('s')!.d.k).toBeGreaterThan(0); expect(f[0].names).toHaveLength(2);
  });
  it('goes on with a bot for the partner of whoever gives up', () => {
    const { l, f } = party(4); f[0].say({ t: 'mode', mode: 'teams' }); begin(l, f); f[0].say({ t: 'do', n: 1, c: { t: 'resign' } }); wait(l, 3);
    expect(f[0].last('left')).toBeTruthy(); expect(f[0].room.playing).toBe(true); expect(f[1].last('s')!.d.end).toBeUndefined();
    expect(new Friend(l, f[0].token, 'Amigo0').last('go')).toBeUndefined();
  });
});

describe('coming back', () => {
  it('says whether there is still a match to go back to', () => {
    const { l, f: [a, b] } = party(2); begin(l, [a, b]); l.gone(b); const back = new Friend(l, b.token, 'Amigo1'); expect(back.last('hi')).toMatchObject({ back: true, playing: true });
    l.gone(back); a.say({ t: 'do', n: 1, c: { t: 'resign' } }); wait(l, 1); const late = new Friend(l, b.token, 'Amigo1'); expect(late.last('hi')).toMatchObject({ back: true, playing: false }); expect(late.room.playing).toBe(false);
  });
  it('goes where they now want to go, without a word of the match they leave', () => {
    const l = lobby(), a = new Friend(l, token(1), 'Ana'), b = new Friend(l, token(2), 'Rui'), host = new Friend(l, token(3), 'Eva').say({ t: 'make' }); meet(l, a, b); for (const x of [a, b]) x.say({ t: 'loaded' }); wait(l, 2); l.gone(b);
    const c = new Friend(l, b.token, 'Rui', { t: 'join', code: host.room.code }); expect(c.last('go')).toBeUndefined(); expect(c.room.code).toBe(host.room.code); wait(l, 1); expect(a.last('s')!.d.end).toMatchObject({ winners: [a.last('go')!.me] });
  });
  it('does not lose the match under way for a dead link', () => {
    const { l, f: [a, b] } = party(2); begin(l, [a, b]); l.gone(b); const c = new Friend(l, b.token, 'Amigo1', { t: 'join', code: 'ZZZZ' });
    expect(c.last('no')).toEqual({ t: 'no', why: 'unknown', back: true }); expect(c.last('go')!.me).toBe(1); wait(l, 2); expect(a.last('s')!.d.end).toBeUndefined();
  });
  it('lets the next friend run the room while the host is away', () => {
    const { l, f: [a, b, c] } = party(3); l.gone(a); expect(b.room.seats.map(s => s.host)).toEqual([false, true, false]); c.say({ t: 'mode', mode: 'teams' }); expect(b.room.mode).toBe('free');
    b.say({ t: 'mode', mode: 'teams' }); expect(b.room.mode).toBe('teams'); const again = new Friend(l, a.token, 'Amigo0'); expect(again.room.seats.map(s => s.host)).toEqual([true, false, false, false]);
    l.gone(again); b.say({ t: 'drop', id: again.room.me }); expect(b.names.filter(n => !n.startsWith('Comp'))).toEqual(['Amigo1', 'Amigo2']);
  });
});

describe('looking for an opponent', () => {
  it('brings two together, with their names, and lets them look again after it', () => {
    const l = lobby(), a = new Friend(l, token(1), 'Ana'), b = new Friend(l, token(2), 'Rui'); meet(l, a, b);
    const at = a.last('go')!.me; expect(b.last('go')!.me).toBe(1 - at); expect(a.last('go')).toMatchObject({ friends: false, mode: 'free' });
    for (const x of [a, b]) expect(x.last('go')!.players.map(p => p.name)).toEqual(at === 0 ? ['Ana', 'Rui'] : ['Rui', 'Ana']);
    a.say({ t: 'loaded' }); b.say({ t: 'loaded' }); wait(l, 2); expect(b.last('s')!.d.k).toBe(2); expect(a.last('room')).toBeUndefined();
    a.say({ t: 'do', n: 1, c: { t: 'resign' } }); wait(l, 1); expect(b.last('s')!.d.end).toMatchObject({ winners: [1 - at] });
    meet(l, a, b); expect(a.heard.filter(m => m.t === 'go')).toHaveLength(2);
  });
  it('forgets whoever stops or loses the connection', () => {
    const l = lobby(), a = new Friend(l, token(1), 'Ana').say({ t: 'find' }).say({ t: 'stop' }), b = new Friend(l, token(2), 'Rui').say({ t: 'find' }); expect(a.last('stopped')).toBeTruthy(); l.gone(b);
    const c = seek(new Friend(l, token(3), 'Eva')); wait(l, 19 * SECOND); for (const x of [a, b]) expect(x.last('go')).toBeUndefined();
    const { me, players } = c.last('go')!; expect(['Ana', 'Rui']).not.toContain(players[1 - me].name); expect(l.size.matches).toBe(1);
  });
  it('makes the leaver of a match of two lose it', () => {
    const l = lobby(), a = new Friend(l, token(1), 'Ana'), b = new Friend(l, token(2), 'Rui'); meet(l, a, b); a.say({ t: 'loaded' }); b.say({ t: 'loaded' }); wait(l, 2);
    a.say({ t: 'leave' }); wait(l, 1); expect(b.last('s')!.d.end).toMatchObject({ winners: [b.last('go')!.me], reason: 'resign' }); expect(l.size).toMatchObject({ matches: 0 });
  });
});

describe('the search, by the server alone', () => {
  /** Seconds until they have an opponent, from now. */
  const until = (l: Lobby, f: Friend): number => { const n = () => f.heard.filter(m => m.t === 'go').length, had = n(); for (let i = 1; i <= 20 * SECOND; i++) { l.tick(); if (n() > had) return i / SECOND; } return Infinity; };

  it('gives one alone an opponent of the cast, who looks like anyone', () => {
    const orders = new Set<number>();
    for (let seed = 1; seed <= 30; seed++) {
      const book = createBook(newCast(0), 0); book.learn(keyFor(token(0)), rec());
      const l = createLobby(makeRng(seed), book), a = seek(new Friend(l, token(0), 'Ana')), took = until(l, a); expect(took).toBeGreaterThanOrEqual(10); expect(took).toBeLessThanOrEqual(18.1);
      const go = a.last('go')!, m = member(book, foe(a).name)!; orders.add(go.me);
      expect(foe(a)).toEqual({ name: m.name, team: 1 - go.me, look: m.look, civ: m.civ, league: leagueOf(m.points) }); expect(Object.keys(go.players[go.me]).sort()).toEqual(Object.keys(foe(a)).sort());
      expect(go.players[go.me].league).toBe('bronze'); expect(go).toMatchObject({ friends: false, mode: 'free' }); secret(a);
      expect(Math.abs(m.points - 1000)).toBeLessThan(100); expect(l.size.matches).toBe(1);
    }
    expect([...orders].sort()).toEqual([0, 1]);
  });
  it('brings together two who look at once when the first of their waits is over', () => {
    for (const waits of [[11, 14], [14, 11]]) {
      const { l, f: [a, b] } = table(waits, [rec(), rec()]); seek(a); seek(b); expect(until(l, a)).toBe(11); expect(foe(a).name).toBe('Amigo1'); expect(foe(b).name).toBe('Amigo0'); expect(l.size.matches).toBe(1);
    }
  });
  it('takes as long to find a person as to find one of the cast, whoever began first', () => {
    const book = createBook(newCast(0), 0); for (const i of [0, 1]) book.learn(keyFor(token(i)), rec());
    for (const late of [0, 3]) {
      const took: [number, number][] = [];
      for (let seed = 1; seed <= 1000; seed++) {
        const l = createLobby(makeRng(seed), book), [a, b] = [0, 1].map(i => new Friend(l, token(i), `Amigo${i}`)), at = [NaN, NaN]; seek(a);
        for (let i = 0; i <= 22 * SECOND && !(at[0] >= 0 && at[1] >= 0); i++) { if (i === late * SECOND) seek(b); if (i) l.tick(); [a, b].forEach((x, n) => { if (isNaN(at[n]) && x.last('go')) at[n] = (i - n * late * SECOND) / SECOND; }); }
        for (const t of at) { expect(t).toBeGreaterThanOrEqual(10); expect(t).toBeLessThanOrEqual(18); }
        if (a.last('go')!.id === b.last('go')!.id) took.push([at[0], at[1]]);
      }
      if (late) expect(took.length).toBeGreaterThan(800); else expect(took).toHaveLength(1000);
      expect(took.filter(t => t[1] === ranking.queue.least).length / took.length).toBeLessThan(0.05);
      if (!late) for (let from = 10; from < 18; from++) expect(took.some(([t]) => t >= from && t <= from + 1)).toBe(true);
    }
  }, 60000);
  it('stretches a wait to some moment after whoever came later has waited ten seconds', () => {
    for (const [came, luck, joined] of [[3, 0, 13], [3, 0.5, 15.5], [3, 0.99, 18], [5.5, 0.4, 16.5]]) {
      const { l, f: [a, b] } = table([11, 18], [rec(), rec()]); seek(a); wait(l, came * SECOND); draws.push(1, luck); seek(b);
      expect(until(l, a)).toBeCloseTo(joined - came); expect(foe(a).name).toBe('Amigo1'); expect(foe(b).name).toBe('Amigo0');
    }
  });
  it('leaves a wait alone that ends late enough as it is', () => {
    const { l, f: [a, b] } = table([14, 18], [rec(), rec()]); seek(a); wait(l, 3 * SECOND); seek(b); expect(until(l, a)).toBe(11); expect(foe(a).name).toBe('Amigo1');
  });
  it('does not stretch it past eighteen seconds: the later one goes on waiting', () => {
    const { l, book, f: [a, b] } = table([12, 13], [rec(), rec()]); seek(a); wait(l, 8.5 * SECOND); seek(b);
    expect(until(l, a)).toBe(3.5); expect(member(book, foe(a).name)).toBeDefined(); expect(b.last('go')).toBeUndefined();
    expect(until(l, b)).toBeCloseTo(9.5); expect(member(book, foe(b).name)).toBeDefined();
  });
  it('gives the cast at the end of a stretch when the one it was for stops looking', () => {
    const { l, book, f: [a, b] } = table([11], [rec(), rec()]); seek(a); wait(l, 5 * SECOND); draws.push(1, 0.5); seek(b); wait(l, 7 * SECOND); expect(a.last('go')).toBeUndefined();
    b.say({ t: 'stop' }); expect(until(l, a)).toBe(4.5); expect(member(book, foe(a).name)).toBeDefined();
  });
  it('brings together two far apart in points no later, but picks the closest', () => {
    const far = table([15, 16], [rec(), rec({ points: 1400 })]); seek(far.f[0]); seek(far.f[1]); expect(until(far.l, far.f[0])).toBe(15); expect(foe(far.f[0]).name).toBe('Amigo1');
    const { l, f } = table([13, 14, 14], [rec(), rec({ points: 1100 }), rec({ points: 1050 })]); for (const x of f) seek(x); expect(until(l, f[0])).toBe(13); expect(foe(f[0]).name).toBe('Amigo2'); expect(f[1].last('go')).toBeUndefined();
  });
  it('brings two people together even in the first match ever of one, or of both', () => {
    for (const recs of [[null, rec()], [rec(), null], [null, null]]) {
      const { l, f: [a, b] } = table([12, 12], recs); seek(a); wait(l, 3 * SECOND); seek(b); wait(l, 19 * SECOND);
      expect(foe(a).name).toBe('Amigo1'); expect(foe(b).name).toBe('Amigo0'); expect(l.size.matches).toBe(1);
    }
  });
  it('gives the first match ever to the weakest of the cast when nobody else is looking', () => {
    const { l, book, f: [a] } = table([12], [null]); seek(a); wait(l, 19 * SECOND);
    expect(member(book, foe(a).name)!.level).toBe(0); expect(a.last('go')!.players[a.last('go')!.me].league).toBe('bronze');
  });
  it('gives somebody else of the cast in every match, even to whoever has no record', () => {
    const { l, f: [a] } = table([], [undefined]), met: string[] = [];
    for (let i = 0; i < 12; i++) { seek(a); wait(l, 19 * SECOND); met.push(foe(a).name); a.say({ t: 'leave' }); wait(l, 1); }
    expect(new Set(met).size).toBe(12);
  });
  it('goes by how good the phone says opponents should be, for whoever has no record', () => {
    for (const level of [0, 4, 99, -3, 'x', NaN]) {
      const book = createBook(newCast(0), 0), l = createLobby(makeRng(5), book), heard: ToPage[] = [], line: Line = { send: m => { heard.push(m); }, close() { /* nothing to close */ } };
      l.hear(line, { t: 'hi', v: PROTOCOL, token: token(1), name: 'Rita', level }); l.hear(line, { t: 'find' }); wait(l, 20 * SECOND);
      const go = heard.find(m => m.t === 'go')!, m = member(book, go.players[1 - go.me].name)!; expect(m).toBeDefined();
      if (level === 0 || level === -3) expect(m.level).toBe(0); if (level === 4) expect(Math.abs(m.points - ranking.cast.home[4])).toBeLessThan(200); if (level === 99) expect(m.points).toBeGreaterThan(1350);
    }
  });
  it('shows a league for a person still to be placed, as for anyone', () => {
    const { l, f: [a, b] } = table([], [rec(), rec({ counted: 2, points: 1060 })]); expect(b.last('hi')!.rank!.league).toBeNull(); meet(l, a, b); expect(foe(a).league).toBe('silver'); expect(foe(b).league).toBe('bronze');
  });
  it('is over once they stop', () => {
    const { l, f: [a] } = table([11], [rec()]); seek(a); wait(l, 3 * SECOND); a.say({ t: 'stop' }); expect(a.last('stopped')).toBeDefined(); expect(until(l, a)).toBe(Infinity); expect(l.size.matches).toBe(0);
  });
  it('is one search and one match for a person with the page open twice', () => {
    for (const then of [undefined, { t: 'find' }] as const) {
      const { l, f: [a] } = table([6, 6], [rec()]); seek(a); wait(l, 3 * SECOND);
      const b = new Friend(l, a.token, 'Amigo0', then); expect(a.last('moved')).toBeDefined(); expect(a.shut).toBe(true); l.gone(a); if (!then) seek(b);
      wait(l, 20 * SECOND); expect(a.last('go')).toBeUndefined(); expect(b.heard.filter(m => m.t === 'go')).toHaveLength(1); expect(l.size.matches).toBe(1);
    }
  });
  it('does not drag a page just opened into the search of another', () => {
    const { l, f: [a] } = table([11], [rec()]); seek(a); const b = new Friend(l, a.token, 'Amigo0'); wait(l, 20 * SECOND); expect(b.last('go')).toBeUndefined();
  });
  it('plays on with whoever could not be read, as with anyone', () => {
    const { l, book, f: [a, b] } = table([12, 12, 12], [undefined, rec()]); seek(a); wait(l, 12 * SECOND); expect(member(book, foe(a).name)!.level).toBeGreaterThan(0); expect(a.last('go')!.players[a.last('go')!.me].league).toBe('bronze');
    a.say({ t: 'leave' }); wait(l, 1); meet(l, a, b);
  });
  it('waits for one of the cast to load, as it would for a person', () => {
    const [soonest, latest] = ranking.cast.loads.first, took: number[] = [];
    for (let seed = 1; seed <= 40; seed++) {
      const book = createBook(newCast(0), 0); book.learn(keyFor(token(0)), rec());
      const l = createLobby(makeRng(seed), book), a = seek(new Friend(l, token(0), 'Ana')), k = () => a.last('s')!.d.k; until(l, a); a.say({ t: 'loaded' });
      let steps = 0; while (k() === 0 && steps < 100) { l.tick(); steps++; }
      took.push(steps / SECOND); wait(l, 5); expect(k()).toBe(6);
    }
    expect(Math.min(...took)).toBeGreaterThanOrEqual(soonest); expect(Math.max(...took)).toBeLessThanOrEqual(latest + 0.2); expect(Math.max(...took) - Math.min(...took)).toBeGreaterThan((latest - soonest) / 2);
    // A person's page shows for this long whom it found, before it says that it has loaded.
    expect(soonest).toBeGreaterThan(FOUND_FOR);
  });
  it('does not start while one of the cast loads because the player went away, nor later because they never load', () => {
    const { l, f: [a, b] } = table([10], [rec(), null]), k = (x: Friend) => x.last('s')!.d.k; seek(a); wait(l, 10 * SECOND); l.gone(a); wait(l, 1 * SECOND); a.back(); expect(k(a)).toBe(0);
    draws.push(0); seek(b); wait(l, 10 * SECOND); expect(b.last('go')).toBeDefined(); wait(l, online.loading * SECOND - 2); expect(k(b)).toBe(0); wait(l, 3); expect(k(b)).toBeGreaterThan(0);
  });
  it('takes a second search in a match for a page that missed its start', () => {
    const { l, f: [a, b] } = table([], [rec(), rec()]); meet(l, a, b); const go = a.last('go')!, n = () => a.heard.filter(m => m.t === 'go').length;
    seek(a); expect(n()).toBe(2); expect(a.last('go')).toEqual(go); expect(a.last('s')!.d.size).toBe(64); expect(l.size.matches).toBe(1);
    l.gone(a); const again = new Friend(l, a.token, 'Amigo0', { t: 'find' }); expect(again.heard.filter(m => m.t === 'go')).toEqual([go]);
    for (const x of [again, b]) x.say({ t: 'loaded' }); wait(l, 19 * SECOND); expect(b.last('s')!.d.end).toBeUndefined(); expect(again.heard.filter(m => m.t === 'go')).toHaveLength(1);
  });
  it('says no when the server is full, and leaves them with no match', () => {
    const n = online.duels * 2 + 1, { l, f } = table([], Array.from({ length: n }, () => null)); for (const x of f) seek(x); wait(l, 19 * SECOND);
    const out = f.filter(x => !x.last('go')); expect(l.size.matches).toBe(online.duels); expect(out).toHaveLength(1); expect(out[0].heard.filter(m => m.t === 'no')).toEqual([{ t: 'no', why: 'busy', back: false }]);
    f.find(x => x.last('go'))!.say({ t: 'leave' }); wait(l, 19 * SECOND); expect(out[0].last('go')).toBeUndefined();
  });
  it('shares its room between matches of friends, which weigh more, and those of Jogar', () => {
    /** Two friends of their own, who start a match if there is room. */
    const friends = (l: Lobby, n: number): Friend[] => { const f = [0, 1].map(i => new Friend(l, token(100 + n * 2 + i), `Sala${n}${i}`)); f[0].say({ t: 'make' }); f[1].say({ t: 'join', code: f[0].room.code }); begin(l, f); return f; };
    const full = lobby(), all = Array.from({ length: online.matches + 1 }, (_, n) => friends(full, n)[0]);
    expect(full.size.matches).toBe(online.matches); expect(all.at(-1)!.last('go')).toBeUndefined(); expect(all.at(-1)!.last('no')).toMatchObject({ why: 'busy', back: true });
    // Three quarters of the room are taken by friends: a quarter is left for Jogar, and then nothing for anybody.
    const rooms = online.matches * 3 / 4, left = online.duels / 4, { l, f } = table([], Array.from({ length: left * 2 + 1 }, () => null));
    for (let n = 0; n < rooms; n++) friends(l, n);
    for (const x of f) seek(x); wait(l, 19 * SECOND); expect(l.size.matches).toBe(rooms + left); const out = f.filter(x => !x.last('go')); expect(out).toHaveLength(1); expect(out[0].last('no')!.why).toBe('busy');
    expect(friends(l, rooms)[0].last('no')!.why).toBe('busy');
    // One of Jogar less is room for another such, not for a room.
    f.find(x => x.last('go'))!.say({ t: 'leave' }); wait(l, 2); expect(friends(l, rooms + 1)[0].last('go')).toBeUndefined(); seek(out[0]); wait(l, 19 * SECOND); expect(out[0].last('go')).toBeDefined();
  });
  it('puts one of the cast in several matches at once', () => {
    const { l, book, f } = table([], Array.from({ length: 16 }, () => null)); for (const x of f) { seek(x); wait(l, 19 * SECOND); }
    expect(f.every(x => member(book, foe(x).name)!.level === 0)).toBe(true); expect(new Set(f.map(x => foe(x).name)).size).toBeLessThan(f.length);
  }, 30000);
  it('shows the same league after a break, whatever the cast did meanwhile', () => {
    const { l, book, f: [a] } = table([11], [rec()]); seek(a); wait(l, 11 * SECOND); const before = a.last('go')!; member(book, foe(a).name)!.points = 3000;
    l.gone(a); expect(new Friend(l, a.token, 'Amigo0').last('go')).toEqual(before);
  });
  it('goes on while the player is away, and a rematch between two does as well', () => {
    const { l, f: [a, b] } = table([], [rec(), rec()]), tick = (x: Friend) => x.last('s')!.d.k; meet(l, a, b);
    const play = (): void => { for (const x of [a, b]) x.say({ t: 'loaded' }); wait(l, 1); const k = tick(a); l.gone(a); l.gone(b); wait(l, 5 * SECOND); a.back(); b.back(); expect(tick(a)).toBeGreaterThanOrEqual(k + 5 * SECOND); };
    play(); a.say({ t: 'do', n: 1, c: { t: 'resign' } }); wait(l, 1); a.say({ t: 'again' }); b.say({ t: 'again' }); expect(a.heard.filter(m => m.t === 'go').length).toBeGreaterThan(2); play();
  });
  it('tells each where they stand, or nothing when they could not be read', () => {
    const { book, f: [a, b, c] } = table([], [rec({ points: 1210 }), null, undefined]);
    expect(a.last('hi')!.rank).toEqual(standing(rec({ points: 1210 }))); expect(b.last('hi')!.rank).toEqual({ points: 1000, league: null, left: 5, next: null }); expect(c.last('hi')!.rank).toBeNull();
    const look = { ...PLAIN, color: 'purple' }; a.say({ t: 'name', name: 'Zé' }).say({ t: 'as', look }); expect(book.of(keyFor(a.token))).toMatchObject({ name: 'Zé', look });
  });
  it('knows somebody by the token when given no key, and drops them from the book with the rest', () => {
    const book = createBook(newCast(0), 0), l = createLobby(makeRng(3), book), heard: ToPage[] = [], line: Line = { send: m => { heard.push(m); }, close() {} }; book.learn(token(0), rec());
    l.hear(line, { t: 'hi', v: PROTOCOL, token: token(0), name: 'Ana' }); expect(heard[0]).toMatchObject({ t: 'hi', rank: { points: 1000 } }); l.gone(line); wait(l, 200 * SECOND); expect(book.of(token(0))).toBeNull();
  });
});

describe('the points of a match', () => {
  /** What one was told their matches did to their points. */
  const told = (f: Friend) => f.heard.filter(m => m.t === 'rated');
  const load = (l: Lobby, ...f: Friend[]): void => { for (const x of f) x.say({ t: 'loaded' }); wait(l, 1); };
  const finish = (l: Lobby, f: Friend, how: 'resign' | 'leave'): void => { f.say(how === 'leave' ? { t: 'leave' } : { t: 'do', n: 1, c: { t: 'resign' } }); wait(l, 2); };
  const of = (book: Book, f: Friend): Rec => book.of(keyFor(f.token))!;
  /** Somebody in a match against one of the cast, which has begun. */
  function solo(known: Rec | null | undefined) {
    const { l, book, f: [a] } = table([10], [known]); seek(a); wait(l, 10 * SECOND); a.say({ t: 'loaded' }); wait(l, 7 * SECOND); expect(a.last('s')!.d.k).toBeGreaterThan(0);
    return { l, book, a, foe: member(book, foe(a).name)! };
  }
  /** Two in a match, which has begun. */
  function duo(...known: [Rec | null | undefined, Rec | null | undefined]) { const { l, book, f: [a, b] } = table([], known); meet(l, a, b); load(l, a, b); return { l, book, a, b }; }

  it('move for both when the player resigns against the cast', () => {
    const { l, book, a, foe: m } = solo(null), was = m.points; book.changed(); wait(l, 300 * SECOND); expect(told(a)).toEqual([]); finish(l, a, 'resign');
    const [{ before, after, why }] = told(a); expect(told(a)).toHaveLength(1); expect(why).toBeUndefined(); expect(before).toEqual({ points: 1000, league: null, left: 5, next: null });
    expect(after.points).toBeLessThan(before.points); expect(after.left).toBe(before.left - 1); expect(after).toEqual(standing(of(book, a)));
    expect(m.points).toBeGreaterThan(was); expect(book.changed()).toMatchObject({ cast: true, recs: [{ rec: { counted: 1, won: 0 } }] }); secret(a);
  });
  it('move as much up as down between two people, after the end is on their screens', () => {
    const { l, book, a, b } = duo(rec(), rec({ points: 1100 })); wait(l, 130 * SECOND); finish(l, a, 'resign');
    const [x] = told(a), [y] = told(b); for (const f of [a, b]) { expect(told(f)).toHaveLength(1); expect(f.heard.findIndex(m => m.t === 's' && !!m.d.end)).toBeLessThan(f.heard.findIndex(m => m.t === 'rated')); secret(f); }
    expect(x.after.points).toBeLessThan(1000); expect(y.after.points - 1100).toBe(1000 - x.after.points); expect(of(book, b)).toMatchObject({ points: y.after.points, counted: 21, won: 10 });
  });
  it('are not won in a match given up within two minutes, but are lost', () => {
    const { l, book, a, b } = duo(rec(), rec()); wait(l, 60 * SECOND); finish(l, a, 'resign');
    expect(told(b)).toEqual([{ t: 'rated', before: standing(rec()), after: standing(rec()), why: 'short' }]); expect(of(book, b).counted).toBe(20);
    expect(told(a)).toHaveLength(1); expect(told(a)[0].after.points).toBeLessThan(1000); expect(told(a)[0].why).toBeUndefined();
  });
  it('stay out of a room of friends, and of its rematch', () => {
    const { l, f } = party(2); for (let i = 1; i <= 2; i++) { begin(l, f); expect(f[0].heard.filter(m => m.t === 'go')).toHaveLength(i); finish(l, f[0], 'resign'); }
    for (const x of f) expect(told(x)).toEqual([]);
  });
  it('move in three matches a day against the same opponent, and again the next day', () => {
    const { l, book, a, b } = duo(rec(), rec()); finish(l, a, 'resign');
    const rematch = (): void => { a.say({ t: 'again' }); b.say({ t: 'again' }); load(l, a, b); finish(l, a, 'resign'); };
    rematch(); rematch(); expect(told(a).map(m => m.why)).toEqual([undefined, undefined, undefined]); const { points } = of(book, a);
    rematch(); for (const x of [a, b]) { const m = told(x)[3]; expect(m.why).toBe('same'); expect(m.after).toEqual(m.before); } expect(of(book, a)).toMatchObject({ points, counted: 23 });
    book.today(1); rematch(); expect(told(a)[4].why).toBeUndefined(); expect(of(book, a).points).toBeLessThan(points); expect(told(a)).toHaveLength(5);
  });
  it('are lost, once, by whoever stays away three minutes', () => {
    const { l, book, a, foe: m } = solo(rec()), was = m.points; book.changed(); l.gone(a); wait(l, 60 * SECOND); expect(l.size.matches).toBe(1); expect(of(book, a).counted).toBe(20);
    wait(l, 121 * SECOND); expect(l.size).toMatchObject({ matches: 0, people: 0 }); expect(told(a)).toEqual([]); expect(m.points).toBeGreaterThan(was);
    book.learn(keyFor(a.token), null); const now = { ...of(book, a) }; expect(now).toMatchObject({ counted: 21, won: 9 }); expect(now.points).toBeLessThan(1000);
    const again = new Friend(l, a.token, 'Amigo0'); expect(again.last('hi')).toMatchObject({ playing: false, rank: standing(now) }); expect(again.last('go')).toBeUndefined();
    const theirs = m.points; wait(l, 60 * SECOND); expect(of(book, a)).toEqual(now); expect(m.points).toBe(theirs); expect(told(again)).toEqual([]);
  });
  it('wait for whoever is back in time', () => {
    const { l, book, a } = solo(rec()); l.gone(a); wait(l, 100 * SECOND); const again = new Friend(l, a.token, 'Amigo0'); expect(again.last('go')).toEqual(a.last('go'));
    const k = again.last('s')!.d.k; wait(l, 100 * SECOND); expect(again.last('s')!.d.k).toBe(k + 100 * SECOND); expect(told(again)).toEqual([]); expect(of(book, a)).toMatchObject({ points: 1000, counted: 20 });
  });
  it('are lost at once by whoever leaves, against the cast or a person', () => {
    const { l, book, a } = solo(rec()); a.say({ t: 'leave' }); expect(told(a)).toHaveLength(1); expect(of(book, a).counted).toBe(21); const { points } = of(book, a); expect(points).toBeLessThan(1000);
    wait(l, 5); expect(l.size.matches).toBe(0); expect(told(a)).toHaveLength(1); expect(of(book, a).points).toBe(points);
    const two = duo(rec(), rec()); wait(two.l, 130 * SECOND); two.a.say({ t: 'leave' }); expect(told(two.a)).toHaveLength(1); const now = [two.a, two.b].map(f => of(two.book, f).points); expect(now[0]).toBeLessThan(1000); expect(now[1]).toBeGreaterThan(1000);
    two.b.say({ t: 'leave' }); wait(two.l, 5); for (const f of [two.a, two.b]) expect(told(f)).toHaveLength(1); expect([two.a, two.b].map(f => of(two.book, f).points)).toEqual(now);
  });
  it('are not won by whoever was away when the other left or resigned, who hears of it on coming back', () => {
    for (const how of ['leave', 'resign'] as const) {
      const { l, book, a, b } = duo(rec(), rec()); wait(l, 130 * SECOND); l.gone(b); wait(l, 20 * SECOND); finish(l, a, how);
      expect(of(book, a).points).toBeLessThan(1000); expect(of(book, b)).toMatchObject({ points: 1000, counted: 20, won: 9 }); expect(told(b)).toEqual([]);
      b.back(); wait(l, 2); expect(told(b)).toEqual([]); expect(b.last('hi')!.rank).toEqual(standing(rec()));
    }
  });
  it('are never won by a page that only says who it is and looks for a match', () => {
    // Against the cast: whatever the stand-in does with the place, over many matches.
    let ends = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const book = createBook(newCast(0), 0); book.learn(keyFor(token(0)), rec()); for (const m of book.cast.members) m.level = 0;
      const l = createLobby(makeRng(seed), book), a = seek(new Friend(l, token(0), 'Ana')); while (!a.last('go')) l.tick(); while (l.size.matches) l.tick();
      for (const m of told(a)) { ends++; expect(m.after.points).toBeLessThanOrEqual(m.before.points); } expect(of(book, a)).toMatchObject({ won: 9 }); expect(of(book, a).points).toBeLessThanOrEqual(1000);
    }
    expect(ends).toBe(6);
    // Against a person who gives up, either way.
    for (const how of ['leave', 'resign'] as const) {
      const { l, book, f: [a, b] } = table([], [rec(), rec()]); meet(l, a, b); b.say({ t: 'loaded' }); wait(l, 160 * SECOND); finish(l, b, how);
      expect(told(a)).toEqual([{ t: 'rated', before: standing(rec()), after: standing(rec()), why: 'away' }]); expect(of(book, a)).toMatchObject({ points: 1000, counted: 20 }); expect(of(book, b).points).toBeLessThan(1000);
    }
  }, 120_000);
  it('are won by whoever takes their place back from the stand-in before the end', () => {
    for (const how of ['leave', 'resign'] as const) {
      const { l, book, f: [a, b] } = table([], [rec(), rec()]); meet(l, a, b); b.say({ t: 'loaded' }); wait(l, 160 * SECOND); a.say({ t: 'loaded' }); wait(l, 2); finish(l, b, how); expect(of(book, a).points).toBeGreaterThan(1000);
    }
  });
  it('are lost by the first to go when both stay away', () => {
    const { l, book, a, b } = duo(rec(), rec()); l.gone(b); wait(l, 1); l.gone(a); wait(l, 179.5 * SECOND); expect(of(book, b).counted).toBe(20); wait(l, 5 * SECOND);
    expect(l.size).toMatchObject({ matches: 0, people: 0 }); expect(book.changed().recs.filter(x => x.rec.counted > 20).map(x => x.key)).toEqual([keyFor(b.token)]);
  });
  it('stay as they were for a player who could not be read, while the cast against them moves as a person would', () => {
    const { l, a, foe: m } = solo(undefined), was = m.points; wait(l, 130 * SECOND); finish(l, a, 'resign');
    const [x] = told(a); expect(told(a)).toHaveLength(1); expect(x.why).toBe('off'); expect(x.after).toEqual(x.before); expect(m.points).toBeGreaterThan(was);
  });
  it('move as usual for a player whose opponent could not be read, with no word of it', () => {
    const { l, book, a, b } = duo(rec(), undefined); wait(l, 130 * SECOND); finish(l, b, 'resign'); const { points } = of(book, a); expect(points).toBeGreaterThan(1000);
    expect(told(a)).toEqual([{ t: 'rated', before: standing(rec()), after: standing(rec({ points })) }]);
    const [y] = told(b); expect(told(b)).toHaveLength(1); expect(y.why).toBe('off'); expect(y.after).toEqual(y.before);
  });
});

describe('leaving the table', () => {
  const unplaced = { points: ranking.start, league: null, left: ranking.placement, next: null };
  it('wipes what is kept of them, who start again as new', () => {
    const { l, book, f: [a] } = table([], [rec({ points: 1300 })]); a.say({ t: 'forget' });
    expect(a.last('forgot')).toEqual({ t: 'forgot' }); expect(book.forgotten).toEqual([keyFor(a.token)]);
    l.gone(a); expect(a.back().last('hi')!.rank).toEqual(unplaced);
  });
  it('is not done in the middle of a search or of a match', () => {
    const { l, book, f: [a] } = table([10], [rec({ points: 1300 })]);
    const refused = (): void => { const had = a.heard.length; a.say({ t: 'forget' }); expect(a.heard).toHaveLength(had); expect(book.forgotten).toEqual([]); expect(book.of(keyFor(a.token))!.points).toBe(1300); };
    seek(a); refused(); wait(l, 10 * SECOND); expect(a.last('go')).toBeDefined(); refused();
  });
});

describe('the server itself', () => {
  it('survives any nonsense, and does nothing for whoever has not said who they are', () => {
    const l = lobby(), heard: ToPage[] = [], line: Line = { send: m => { heard.push(m); }, close() {} };
    for (const m of [null, 1, 'x', [], {}, { t: 'make' }, { t: 'hi' }, { t: 'hi', v: 1, token: 5, name: {} }, { t: 'join', code: {} }]) l.hear(line, m);
    expect(l.size).toMatchObject({ rooms: 0 });
    const { l: k, f: [a] } = party(1); for (const m of [null, {}, { t: 'join' }, { t: 'join', code: 9 }, { t: 'mode', mode: 'x' }, { t: 'swap', id: 'a' }, { t: 'ready', on: 'yes' }, { t: 'do' }, { t: 'loaded' }, { t: '__proto__' }, { t: 'drop', id: a.room.me }]) k.hear(a, m);
    expect(a.names).toEqual(['Amigo0']);
  });
  it('asks an old page to load again', () => { for (const v of [4, 7, PROTOCOL + 1]) { const l = lobby(), heard: ToPage[] = []; l.hear({ send: m => { heard.push(m); }, close() {} }, { t: 'hi', v, token: token(1), name: 'A' }); expect(heard).toEqual([{ t: 'no', why: 'version', back: false }]); } });
  it('takes nobody in without a name, but keeps the one they had', () => {
    const l = lobby(), a = new Friend(l, token(1), ''); expect(a.last('no')).toEqual({ t: 'no', why: 'name', back: false }); expect(a.last('hi')).toBeUndefined(); expect(l.size.people).toBe(0);
    a.say({ t: 'hi', v: PROTOCOL, token: token(1), name: 'Rita' }); expect(a.last('hi')!.name).toBe('Rita');
    const again = new Friend(l, token(1), ''); expect(again.last('hi')!.name).toBe('Rita');
  });
  it('forgets people who are gone', () => { const { l, f } = party(4); f.forEach(x => l.gone(x)); wait(l, 200 * SECOND); expect(l.size).toEqual({ rooms: 0, matches: 0, people: 0 }); });
});

describe('a rematch', () => {
  const pair = () => {
    const l = lobby(), a = new Friend(l, token(1), 'Ana'), b = new Friend(l, token(2), 'Rui'); meet(l, a, b);
    a.say({ t: 'loaded' }); b.say({ t: 'loaded' }); wait(l, 2); a.say({ t: 'do', n: 1, c: { t: 'resign' } }); wait(l, 2);
    return { l, a, b, first: a.last('go')!.id, names: a.last('go')!.players.map(p => p.name) };
  };
  it('begins as soon as both want it, with the same two', () => {
    const { l, a, b, first, names } = pair(); expect(l.size.matches).toBe(0);
    a.say({ t: 'again' }); expect(b.last('wants')).toBeDefined(); expect(a.last('wants')).toBeUndefined(); expect(a.last('go')!.id).toBe(first);
    b.say({ t: 'again' }); expect(a.last('go')!.id).not.toBe(first); expect(b.last('go')!.id).toBe(a.last('go')!.id); expect(b.last('go')!.players.map(p => p.name).sort()).toEqual(names.sort());
  });
  it('is off once the other leaves, loses the line or looks for somebody else', () => {
    for (const go of [(l: Lobby, b: Friend) => { b.say({ t: 'leave' }); }, (l: Lobby, b: Friend) => { l.gone(b); }, (_: Lobby, b: Friend) => { b.say({ t: 'find' }); }]) {
      const { l, a, b, first } = pair(); go(l, b); expect(a.last('alone')).toBeDefined(); a.say({ t: 'again' }); wait(l, 5); expect(a.last('go')!.id).toBe(first);
    }
  });
  it('is not there for whoever walked out of the match', () => {
    const l = lobby(), a = new Friend(l, token(1), 'Ana'), b = new Friend(l, token(2), 'Rui'); meet(l, a, b); a.say({ t: 'loaded' }); b.say({ t: 'loaded' }); wait(l, 2);
    a.say({ t: 'leave' }); wait(l, 2); expect(b.last('alone')).toBeDefined();
  });
  it('among friends starts from the room, even when asked for before the others are back', () => {
    const { l, f } = party(2); begin(l, f); f[0].say({ t: 'do', n: 1, c: { t: 'resign' } }); wait(l, 2); const first = f[0].last('go')!.id;
    f[0].say({ t: 'ready', on: true }); f[1].say({ t: 'ready', on: true }); wait(l, 4 * SECOND); expect(f[1].last('go')!.id).not.toBe(first);
  });
});

// Hundreds of matches to a test: long on a busy machine.
describe('a rematch against the cast', { timeout: 30_000 }, () => {
  const SEEDS = 200, goes = (f: Friend) => f.heard.filter(m => m.t === 'go');
  /** Somebody who has just resigned to one of the cast, all of it drawn from `seed`. */
  function after(seed: number) {
    const book = createBook(newCast(0), 0); book.learn(keyFor(token(0)), rec());
    const l = createLobby(makeRng(seed), book), a = seek(new Friend(l, token(0), 'Ana')); while (!a.last('go')) l.tick();
    const lose = (): void => { a.say({ t: 'loaded' }); while (!a.last('s')!.d.k) l.tick(); a.say({ t: 'do', n: 1, c: { t: 'resign' } }); while (l.size.matches) l.tick(); };
    lose(); return { l, book, a, lose };
  }
  /** What comes in so many seconds, besides the news of a match, and when; no more than `most` of it. */
  function listen(l: Lobby, a: Friend, seconds: number, most = Infinity): { t: ToPage['t']; at: number }[] {
    const out: { t: ToPage['t']; at: number }[] = [];
    for (let i = 1, n = a.heard.length; i <= seconds * SECOND && out.length < most; i++) { l.tick(); for (; n < a.heard.length; n++) if (a.heard[n].t !== 's') out.push({ t: a.heard[n].t, at: i / SECOND }); }
    return out;
  }
  /** The same, against one who does this when left alone. */
  function facing(what: 'wants' | 'alone') { for (let seed = 1; seed <= SEEDS; seed++) { const { l, a } = after(seed); if (listen(l, a, 25, 1)[0]?.t === what) return after(seed); } throw new Error(`none ${what}`); }

  it('is asked for by some of them, while others leave and the rest say nothing', () => {
    const heard = Array.from({ length: SEEDS }, (_, i) => { const { l, a } = after(i + 1); expect(a.heard.at(-1)!.t).toBe('rated'); const all = listen(l, a, 30); expect(all.length).toBeLessThanOrEqual(1); secret(a); return all[0]; });
    const wants = heard.filter(x => x?.t === 'wants'), alone = heard.filter(x => x?.t === 'alone'); expect(heard.filter(Boolean)).toHaveLength(wants.length + alone.length);
    expect(Math.abs(wants.length / SEEDS - 0.35)).toBeLessThan(0.1); expect(Math.abs(alone.length / SEEDS - 0.2)).toBeLessThan(0.1);
    for (const x of wants) { expect(x.at).toBeGreaterThanOrEqual(2); expect(x.at).toBeLessThanOrEqual(6); } for (const x of alone) { expect(x.at).toBeGreaterThanOrEqual(7); expect(x.at).toBeLessThanOrEqual(20); }
  });
  it('is agreed to by most of them after a moment, by the same one', () => {
    let refused = 0; const seats = new Set<boolean>();
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { l, a, book } = after(seed), first = a.last('go')!, was = foe(a); a.say({ t: 'again' }).say({ t: 'again' }); expect(goes(a)).toHaveLength(1);
      const all = listen(l, a, 30, 1); expect(all).toHaveLength(1); expect(all[0].at).toBeGreaterThanOrEqual(1.2); expect(all[0].at).toBeLessThanOrEqual(7); secret(a);
      if (all[0].t === 'alone') { refused++; continue; }
      expect(all[0].t).toBe('go'); const go = a.last('go')!; expect(go.id).not.toBe(first.id); expect(go).toMatchObject({ friends: false, mode: 'free' }); seats.add(go.me === first.me);
      expect(foe(a)).toEqual({ ...was, team: 1 - go.me, league: leagueOf(member(book, was.name)!.points) });
    }
    expect(Math.abs(refused / SEEDS - 0.15)).toBeLessThan(0.1); expect(seats.size).toBe(2);
  });
  it('begins at once when they had asked first', () => {
    const { l, a } = facing('wants'); listen(l, a, 10); expect(a.last('wants')).toBeDefined(); a.say({ t: 'again' }); expect(goes(a)).toHaveLength(2); expect(listen(l, a, 25)).toEqual([]);
  });
  it('is over once they have left', () => {
    const { l, a } = facing('alone'); listen(l, a, 25); a.say({ t: 'again' }); expect(a.heard.filter(m => m.t === 'alone')).toHaveLength(2); expect(listen(l, a, 25)).toEqual([]); expect(goes(a)).toHaveLength(1);
  });
  it('waits for them to load, and counts like any match', () => {
    const { l, a, book, lose } = facing('wants'), { name } = foe(a); listen(l, a, 10); a.say({ t: 'again' }); expect(foe(a).name).toBe(name); a.say({ t: 'loaded' }); wait(l, ranking.cast.loads.rematch[0] * SECOND - 2); expect(a.last('s')!.d.k).toBe(0); lose();
    const told = () => a.heard.filter(m => m.t === 'rated'); expect(told()).toHaveLength(2); expect(told()[1].why).toBeUndefined(); expect(told()[1].after.points).toBeLessThan(told()[0].after.points); expect(book.of(keyFor(a.token))!.counted).toBe(22);
  });
  it('has it on the screen sooner than the first time, as a page that has everything already', () => {
    const [soonest, latest] = ranking.cast.loads.rematch, took: number[] = [];
    for (let seed = 1; seed <= 60; seed++) {
      const { l, a } = after(seed); a.say({ t: 'again' }); if (listen(l, a, 7, 1)[0].t !== 'go') continue;
      a.say({ t: 'loaded' }); let steps = 0; while (a.last('s')!.d.k === 0 && steps < 100) { l.tick(); steps++; } took.push(steps / SECOND);
    }
    expect(took.length).toBeGreaterThan(30); expect(Math.min(...took)).toBeGreaterThanOrEqual(soonest - 0.1); expect(Math.max(...took)).toBeLessThanOrEqual(latest + 0.2); expect(Math.max(...took) - Math.min(...took)).toBeGreaterThan((latest - soonest) / 2);
  });
  it('counts no more than three times a day', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { l, a, lose } = after(seed); for (let n = 1; n <= 3; n++) { a.say({ t: 'again' }); listen(l, a, 7); if (goes(a).length === n) break; lose(); }
      if (goes(a).length === 4) { expect(a.heard.filter(m => m.t === 'rated').map(m => m.why)).toEqual([undefined, undefined, undefined, 'same']); return; }
    }
    throw new Error('none agreed three times');
  });
  it('is undone without a word by whoever goes elsewhere', () => {
    for (let seed = 1; seed <= 20; seed++) for (const asked of [false, true]) {
      for (const go of [{ t: 'leave' }, { t: 'make' }] as const) { const { l, a } = after(seed); if (asked) a.say({ t: 'again' }); a.say(go); expect(listen(l, a, 25)).toEqual([]); expect(a.last('alone')).toBeUndefined(); expect(goes(a)).toHaveLength(1); }
      const { l, a } = after(seed); if (asked) a.say({ t: 'again' }); l.gone(a); wait(l, 5); a.back(); expect(listen(l, a, 25)).toEqual([]); expect(goes(a)).toHaveLength(1);
    }
  });
  it('gives way to a new search', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { l, a } = after(seed), was = foe(a).name; a.say({ t: 'again' }); seek(a); const all = listen(l, a, 18.1); expect(all.map(x => x.t)).toEqual(['go']); expect(all[0].at).toBeGreaterThanOrEqual(10); expect(foe(a).name).not.toBe(was);
    }
  });
  it('is not there for whoever walked out, or stayed away until it was lost', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const book = createBook(newCast(0), 0); book.learn(keyFor(token(0)), rec()); const l = createLobby(makeRng(seed), book), a = seek(new Friend(l, token(0), 'Ana')); wait(l, 20 * SECOND);
      if (seed % 2) a.say({ t: 'leave' }); else { l.gone(a); wait(l, 181 * SECOND); }
      expect(listen(l, a, 25)).toEqual([]); const b = seed % 2 ? a : new Friend(l, a.token, 'Ana'); b.say({ t: 'again' }); expect(b.last('alone')).toBeDefined(); expect(listen(l, b, 10)).toEqual([]); expect(goes(b).length).toBe(seed % 2);
    }
  });
  it('gives either place in the next match, against a person too', () => {
    const same = new Set<boolean>();
    for (let seed = 1; seed <= 20; seed++) {
      const l = createLobby(makeRng(seed)), [a, b] = [1, 2].map(i => new Friend(l, token(i), `Amigo${i}`)); seek(a); seek(b); while (!a.last('go')) l.tick(); const { me } = a.last('go')!; for (const x of [a, b]) x.say({ t: 'loaded' }); wait(l, 2);
      a.say({ t: 'do', n: 1, c: { t: 'resign' } }); wait(l, 2); for (const x of [a, b]) x.say({ t: 'again' }); expect(goes(a)).toHaveLength(2); same.add(a.last('go')!.me === me);
    }
    expect(same.size).toBe(2);
  });
});

describe('quick messages', () => {
  const four = () => { const p = party(4); p.f[0].say({ t: 'mode', mode: 'teams' }); begin(p.l, p.f); return p; };
  it('reach only the partner when they are about the plan, with the place', () => {
    const { f } = four(); f[0].say({ t: 'say', what: 'help', at: { x: 3, y: 4 } });
    const at = f.map(x => x.last('said')); expect(at.filter(Boolean)).toHaveLength(2); expect(at[1]).toEqual({ t: 'said', by: 0, what: 'help', at: { x: 3, y: 4 } }); expect(at[0]).toBeDefined();
  });
  it('reach everyone when they are for all, and never give a place away', () => {
    const { f } = four(); f[0].say({ t: 'say', what: 'luck', at: { x: 3, y: 4 } }); for (const x of f) expect(x.last('said')).toEqual({ t: 'said', by: 0, what: 'luck' });
  });
  it('are held back when they come too fast, and are only those that exist', () => {
    const { l, f } = four(), n = () => f[1].heard.filter(m => m.t === 'said').length;
    for (let i = 0; i < 20; i++) f[0].say({ t: 'say', what: 'luck' }); expect(n()).toBe(1); wait(l, 2 * SECOND); f[0].say({ t: 'say', what: 'luck' }); expect(n()).toBe(2);
    wait(l, 2 * SECOND); f[0].say({ t: 'say', what: '<b>' as never }).say({ t: 'say', what: 'help', at: { x: 'a', y: null } as never }); expect(n()).toBe(3); expect(f[1].last('said')).toEqual({ t: 'said', by: 0, what: 'help' });
  });
  it('come from one of the cast too, shaped like anyone else\'s, not every time, and never from a room\'s computer', { timeout: 60_000 }, () => {
    let spoke = 0; const N = 24, words = new Set<string>();
    for (let n = 0; n < N; n++) {
      const usual = makeRng(500 + n), l = createLobby(usual), a = new Friend(l, token(n), 'Rita'); seek(a); wait(l, 19 * SECOND); a.say({ t: 'loaded' }); wait(l, 19 * SECOND);
      const { me } = a.last('go')!, theirs = () => a.heard.filter(m => m.t === 'said' && m.by !== me); a.say({ t: 'say', what: 'luck' }); wait(l, 15 * SECOND);
      for (const m of theirs()) { expect(Object.keys(m).sort()).toEqual(['by', 't', 'what']); expect(m).toMatchObject({ by: 1 - me }); words.add((m as { what: string }).what); }
      if (theirs().length) spoke++; secret(a);
    }
    expect(spoke).toBeGreaterThan(N * 0.2); expect(spoke).toBeLessThan(N * 0.9); expect(words.size).toBeGreaterThan(2);
    const { l, f } = party(1); f[0].say({ t: 'bots', add: true }); begin(l, f); expect(f[0].last('go')).toBeDefined();
    for (let i = 0; i < 10; i++) { f[0].say({ t: 'say', what: 'luck' }); wait(l, 5 * SECOND); } expect(f[0].heard.filter(m => m.t === 'said' && m.by !== 0)).toHaveLength(0);
  });
  it('carries what is said between two who met by Jogar, until it is over', () => {
    const l = lobby(), a = new Friend(l, token(1), 'Rita'), b = new Friend(l, token(2), 'Bruno'); meet(l, a, b);
    for (const x of [a, b]) x.say({ t: 'loaded' }); wait(l, 1);
    a.say({ t: 'say', what: 'luck' }); const by = a.last('go')!.me;
    for (const x of [a, b]) expect(x.last('said')).toEqual({ t: 'said', by, what: 'luck' });
    wait(l, 2 * SECOND); b.say({ t: 'say', what: 'laugh' }); expect(a.last('said')).toEqual({ t: 'said', by: 1 - by, what: 'laugh' }); wait(l, 2 * SECOND); a.say({ t: 'say', what: 'luck' });
    wait(l, 2 * SECOND); a.say({ t: 'say', what: 'help' }); expect(b.last('said')!.what).toBe('luck'); // plans are for partners
    b.say({ t: 'do', n: 1, c: { t: 'resign' } }); wait(l, 2 * SECOND);
    const n = b.heard.filter(m => m.t === 'said').length; a.say({ t: 'say', what: 'game' }); expect(b.heard.filter(m => m.t === 'said')).toHaveLength(n);
  });
});

describe('how each looks', () => {
  it('is shown to everyone in the room and in the match, and only what exists', () => {
    const { l, f } = party(2); f[1].say({ t: 'as', look: { color: 'purple', flag: 'x', town: 'clay' } } as never);
    expect(f[0].room.seats[1].look).toEqual({ color: 'purple', flag: 'plain', town: 'clay' }); expect(f[0].room.seats[0].look.color).toBe('seat');
    begin(l, f); expect(f[0].last('go')!.players[1].look.town).toBe('clay');
  });
});

describe('the civilization of each', () => {
  it('is shown in the room and played in the match, and an unknown one changes nothing', () => {
    const { l, f } = party(2); expect(f[0].room.seats.map(s => s.civ)).toEqual(['lusos', 'lusos']);
    f[1].say({ t: 'as', look: f[1].room.seats[1].look, civ: 'moors' }); expect(f[0].room.seats[1].civ).toBe('moors');
    f[1].say({ t: 'as', look: f[1].room.seats[1].look, civ: 'constructor' } as never); expect(f[0].room.seats[1].civ).toBe('moors');
    begin(l, f); expect(f[0].last('go')!.players.map(p => p.civ)).toEqual(['lusos', 'moors']); const whole = f[1].heard.find(m => m.t === 's' && m.d.size); expect(whole).toMatchObject({ d: { me: { civ: 'moors' }, o: [{ civ: 'lusos' }] } });
  });
  it('makes everyone say again that they are ready when it changes, but a new colour does not', () => {
    const { f } = party(3); f[0].say({ t: 'ready', on: true }); const look = f[1].room.seats[1].look;
    f[1].say({ t: 'as', look, civ: 'lusos' }); expect(f[0].room.seats[0].ready).toBe(true);
    f[1].say({ t: 'as', look, civ: 'norse' }); expect(f[0].room.seats[0].ready).toBe(false);
  });
  it('is drawn for the computer when the match starts', () => {
    const { l, f } = party(2); f[0].say({ t: 'bots', add: true }); expect(f[0].room.seats[2].civ).toBeNull();
    begin(l, f); expect(['lusos', 'norse', 'franks', 'moors']).toContain(f[0].last('go')!.players[2].civ);
  });
});

describe('what the independent review found', () => {
  it('stops the start when a page opened anew brings another civilization', () => {
    const { l, f } = party(2); for (const x of f) x.say({ t: 'ready', on: true }); expect(f[0].room.count).toBe(3);
    const third: Line & { heard: ToPage[] } = { heard: [], send(m) { this.heard.push(m); }, close() { /* nothing to close */ } };
    l.hear(third, { t: 'hi', v: PROTOCOL, token: token(1), name: 'Amigo1', civ: 'moors' }); expect(f[0].room.count).toBeNull(); expect(f[0].room.seats.every(s => !s.ready)).toBe(true);
  });
  it('answers a wish for a rematch that can no longer be', () => {
    const a = new Friend(lobby(), token(1), 'Rita'); a.say({ t: 'again' }); expect(a.last('alone')).toBeDefined();
  });
  it('gets a page of the first version out of its search, so that it shows why', () => {
    const l = lobby(), heard: ToPage[] = [], old: Line = { send(m) { heard.push(m); }, close() { /* nothing to close */ } };
    l.hear(old, { t: 'hi', v: 1, token: token(1), name: 'Rita', then: { t: 'find' } }); expect(heard.map(m => m.t)).toEqual(['room', 'no']); expect(heard[1]).toMatchObject({ why: 'version', back: false }); expect(l.size).toEqual({ rooms: 0, matches: 0, people: 0 });
  });
});
