// The room where friends gather, and the small windows for a name, a code, or bad news.

import { cleanName, LONGEST_NAME } from '../net/names';
import type { Mode, RoomView, Seat } from '../net/protocol';
import { button, el, icon, say, show as showWindow } from './hud/dom';
import { PLAYER_COLORS } from './scene/paint';
import { T } from './strings';

/** What the room asks of the page. */
export interface RoomActions {
  leaveRoom(): void; ready(on: boolean): void; mode(m: Mode): void; swap(id: number): void; bots(add: boolean): void; drop(id: number): void;
  /** Takes a new name; false when it cannot be used. */
  rename(name: string): boolean;
  /** The name they chose, or '' if they have not. */
  myName(): string;
  /** Whether the link goes through the phone's own sheet, with its apps; else it is copied. */
  readonly sheet: boolean;
  /** Hands the link of the room over. */
  invite(code: string): Promise<'shared' | 'copied' | 'failed'>;
  enter(code: string): void;
  /** Opens the choice of civilization. */
  pickCiv(): void;
}
/** The room's screen and its windows. */
export interface RoomScreen {
  readonly el: HTMLElement;
  show(r: RoomView): void;
  /** Opens the window for the name; `then` runs only once one is kept. `refused`: the server would not take the one they have. */
  askName(then?: () => void, refused?: boolean): void;
  askCode(): void;
  closeAll(): void;
}

let ids = 0;
/** A small window with a title, which goes by itself when a choice is made. Tells which button was used, '' for none. */
export function ask(root: HTMLElement, title: string, body: (Node | null)[], done: (choice: string) => void): HTMLDialogElement {
  const h = el('h1', 'ask-title', title), form = el('form', 'page', '', h, ...body), d = el('dialog', 'panel ask', '', form);
  h.id = `ask-${++ids}`; d.setAttribute('aria-labelledby', h.id); form.method = 'dialog'; form.noValidate = true;
  d.addEventListener('close', () => { const c = d.returnValue; d.returnValue = ''; done(c); });
  root.append(d);
  return d;
}
/** A button that closes the window it is in and says which it was. */
export function choice(value: string, text: string, cls = 'primary'): HTMLButtonElement { const b = el('button', cls, '', el('span', '', text)); b.type = 'submit'; b.value = value; return b; }

