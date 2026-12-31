// The page: loads the models, takes the player from the first screen through a match to the
// last, and draws. The rules are in sim/; what the checks drive is in hook.ts.

import './client/hud/hud.css';
import './client/screens.css';
import { type Assets, loadAssets } from './client/assets';
import { type Controls, createControls } from './client/controls';
import { createHud, type Hud } from './client/hud/hud';
import { createOpponents, FOUND_FOR } from './client/opponents';
import { type Pictures, portraits, takePictures } from './client/pictures';
import { createRenderer, createScene, type Scene } from './client/scene/scene';
import { createScreens, type ScreenName } from './client/screens';
import { createSelf } from './client/self';
import { drawCard } from './client/sharecard';
import { createKeeping } from './client/keeping';
import { createMembership } from './client/membership';
import { createStanding, leagueGain, unplaced } from './client/league';
import { summary } from './client/summary';
import { createSounds, nearness } from './client/sound';
import feel from '../data/sound_feel.json';
import firebase from '../data/firebase.json';
import { answerOf, cheers, createCharges, gate } from './client/feel';
import { createBuzz } from './client/buzz';
import { createLink } from './client/link';
import { createDaily, type DayChallenge, dailyOf, dayOf } from './client/daily';
import { createSkill } from './client/skill';
import { type ChallengeId, type Challenges, createChallenges, follow } from './client/challenges';
import { createGuide, type Guide } from './client/guide';
import { createProfile, type Gain } from './client/profile';
import { createRematch, type Rematch } from './client/rematch';
import { dressPlayers, shared } from './client/scene/paint';
import { type Look, PLAIN } from './net/look';
import { T } from './client/strings';
import { refusal } from './client/refusal';
import { createSaved, type Unfinished } from './client/saved';
import { type League, PLAN, POINTING, PROTOCOL, type Saying, SOCKET_PATH, type Standing, type ToPage, type ToServer } from './net/protocol';
import { type News, type RemoteSession, remoteSession } from './session/remoteSession';
import { newTalker } from './bot/talk';
import { clock, install, manual, params, seedFrom } from './hook';
import { type Line, localSession } from './session/localSession';
import type { Session } from './session/session';
import type { RoomView } from './net/protocol';
import { TICK } from './sim/balance';
import { cleanCiv } from './sim/civs';
import type { Civ, PlayerId, Unit, Vec } from './sim/types';
import { STAGES } from './stage';

const ANSWER = 4; // seconds without a line before a search does without the server
const UNMET = 5000; // milliseconds without a word before leaving the table is said to have failed
const AFTERMATH = 3.6; // seconds between a match's end and the last screen
const GLIDE = 2.4; // how fast the view goes to where a match was decided
const PATIENCE = 120_000; // milliseconds the last screen waits for a rematch
const AGAIN = 0.15; // seconds a rematch takes to load, as one from the server does
const SLOW = 1 / 30, SAMPLE = 60, LOWEST = 1, STEP = 0.25; // when the picture gets less sharp, judged over how many frames
const SHORT = 120; // seconds before a match counts for how good the next opponent is
const BEAT = 10; // steps between two notes of how far a match has gone
const still = matchMedia('(prefers-reduced-motion: reduce)');
const NOBODY: ReadonlySet<number> = new Set(), NOWHERE = { x: 0, y: 0 };

const canvas = document.querySelector<HTMLCanvasElement>('#game')!, ui = document.querySelector<HTMLElement>('#ui')!;
const opponents = createOpponents({ getItem: k => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) });
const self = createSelf(localStorage), profile = createProfile(localStorage), saved = createSaved(localStorage), skill = createSkill(localStorage, profile.now.played), daily = createDaily(localStorage);
const keeping = createKeeping(localStorage, { self, profile, daily, skill }), keys = window.GAME_FIREBASE ?? firebase;
/** Who the match from Jogar is against; `here` when it is played on this phone, for want of a line. */
type Foe = { name: string; look: Look; civ: Civ | null; here: boolean; /** The player's own place against them. */ seat: 0 | 1 };
/** A match on the server: its first news waits here until the models are loaded. */
type Online = { go: Extract<ToPage, { t: 'go' }>; news: News[]; session: RemoteSession | null; done: boolean };
let again: { go(): void; left: number } | null = null; // a match about to begin, behind the loading screen
let foe: Foe | null = null, rematch: Rematch | null = null, lastAims: ChallengeId[] = [];
/** `silent`: seconds in a row without a line; `takes`: how long it lasts when nobody can be asked, and once somebody is found, when that was. */
let search: { spent: number; silent: number; takes: number; foe: string; civ: Civ | null; league: League | null } | null = null, online: Online | null = null, errand: ToServer | null = null, inRoom = false;
let stopping = false; // a search was given up, and the server has yet to say that no match had begun
const standings = createStanding(localStorage);
let rank: Standing | null = keeping.owner ? standings.read() : null, lastRated: Extract<ToPage, { t: 'rated' }> | null = null; // how they stand in the league, and what the last match did to it
let awaiting = false; // the last screen is of a match the server may still have to score
let wanted = false, leaving: ReturnType<typeof setTimeout> | undefined; // the table is on the screen; leaving it is yet to be answered
let untold = false; // it was not done, and the player has yet to hear so
let lent = false; // the line is up only to ask for those, and goes once they are done with
const renderer = createRenderer(canvas), sounds = createSounds(), buzz = createBuzz();
type Match = { session: Session; scene: Scene; hands: Controls; hud: Hud; names: string[]; over: number; fallen: boolean; friends: boolean; aims: Challenges; guide: Guide | null; seen: number; counted: boolean; gaveUp: boolean; /** Where the last Town Centre fell, for the view to go there. */ fall: Vec | null; /** The challenge of the day being played. */ day: DayChallenge | null; charges: ReturnType<typeof createCharges> };
let match: Match | null = null, backdrop: { session: Session; scene: Scene } | null = null;
let assets: Assets | null = null, pictures: Pictures | null = null, name: ScreenName = 'home', last = clock.now();
let sharp = Math.min(2, devicePixelRatio || 1), frames = 0, spent = 0;
let nextSeed = seedFrom(Math.floor(Math.random() * 1e9) + 1);

