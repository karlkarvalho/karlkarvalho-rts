// The screens round a match: the first, the wait, the pause, the end, and the first tips.

import type { PlayerView } from '../sim/vision';
import { T } from './strings';
import { summary } from './summary';
import { button, el, icon, say, show } from './hud/dom';
import type { League, Row, RoomView, Standing as Rank, ToPage } from '../net/protocol';
import { emblem, leagueGain, leagueLine } from './league';
import { ask, choice, createRoom, type RoomActions } from './room';
import { PLAYER_COLORS } from './scene/paint';
import type { Standing } from './challenges';
import { type Lesson, LESSONS } from './guide';
import { endedBy } from './profile';
import type { Gain, Profile } from './profile';
import type { DayChallenge, DayStanding } from './daily';
import { createDailyScreen } from './dailyscreen';
import { createCivScreen } from './civscreen';
import type { Pictures } from './pictures';
import type { Civ } from '../sim/types';
import { realmOf } from './realm';
import { createProfileScreen, levelBar, type ProfileAccount, swatch } from './profilescreen';
import { type AccountScreen, type AccountWays, createAccountScreen } from './accountscreen';
import { createTableScreen } from './tablescreen';
import type { RematchState } from './rematch';

/** What a match from Jogar did to the player's points, as the server told it. */
type Rated = Extract<ToPage, { t: 'rated' }>;
const GUIDE_KEY = 'tres-eras.dicas', AIMS = 9; // seconds the challenges stay at the start

/** Which screen is up. */
export type ScreenName = 'home' | 'search' | 'loading' | 'room' | 'match' | 'end';
/** What the screens ask of the page. */
export interface ScreenActions extends Omit<RoomActions, 'pickCiv'> { /** The player chose a civilization. */ sided(): void; play(): void; /** Today's challenge, and how the player stands with it. */ today(): { c: DayChallenge; s: DayStanding }; /** Plays it. */ daily(): void; /** What goes with the card when it is shared. */ cardText(): string; friends(): void; again(): void; /** Somebody else, rather than the same opponent once more. */ another(): void; profile: Profile; /** The player chose another look. */ dressed(): void; /** Draws the card of the match just ended. */ card(): Promise<File>; home(): void; resign(): void; /** How the match stands for the player: what giving up means, or that they are out already. */ standing(): keyof typeof T.resignWhy | 'out'; /** Whether there is a server to talk to. */ readonly server: boolean; /** Opens the table's window by `open`, once the player may see it. */ toTable(open: () => void): void; /** The window wants the table; and no longer. */ askTable(): void; tableClosed(): void; /** The player's account; without it, there are none here. */ readonly account?: AccountWays & Pick<ProfileAccount, 'signed' | 'email' | 'leave' | 'leaveTable'>; sound(on: boolean): void; soundOn(): boolean; music(on: boolean): void; musicOn(): boolean; buzz(on: boolean): void; buzzOn(): boolean; /** False where the phone cannot shake. */ buzzAble(): boolean; retry(): void }
/** The page's screens. */
export interface Screens {
  showScreen(name: ScreenName): void;
  loading(share: number): void;
  failed(): void;
  /** How the player stands in the league, for the first screen; null when not known. */
  rank(s: Rank | null): void;
  /** The table, as the server gave it, and how the player stands. */
  table(t: { top: Row[]; near: Row[]; me: number | null }, mine: Rank | null): void;
  /** No table is to be had. */
  tableFailed(): void;
  /** Shows the search: how long it has gone on, and who was found once someone is; `league` null when nobody can tell. */
  search(seconds: number, found: string, civ: Civ | null, league: League | null): void;
  /** The menus' pictures are ready. */
  pictures(p: Pictures): void;
  /** The last screen; `names` by player number, `friends` when they go back to their room. */
  end(v: PlayerView, names: readonly string[], friends: boolean, gain: Gain, aims: readonly Standing[], gaveUp: boolean, /** After a challenge of the day: days in a row. */ run: number | undefined, /** What it did in the league, once the server has said. */ rated: Rated | null, /** A match from Jogar played without a line: the league knows nothing of it. */ offline: boolean): void;
  /** The server's word on the league came after the last screen. */
  rated(m: Rated): void;
  /** How asking `rival` for a rematch stands. */
  rematch(state: RematchState, rival: string): void;
  /** The end for whoever gave up while the others go on. */
  gaveUp(): void;
  room(r: RoomView): void;
  code(): void;
  /** Asks for the player's name; `then` runs only once one is kept. `refused`: the server would not take the one they have. */
  askName(then?: () => void, refused?: boolean): void;
  /** Bad news, with a way back. */
  sorry(text: string): void;
  /** Something is still being told that way. */
  readonly telling: boolean;
  /** Out of a match that goes on: stay and watch, or leave. */
  fallen(): void;
  /** A line over everything, while it lasts; '' takes it away. */
  note(text: string): void;
  /** The player's name, account or progress changed. */
  named(): void;
  /** The windows of the account; undefined where there are none. */
  readonly account: AccountScreen | undefined;
  menu(): void;
  /** Whether the first match, with its guide, is still to come. */
  readonly newcomer: boolean;
  /** Shows a lesson; null when there are no more, which is remembered. */
  lesson(l: Lesson | null, all?: number): void;
  /** Shows a match's challenges for a moment, and keeps them in the menu. */
  aims(list: readonly Standing[], show: boolean): void;
  update(dt: number): void;
  closeAll(): void;
}

