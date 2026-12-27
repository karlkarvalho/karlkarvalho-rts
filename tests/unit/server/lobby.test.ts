import { describe, expect, it } from 'vitest';
import { createLobby, type Line, type Lobby } from '../../../server/lobby';
import { PROTOCOL, type RoomView, type ToPage, type ToServer } from '../../../src/net/protocol';
import { makeRng } from '../../../src/sim/rng';

const SECOND = 10;
/** A person with the page open, who remembers all they were told. */
class Friend implements Line {
  heard: ToPage[] = []; shut = false;
  constructor(readonly lobby: Lobby, readonly token: string, name: string, then?: ToServer) { lobby.hear(this, { t: 'hi', v: PROTOCOL, token, name, then }); }
  send(m: ToPage): void { this.heard.push(JSON.parse(JSON.stringify(m)) as ToPage); }
  close(): void { this.shut = true; }
  say(m: ToServer): this { this.lobby.hear(this, m); return this; }
  last<K extends ToPage['t']>(t: K): Extract<ToPage, { t: K }> | undefined { return this.heard.filter(m => m.t === t).at(-1) as never; }
  get room(): RoomView { return this.last('room')!.room; }
  get names(): string[] { return this.room.seats.map(s => s.name); }
}
const token = (n: number): string => `chave-de-teste-${n}-0000`;
const lobby = (): Lobby => createLobby(makeRng(3));
const wait = (l: Lobby, steps: number): void => { for (let i = 0; i < steps; i++) l.tick(); };
/** So many friends in one room, the first its host. */
function party(n: number): { l: Lobby; f: Friend[] } {
  const l = lobby(), f = Array.from({ length: n }, (_, i) => new Friend(l, token(i), `Amigo${i}`));
  f[0].say({ t: 'make' }); for (const x of f.slice(1)) x.say({ t: 'join', code: f[0].room.code });
  return { l, f };
}
const begin = (l: Lobby, f: Friend[]): void => { for (const x of f) x.say({ t: 'ready', on: true }); wait(l, 4 * SECOND); for (const x of f) x.say({ t: 'loaded' }); wait(l, 1); };
const teams = (r: RoomView): string[] => [0, 1].map(t => r.seats.filter(s => s.team === t).map(s => s.bot ? 'bot' : s.name).join('+'));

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
    const l = lobby(), a = new Friend(l, token(1), 'Ana').say({ t: 'find' }), b = new Friend(l, token(2), 'Rui').say({ t: 'find' }), host = new Friend(l, token(3), 'Eva').say({ t: 'make' }); for (const x of [a, b]) x.say({ t: 'loaded' }); wait(l, 2); l.gone(b);
    const c = new Friend(l, b.token, 'Rui', { t: 'join', code: host.room.code }); expect(c.last('go')).toBeUndefined(); expect(c.room.code).toBe(host.room.code); wait(l, 1); expect(a.last('s')!.d.end).toMatchObject({ winners: [0] });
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
  it('brings the first two together, with their names', () => {
    const l = lobby(), a = new Friend(l, token(1), 'Ana'), b = new Friend(l, token(2), 'Rui'); a.say({ t: 'find' }); expect(a.last('go')).toBeUndefined(); b.say({ t: 'find' });
    expect(a.last('go')).toMatchObject({ me: 0, friends: false, players: [{ name: 'Ana' }, { name: 'Rui' }] }); expect(b.last('go')!.me).toBe(1);
    a.say({ t: 'loaded' }); b.say({ t: 'loaded' }); wait(l, 2); expect(b.last('s')!.d.k).toBe(2); expect(a.last('room')).toBeUndefined();
    a.say({ t: 'do', n: 1, c: { t: 'resign' } }); wait(l, 1); expect(b.last('s')!.d.end).toMatchObject({ winners: [1] });
    a.say({ t: 'find' }); b.say({ t: 'find' }); expect(a.heard.filter(m => m.t === 'go')).toHaveLength(2);
  });
  it('forgets whoever stops or loses the connection', () => {
    const l = lobby(), a = new Friend(l, token(1), 'Ana').say({ t: 'find' }).say({ t: 'stop' }), b = new Friend(l, token(2), 'Rui').say({ t: 'find' }); expect(a.last('stopped')).toBeTruthy(); l.gone(b);
    const c = new Friend(l, token(3), 'Eva').say({ t: 'find' }); for (const x of [a, b, c]) expect(x.last('go')).toBeUndefined();
  });
  it('makes the leaver of a match of two lose it', () => {
    const l = lobby(), a = new Friend(l, token(1), 'Ana').say({ t: 'find' }), b = new Friend(l, token(2), 'Rui').say({ t: 'find' }); a.say({ t: 'loaded' }); b.say({ t: 'loaded' }); wait(l, 2);
    a.say({ t: 'leave' }); wait(l, 1); expect(b.last('s')!.d.end).toMatchObject({ winners: [1], reason: 'resign' }); expect(l.size).toMatchObject({ matches: 0 });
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
    const l = lobby(), a = new Friend(l, token(1), 'Ana').say({ t: 'find' }), b = new Friend(l, token(2), 'Rui').say({ t: 'find' });
    a.say({ t: 'loaded' }); b.say({ t: 'loaded' }); wait(l, 2); a.say({ t: 'do', n: 1, c: { t: 'resign' } }); wait(l, 2);
    return { l, a, b, first: a.last('go')!.id };
  };
  it('begins as soon as both want it, with the same two', () => {
    const { l, a, b, first } = pair(); expect(l.size.matches).toBe(0);
    a.say({ t: 'again' }); expect(b.last('wants')).toBeDefined(); expect(a.last('wants')).toBeUndefined(); expect(a.last('go')!.id).toBe(first);
    b.say({ t: 'again' }); expect(a.last('go')!.id).not.toBe(first); expect(b.last('go')!.id).toBe(a.last('go')!.id); expect(b.last('go')!.players.map(p => p.name)).toEqual(['Ana', 'Rui']);
  });
  it('is off once the other leaves, loses the line or looks for somebody else', () => {
    for (const go of [(l: Lobby, b: Friend) => { b.say({ t: 'leave' }); }, (l: Lobby, b: Friend) => { l.gone(b); }, (_: Lobby, b: Friend) => { b.say({ t: 'find' }); }]) {
      const { l, a, b, first } = pair(); go(l, b); expect(a.last('alone')).toBeDefined(); a.say({ t: 'again' }); wait(l, 5); expect(a.last('go')!.id).toBe(first);
    }
  });
  it('is not there for whoever walked out of the match', () => {
    const l = lobby(), a = new Friend(l, token(1), 'Ana').say({ t: 'find' }), b = new Friend(l, token(2), 'Rui').say({ t: 'find' }); a.say({ t: 'loaded' }); b.say({ t: 'loaded' }); wait(l, 2);
    a.say({ t: 'leave' }); wait(l, 2); expect(b.last('alone')).toBeDefined();
  });
  it('among friends starts from the room, even when asked for before the others are back', () => {
    const { l, f } = party(2); begin(l, f); f[0].say({ t: 'do', n: 1, c: { t: 'resign' } }); wait(l, 2); const first = f[0].last('go')!.id;
    f[0].say({ t: 'ready', on: true }); f[1].say({ t: 'ready', on: true }); wait(l, 4 * SECOND); expect(f[1].last('go')!.id).not.toBe(first);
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
  it('carries what is said between two who met by Jogar, until it is over', () => {
    const l = lobby(), a = new Friend(l, token(1), 'Rita').say({ t: 'find' }), b = new Friend(l, token(2), 'Bruno').say({ t: 'find' });
    for (const x of [a, b]) x.say({ t: 'loaded' }); wait(l, 1);
    a.say({ t: 'say', what: 'luck' }); const by = a.last('go')!.me;
    for (const x of [a, b]) expect(x.last('said')).toEqual({ t: 'said', by, what: 'luck' });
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
