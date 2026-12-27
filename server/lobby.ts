// Who is here, in which room, and which match each is in. It knows nothing of sockets or of
// the clock: lines are handed to it, and it is told ten times a second that time has passed.

import data from '../data/online.json' with { type: 'json' };
import { cleanName } from '../src/net/names';
import { cleanLook, type Look, PLAIN } from '../src/net/look';
import { type Mode, PLAN, point, POINTING, PROTOCOL, type Refusal, SAYINGS, type Saying, type RoomView, type ToPage } from '../src/net/protocol';
import { TICK } from '../src/sim/balance';
import { CIVS, cleanCiv } from '../src/sim/civs';
import type { Civ } from '../src/sim/types';
import { createMatch, type ServerMatch } from './match';

/** A connection to one page. */
export interface Line { send(m: ToPage): void; close(): void }
/** Everyone on the server. */
export interface Lobby {
  /** A message from a page, whatever it may hold. */
  hear(line: Line, raw: unknown): void;
  /** The connection is lost. */
  gone(line: Line): void;
  /** A tenth of a second has passed. */
  tick(): void;
  readonly size: { rooms: number; matches: number; people: number };
}

interface Person { id: number; token: string; name: string; line: Line | null; absent: number; room: Room | null; playing: Playing | null; looking: boolean; look: Look; civ: Civ; rematch: Rematch | null; spoke: number }
/** Two who have just played each other, and which of them want another. */
interface Rematch { two: [Person, Person]; want: Set<Person> }
interface Playing { id: number; match: ServerMatch; who: (Person | null)[]; names: string[]; looks: Look[]; room: Room | null; mode: Mode }
interface Member { who: Person; ready: boolean; team: number }
/** The host is the first member who is here, so that a room never waits for one who is not. */
interface Room { code: string; mode: Mode; members: Member[]; bots: number; count: number | null; told: number | null; playing: Playing | null }

const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels: no code ever spells a word
const TEAM = data.seats / 2;