// The player's account, if they have one. Anything that fails in it leaves them free to play.
const member = createMembership({
  on: location.protocol.startsWith('http') && !!keys.apiKey, keeping, open: async () => (await import('./client/firebase')).openAccounts(keys), home: () => name === 'home', reach, send: m => !!link?.send(m), spare,
  whose: () => screens.account!.whose(), unsent: () => screens.account!.unsent(),
  entered() { if (link && link.state !== 'off') { lent = true; link.renew(); } },
  changed() { screens.named(); if (!member.signed) unrank(); if (backdrop) dressPlayers([profile.now.look]); },
  left() { lent = false; link?.stop(); unrank(); screens.named(); if (backdrop) dressPlayers([profile.now.look]); },
});

const screens = createScreens(ui, {
  server: location.protocol.startsWith('http'),
  // The server lets nobody in without a name.
  toTable(open) { if (link && !self.name) screens.askName(open); else open(); },
  askTable() { if (!link) { screens.tableFailed(); return; } wanted = true; reach({ t: 'table' }); },
  tableClosed() { wanted = false; spare(); },
  account: member.on ? {
    signed: () => member.signed, email: () => member.account?.email ?? '', ready: async () => { await member.load(); }, google: () => member.enter(a => a.google()), enter: (email, password) => member.enter(a => a.enter(email, password)), create: (email, password) => member.enter(a => a.create(email, password)),
    reset: async email => { await (await member.load()).reset(email); }, byGoogle: () => !!member.account?.google, leave() { screens.note(T.connecting); member.leave().catch(() => screens.sorry(T.sorry.offline)).finally(() => screens.note('')); },
    async erase(password) { await member.erase(password); screens.sorry(T.account.erased); }, leaveTable: forget,
  } : undefined,
  play, home: () => { if (!giveUp()) goHome(); }, retry: () => location.reload(),
  // Among friends a rematch goes by the room, where everyone says they are ready.
  again() {
    if (match?.friends || name === 'end' && inRoom) { const over = !!match?.session.view().result; toRoom(); if (over) link?.send({ t: 'ready', on: true }); return; }
    if (match?.day) { today(match.day.day); return; } // the same one once more
    if (!rematch || rematch.state === 'alone') { play(); return; }
    rematch.ask(); if (foe && !foe.here) link?.send({ t: 'again' });
    screens.rematch(rematch.state, foe?.name ?? '');
  },
  another: play, profile, daily: () => today(),
  today() { const day = dayOf(new Date()); return { c: dailyOf(day), s: daily.of(day) }; },
  cardText() { const m = match, d = m?.day; return !m || !d ? '' : `${T.dailyShare(T.dailyDate(d.date), m.aims.list[0].done, goalOf(d), daily.of(d.day).run, pointsOf(m))} ${location.origin}`; }, sided() { link?.send({ t: 'as', look: profile.now.look, civ: profile.now.civ }); },
  dressed() { link?.send({ t: 'as', look: profile.now.look, civ: profile.now.civ }); if (backdrop) dressPlayers([profile.now.look]); },
  card: () => drawCard(summary(match!.session.view(), match!.names), portraits(renderer, assets!, match!.session.view().me.civ), location.host, match!.day ? { date: T.dailyDate(match!.day.date), goal: goalOf(match!.day), says: match!.aims.list[0].done ? `${T.dailyMet}. ${T.dailyRunNow(daily.of(match!.day.day).run)}` : T.dailyMissed } : undefined),
  resign() { if (match && match.session.send({ t: 'resign' }) === null) match.gaveUp = true; },
  standing() { const v = match?.session.view(); return !v ? 'two' : !v.me.alive ? 'out' : v.others.some(o => o.alive && o.team === v.me.team) ? 'partner' : v.others.filter(o => o.alive).length > 1 ? 'many' : 'two'; },
  sound: on => sounds.turn(on), soundOn: () => sounds.on, music: on => sounds.turnMusic(on), musicOn: () => sounds.music,
  buzz: on => buzz.turn(on), buzzOn: () => buzz.on, buzzAble: () => buzz.able,
  friends: () => withName(() => run({ t: 'make' })), enter: code => withName(() => run({ t: 'join', code })),
  leaveRoom: goHome, ready: on => { link?.send({ t: 'ready', on }); }, mode: mode => { link?.send({ t: 'mode', mode }); },
  swap: id => { link?.send({ t: 'swap', id }); }, bots: add => { link?.send({ t: 'bots', add }); }, drop: id => { link?.send({ t: 'drop', id }); },
  myName: () => self.named ? self.name : '',
  rename(to) { if (!self.rename(to)) return false; link?.send({ t: 'name', name: self.name }); screens.named(); return true; },
  sheet: !!navigator.share && matchMedia('(pointer: coarse)').matches,
  async invite(code) {
    const url = `${location.origin}${location.pathname}?sala=${code}`;
    // A phone opens its own sheet, with the apps where the friends are.
    if (this.sheet) try { await navigator.share({ title: T.title, text: T.inviteText(code), url }); return 'shared'; } catch (e) { if ((e as Error).name === 'AbortError') return 'shared'; }
    try { await navigator.clipboard.writeText(url); return 'copied'; } catch { return 'failed'; }
  },
});

