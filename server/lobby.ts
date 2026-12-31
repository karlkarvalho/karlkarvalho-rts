// Who is here, in which room, and which match each is in. It knows nothing of sockets or of
// the clock: lines are handed to it, and it is told ten times a second that time has passed.

import data from '../data/online.json' with { type: 'json' };
import opponents from '../data/opponents.json' with { type: 'json' };
import ranking from '../data/ranking.json' with { type: 'json' };
import { cleanName } from '../src/net/names';
import { cleanLook, type Look, PLAIN } from '../src/net/look';
import { newTalker, speakUp, type Talker } from '../src/bot/talk';
import { asked, unasked } from '../src/net/rematch';
import { type League, type Mode, PLAN, point, POINTING, PROTOCOL, type Refusal, SAYINGS, type Saying, type RoomView, type Standing, type ToPage } from '../src/net/protocol';
import { TICK } from '../src/sim/balance';
import { CIVS, cleanCiv } from '../src/sim/civs';
import type { Civ } from '../src/sim/types';
import { type Book, createBook } from './book';
import { type Member as Stock, newCast, pick } from './cast';
import { createMatch, type ServerMatch } from './match';
import { leagueOf, standing } from './rating';

/** A connection to one page. */
export interface Line { send(m: ToPage): void; close(): void }
/** Everyone on the server. */
export interface Lobby {
  /** A message from a page, whatever it may hold. With a `hi` comes what the book knows them by, and whether that is an account; without it, their token does. */
  hear(line: Line, raw: unknown, key?: string, account?: boolean): void;
  /** What the book knows whoever has this token by, and whether that is an account; null when they are not here. */
  who(token: string): { key: string; account: boolean } | null;
  /** The connection is lost. */
  gone(line: Line): void;
  /** A tenth of a second has passed. */
  tick(): void;
  readonly size: { rooms: number; matches: number; people: number };
}

/** `since` and `until`: when the search they are in began, and when it has lasted enough. `met`: whom of the cast they met last. */
interface Person { id: number; token: string; key: string; account: boolean; /** How good their opponents should be, when only their phone can tell. Not `level`: that is how one of the cast is told from a person. */ fit: number | null; name: string; line: Line | null; absent: number; room: Room | null; playing: Playing | null; looking: boolean; since: number; until: number; look: Look; civ: Civ; rematch: Rematch | null; spoke: number; met: { id: string }[] }
/** Two who have just played each other, and which of them want another. `wants` and `leaves`: when one of the cast will. */
interface Rematch { two: [Person, Person | Stock]; want: Set<Person | Stock>; wants: number; leaves: number }
/** `ids`: each one's key, or the id of one of the cast, which never leaves the server. The leagues are those of the start: one that moved meanwhile would give the cast away.
 * `stock`: the one of the cast in it, if any; `loads`: when one of the cast has the match on its screen; `early`: those who had it before that.
 * `talker`: what speaks for the one of the cast.
 * `scored`: its points are in the book, and nothing that comes later moves them. */
interface Playing { id: number; match: ServerMatch; who: (Person | null)[]; ids: string[]; names: string[]; looks: Look[]; leagues: (League | null)[]; rated: boolean; scored: boolean; stock: Stock | null; talker: Talker | null; loads: number; early: Set<number>; room: Room | null; mode: Mode }
/** One side of a match to come: a person, one of the cast, or a room's own computer. */
interface Side { who: Person | null; stock?: Stock; name: string; team: number }
const isStock = (o: Person | Stock): o is Stock => 'level' in o;
interface Member { who: Person; ready: boolean; team: number }
/** The host is the first member who is here, so that a room never waits for one who is not. */
interface Room { code: string; mode: Mode; members: Member[]; bots: number; count: number | null; told: number | null; playing: Playing | null }

const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels: no code ever spells a word
const TEAM = data.seats / 2;
const { least } = ranking.queue, { shortest, longest } = opponents.wait, SLACK = 1e-6; // tenths of a second do not add up exactly