/** Makes an empty server; `rng` gives numbers from 0 to 1. */
export function createLobby(rng: () => number = Math.random): Lobby {
  const people = new Map<string, Person>(), lines = new Map<Line, Person>(), rooms = new Map<string, Room>(), matches = new Set<Playing>();
  let ids = 1, now = 0;
  const tell = (p: Person, m: ToPage): void => p.line?.send(m);
  const refuse = (p: Person, why: Refusal): void => tell(p, { t: 'no', why, back: !!(p.room || p.playing) });
  const hello = (p: Person): void => tell(p, { t: 'hi', name: p.name, back: !!(p.room || p.playing), playing: !!p.playing, rank: null });

  // Rooms ------------------------------------------------------------------------------------
  /** The places in the order of the match: with teams, partners side by side. */
  function places(r: Room): { member: Member | null; team: number }[] {
    if (r.mode === 'free') return [...r.members.map(member => ({ member, team: 0 })), ...Array.from({ length: r.bots }, () => ({ member: null, team: 0 }))].map((x, team) => ({ ...x, team }));
    return [0, 1].flatMap(team => { const ours = r.members.filter(m => m.team === team); return Array.from({ length: TEAM }, (_, i) => ({ member: ours[i] ?? null, team })); });
  }
  function names(r: Room): string[] { let n = 0; const many = places(r).filter(x => !x.member).length > 1; return places(r).map(x => x.member ? x.member.who.name : many ? `Computador ${++n}` : 'Computador'); }
  const hostOf = (r: Room): Member => r.members.find(m => m.who.line) ?? r.members[0];
  function show(r: Room): void {
    const called = names(r), seats = places(r).map(({ member: m, team }, i) => ({ id: m ? m.who.id : -1 - i, name: called[i], team, bot: !m, ready: !m || m.ready, here: !m || !!m.who.line, host: !!m && m === hostOf(r), look: m?.who.look ?? PLAIN, civ: m?.who.civ ?? null }));
    const count = r.told = r.count === null ? null : Math.max(1, Math.ceil(r.count - 1e-6));
    for (const m of r.members) tell(m.who, { t: 'room', room: { code: r.code, mode: r.mode, seats, me: m.who.id, count, playing: !!r.playing } satisfies RoomView });
  }
  /** Something about the places changed: everyone says again that they are ready. */
  function unsettle(r: Room): void { for (const m of r.members) m.ready = false; r.count = null; }
  function settle(r: Room): void { r.count = !r.playing && places(r).length >= 2 && r.members.every(m => m.ready && m.who.line) ? r.count ?? data.countdown : null; }
  function enter(p: Person, r: Room): void {
    part(p);
    const of = (t: number): number => r.members.filter(m => m.team === t).length;
    r.members.push({ who: p, ready: false, team: of(0) < TEAM ? 0 : 1 }); p.room = r;
    r.bots = Math.min(r.bots, data.seats - r.members.length); unsettle(r); show(r);
  }
  /** Out of the room, and out of its match. */
  function part(p: Person): void {
    p.looking = false; quit(p); apart(p);
    const r = p.room; if (!r) return;
    p.room = null; r.members = r.members.filter(m => m.who !== p);
    if (r.members.length) { unsettle(r); show(r); } else rooms.delete(r.code);
  }
  /** A new room with them in it; `known` is the code it had before it closed. */
  function open(p: Person, known = ''): void {
    if (rooms.size >= data.people) { refuse(p, 'busy'); return; }
    let code = known; while (!code || rooms.has(code)) code = Array.from({ length: 4 }, () => LETTERS[Math.floor(rng() * LETTERS.length)]).join('');
    const r: Room = { code, mode: 'free', members: [], bots: 0, count: null, told: null, playing: null }; rooms.set(code, r); enter(p, r);
  }
  function join(p: Person, raw: unknown, keep: boolean): void {
    const code = typeof raw === 'string' ? raw.trim().toUpperCase().slice(0, 8) : '', r = rooms.get(code);
    if (!r && keep && code.length === 4 && [...code].every(x => LETTERS.includes(x))) { part(p); open(p, code); return; }
    if (r && r === p.room) { show(r); return; }
    const why: Refusal | null = !r ? 'unknown' : r.playing ? 'playing' : r.members.length >= data.seats ? 'full' : null;
    if (why) refuse(p, why); else enter(p, r!);
  }

  // Matches ----------------------------------------------------------------------------------
  function begin(who: (Person | null)[], called: string[], teams: number[], mode: Mode, room: Room | null): boolean {
    if (matches.size >= data.matches) { for (const p of who) if (p) refuse(p, 'busy'); return false; }
    const playing: Playing = { id: ids++, match: createMatch({ seed: 1 + Math.floor(rng() * 2147483000), seats: who.map((p, i) => ({ team: teams[i], bot: !p, civ: p?.civ ?? CIVS[Math.floor(rng() * CIVS.length)] })) }), who, names: called, looks: who.map(p => p?.look ?? PLAIN), room, mode };
    matches.add(playing); if (room) room.playing = playing;
    for (const p of who) if (p) { quit(p); p.looking = false; p.playing = playing; invite(p); }
    return true;
  }
  function invite(p: Person): void {
    const g = p.playing!, me = g.who.indexOf(p);
    tell(p, { t: 'go', id: g.id, me, players: g.names.map((name, i) => ({ name, team: g.match.state.players[i].team, look: g.looks[i], civ: g.match.state.players[i].civ, league: null })), friends: !!g.room, mode: g.mode });
    news(p);
  }
  function news(p: Person): void { const g = p.playing!, n = p.line && g.match.news(g.who.indexOf(p)); if (n) tell(p, { t: 's', ...n }); }
  function quit(p: Person): void {
    const g = p.playing; if (!g) return;
    const at = g.who.indexOf(p); g.match.quit(at); g.who[at] = null; p.playing = null;
  }
  /** No rematch with whoever leaves, and the other is told. */
  function apart(p: Person): void { const x = p.rematch; if (!x) return; for (const o of x.two) { o.rematch = null; if (o !== p) tell(o, { t: 'alone' }); } }
  function again(p: Person): void {
    const x = p.rematch; if (!x) { if (!p.playing) tell(p, { t: 'alone' }); return; } if (x.want.has(p)) return;
    x.want.add(p);
    if (x.want.size < 2) { for (const o of x.two) if (o !== p) tell(o, { t: 'wants' }); return; }
    const [a, b] = x.two; a.rematch = b.rematch = null; begin([a, b], [a.name, b.name], [0, 1], 'free', null);
  }
  function speak(p: Person, what: unknown, at: unknown): void {
    const g = p.playing; if (!g || !SAYINGS.includes(what as Saying) || now - p.spoke < data.speak) return;
    p.spoke = now;
    const by = g.who.indexOf(p), team = g.match.state.players[by].team, plan = PLAN.includes(what as Saying), where = POINTING.includes(what as Saying) ? point(at) : null;
    g.who.forEach((o, i) => { if (o && (!plan || g.match.state.players[i].team === team)) tell(o, { t: 'said', by, what: what as Saying, ...(where ? { at: where } : {}) }); });
  }
  function play(g: Playing): void {
    g.match.step();
    const { state } = g.match;
    g.who.forEach((p, i) => {
      if (!p) return;
      news(p);
      // Gave up on a partner: the match goes on without them.
      if (!state.result && state.players[i].bot) { g.who[i] = null; p.playing = null; tell(p, { t: 'left' }); }
    });
    if (!state.result && !g.match.over) return;
    matches.delete(g);
    if (!g.room && state.result) {
      const here = g.who.filter(p => p?.line) as Person[];
      if (here.length === 2) { const x: Rematch = { two: [here[0], here[1]], want: new Set() }; for (const p of here) p.rematch = x; } else for (const p of here) tell(p, { t: 'alone' });
    }
    for (const p of g.who) if (p) { p.playing = null; if (!state.result) tell(p, { t: 'left' }); }
    if (g.room) { g.room.playing = null; unsettle(g.room); show(g.room); }
  }

  // People -----------------------------------------------------------------------------------
  /** Takes a civilization. Another one changes the match to come, so whoever was ready may think again. */
  function side(p: Person, raw: unknown): void { const civ = cleanCiv(raw); if (!civ || civ === p.civ) return; p.civ = civ; if (p.room && !p.room.playing) unsettle(p.room); }
  function greet(line: Line, m: Record<string, unknown>): void {
    // A page of the first version says nothing while it searches: a room takes it out of the search, and then it shows why.
    if (m.v === 1) line.send({ t: 'room', room: { code: '', mode: 'free', seats: [], me: 0, count: null, playing: false } });
    if (m.v !== PROTOCOL) { line.send({ t: 'no', why: 'version', back: false }); return; }
    if (typeof m.token !== 'string' || m.token.length < 16 || m.token.length > 64 || lines.has(line)) return;
    const name = cleanName(m.name); let p = people.get(m.token);
    if (!p) {
      if (!name) { line.send({ t: 'no', why: 'name', back: false }); return; }
      if (people.size >= data.people) { line.send({ t: 'no', why: 'busy', back: false }); return; }
      people.set(m.token, p = { id: ids++, token: m.token, name: '', line: null, absent: 0, room: null, playing: null, looking: false, look: PLAIN, civ: CIVS[0], rematch: null, spoke: -1e9 });
    }
    if (p.line) { const old = p.line; lines.delete(old); p.line = null; old.send({ t: 'moved' }); old.close(); }
    p.name = name || p.name;
    if (m.look !== undefined) p.look = cleanLook(m.look);
    side(p, m.civ);
    p.line = line; p.absent = 0; lines.set(line, p);
    hello(p);
    const { room, playing } = p;
    if (typeof m.then === 'object' && m.then !== null && (m.then as { t?: unknown }).t !== 'hi') hear(line, m.then);
    // Not gone elsewhere: back to where they were.
    if (p.room && p.room === room) show(p.room);
    if (p.playing && p.playing === playing) { p.playing.match.back(p.playing.who.indexOf(p)); invite(p); }
  }

  function hear(line: Line, raw: unknown): void {
    if (typeof raw !== 'object' || raw === null) return;
    const m = raw as Record<string, unknown>, p = lines.get(line);
    if (m.t === 'hi') { greet(line, m); return; }
    if (!p) return;
    const r = p.room, mine = r?.members.find(x => x.who === p), host = !!r && hostOf(r) === mine && !r.playing;
    switch (m.t) {
      case 'name': { const name = cleanName(m.name); if (name) p.name = name; hello(p); if (r) show(r); break; }
      case 'as': {
        p.look = cleanLook(m.look); side(p, m.civ);
        if (r) show(r); break;
      }
      case 'again': again(p); break;
      case 'say': speak(p, m.what, m.at); break;
      case 'make': part(p); open(p); break;
      case 'join': join(p, m.code, m.keep === true); break;
      case 'leave': part(p); tell(p, { t: 'out' }); break;
      case 'ready': if (r && mine && !r.playing) { mine.ready = m.on === true; settle(r); show(r); } break;
      case 'mode': if (r && host && (m.mode === 'free' || m.mode === 'teams') && m.mode !== r.mode) {
        r.mode = m.mode; r.members.forEach((x, i) => { x.team = i < TEAM ? 0 : 1; }); unsettle(r); show(r);
      } break;
      case 'swap': if (r && host && r.mode === 'teams') {
        const x = r.members.find(y => y.who.id === m.id); if (!x) break;
        const there = r.members.filter(y => y.team !== x.team), from = x.team;
        x.team = 1 - from; if (there.length >= TEAM) there.at(-1)!.team = from;
        unsettle(r); show(r);
      } break;
      case 'bots': if (r && host && r.mode === 'free') { r.bots = Math.max(0, Math.min(data.seats - r.members.length, r.bots + (m.add === true ? 1 : -1))); unsettle(r); show(r); } break;
      case 'drop': if (r && host) { const x = r.members.find(y => y.who.id === m.id); if (x && !x.who.line) part(x.who); } break;
      case 'find': {
        part(p);
        const other = [...lines.values()].find(x => x.looking && x !== p);
        if (!other) p.looking = true; else begin([other, p], [other.name, p.name], [0, 1], 'free', null);
        break;
      }
      case 'stop': if (!p.playing) { p.looking = false; tell(p, { t: 'stopped' }); } break;
      case 'loaded': if (p.playing) p.playing.match.loaded(p.playing.who.indexOf(p)); break;
      case 'do': if (p.playing) p.playing.match.order(p.playing.who.indexOf(p), m.n as number, m.c); break;
    }
  }

  return {
    hear,
    gone(line) {
      const p = lines.get(line); if (!p) return;
      lines.delete(line); p.line = null; p.absent = 0; p.looking = false;
      apart(p); p.playing?.match.away(p.playing.who.indexOf(p));
      const mine = p.room?.members.find(x => x.who === p); if (mine) { mine.ready = false; settle(p.room!); show(p.room!); }
    },
    tick() {
      now += TICK;
      for (const g of [...matches]) play(g);
      for (const r of [...rooms.values()]) if (r.count !== null) {
        r.count -= TICK;
        if (r.count > 1e-6) { if (Math.ceil(r.count - 1e-6) !== r.told) show(r); continue; }
        r.count = null;
        const at = places(r);
        if (begin(at.map(x => x.member?.who ?? null), names(r), at.map(x => x.team), r.mode, r)) show(r); else { unsettle(r); show(r); }
      }
      for (const p of [...people.values()]) if (!p.line && (p.absent += TICK) >= data.holdSeat && !p.playing) { part(p); people.delete(p.token); }
    },
    get size() { return { rooms: rooms.size, matches: matches.size, people: people.size }; },
  };
}