// The line to the server. Opened from a file there is none, and only the bot is there to play.
const link = location.protocol.startsWith('http') ? createLink(`${location.origin.replace(/^http/, 'ws')}${SOCKET_PATH}`, () => member.signed ? member.pass().then(pass => greeting(member.signed ? pass : undefined)) : greeting(), hear, state => {
  if (state !== 'open') member.cut();
  if (state === 'lost' && foe && !foe.here) rematch?.hear('alone');
  if (state === 'lost' && (inRoom || online)) screens.note(T.reconnecting);
  if (search) return; // the line keeps trying, and look() knows when to do without it
  if (state === 'lost' && errand) { errand = null; link!.stop(); goHome(); screens.sorry(T.sorry.offline); }
}) : null;
/** Our first words on a line. With no account, the phone says how good the opponents should be. */
function greeting(pass?: string): ToServer { return ({ t: 'hi', v: PROTOCOL, token: self.token, name: self.name, look: profile.now.look, civ: profile.now.civ, ...(pass === undefined ? { level: screens.newcomer ? 0 : skill.level } : { pass }), ...(errand ? { then: errand } : {}) }); }
/** Nothing is known of how they stand. */
function unrank(): void { rank = null; standings.clear(); screens.rank(null); }
/** What the player is called where only they see it. */
const called = (): string => self.named ? self.name : T.you;
/** Does what takes the player to other people, once they have chosen a name. */
function withName(go: () => void): void { if (self.named) go(); else screens.askName(go); }
const asking = (): boolean => wanted || leaving !== undefined || member.asking;
/** Asks the server something, over a line opened for it if there is none; one still opening is asked once it greets. True when it was asked. */
function reach(m: ToServer): boolean { if (!link) return false; if (link.send(m)) return true; if (link.state === 'off') { lent = true; link.start(); } else link.wake(); return false; }
/** Closes a line that was only there to ask. */
function spare(): void { if (lent && !asking()) { lent = false; link!.stop(); } }
/** Stands as the server says, or as they do once out of the table. */
function stand(s: Standing): void { rank = s; standings.keep(s); screens.rank(s); }
function forget(): void {
  if (!link || leaving !== undefined) return;
  if (!self.name) { forgotten(); return; } // nobody was ever let in without one: the server has nothing of them
  untold = false; leaving = setTimeout(unmet, UNMET); if (link.state !== 'open') screens.note(T.connecting);
  reach({ t: 'forget' });
}
/** Leaving is over, one way or the other. */
function settled(): void { clearTimeout(leaving); leaving = undefined; if (!errand) screens.note(''); }
function unmet(): void { settled(); untold = true; spare(); }
/** Says that leaving the table failed, on a screen where that can be read: not over a match, nor on the way to one. */
function confess(): void { if (!untold || screens.telling || name === 'match' || name === 'loading' || name === 'search') return; untold = false; screens.sorry(T.leaveFailed); }
function forgotten(): void { settled(); untold = false; lastRated = null; stand(unplaced()); if (name !== 'match') screens.sorry(T.leaveDone); spare(); }
/** Goes to the server for something: a room, or a way into one. */
function run(m: ToServer): void {
  if (!link) { screens.sorry(T.sorry.offline); return; }
  lent = false;
  if (stopping && link.state === 'open') { errand = m; screens.note(T.connecting); return; } // a match may be on its way, and this would lose it
  if (link.send(m)) return;
  errand = m; screens.note(T.connecting); link.renew();
}
/** Done with the server, until next time. */
function hangUp(): void { stopping = lent = false; if (inRoom || online) link?.send({ t: 'leave' }); inRoom = false; online = null; errand = null; self.busy(false); screens.note(''); if (member.asking) lent = true; else link?.stop(); }
function toRoom(): void { leave(); backdropUp(); if (room) showRoom(room); name = 'room'; }
function showRoom(r: RoomView): void { dressPlayers(r.seats.map(s => s.look)); screens.room(r); }
let room: RoomView | null = null;