/** Builds the screens. */
export function createScreens(root: HTMLElement, act: ScreenActions): Screens {
  const primary = (text: string, go: () => void): HTMLButtonElement => { const b = button('primary', text, go, el('span', '', text)); return b; };
  const plainButton = (text: string, go: () => void): HTMLButtonElement => button('secondary', text, go, el('span', '', text));
  const paints: (() => void)[] = []; // both sound buttons show the same state
  const soundButton = (cls: string): HTMLButtonElement => {
    const b = button(cls, '', () => { act.sound(!act.soundOn()); for (const p of paints) p(); }), paint = (): void => { const on = act.soundOn(); b.replaceChildren(icon(on ? 'sound' : 'mute'), ...(cls === 'secondary' ? [el('span', '', on ? T.soundOn : T.soundOff)] : [])); b.setAttribute('aria-label', on ? T.soundOn : T.soundOff); };
    paint(); paints.push(paint);
    return b;
  };

  const musicText = el('span'), musicButton = button('secondary', '', () => { act.music(!act.musicOn()); paintMusic(); }, icon('music'), musicText);
  const paintMusic = (): void => { const t = act.musicOn() ? T.musicOn : T.musicOff; say(musicText, t); musicButton.setAttribute('aria-label', t); };
  paintMusic();
  const buzzText = el('span'), buzzButton = button('secondary', '', () => { act.buzz(!act.buzzOn()); paintBuzz(); }, icon('vibrate'), buzzText);
  const paintBuzz = (): void => { const t = act.buzzOn() ? T.vibrationOn : T.vibrationOff; say(buzzText, t); buzzButton.setAttribute('aria-label', t); };
  paintBuzz();

  const civs = createCivScreen(root, act.profile, act.sided), room = createRoom(root, { ...act, pickCiv: () => civs.open() }), called = el('b'), change = el('span'), who = button('nick', '', () => room.askName(), called, change);
  const friends = plainButton(T.friends, act.friends), daily = createDailyScreen(root, act.today, act.daily), profile = createProfileScreen(root, act.profile, act.myName, act.dressed, () => room.askName(), act.account && { ...act.account, enter: () => account?.open(), erase: () => account?.openErase() }), haveCode = button('quiet', T.haveCode, room.askCode, el('span', '', T.haveCode));
  const account = act.account && createAccountScreen(root, act.account);
  const standings = createTableScreen(root, act.askTable, act.tableClosed);
  const rankWords = el('b'), rankSign = el('span'), rankChip = button('chip panel rank-way', T.table, () => act.toTable(() => standings.open()), rankSign, el('span', '', '', rankWords));
  const showRank = (s: Rank | null): void => { const words = s ? leagueLine(s) : T.table; rankSign.replaceChildren(emblem(s?.league ?? null)); say(rankWords, words); rankChip.setAttribute('aria-label', s ? `${T.table}: ${words}` : T.table); };
  showRank(null);
  const home = el('main', 'home', '', el('div', 'home-words', '', el('h1', '', T.title), el('p', '', T.tagline), el('div', 'home-buttons', '', primary(T.play, act.play), el('div', 'home-row', '', daily.button, friends)), el('div', 'home-more', '', haveCode, who)), el('div', 'home-corner', '', profile.chip, soundButton('round home-sound'), rankChip), civs.button);
  const fill = el('i'), waitText = el('p', '', T.loading), again = plainButton(T.retry, act.retry); again.hidden = true;
  const wait = el('div', 'wait', '', el('div', 'panel wait-box', '', waitText, el('div', 'wait-bar', '', fill), again));
  const lookText = el('h2'), clock = el('p', 'look-clock'), foeName = el('b', 'theirs'), foeCiv = el('p', 'foe-civ'), foeSign = el('span', 'foe-sign'), versus = el('p', 'versus', '', el('b', 'mine', T.you), el('span', '', T.versus), foeSign, foeName);
  foeSign.setAttribute('role', 'img');
  let foeLeague: League | null = null;
  const cancel = plainButton(T.cancel, act.home), look = el('div', 'wait', '', el('div', 'panel wait-box', '', lookText, el('div', 'look-dots', '', el('i'), el('i'), el('i')), clock, versus, foeCiv, cancel));
  lookText.setAttribute('role', 'status');
  const againText = el('span', '', T.again), again2 = button('primary', T.again, act.again, againText);
  // The card is drawn when its window opens, so that sharing it is a single touch, as phones ask.
  const cardButton = button('secondary', T.makeCard, () => void openCard(), el('span', '', T.makeCardShort)), shot = el('img', 'shot'), cardSays = el('p'); shot.alt = T.cardAlt; cardSays.setAttribute('role', 'status');
  let file: File | null = null, address = '';
  const send = button('primary', T.share, () => { if (file) navigator.share({ files: [file], title: T.title, text: act.cardText() }).catch(() => { /* they changed their mind */ }); }, el('span', '', T.share)), keep = el('a', 'primary', T.download);
  keep.download = 'tres-eras.png';
  const cardBox = ask(root, T.makeCard, [el('div', 'card-row', '', shot, el('div', 'card-side', '', cardSays, send, keep, choice('ok', T.close, 'secondary')))], () => { shot.removeAttribute('src'); if (address) URL.revokeObjectURL(address); address = ''; file = null; });
  cardBox.classList.add('card-box');
  async function openCard(): Promise<void> {
    say(cardSays, T.making); send.hidden = keep.hidden = true; shot.hidden = true; show(cardBox);
    try {
      const made = await act.card(); if (!cardBox.open) return;
      file = made; shot.src = keep.href = address = URL.createObjectURL(made); shot.hidden = false; say(cardSays, '');
      const can = !!navigator.canShare?.({ files: [made] }); send.hidden = !can; keep.hidden = false; keep.className = can ? 'secondary' : 'primary';
    } catch { say(cardSays, T.cardFailed); }
  }
  const other = plainButton(T.another, act.another), asks = el('p', 'asks'); asks.setAttribute('role', 'status');
  const gainWords = el('b'), gainLevel = el('span'), gainBar = el('div'), gainRealm = el('p', 'grown'), gainBox = el('div', 'gain', '', el('div', '', '', gainLevel, gainWords), gainBar, gainRealm);
  const table = el('table'), feats = el('div', 'feats'), side = el('div', 'end-side'), tabs = (['sum', 'feats'] as const).map(t => button('tab', '', () => tab(t)));
  const tab = (t: 'sum' | 'feats'): void => { table.hidden = t !== 'sum'; feats.hidden = t !== 'feats'; tabs.forEach((b, i) => b.setAttribute('aria-pressed', String((i === 0) === (t === 'sum')))); };
  side.append(el('div', 'tabs', '', ...tabs), table, feats);
  const result = el('h1'), reason = el('p'), unranked = el('p', 'unranked');
  const leagueSign = el('span'), leagueWords = el('b'), leagueDelta = el('strong'), leagueFill = el('i'), leagueBar = el('span', 'xp-bar', '', leagueFill), leagueNote = el('small');
  const leagueBox = el('div', 'league', '', leagueSign, el('div', 'league-side', '', el('div', 'league-top', '', leagueWords, leagueDelta), leagueBar, leagueNote));
  const showRated = (m: Rated | null): void => {
    leagueBox.hidden = !m; if (!m) return;
    const g = leagueGain(m);
    leagueSign.replaceChildren(emblem(m.after.league)); say(leagueWords, g.words); say(leagueDelta, g.delta); say(leagueNote, m.why === 'off' && act.account && !act.account.signed() ? T.account.guest : g.note); leagueFill.style.width = `${Math.round(g.share * 100)}%`;
    leagueSign.hidden = leagueBar.hidden = !g.words; leagueBox.dataset.moved = g.moved ?? '';
  };
  const end = el('div', 'end', '', el('div', 'panel end-box', '', el('div', 'end-words', '', result, reason, unranked, leagueBox, gainBox, asks, el('div', 'end-buttons', '', again2, other, cardButton, plainButton(T.home, act.home))), side));
  const turn = el('div', 'turn', '', el('div', 'turn-phone'), el('h2', '', T.rotate), el('p', '', T.rotateWhy));
  for (const x of [home, look, wait, end]) x.hidden = true;

  // The match goes on behind the menu, as it must against somebody else.
  const resume = (): void => dialog.close();
  const dialog = el('dialog', 'panel'), pages = { menu: el('div', 'page'), sure: el('div', 'page') };
  const menuAims = el('ul', 'aim-list'), resignText = el('span'), resignWhy = el('p');
  const resignButton = button('secondary', T.resign, () => { if (act.standing() === 'out') { resume(); act.home(); return; } pages.menu.hidden = true; pages.sure.hidden = false; }, resignText);
  pages.menu.append(el('h2', '', T.menu), menuAims, primary(T.resume, resume), el('div', 'page-row', '', soundButton('secondary'), musicButton, act.buzzAble() ? buzzButton : null), resignButton);
  pages.sure.append(el('h2', '', T.resignSure), resignWhy, primary(T.keepPlaying, resume), button('secondary danger', T.resign, () => { resume(); act.resign(); }, el('span', '', T.resign)));
  dialog.append(pages.menu, pages.sure);
  dialog.addEventListener('click', e => { if (e.target === dialog) resume(); });

  // The first match's guide, and at the start of the others their three challenges.
  const tipText = el('p'), tipCount = el('small'), tip = el('div', 'tip panel', '', el('div', '', '', tipCount, tipText), button('quiet', T.skipGuide, () => endGuide(), el('span', '', T.skip))); tip.hidden = true; tip.setAttribute('role', 'status');
  let guided = false, aimsLeft = 0, aims: readonly Standing[] = [];
  try { guided = localStorage.getItem(GUIDE_KEY) === 'vistas'; } catch { /* then it is shown */ }
  function endGuide(): void { guided = true; tip.hidden = true; try { localStorage.setItem(GUIDE_KEY, 'vistas'); } catch { /* shown again next time */ } }
  const aimList = el('ul', 'aim-list'), aimTitle = el('b'), aimBox = el('div', 'aims panel', '', aimTitle, aimList); aimBox.hidden = true;
  const aimText = (a: Standing): string => T.challenge[a.id](a.goal, a.by ?? 0);
  function listAims(into: HTMLElement): void {
    into.replaceChildren(...aims.map(a => el('li', a.done ? 'done' : a.gone ? 'gone' : '', '', a.done ? icon('check') : icon('star'), el('span', '', aimText(a)), a.goal > 1 && !a.done ? el('small', '', `${a.value.toLocaleString('pt-PT')}/${a.goal.toLocaleString('pt-PT')}`) : null)));
  }
  // What the others say goes under whichever of the two is there.
  const under = new ResizeObserver(() => { const h = Math.max(tip.offsetHeight, aimBox.offsetHeight); root.style.setProperty('--under', `${h && h + 10}px`); }); under.observe(tip); under.observe(aimBox);
  const news = el('p'), newsBox = ask(root, T.title, [news, choice('ok', T.ok)], () => {});
  const out = ask(root, T.fallen, [el('p', '', T.fallenWhy), choice('stay', T.watch), choice('go', T.leave, 'secondary')], c => { if (c === 'go') act.home(); });
  const line = el('div', 'notice panel'); line.hidden = true; line.setAttribute('role', 'status');
  root.append(home, look, wait, end, tip, aimBox, dialog, line, turn);
  const words = (kind: string, title: string, why: string): void => { end.dataset.result = kind; result.textContent = title; reason.textContent = why; asks.textContent = ''; again2.disabled = false; };
  const named = (): void => { const n = act.myName(); say(called, n); called.hidden = !n; say(change, n ? T.change : T.pickName); who.setAttribute('aria-label', n ? `${T.change}: ${T.nickname}` : T.pickName); profile.refresh(); };
  named();

  return {
    named, account, code: room.askCode, askName: room.askName,
    room(r) { room.show(r); this.showScreen('room'); },
    sorry(text) { say(news, text); show(newsBox); }, get telling() { return newsBox.open; },
    fallen() { show(out); },
    note(text) { say(line, text); line.hidden = !text; },
    gaveUp() { words('lost', T.defeat, T.ending.resign.lost); say(unranked, ''); showRated(null); side.hidden = gainBox.hidden = other.hidden = cardButton.hidden = true; say(againText, T.backToRoom); again2.setAttribute('aria-label', T.backToRoom); this.closeAll(); this.showScreen('end'); },
    showScreen(name) { room.el.hidden = name !== 'room'; home.hidden = name !== 'home'; look.hidden = name !== 'search'; wait.hidden = name !== 'loading'; end.hidden = name !== 'end'; if (name !== 'match') tip.hidden = aimBox.hidden = true; if (name === 'home') { profile.refresh(); daily.refresh(); } },
    loading(share) { fill.style.width = `${Math.round(share * 100)}%`; },
    failed() { waitText.textContent = T.loadFailed; again.hidden = false; },
    rank: showRank, table: standings.show, tableFailed: standings.failed,
    search(seconds, found, civ, league) {
      if (league !== foeLeague) { foeLeague = league; foeSign.replaceChildren(...(league ? [emblem(league)] : [])); if (league) foeSign.setAttribute('aria-label', T.leagues[league]); else foeSign.removeAttribute('aria-label'); }
      foeSign.hidden = !league;
      say(foeCiv, civ ? T.civs[civ] : ''); say(lookText, found ? T.found : T.searching); say(clock, `0:${String(Math.floor(seconds)).padStart(2, '0')}`); say(foeName, found); look.classList.toggle('met', !!found); cancel.hidden = !!found; },
    pictures(p) { civs.pictures(p); daily.pictures(p); },
    rated: showRated,
    end(v, names, friends, gain, list, gaveUp, run, rated, offline) {
      showRated(rated);
      const r = v.result!, won = r.winners.includes(v.me.id), draw = !r.winners.length;
      words(draw ? 'draw' : won ? 'won' : 'lost', draw ? T.draw : won ? T.victory : T.defeat, draw ? T.drawWhy : T.ending[endedBy(r.reason, won, gaveUp)][won ? 'won' : 'lost']);
      const retry = run === undefined ? T.rematch.open : T.dailyAgain; say(againText, retry); again2.setAttribute('aria-label', retry); other.hidden = friends || run !== undefined;
      if (run !== undefined) say(asks, list[0].done ? `${T.dailyMet}. ${T.dailyRunNow(run)}.` : T.dailyMissed); side.hidden = gainBox.hidden = false; say(unranked, offline ? T.leagueOffline : '');
      const realm = realmOf(gain.to.level).now, grown = realm.id !== realmOf(gain.from.level).now.id; say(gainLevel, `${T.realms[realm.id]}, ${T.level(gain.to.level).toLowerCase()}`); say(gainWords, T.xp(gain.xp)); say(gainRealm, grown ? `${T.realmNow(T.realms[realm.id])}!` : ''); gainBar.replaceChildren(levelBar(gain.to)); gainBox.classList.toggle('up', gain.to.level > gain.from.level);
      aims = list; const met = aims.filter(a => a.done).length, aimRows = el('ul', 'aim-list'); listAims(aimRows); tabs[0].textContent = T.summary; tabs[1].textContent = T.challengesTab(met, aims.length); tabs[1].classList.toggle('news', gain.opened.length + gain.records.length > 0);
      feats.replaceChildren(aimRows, ...gain.records.map(r => el('p', 'record', '', icon('crown'), el('span', '', T.newRecord[r]))), ...(gain.opened.length ? [el('p', 'record', T.opened), el('div', 'look-row', '', ...gain.opened.map(o => el('div', 'look-choice', '', swatch(o.part, o.id, act.profile.now.look), el('small', '', T.looks[o.part][o.id]))))] : []));
      tab(run === undefined ? 'sum' : 'feats');
      const r2 = summary(v, names), cell = (tag: 'th' | 'td', cls: string, text: string, scope = ''): HTMLElement => { const h = el(tag, cls, text); if (scope) h.setAttribute('scope', scope); return h; };
      table.replaceChildren(el('caption', '', T.lasted(r2.length)),
        el('thead', '', '', el('tr', '', '', el('td'), ...r2.players.map(p => { const h = cell('th', `${p.won ? 'winner' : ''}${p.me ? ' me' : ''}`, p.name, 'col'); h.style.color = PLAYER_COLORS[p.id]; return h; }))),
        el('tbody', '', '', ...r2.rows.map(x => el('tr', x.key === 'total' ? 'total' : '', '', cell('th', '', T.figures[x.key], 'row'), ...x.values.map((n, k) => cell('td', x.best[k] ? 'best' : '', n.toLocaleString('pt-PT')))))));
      end.dataset.many = String(r2.players.length > 2); cardButton.hidden = false;
      this.closeAll(); this.showScreen('end');
    },
    rematch(state, rival) {
      const label = state === 'alone' ? T.again : state === 'asked' || state === 'on' ? T.rematch.asked(rival) : state === 'wanted' ? T.rematch.wanted : T.rematch.open;
      say(againText, label); again2.setAttribute('aria-label', label); again2.disabled = state === 'asked' || state === 'on'; other.hidden = state === 'alone';
      say(asks, state === 'wanted' ? T.rematch.wants(rival) : state === 'alone' ? T.rematch.gone(rival) : '');
    },
    menu() {
      const how = act.standing(), t = how === 'out' ? T.leave : T.resign; say(resignText, t); resignButton.setAttribute('aria-label', t); if (how !== 'out') say(resignWhy, T.resignWhy[how]);
      listAims(menuAims); menuAims.hidden = !aims.length; pages.menu.hidden = false; pages.sure.hidden = true; show(dialog);
    },
    get newcomer() { return !guided; },
    lesson(l) { if (guided) return; if (!l) { endGuide(); return; } tip.hidden = false; const words = T.lessons[l]; say(tipText, typeof words === 'string' ? words : words(act.profile.now.civ)); say(tipCount, T.lessonOf(LESSONS.indexOf(l) + 1, LESSONS.length)); },
    aims(list, show) { aims = list; aimBox.hidden = !show; aimsLeft = AIMS; say(aimTitle, list.length > 1 ? T.challengesTitle : T.daily); if (show) listAims(aimList); },
    update(dt) { if (!aimBox.hidden && (aimsLeft -= dt) <= 0) aimBox.hidden = true; },
    closeAll() { for (const d of [dialog, out, cardBox]) if (d.open) d.close(); room.closeAll(); account?.close(); profile.close(); standings.close(); civs.close(); daily.close(); tip.hidden = aimBox.hidden = true; },
  };
}