/** Builds the room. */
export function createRoom(root: HTMLElement, act: RoomActions): RoomScreen {
  let now: RoomView | null = null, note: ReturnType<typeof setTimeout> | undefined;
  const code = el('output', 'code'), told = el('p', 'told'); told.setAttribute('role', 'status'); code.setAttribute('aria-label', T.roomCode);
  const invite = button('primary', act.sheet ? T.shareLink : T.copyLink, () => {
    const c = now!.code; void act.invite(c).then(r => { clearTimeout(note); say(told, r === 'copied' ? T.copied : r === 'failed' ? T.notCopied(c) : ''); if (r !== 'failed') note = setTimeout(() => say(told, ''), 3000); });
  }, el('span', '', act.sheet ? T.shareLink : T.copyLink));
  const modes = (['free', 'teams'] as const).map(m => button('mode', T[m], () => act.mode(m), el('span', '', T[m])));
  const pick = el('div', 'modes', '', ...modes); pick.setAttribute('role', 'group');
  const seats = el('div', 'seats'), status = el('p', 'room-status'); status.setAttribute('role', 'status');
  const ready = button('primary room-ready', T.ready, () => act.ready(!mine()!.ready), el('span')), out = button('secondary', T.leave, act.leaveRoom, el('span', '', T.leave));
  const main = el('main', 'room', '', el('div', 'panel room-box', '',
    el('section', 'room-side', '', el('small', '', T.roomCode), code, invite, told, pick), el('section', 'room-main', '', seats, status, el('div', 'room-buttons', '', out, ready))));
  main.hidden = true;
  const mine = (): Seat | undefined => now?.seats.find(s => s.id === now!.me);

  function row(r: RoomView, s: Seat, i: number, host: boolean): HTMLElement {
    const me = s.id === r.me, dot = el('i', 'dot'); dot.style.background = PLAYER_COLORS[i];
    const state = s.bot ? '' : !s.here ? T.isAway : s.ready ? T.isReady : T.isNot;
    const words = el('span', 'seat-words', '', el('b', '', s.name), el('small', '', [me ? T.you : '', s.host ? T.host : '', s.civ ? T.civs[s.civ] : '', state].filter(Boolean).join(', ')));
    const line = el('div', `seat${s.ready && !s.bot ? ' is-ready' : ''}${s.here ? '' : ' is-away'}${me ? ' is-me' : ''}`, '', dot, words);
    if (me && !r.playing) line.append(button('seat-act', `${T.change}: ${T.nickname}`, () => askName(), el('span', '', T.change)));
    if (me && !r.playing) line.append(button('seat-act', T.civ, act.pickCiv, icon('helmet')));
    if (host && r.mode === 'teams' && !s.bot) line.append(button('seat-act', `${T.swap}: ${s.name}`, () => act.swap(s.id), el('span', '', '⇄')));
    if (host && s.bot && r.mode === 'free') line.append(button('seat-act', T.removeBot, () => act.bots(false), icon('close')));
    if (host && !s.bot && !s.here) line.append(button('seat-act', `${T.removeAway}: ${s.name}`, () => act.drop(s.id), icon('close')));
    return line;
  }
  function show(r: RoomView): void {
    now = r; main.hidden = false;
    const host = !!r.seats.find(s => s.id === r.me)?.host && !r.playing, me = mine();
    say(code, r.code);
    modes.forEach((b, i) => { const m = (['free', 'teams'] as const)[i]; b.setAttribute('aria-pressed', String(r.mode === m)); b.disabled = !host && r.mode !== m; });
    const rows = r.seats.map((s, i) => row(r, s, i, host));
    seats.className = `seats ${r.mode}`;
    if (r.mode === 'teams') seats.replaceChildren(...[0, 1].map(t => el('div', 'team', '', el('h2', '', T.team[t]), ...rows.filter((_, i) => r.seats[i].team === t))));
    else {
      for (let i = r.seats.length; i < 4; i++) rows.push(host && i === r.seats.length ? button('seat free', T.addBot, () => act.bots(true), el('span', '', `+ ${T.addBot}`)) : el('div', 'seat free', '', el('span', '', T.freeSeat)));
      seats.replaceChildren(...rows);
    }
    const alone = r.seats.length < 2;
    say(status, r.playing ? T.stillPlaying : r.count !== null ? T.startsIn(r.count) : alone ? T.waitFriends : T.waitReady); status.classList.toggle('counting', r.count !== null);
    ready.disabled = r.playing || alone; ready.classList.toggle('on', !!me?.ready); ready.setAttribute('aria-pressed', String(!!me?.ready)); say(ready.firstElementChild as HTMLElement, me?.ready ? T.notReady : T.ready); ready.setAttribute('aria-label', me?.ready ? T.notReady : T.ready);
  }

  // The windows ------------------------------------------------------------------------------
  const field = (label: string, most: number): HTMLInputElement => { const i = el('input', 'field'); i.type = 'text'; i.maxLength = most; i.autocomplete = 'off'; i.spellcheck = false; i.enterKeyHint = 'done'; i.setAttribute('aria-label', label); return i; };
  const name = field(T.nickname, LONGEST_NAME), wrong = el('p', 'wrong'); let after: (() => void) | undefined, barred = ''; /* the name the server refused */ wrong.id = 'nome-recusado'; wrong.setAttribute('role', 'alert'); name.setAttribute('autocapitalize', 'words');
  const nameBox = ask(root, T.nickname, [name, wrong, el('div', 'ask-buttons', '', cancel(), choice('ok', T.save))], c => { if (c === 'ok') after?.(); });
  nameBox.querySelector('form')!.addEventListener('submit', e => {
    if (((e as SubmitEvent).submitter as HTMLButtonElement | null)?.value === 'no' || cleanName(name.value) !== barred && act.rename(name.value)) return;
    e.preventDefault(); isBad(); name.select();
  });
  function isBad(): void { say(wrong, T.badName); wrong.classList.remove('why'); name.setAttribute('aria-describedby', wrong.id); }
  function askName(then?: () => void, refused = false): void { after = then; name.value = act.myName(); say(wrong, name.value ? '' : T.sorry.name); wrong.classList.add('why'); name.removeAttribute('aria-describedby'); if (refused && name.value) { barred = name.value; isBad(); } showWindow(nameBox); name.focus(); name.select(); }
  const digits = field(T.roomCode, 4); digits.classList.add('code-field'); digits.setAttribute('autocapitalize', 'characters'); digits.enterKeyHint = 'go';
  const codeBox = ask(root, T.enterCode, [digits, el('div', 'ask-buttons', '', cancel(), choice('ok', T.join))], c => { if (c === 'ok' && digits.value.trim()) act.enter(digits.value.trim().toUpperCase()); });
  // The Enter key takes the first button of a form, and that is the one that gives up.
  for (const [i, box] of [[name, nameBox], [digits, codeBox]] as const) i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); box.querySelector<HTMLButtonElement>('button[value=ok]')!.click(); } });
  root.append(main);

  return {
    el: main, show, askName,
    askCode() { digits.value = ''; showWindow(codeBox); digits.focus(); },
    closeAll() { for (const d of [nameBox, codeBox]) if (d.open) d.close(); },
  };
}
const cancel = (): HTMLButtonElement => choice('no', T.cancel, 'secondary');