function hear(m: ToPage): void {
  switch (m.t) {
    case 'hi': {
      const lost = !m.back && (inRoom || online && !(online.done && match)); screens.note(''); if (m.rank) stand(m.rank); else if (!m.account && !member.signed) unrank(); member.hello(m.account); // a match seen to its end is not lost
      if (errand) errand = null; // it went with our first words
      else if (search && !search.foe) { if (!m.playing) link!.send({ t: 'find' }); } // a break in the line ended the search there, unless it had just found somebody
      else if (online && !online.done && !m.playing && m.back) { online = null; leave(); name = 'home'; screens.sorry(T.sorry.ended); } // the room follows
      // The server knows no such room: too long away, or a new version of the game. Its code opens it again.
      else if (!m.back && !online && !search && self.lastRoom()) link!.send({ t: 'join', code: self.lastRoom(), keep: true });
      else if (lost) { goHome(); screens.sorry(T.sorry.lost); }
      else if (!m.back && !search) { if (asking()) { self.busy(false); lent = true; } else hangUp(); }
      if (wanted) link!.send({ t: 'table' });
      if (leaving !== undefined) link!.send({ t: 'forget' });
      break;
    }
    case 'room':
      room = m.room; inRoom = true; lent = false; self.busy(true, room.code);
      if (name === 'match' || name === 'end' || online) break;
      if (name !== 'room') toRoom(); else showRoom(room);
      break;
    case 'out': inRoom = false; break;
    case 'table': screens.table(m, rank); break;
    case 'forgot': forgotten(); break;
    case 'kept': member.kept(m.progress); break;
    case 'erased': member.erased(); break;
    case 'no':
      // Turned away from a line that was only asking: the screen stays as it is.
      member.dropped();
      if (lent) { wanted = false; screens.tableFailed(); if (leaving !== undefined) unmet(); spare(); if (m.why === 'busy') break; }
      else { screens.note(''); if (!m.back) { inRoom = false; goHome(); } }
      if (m.why === 'name') screens.askName(undefined, true); else screens.sorry(T.sorry[m.why]); break;
    case 'wants': case 'alone': if (match && !match.friends) (rematch ??= createRematch(false)).hear(m.t); break; // it may come before the last screen
    case 'said': if (m.by !== match?.session.me) heard(m.by, m.what, m.at); break; // one's own words were shown when said
    case 'rated': // before the last news of the match, or after
      lastRated = m; if (m.why !== 'off') stand(m.after); // 'off': nothing was read, and the numbers stand for nobody
      if (awaiting && name === 'end') { screens.rated(m); if (leagueGain(m).moved === 'up') sounds.play('age'); }
      break;
    case 'stopped': if (stopping) { const next = errand; stopping = false; errand = null; screens.note(''); if (next) run(next); else if (asking()) lent = true; else hangUp(); } break;
    case 'go':
      if (online?.go.id === m.id) { if (online.session) link!.send({ t: 'loaded' }); break; } // the same match, after a break
      if (match) leave();
      // It had begun before they gave the search up: the server has the last word, and to refuse it would be a defeat.
      else if (stopping && !inRoom) { errand = null; screens.note(''); leave(); backdropUp(); search = newSearch(); go('search'); }
      stopping = lent = false; lastRated = null; online = { go: m, news: [], session: null, done: false }; self.busy(true, m.friends ? room?.code : '');
      if (search) { search.foe = m.players[1 - m.me].name; search.civ = m.players[1 - m.me].civ; search.league = m.players[1 - m.me].league; search.takes = search.spent; sounds.play('relic'); } else { screens.loading(1); go('loading'); }
      if (!m.friends) foe = { ...m.players[1 - m.me], here: false, seat: m.me as 0 | 1 };
      break;
    case 's': {
      const n: News = m; if (!online) break; if (n.d.end) online.done = true;
      if (online.session) online.session.hear(n); else { if (n.d.size) online.news = []; online.news.push(n); }
      break;
    }
    case 'left': online = null; screens.note(''); if (match) { match.over = AFTERMATH; count(true); name = 'end'; screens.gaveUp(); } break;
    case 'moved': member.dropped(); inRoom = stopping = lent = false; online = null; errand = null; if (leaving !== undefined) unmet(); link!.stop(); leave(); go('home'); backdropUp(); screens.note(''); screens.sorry(T.sorry.moved); break;
  }
}
/** Shows what somebody said: the player at once, the others when the server tells. */
function heard(by: PlayerId, what: Saying, at?: Vec): void { if (!match || name !== 'match') return; match.hud.said(by, what, at); if (at) match.scene.mark(at, what === 'attack'); sounds.play('message'); }
/** Puts the server's match on the screen once there is something to show and the means to. */
function arrive(): void {
  if (!online || online.session || !online.news.length || !assets || !pictures || search) return;
  const { go: g, news } = online, session = online.session = remoteSession(g.me, m => { link!.send(m); }, news[0]);
  for (const n of news.slice(1)) session.hear(n);
  begin(session, g.players.map(p => p.name), g.friends, g.players.map(p => p.look)); link!.send({ t: 'loaded' });
}
function go(to: ScreenName): void { name = to; screens.showScreen(to); if (to === 'home') member.welcome(); }

