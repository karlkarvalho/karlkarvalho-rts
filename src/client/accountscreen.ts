// The windows of the account: signing in, whose progress to keep, and erasing it all.

import { button, el, icon, say, show } from './hud/dom';
import { ask, choice } from './room';
import { type Problem, problemOf } from './signing';
import { T } from './strings';

/** The ways in and out of an account. Each fails with an error that `problemOf` reads. */
export interface AccountWays {
  /** Done once Google's window can be opened. */
  ready(): Promise<void>;
  google(): Promise<void>;
  enter(email: string, password: string): Promise<void>;
  create(email: string, password: string): Promise<void>;
  reset(email: string): Promise<void>;
  /** Whether the one signed in came by Google. */
  byGoogle(): boolean;
  /** Makes sure it is them, without a password by Google, and erases it all. */
  erase(password?: string): Promise<void>;
}
/** The windows. */
export interface AccountScreen {
  open(): void;
  openErase(): void;
  /** Asks what to do with another's progress; '' when they would rather not say. */
  whose(): Promise<'only' | 'both' | ''>;
  /** Asks whether to sign out with progress still to be kept. */
  unsent(): Promise<boolean>;
  close(): void;
}

const SAYS: Record<Problem, string> = { wrong: T.account.wrong, taken: T.account.taken, weak: T.account.weak, email: T.account.badEmail, offline: T.account.offline, often: T.account.often, closed: T.account.closed, blocked: T.account.blocked, other: T.account.other };
const G = '<svg viewBox="0 0 24 24"><path d="M21.600 12.200c0-.7-.1-1.300-.2-2H12v3.900h5.400a4.600 4.600 0 0 1-2 3v2.500h3.200c1.900-1.700 3-4.300 3-7.400Z" fill="#4285f4"/><path d="M12 22c2.700 0 5-.9 6.600-2.400L15.400 17a6 6 0 0 1-9-3.100H3.100v2.600A10 10 0 0 0 12 22Z" fill="#34a853"/><path d="M6.400 13.900a6 6 0 0 1 0-3.800V7.500H3.100a10 10 0 0 0 0 9Z" fill="#fbbc05"/><path d="M12 6c1.500 0 2.800.5 3.800 1.500l2.900-2.900A10 10 0 0 0 3.100 7.500l3.300 2.600A6 6 0 0 1 12 6Z" fill="#ea4335"/></svg>';

/** A line to write in, under its name. */
function line(name: string, type: 'email' | 'password', fill: AutoFill): { row: HTMLElement; field: HTMLInputElement } {
  const field = el('input', 'field'); field.type = type; field.name = type; field.autocomplete = fill; field.maxLength = 256; field.spellcheck = false; field.setAttribute('autocapitalize', 'none');
  return { row: el('label', 'account-line', '', el('span', '', name), field), field };
}
/** A window of its own that does one thing at a time, and says how it went. */
function window_(root: HTMLElement, cls: string, title: string): { box: HTMLDialogElement; form: HTMLFormElement; says: HTMLElement; run(go: () => Promise<void>, failed?: string): Promise<boolean> } {
  const form = el('form', 'page'), says = el('p', 'wrong'), box = el('dialog', `panel ask ${cls}`, '', form, button('round close', T.close, () => box.close(), icon('close'))); let busy = false;
  form.noValidate = true; says.setAttribute('role', 'alert'); form.append(el('h1', 'ask-title', title)); box.setAttribute('aria-label', title); root.append(box);
  box.addEventListener('click', e => { if (e.target === box) box.close(); }); box.addEventListener('close', () => { for (const i of form.querySelectorAll<HTMLInputElement>('input[type=password]')) i.value = ''; say(says, ''); });
  return {
    box, form, says,
    async run(go, failed) {
      if (busy) return false;
      busy = true; form.setAttribute('aria-busy', 'true'); says.classList.add('why'); say(says, T.account.working);
      try { await go(); say(says, ''); return true; } catch (e) { const p = problemOf(e); if (!box.open) return false; says.classList.remove('why'); say(says, p === 'other' && failed ? failed : SAYS[p]); return false; } finally { busy = false; form.removeAttribute('aria-busy'); }
    },
  };
}

/** Builds the windows. */
export function createAccountScreen(root: HTMLElement, act: AccountWays): AccountScreen {
  const way = window_(root, 'account', T.account.way), email = line(T.account.email, 'email', 'email'), password = line(T.account.password, 'password', 'current-password');
  const done = (ok: boolean): void => { if (ok) way.box.close(); };
  const google = button('secondary google', T.account.google, () => void way.run(act.google).then(done), el('span', 'icon'), el('span', '', T.account.google)); (google.firstElementChild as HTMLElement).innerHTML = G;
  const enter = el('button', 'primary', '', el('span', '', T.account.enter)), create = button('secondary', T.account.create, () => { password.field.autocomplete = 'new-password'; go(act.create); }, el('span', '', T.account.create)); enter.type = 'submit';
  const forgot = button('quiet', T.account.forgot, () => void way.run(() => act.reset(email.field.value.trim())).then(ok => { if (ok) { way.says.classList.add('why'); say(way.says, T.account.sent); } }), el('span', '', T.account.forgot));
  const go = (how: AccountWays['enter']): void => void way.run(() => how(email.field.value.trim(), password.field.value)).then(done);
  way.form.append(google, el('p', 'or', T.account.or), el('div', 'account-lines', '', email.row, password.row), way.says, el('div', 'ask-buttons', '', create, enter), forgot);
  way.form.addEventListener('submit', e => { e.preventDefault(); password.field.autocomplete = 'current-password'; go(act.enter); });

  const end = window_(root, 'account-end', T.account.erase), again = line(T.account.password, 'password', 'current-password'), how = el('p'), wipe = el('button', 'secondary danger', '', el('span', '', T.account.erase)); wipe.type = 'submit';
  end.form.append(el('p', '', T.account.eraseSure), how, again.row, end.says, el('div', 'ask-buttons', '', button('primary', T.cancel, () => end.box.close(), el('span', '', T.cancel)), wipe));
  end.form.addEventListener('submit', e => { e.preventDefault(); void end.run(() => act.erase(act.byGoogle() ? undefined : again.field.value), T.account.eraseFailed).then(ok => { if (ok) end.box.close(); }); });

  let whose: ((c: 'only' | 'both' | '') => void) | null = null, unsent: ((go: boolean) => void) | null = null;
  const whoseBox = ask(root, T.account.whose, [choice('only', T.account.only), choice('both', T.account.both, 'secondary'), choice('', T.cancel, 'quiet')], c => { whose?.(c === 'only' || c === 'both' ? c : ''); whose = null; });
  const unsentBox = ask(root, T.account.leave, [el('p', '', T.account.unsent), el('div', 'ask-buttons', '', choice('no', T.cancel), choice('yes', T.account.leaveYes, 'secondary danger'))], c => { unsent?.(c === 'yes'); unsent = null; });
  return {
    open() { google.disabled = true; show(way.box); act.ready().then(() => { google.disabled = false; }, () => { if (!way.says.textContent) say(way.says, T.account.offline); }); },
    openErase() { const g = act.byGoogle(); say(how, g ? T.account.eraseAgain : T.account.erasePassword); again.row.hidden = g; show(end.box); },
    whose: () => new Promise(answer => { whose = answer; show(whoseBox); }), unsent: () => new Promise(answer => { unsent = answer; show(unsentBox); }),
    close() { for (const d of [way.box, end.box, whoseBox, unsentBox]) if (d.open) d.close(); },
  };
}