/** Makes an empty server; `rng` gives numbers from 0 to 1. */
export function createLobby(rng: () => number = Math.random, book: Book = createBook(newCast(0), 0)): Lobby {
  const people = new Map<string, Person>(), lines = new Map<Line, Person>(), rooms = new Map<string, Room>(), matches = new Set<Playing>();
  let ids = 1, now = 0;
  const tell = (p: Person, m: ToPage): void => p.line?.send(m);
  const refuse = (p: Person, why: Refusal): void => tell(p, { t: 'no', why, back: !!(p.room || p.playing) });
  /** Puts how they now show themselves in their record. */
  const sign = (p: Person): void => { const x = book.of(p.key); if (x) { x.name = p.name || x.name; x.look = p.look; } };
  function hello(p: Person): void { const x = book.of(p.key); sign(p); tell(p, { t: 'hi', name: p.name, back: !!(p.room || p.playing), playing: !!p.playing, rank: x && standing(x), account: p.account }); }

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
  /** What a match keeps of one side of it. */
  function seat({ who, stock, name, team }: Side) {
    const from = who ?? stock, points = stock ?? (who && recordOf(who));
    return {
      name, id: who?.key ?? stock?.id ?? '', look: from?.look ?? PLAIN,
      // Somebody still to be placed shows one too: the cast is always placed, so none at all would mean a person.
      league: points && leagueOf(points.points),
      plays: { team, bot: !who, civ: from?.civ ?? CIVS[Math.floor(rng() * CIVS.length)], level: stock?.level },
    };
  }
  /** Whether one more fits: a room's match takes one part in `matches` of the server, one from Jogar one in `duels`. In whole numbers, so that a full server is exactly full. */
  function fits(rated: boolean): boolean {
    let used = rated ? data.matches : data.duels; for (const g of matches) used += g.rated ? data.matches : data.duels;
    return used <= data.matches * data.duels;
  }
  function begin(sides: Side[], mode: Mode, room: Room | null, again = false): boolean {
    const who = sides.map(x => x.who), rated = !room; // whoever has no room met by Jogar
    if (!fits(rated)) { for (const p of who) if (p) { p.looking = false; refuse(p, 'busy'); } return false; }
    // A page shows for a while whom it found, but has everything at hand for a rematch: so does the cast.
    const [soonest, latest] = again ? ranking.cast.loads.rematch : ranking.cast.loads.first;
    const seed = 1 + Math.floor(rng() * 2147483000), seats = sides.map(seat), stock = sides.find(x => x.stock)?.stock ?? null;
    const playing: Playing = {
      id: ids++, match: createMatch({ seed, rated, seats: seats.map(x => x.plays) }), room, mode, rated, scored: false,
      who, ids: seats.map(x => x.id), names: seats.map(x => x.name), looks: seats.map(x => x.look), leagues: seats.map(x => x.league),
      stock, talker: stock && newTalker(seed), loads: stock ? now + soonest + rng() * (latest - soonest) : now, early: new Set(),
    };
    matches.add(playing); if (room) room.playing = playing;
    for (const p of who) if (p) { quit(p); p.looking = false; p.playing = playing; invite(p); }
    return true;
  }
  function invite(p: Person): void {
    const g = p.playing!, me = g.who.indexOf(p);
    tell(p, { t: 'go', id: g.id, me, players: g.names.map((name, i) => ({ name, team: g.match.state.players[i].team, look: g.looks[i], civ: g.match.state.players[i].civ, league: g.leagues[i] })), friends: !!g.room, mode: g.mode });
    news(p);
  }
  function rejoin(p: Person): void { const g = p.playing!; g.match.back(g.who.indexOf(p)); invite(p); }
  function news(p: Person): void { const g = p.playing!, n = p.line && g.match.news(g.who.indexOf(p)); if (n) tell(p, { t: 's', ...n }); }
  function quit(p: Person): void {
    const g = p.playing; if (!g) return;
    const at = g.who.indexOf(p); score(g, at); g.match.quit(at); g.who[at] = null; p.playing = null;
  }
  /** Puts a match from Jogar in the book, once, and tells whoever is here; `left`: the place of whoever leaves it for good, if that is what settles it. */
  function score(g: Playing, left: number | null = null): void {
    if (!g.rated || g.scored) return;
    g.scored = true;
    const { result, tick } = g.match.state, other = (i: number): 0 | 1 => i === 0 ? 1 : 0;
    const winner = left !== null ? other(left) : result?.winners.length === 1 ? result.winners[0] as 0 | 1 : null;
    const resigned = winner !== null && (left !== null || result?.reason === 'resign') ? other(winner) : null;
    // With no result yet, the match cannot say who is away.
    const away = (i: number): boolean => left === null ? g.match.awayAtEnd(i) : !!g.who[i] && (!g.who[i].line || g.match.botPlays(i));
    const stand = (): (Standing | null)[] => g.who.map(p => p && standing(recordOf(p)));
    const before = stand(), [a, b] = g.ids;
    const moved = book.end(a, b, { winner, resigned, seconds: tick * TICK, awayAtEnd: [away(0), away(1)], day: book.cast.day });
    const after = stand();
    g.who.forEach((p, i) => { const { why } = moved[i]; if (p) tell(p, { t: 'rated', before: before[i]!, after: after[i]!, ...(why ? { why } : {}) }); });
  }
  /** No rematch with whoever leaves, and the other is told. */
  function apart(p: Person): void { const x = p.rematch; if (!x) return; for (const o of x.two) if (!isStock(o)) { o.rematch = null; if (o !== p) tell(o, { t: 'alone' }); } }
  function again(p: Person): void {
    const x = p.rematch; if (!x) { if (!p.playing) tell(p, { t: 'alone' }); return; } if (x.want.has(p)) return;
    wish(x, p);
    if (p.rematch && isStock(x.two[1])) { const { agrees, leaves } = asked(rng); x.wants = now + agrees; x.leaves = now + leaves; }
  }
  /** One of the two wants another: it begins if both do, or else the other is told. */
  function wish(x: Rematch, by: Person | Stock): void {
    x.want.add(by);
    const all = x.two.filter(o => !isStock(o)) as Person[];
    if (x.want.size < 2) { for (const o of all) if (o !== by) tell(o, { t: 'wants' }); return; }
    for (const o of all) o.rematch = null;
    pair(...x.two, true);
  }
  /** What one of the cast does by now about a rematch with them. */
  function respond(p: Person): void {
    const x = p.rematch, o = x?.two[1]; if (!x || !o || !isStock(o)) return;
    if (now >= x.wants - SLACK) { x.wants = Infinity; wish(x, o); } else if (now >= x.leaves - SLACK) { p.rematch = null; tell(p, { t: 'alone' }); }
  }
  function speak(p: Person, what: unknown, at: unknown): void {
    const g = p.playing; if (!g || !SAYINGS.includes(what as Saying) || now - p.spoke < data.speak) return;
    p.spoke = now; g.talker?.hear(what as Saying, g.match.state.tick * TICK);
    const by = g.who.indexOf(p), team = g.match.state.players[by].team, plan = PLAN.includes(what as Saying), where = POINTING.includes(what as Saying) ? point(at) : null;
    g.who.forEach((o, i) => { if (o && (!plan || g.match.state.players[i].team === team)) tell(o, { t: 'said', by, what: what as Saying, ...(where ? { at: where } : {}) }); });
  }
  /** They have the match on the screen; the match hears of it once one of the cast would have too. */
  function loaded(p: Person): void { const g = p.playing; if (!g) return; const at = g.who.indexOf(p); if (now < g.loads - SLACK) g.early.add(at); else g.match.loaded(at); }
  function play(g: Playing): void {
    const loading = now < g.loads - SLACK;
    if (!loading) { for (const at of g.early) g.match.loaded(at); g.early.clear(); }
    // A match starts without whoever is away, but not before the cast has loaded.
    if (!loading || !g.who.some(p => p && !p.line)) g.match.step();
    const by = g.who.indexOf(null), what = g.talker && !loading ? speakUp(g.match.state, by, g.talker) : null;
    if (what) for (const p of g.who) if (p) tell(p, { t: 'said', by, what });
    const { state } = g.match, awayFor = (p: Person | null): number => g.match.awayFor(g.who.indexOf(p));
    g.who.forEach((p, i) => {
      if (!p) return;
      news(p);
      // Gave up on a partner: the match goes on without them.
      if (!state.result && state.players[i].bot) { g.who[i] = null; p.playing = null; tell(p, { t: 'left' }); }
    });
    if (state.result) score(g);
    // Away for too long is gone for good: the one who left first, if both did.
    else if (g.rated) for (const p of g.who.filter(p => p && awayFor(p) >= ranking.away).sort((a, b) => awayFor(b!) - awayFor(a!))) quit(p!);
    if (!state.result && !g.match.over) return;
    matches.delete(g);
    if (!g.room && state.result) {
      const here = g.who.filter(p => p?.line) as Person[];
      const [p, o = g.stock] = here, { asks, leaves } = g.stock ? unasked(rng) : { asks: Infinity, leaves: Infinity };
      if (p && o) { const x: Rematch = { two: [p, o], want: new Set(), wants: now + asks, leaves: now + leaves }; for (const q of here) q.rematch = x; } else if (p) tell(p, { t: 'alone' });
    }
    for (const p of g.who) if (p) { p.playing = null; if (!state.result) tell(p, { t: 'left' }); }
    if (g.room) { g.room.playing = null; unsettle(g.room); show(g.room); }
  }

  // Jogar ------------------------------------------------------------------------------------
  /** What the search goes by. Whoever could not be read is taken for somebody in the middle, who has played before. */
  const recordOf = (p: Person): { points: number; counted: number; met: { id: string }[] } => book.of(p.key) ?? { points: ranking.start, counted: ranking.placement, met: [] };
  function find(p: Person): void {
    // Their page missed the start: it is told again, whole.
    if (p.playing) { rejoin(p); return; }
    part(p); p.looking = true; p.since = now; p.until = now + shortest + rng() * (longest - shortest);
    // Whoever would be served too soon to meet them waits longer, if they may: to no fixed moment, which would give a person away.
    const ripe = now + least;
    for (const o of people.values()) if (o.looking && o !== p && o.until < ripe - SLACK && ripe <= o.since + longest + SLACK) o.until = ripe + rng() * Math.max(0, o.since + longest - ripe);
  }
  /** The two in either order, so that a place says nothing of who waited, or for whom. */
  function pair(p: Person, o: Person | Stock, again = false): void {
    const two = [{ who: p, name: p.name }, isStock(o) ? { who: null, stock: o, name: o.name } : { who: o, name: o.name }];
    if (rng() < 0.5) two.reverse();
    begin(two.map((x, team) => ({ ...x, team })), 'free', null, again);
  }
  /** One of the cast they have not met lately. That is kept here too: whoever has no record would meet the same few again and again. */
  function stranger(p: Person, me: ReturnType<typeof recordOf>): Stock {
    // The phone's word chooses among the cast and does nothing else: their points stay those of the start.
    const like = p.fit === null || book.of(p.key) ? me : { points: ranking.cast.home[p.fit], counted: p.fit && ranking.placement, met: me.met };
    const m = pick(book.cast, { ...like, met: [...me.met, ...p.met] }, rng); p.met = [...p.met, { id: m.id }].slice(-ranking.cast.unlike); return m;
  }
  /**
   * At the end of each wait, brings whoever waited together with the nearest in points of those who have waited long
   * enough, or gives one of the cast. Never sooner: how long it took would say which of the two it was.
   */
  function search(): void {
    const all = [...people.values()].filter(p => p.looking).sort((a, b) => a.since - b.since);
    for (const p of all) {
      if (!p.looking || now < p.until - SLACK) continue; // someone before them took them, or it is not time yet
      const me = recordOf(p), gap = (o: Person): number => Math.abs(recordOf(o).points - me.points);
      const others = all.filter(o => o !== p && o.looking && now - o.since >= least - SLACK);
      pair(p, others.sort((a, b) => gap(a) - gap(b))[0] ?? stranger(p, me));
    }
  }

  // People -----------------------------------------------------------------------------------
  /** Takes a civilization. Another one changes the match to come, so whoever was ready may think again. */
  function side(p: Person, raw: unknown): void { const civ = cleanCiv(raw); if (!civ || civ === p.civ) return; p.civ = civ; if (p.room && !p.room.playing) unsettle(p.room); }
  /** Whoever is here with an account and now comes by another phone goes on there: their room and their match with them. */
  function follow(token: string, key: string): void {
    const p = people.get(token), q = [...people.values()].find(o => o.account && o.key === key && o !== p);
    if (!q || p?.playing) return;
    if (p) { part(p); hush(p); people.delete(token); if (p.key !== key) book.drop(p.key); }
    people.delete(q.token); q.token = token; people.set(token, q);
  }
  /** The page they had open is told that they are now at another. */
  function hush(p: Person): void { const old = p.line; if (!old) return; lines.delete(old); p.line = null; p.looking = false; old.send({ t: 'moved' }); old.close(); }
  /** Goes by another key from now on, unless a match is on: that one is of whoever began it. */
  function become(p: Person, key: string, account: boolean): void {
    if (p.key === key) return;
    const none = p.playing ? key : p.key; if (!p.playing) { p.key = key; p.account = account; }
    if (![...people.values()].some(o => o.key === none)) book.drop(none);
  }
  function greet(line: Line, m: Record<string, unknown>, key?: string, account = false): void {
    // A page of the first version says nothing while it searches: a room takes it out of the search, and then it shows why.
    if (m.v === 1) line.send({ t: 'room', room: { code: '', mode: 'free', seats: [], me: 0, count: null, playing: false } });
    if (m.v !== PROTOCOL) { line.send({ t: 'no', why: 'version', back: false }); return; }
    if (typeof m.token !== 'string' || m.token.length < 16 || m.token.length > 64 || lines.has(line)) return;
    if (account && key) follow(m.token, key);
    const name = cleanName(m.name); let p = people.get(m.token);
    if (!p) {
      // An account may still have to be asked what they are called: they are let in for that.
      if (!name && !account) { line.send({ t: 'no', why: 'name', back: false }); return; }
      if (people.size >= data.people) { line.send({ t: 'no', why: 'busy', back: false }); return; }
      people.set(m.token, p = { id: ids++, token: m.token, key: key ?? m.token, account, fit: null, name: '', line: null, absent: 0, room: null, playing: null, looking: false, since: 0, until: 0, look: PLAIN, civ: CIVS[0], rematch: null, spoke: -1e9, met: [] });
    }
    // A page that was looking says so again: another one of theirs is not dragged into its search.
    hush(p);
    if (key) become(p, key, account);
    p.fit = typeof m.level === 'number' && Number.isFinite(m.level) ? Math.max(0, Math.min(ranking.cast.home.length - 1, Math.floor(m.level))) : null;
    p.name = name || p.name || book.of(p.key)?.name || '';
    if (m.look !== undefined) p.look = cleanLook(m.look);
    side(p, m.civ);
    p.line = line; p.absent = 0; lines.set(line, p);
    hello(p);
    const { room, playing } = p;
    const then = typeof m.then === 'object' && m.then !== null ? (m.then as { t?: unknown }).t : 'hi';
    if (then !== 'hi' && !(then === 'find' && playing)) hear(line, m.then);
    // Not gone elsewhere: back to where they were.
    if (p.room && p.room === room) show(p.room);
    if (p.playing && p.playing === playing) rejoin(p);
  }

  function hear(line: Line, raw: unknown, key?: string, account?: boolean): void {
    if (typeof raw !== 'object' || raw === null) return;
    const m = raw as Record<string, unknown>, p = lines.get(line);
    if (m.t === 'hi') { greet(line, m, key, account); return; }
    if (!p) return;
    const r = p.room, mine = r?.members.find(x => x.who === p), host = !!r && hostOf(r) === mine && !r.playing;
    if (!p.name && (m.t === 'make' || m.t === 'join' || m.t === 'find')) { refuse(p, 'name'); return; } // nobody meets the nameless
    switch (m.t) {
      case 'name': { const name = cleanName(m.name); if (name) p.name = name; hello(p); if (r) show(r); break; }
      case 'as': {
        p.look = cleanLook(m.look); sign(p); side(p, m.civ);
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
      // Not while a match is on, or on its way: its points would bring them back.
      case 'forget': if (!p.playing && !p.looking) { book.forget(p.key); tell(p, { t: 'forgot' }); } break;
      case 'find': find(p); break;
      case 'stop': if (!p.playing) { p.looking = false; tell(p, { t: 'stopped' }); } break;
      case 'loaded': loaded(p); break;
      case 'do': if (p.playing) p.playing.match.order(p.playing.who.indexOf(p), m.n as number, m.c); break;
    }
  }

  return {
    hear,
    who(token) { const p = people.get(token); return p ? { key: p.key, account: p.account } : null; },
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
        const at = places(r), called = names(r);
        if (begin(at.map((x, i) => ({ who: x.member?.who ?? null, name: called[i], team: x.team })), r.mode, r)) show(r); else { unsettle(r); show(r); }
      }
      for (const p of people.values()) respond(p);
      search();
      for (const p of [...people.values()]) if (!p.line && (p.absent += TICK) >= data.holdSeat && !p.playing) { part(p); people.delete(p.token); book.drop(p.key); }
    },
    get size() { return { rooms: rooms.size, matches: matches.size, people: people.size }; },
  };
}