function leave(): void {
  search = null; rematch = null; again = null; awaiting = false;
  // Whoever has fallen, or leaves in the last moments, has played it all the same.
  if (match) { const v = match.session.view(); if (v.result || !v.me.alive) count(false); }
  screens.closeAll(); saved.clear();
  if (match) { match.hands.dispose(); match.hud.dispose(); match.scene.dispose(); match.session.dispose(); match = null; }
  if (backdrop) { backdrop.scene.dispose(); backdrop.session.dispose(); backdrop = null; }
}
/** Once the player has a name, looks for an opponent. */
function play(): void { withName(seek); }
/** Looks for an opponent, over the first screen's map; the match starts when one is found. */
function seek(): void {
  if (!backdrop) goHome();
  stopping = lent = false; errand = null; screens.note(''); search = newSearch(); screens.search(0, '', null, null); go('search');
  if (link && !link.send({ t: 'find' })) { errand = { t: 'find' }; link.renew(); }
}
const newSearch = (): NonNullable<typeof search> => ({ spent: 0, silent: 0, takes: opponents.wait(), foe: '', civ: null, league: null });
/** Back to the first screen from a search, with the line kept until the server says it is over; false when it has nothing to say. */
function giveUp(): boolean {
  if (!search || search.foe || !link?.send({ t: 'stop' })) return false;
  stopping = true; leave(); go('home'); backdropUp(); return true;
}
/** Moves the search on. The models load meanwhile; only a slow connection ever sees them do it. */
function look(dt: number): void {
  if (!search) return;
  search.spent += dt; search.silent = link?.state === 'open' ? 0 : search.silent + dt;
  // The server always finds somebody. Only without a line to it is the opponent made up here.
  if (!search.foe && search.spent >= search.takes && search.silent >= ANSWER) { search.foe = opponents.name(); search.civ = opponents.civ(); search.takes = search.spent; sounds.play('relic'); hangUp(); }
  screens.search(search.spent, search.foe, search.civ, search.league);
  if (!search.foe || search.spent < search.takes + FOUND_FOR) return;
  if (!assets) { if (name !== 'loading') go('loading'); return; }
  const { foe: found, civ } = search;
  if (online) { search = null; go('loading'); arrive(); return; }
  against({ name: found, look: opponents.look(), civ, here: true, seat: manual || Math.random() < 0.5 ? 0 : 1 });
}
/** What speaks for whoever is played here; the player has the place `me`. */
const company = (seed: number, me: 0 | 1): Line['talk'] => ({ talker: newTalker(seed), said: what => heard(1 - me, what) });
/** A match against somebody played here, when there is no line. */
function against(who: Foe): void {
  const mine = { name: self.name, look: profile.now.look, civ: profile.now.civ }, two = who.seat ? [who, mine] : [mine, who];
  const seed = nextSeed, level = screens.newcomer ? 0 : skill.level; foe = who;
  begin(localSession(seed, undefined, level, two.map(x => x.civ), who.seat, { told: saved.order, talk: company(seed, who.seat) }), two.map(x => x.name), false, two.map(x => x.look));
  saved.start({ seed, level, aims: lastAims, foe: { name: who.name, look: who.look, civ: who.civ, seat: who.seat }, civ: mine.civ });
  nextSeed = (nextSeed * 48271 + 11) % 2147483647; // another map next time
}
/** The challenge of a day, today's unless told: its map, its rival, its civilizations, whoever plays it. */
function today(day = dayOf(new Date())): void {
  const c = dailyOf(day); if (!stopping) hangUp(); errand = null; lent = false; screens.note(''); leave(); screens.loading(assets ? 1 : 0); go('loading');
  again = { left: AGAIN, go() {
    const two = [{ name: called(), look: profile.now.look }, c.foe]; foe = null;
    begin(localSession(c.seed, undefined, c.level, [c.civ, c.foe.civ], 0, { told: saved.order }), two.map(x => x.name), false, two.map(x => x.look), follow([c.goal]), c);
    saved.start({ seed: c.seed, level: c.level, day, aims: [], foe: { ...c.foe, seat: 0 }, civ: c.civ });
  } };
}
const goalOf = (c: DayChallenge): string => T.challenge[c.goal.id](c.goal.goal, c.goal.by ?? 0);
const pointsOf = (m: Match): number => Math.round(Object.values(m.session.view().me.score).reduce((a, b) => a + b, 0));
/** Goes on with a match left in the middle, by going through its orders again. */
function goBack(u: Unfinished): void {
  const { setup: { seed, level, day, aims: ids, foe: them, civ }, orders, until } = u; saved.clear();
  const mine = { name: day === undefined ? self.name : called(), look: profile.now.look, civ }, two = them.seat ? [them, mine] : [mine, them], c = day === undefined ? null : dailyOf(day), aims = c ? follow([c.goal]) : createChallenges(Math.random, [], ids);
  const session = localSession(seed, undefined, level, two.map(x => x.civ), them.seat, { told: saved.order, ...(c ? {} : { talk: company(seed + until, them.seat) }), past: { orders, until, watch: v => { aims.look(v); } } });
  begin(session, two.map(x => x.name), false, two.map(x => x.look), aims, c);
  foe = c ? null : { ...them, here: true }; saved.resume(u);
}
/** A match about to begin, once its loading screen has been seen. */
function resume(dt: number): void { if (again && (again.left -= dt) <= 0 && assets && pictures) { const { go: start } = again; again = null; start(); } }
function begin(session: Session, names: string[], friends: boolean, looks: Look[], kept?: Challenges, day: DayChallenge | null = null): void {
  leave(); dressPlayers(looks); photograph(session.me, session.view().me.civ); if (online?.session !== session) lastRated = null; // the server's may have been scored already
  const scene = createScene(renderer, assets!, session); scene.sharpness(sharp);
  const hands = createControls(canvas, session, scene, { ordered(at, attack) { scene.mark(at, attack); sounds.play('order'); answer(session.view().units.filter(u => hands.sel.has(u.id))); }, refused(c, bad) { match?.hud.toast(refusal(c, bad, session.view())); sounds.play('refused'); }, chosen() { sounds.play('tap'); } });
  const guide = screens.newcomer && !day ? createGuide() : null, aims = kept ?? createChallenges(Math.random, lastAims); if (!day) lastAims = aims.list.map(a => a.id);
  // Whoever was found by Jogar can be spoken to, and may answer, whoever they are. The challenge of the day is openly against the computer.
  // One's own words show at once in every match, so that no wait tells who is there; without a line nobody would get them, and they do not.
  const far = online?.session === session, speak = (what: Saying, at: Vec): void => { if (!far || link?.send({ t: 'say', what, ...(PLAN.includes(what) ? { at } : {}) })) { heard(session.me, what, POINTING.includes(what) ? at : undefined); session.told?.(what); } };
  const horn = (kind: 'attack' | 'retreat' | 'cry', at: Vec): void => { if (kind === 'cry') { sounds.play('warCry'); return; } sounds.play(kind === 'attack' ? 'attackCall' : 'retreatCall'); scene.call(at, kind); };
  match = { session, aims, guide, seen: -1, counted: false, gaveUp: false, fall: null, day, charges: createCharges(), scene, hands, names, friends, hud: createHud(ui, session, scene.camera, hands, pictures!, names, () => screens.menu(), day ? { called: horn } : { speak, called: horn }), over: 0, fallen: false };
  last = clock.now(); go('match'); screens.aims(aims.list, !guide); if (guide) teach(match, guide); draw(0);
}
const answering = gate(feel.answer.every), ANSWERS = { foot: 'answerFoot', bow: 'answerBow', horse: 'answerHorse', siege: 'answerSiege' } as const;
/** The troops just sent somewhere answer, one sort for all of them, and not every time. */
function answer(sent: readonly Unit[]): void { const who = answerOf(sent); if (who && answering(clock.now())) sounds.play(ANSWERS[who], feel.answer.volume[who], feel.answer.after); }
let worn = '';
/** The menus' pictures, taken again when the player's colours or civilization are others. */
function photograph(me: number, civ: Civ | null): void { const now = [me, civ, ...shared.uTeams.value[me].toArray(), ...shared.uTowns.value[me].toArray()].join(); if (now === worn || !assets) return; worn = now; pictures = takePictures(renderer, assets, me, civ); }
function teach(m: Match, g: Guide): void { screens.lesson(g.now); m.hud.hint(screens.newcomer ? g.now : null); if (!g.now) m.guide = null; }
let noted = 0;
/** Notes how far a match on this phone has gone, for a page opened anew. */
function note(): void { if (match && !online) saved.beat(noted = match.session.view().tick); }
/** Counts a match that is over for the player, once. */
function count(resigned: boolean): Gain | null {
  if (!match || match.counted) return null;
  match.counted = true; saved.clear();
  const v = match.session.view(); match.aims.look(v); // the last moment counts too
  const won = !!v.result?.winners.includes(match.session.me);
  const points = pointsOf(match), seconds = v.tick * TICK;
  if (match.day) daily.add(match.day.day, { met: match.aims.list[0].done, points });
  // Too short a match says nothing of how well anybody plays.
  else if (foe && !match.friends && seconds >= SHORT) skill.add({ won, seconds });
  const gain = profile.add({ won, resigned: resigned || match.gaveUp, points, seconds, challenges: match.aims.list.filter(a => a.done).length });
  member.owe(); return gain;
}
/** A last screen left open does not keep the other, or the server, waiting for ever. */
function part(m: Match): void { setTimeout(() => { if (match === m && name === 'end' && rematch && rematch.state !== 'on') { rematch.hear('alone'); if (!foe?.here) hangUp(); } }, PATIENCE); }
/** The first screen, over a map where the villagers are already at work. */
function goHome(): void { hangUp(); leave(); go('home'); backdropUp(); }
function backdropUp(): void {
  if (!assets || backdrop) return;
  dressPlayers([profile.now.look]);
  const session = localSession(HOME_SEED), scene = createScene(renderer, assets, session); scene.sharpness(sharp);
  const { camera } = scene; camera.zoom(1.25, { x: innerWidth / 2, y: innerHeight / 2 }); camera.pan(innerWidth * 0.2, 0);
  backdrop = { session, scene }; draw(0);
}
const HOME_SEED = 12; // a green map

function draw(dt: number): void {
  if (backdrop) { sounds.live(null, NOWHERE, dt); backdrop.scene.play(backdrop.session.takeEvents()); backdrop.scene.draw(backdrop.session, NOBODY); return; }
  if (!match) return;
  const { session, scene, hands, hud } = match, events = session.takeEvents(), v = session.view();
  scene.play(events); hud.hear(events); sounds.hear(events, session.me, scene.camera.center, v); sounds.live(v, scene.camera.center, dt);
  for (const e of events) if (e.t === 'collapse' && e.kind === 'townCenter') match.fall = e.at; // only falls in sight are told of
  if (hud.alarmed()) { sounds.play('alarm'); buzz.pulse('alarm'); }
  // After the alarm, as a new shake takes the place of the one before.
  if (events.some(e => e.t === 'collapse' && e.player === session.me)) buzz.pulse('collapse');
  if (v.result && name === 'match') {
    if (!match.over) { const won = cheers(v.result, session.me); sounds.play(won ? 'victory' : 'defeat'); if (won) sounds.play('shout', feel.cheer.volume, feel.cheer.after); buzz.pulse('end'); }
    match.over += dt; if (match.over >= AFTERMATH) {
      awaiting = !!foe && !foe.here && !match.friends; // even if the line broke, and came back, since the end
      const rated = awaiting ? lastRated : null;
      const gain = count(false)!; screens.end(v, match.names, match.friends, gain, match.aims.list, match.gaveUp, match.day ? daily.of(match.day.day).run : undefined, rated, !!foe?.here && !match.friends && !match.day); name = 'end'; if (gain.to.level > gain.from.level || rated && leagueGain(rated).moved === 'up') sounds.play('age');
      if (!match.friends && !match.day) { rematch ??= createRematch(foe?.here ?? true, manual ? () => 0.5 : Math.random); if (foe && !foe.here && link?.state !== 'open') rematch.hear('alone'); part(match); }
      if (online) { online = null; screens.note(''); if (!match.friends) self.busy(false); }
    }
  }
  if (online?.session === session) {
    for (const x of online.session.takeRefusals()) hud.toast(refusal(x.command, x.reason, v));
    if (link!.state === 'open') screens.note(v.tick === 0 && match.friends ? T.waitOthers : !v.me.alive && !v.result ? T.watching : '');
  }
  if (!v.me.alive && !v.result && !match.fallen) { match.fallen = true; hands.cancelPlacing(); sounds.play('defeat'); buzz.pulse('end'); screens.fallen(); }
  if (v.tick !== match.seen) {
    match.seen = v.tick; if (v.tick - noted >= BEAT || v.tick < noted) note();
    // Once a step, as a ride is judged step by step.
    for (const at of match.charges(v.tick * TICK, v, events)) { scene.charge(at); sounds.play('neigh', nearness(at, scene.camera.center)); }
    for (const a of match.aims.look(v)) if (!match.guide) { hud.toast(T.met(T.challenge[a.id](a.goal, a.by ?? 0))); sounds.play('message'); }
    if (match.guide && (match.guide.look(v) || !screens.newcomer || v.result)) { if (v.result) { match.guide = null; hud.hint(null); screens.lesson(null); } else { if (match.guide.now) sounds.play('built', 0.5); teach(match, match.guide); } }
  }
  screens.update(dt);
  if (name === 'end' && rematch) {
    rematch.update(dt); screens.rematch(rematch.state, foe?.name ?? '');
    if (rematch.state === 'on' && foe?.here) { const who = foe; leave(); screens.loading(1); go('loading'); again = { go: () => against(who), left: AGAIN }; return; }
    if (rematch.state === 'alone' && foe && !foe.here && !match.friends && link?.state !== 'off') hangUp();
  }
  if (v.result) {
    scene.linger(dt);
    const { fall } = match, { camera } = scene, near = Math.min(1, dt * GLIDE);
    if (fall && match.over < AFTERMATH && !still.matches) { camera.centerOn({ x: camera.center.x + (fall.x - camera.center.x) * near, y: camera.center.y + (fall.y - camera.center.y) * near }); camera.zoom(1 + dt * 0.12, { x: innerWidth / 2, y: innerHeight / 2 }); }
  }
  hands.update(dt); hud.update(dt);
  scene.draw(session, hands.sel);
}

/** Moves the match on by the page's clock. Nothing moves while the page is hidden. */
function frame(): void {
  const now = clock.now(), dt = now - last;
  last = now;
  if (document.hidden) return;
  (match ?? backdrop)?.session.update(dt);
  look(Math.min(dt, 0.25)); resume(dt); arrive(); draw(Math.min(dt, 0.1)); confess();
  // A phone that cannot keep up gets a softer picture rather than a slower one.
  spent += dt;
  if (++frames < SAMPLE) return;
  if (spent / frames > SLOW && sharp > LOWEST) { sharp = Math.max(LOWEST, sharp - STEP); (match ?? backdrop)?.scene.sharpness(sharp); }
  frames = 0; spent = 0;
}
document.addEventListener('visibilitychange', () => { last = clock.now(); frames = 0; spent = 0; sounds.sleep(document.hidden); if (!document.hidden) link?.wake(); });
addEventListener('online', () => link?.wake());
addEventListener('pagehide', note);
addEventListener('resize', () => { (match ?? backdrop)?.scene.resize(); draw(0); });
// The first touch anywhere is what lets a phone make sound; every button then clicks.
addEventListener('pointerup', () => sounds.wake(), { capture: true });
ui.addEventListener('click', e => { const b = (e.target as Element).closest('button'); if (b) { sounds.wake(); sounds.play(b.getAttribute('aria-disabled') === 'true' ? 'refused' : 'tap'); } }, { capture: true });

install({
  get scene() { return name; }, get state() { return match?.session.view() ?? null; },
  get camera() { return match ? { ...match.scene.camera.center } : undefined; },
  get drawn() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; },
  toScreen: at => match!.scene.camera.toScreen(at),
  get online() { return !!online?.session; }, get rank() { return rank; }, get lastRated() { return lastRated; },
  press() {}, hold() {},
  step(n = 1, show = true) { for (let i = 0; i < n; i++) (match ?? backdrop)?.session.update(TICK); look(TICK * n); resume(TICK * n); arrive(); if (show) draw(TICK * n); },
});
go('home');
screens.rank(rank);
// From a friend's link straight into the room; opened anew in the middle of something, back to it.
const invited = params.get('sala');
let left = saved.find();
if (left && (left.late || invited || params.get('scene'))) { // too late to go on: it was given up
  profile.add({ won: false, resigned: true, points: 0, seconds: left.until * TICK, challenges: 0 }); saved.clear(); left = null;
}
if (left) { screens.loading(0); go('loading'); }
if (invited) { history.replaceState(null, '', location.pathname); withName(() => run({ t: 'join', code: invited, keep: true })); } else if (link && self.wasBusy()) link.start();
if (!manual) renderer.setAnimationLoop(frame);
member.begin();

try {
  assets = await loadAssets(share => screens.loading(share));
  pictures = takePictures(renderer, assets); screens.pictures(pictures);
  const asked = params.get('scene');
  if (asked === 'match' || (asked && STAGES[asked])) begin(localSession(nextSeed, STAGES[asked], undefined, (params.get('civs') ?? '').split(',').map(cleanCiv)), [called(), opponents.name()], false, [profile.now.look, PLAIN]);
  else if (left) try { goBack(left); } catch (e) { console.warn(e); goHome(); } else if (!search && !again) backdropUp();
} catch (e) { console.error(e); go('loading'); screens.failed(); }
