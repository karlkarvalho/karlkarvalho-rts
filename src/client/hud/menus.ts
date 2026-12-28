// What the three menus and a building's own panel offer. Each is a row of cards that keeps
// itself up to date.

import { balance } from '../../sim/balance';
import { roleOf, trainable } from '../../sim/civs';
import { gatherTargets } from '../../sim/economy';
import { type Building, BUILDING_KINDS, type BuildingKind, type Command, type Resource, RESOURCES, type Split, type UnitKind, UPGRADES, type Upgrade } from '../../sim/types';
import type { Session } from '../../session/session';
import { FACES, isFace, PLAN, type Saying, SAYINGS } from '../../net/protocol';
import { face } from './faces';
import type { Pictures } from '../pictures';
import { buildRefusal, refusal } from '../refusal';
import { shiftOne } from '../sharing';
import { T, why } from '../strings';
import { card, type Card } from './card';
import { button, el, icon, say } from './dom';

/** What a menu needs from the rest of the interface. */
export interface MenuHost { s: Session; pics: Pictures; toast(text: string): void; place(kind: BuildingKind): void; close(): void }
/** An open menu. */
export interface Menu { readonly title: string; body: HTMLElement; update(): void }

const picture = (src: string): HTMLImageElement => { const i = el('img'); i.src = src; i.alt = ''; i.draggable = false; return i; };
const send = (h: MenuHost, c: Command, name: string): boolean => { const v = h.s.view(), bad = h.s.send(c); if (bad) h.toast(`${name}: ${refusal(c, bad, v)}`); return !bad; };
/** The name of a building with its article, after "Precisas de". */
const one = (k: BuildingKind): string => `${['house', 'farm', 'tower', 'workshop'].includes(k) ? 'uma' : 'um'} ${T.buildings[k]}`;

/** Everything that can be built. */
export function buildMenu(h: MenuHost): Menu {
  const cards = new Map<BuildingKind, Card>(), body = el('div', 'cards');
  const order = [...BUILDING_KINDS].filter(k => k !== 'townCenter').sort((a, b) => balance.buildings[a].age - balance.buildings[b].age);
  for (const kind of order) {
    const c = card({
      name: T.buildings[kind], pic: picture(h.pics.buildings[kind]), cost: balance.buildings[kind].cost, refused: h.toast,
      act() { h.place(kind); },
    });
    c.el.dataset.kind = kind; cards.set(kind, c); body.append(c.el);
  }
  return {
    title: T.build, body,
    update() {
      const v = h.s.view(), mine = v.buildings.filter(b => b.owner === v.me.id);
      for (const [kind, c] of cards) {
        const n = mine.filter(x => x.kind === kind).length;
        c.set({ off: buildRefusal(kind, v), note: T.buildingUse(kind, v.me.civ), badge: n ? String(n) : undefined });
      }
    },
  };
}

function unitCard(h: MenuHost, kind: UnitKind): { card: Card; update(): void } {
  const u = balance.units[kind], c = card({ name: T.units[kind], pic: picture(h.pics.units[kind]), cost: u.cost, refused: h.toast, act() { send(h, { t: 'train', kind }, T.units[kind]); } });
  c.el.dataset.kind = roleOf(kind);
  return {
    card: c,
    update() {
      const v = h.s.view(), bad = h.s.check({ t: 'train', kind });
      const waiting = v.buildings.reduce((n, b) => n + (b.owner === v.me.id ? b.queue.filter(q => q.kind === kind).length : 0), 0);
      c.set({ off: bad && (bad === 'population' ? refusal({ t: 'train', kind }, bad, v) : why(bad, { cost: u.cost, have: v.me.res, age: u.age, needs: one(u.trainedAt) })), note: T.beats[kind], badge: waiting ? `+${waiting}` : undefined });
    },
  };
}

/** Every soldier and engine; the right building is found by itself. */
export function trainMenu(h: MenuHost): Menu {
  const all = trainable(h.s.view().me.civ).filter(k => k !== 'villager').map(k => unitCard(h, k));
  return { title: T.train, body: el('div', 'cards', '', ...all.map(a => a.card.el)), update() { for (const a of all) a.update(); } };
}

/** A button that goes on while it is held down. */
function holding(cls: string, label: string, act: () => void, ...kids: Node[]): HTMLButtonElement {
  let timer = 0, went = false;
  const stop = (): void => clearTimeout(timer), again = (): void => { if (b.disabled || !b.isConnected) return; went = true; act(); timer = window.setTimeout(again, 130); };
  const b = button(cls, label, () => { if (!went) act(); went = false; }, ...kids);
  b.addEventListener('pointerdown', () => { stop(); went = false; timer = window.setTimeout(again, 450); });
  for (const e of ['pointerup', 'pointercancel', 'pointerleave'] as const) b.addEventListener(e, stop);
  return b;
}

/** More villagers, and how many of them gather each thing. */
export function villagerMenu(h: MenuHost): Menu {
  const more = unitCard(h, 'villager'), shares = new Map<Resource, { want: HTMLElement; now: HTMLElement; less: HTMLButtonElement; plus: HTMLButtonElement }>();
  const row = el('div', 'choices'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', T.priority.title);
  let lately: Resource[] = [];
  /** How many the player wants on each, out of all there are. */
  const wants = (): Split => { const v = h.s.view(); return gatherTargets(v.me.priority, v.units.filter(u => u.owner === v.me.id && u.kind === 'villager').length); };
  const even = button('choice', T.priority.balanced, () => { lately = []; send(h, { t: 'priority', value: 'balanced' }, T.priority.balanced); this_.update(); }, icon('balance'), el('span', '', T.priority.balanced));
  row.append(even);
  for (const r of RESOURCES) {
    const move = (by: 1 | -1): void => {
      const value = shiftOne(wants(), r, by, lately); if (!value) return;
      lately = [r, ...lately.filter(x => x !== r)]; send(h, { t: 'priority', value }, T.priority[r]); this_.update();
    };
    const want = el('b'), now = el('small'), less = holding('step', T.priority.less(T.priority[r]), () => move(-1), icon('minus')), plus = holding('step', T.priority.more(T.priority[r]), () => move(1), icon('plus'));
    const box = el('div', 'share', '', el('span', 'what', '', icon(r), want), now, el('div', 'steps', '', less, plus));
    box.setAttribute('role', 'group'); box.setAttribute('aria-label', T.priority[r]);
    shares.set(r, { want, now, less, plus }); row.append(box);
  }
  const this_: Menu = {
    get title() { const v = h.s.view(); return `${T.villagers} ${v.units.filter(u => u.owner === v.me.id && u.kind === 'villager').length + v.buildings.reduce((n, b) => n + (b.owner === v.me.id ? b.queue.filter(q => q.kind === 'villager').length : 0), 0)}/${balance.villagersMax}`; }, body: el('div', 'cards', '', more.card.el, el('div', 'priority', '', el('p', '', T.priority.title), row)),
    update() {
      more.update();
      const v = h.s.view(), kinds = new Map(v.nodes.map(n => [n.id, n.kind])), at = { food: 0, wood: 0, gold: 0 }, want = wants(), all = want.food + want.wood + want.gold;
      for (const u of v.units) if (u.owner === v.me.id && u.kind === 'villager' && u.order.t === 'gather') { const k = kinds.get(u.order.node); at[k === 'tree' ? 'wood' : k === 'mine' ? 'gold' : 'food']++; }
      else if (u.owner === v.me.id && u.order.t === 'deliver' && u.carry) at[u.carry.res]++;
      even.setAttribute('aria-pressed', String(v.me.priority === 'balanced'));
      // Some may be building or fleeing, or find nothing to gather: then it says how many are there now.
      for (const [r, s] of shares) { say(s.want, String(want[r])); say(s.now, at[r] === want[r] ? T.priority[r] : T.priority.now(at[r])); s.less.disabled = want[r] === 0; s.plus.disabled = want[r] === all; }
    },
  };
  return this_;
}

/** What can be said to the others: a row of faces, in the player's own colour, over the words; those about the plan only when there is a partner. */
export function talkMenu(h: MenuHost, partner: boolean, color: string, speak: (what: Saying) => void): Menu {
  const faces = el('div', 'faces', '', ...FACES.map(w => button('choice', T.say[w], () => { speak(w); h.close(); }, face(w, color))));
  const row = el('div', 'cards talk', '', ...SAYINGS.filter(w => !isFace(w)).filter(w => partner || !PLAN.includes(w)).map(w => button(`choice${PLAN.includes(w) ? ' plan' : ''}`, T.say[w], () => { speak(w); h.close(); }, el('span', '', T.say[w]))));
  return { title: T.messages, body: el('div', '', '', faces, row), update() { /* always the same */ } };
}

/** One building's own panel: its health, what it trains or improves, repair and cancel. */
export function buildingPanel(h: MenuHost, id: number): Menu | null {
  const find = (): Building | undefined => h.s.view().buildings.find(b => b.id === id && b.owner === h.s.me);
  const b = find();
  if (!b) return null;
  const parts: (() => void)[] = [], cards = el('div', 'cards'), state = el('p', 'state'), life = el('i'), bar = el('span', 'life', '', life);
  cards.append(el('div', 'about', '', picture(h.pics.buildings[b.kind]), el('div', '', '', bar, state)));
  const plain = (name: string, i: 'hammer' | 'close', c: Command, show: (x: Building) => boolean): void => {
    const x = button('plain', name, () => { send(h, c, name); if (c.t === 'cancelBuild') h.close(); }, icon(i), el('span', '', name));
    cards.append(x); parts.push(() => { const f = find(); x.hidden = !f || !show(f); });
  };
  for (const kind of trainable(h.s.view().me.civ)) if (balance.units[kind].trainedAt === b.kind) { const u = unitCard(h, kind); cards.append(u.card.el); parts.push(() => { u.card.el.hidden = (find()?.progress ?? 0) < 1; u.update(); }); }
  for (const up of UPGRADES) if (balance.upgrades[up].at === b.kind) { const u = upgradeCard(h, up); cards.append(u.el); parts.push(() => { u.el.hidden = (find()?.progress ?? 0) < 1; u.update(); }); }
  if (b.kind === balance.trade.at) for (const give of ['food', 'wood'] as const) { const u = tradeCard(h, give); cards.append(u.el); parts.push(() => { u.el.hidden = (find()?.progress ?? 0) < 1; u.update(); }); }
  plain(T.repair, 'hammer', { t: 'repair', building: id }, x => x.progress >= 1 && x.hp < balance.buildings[x.kind].hp - 1);
  plain(T.cancelBuild, 'close', { t: 'cancelBuild', building: id }, x => x.progress < 1);
  return {
    title: T.buildings[b.kind], body: cards,
    update() {
      const x = find();
      if (!x) { h.close(); return; }
      const full = balance.buildings[x.kind].hp, share = x.progress < 1 ? x.progress : x.hp / full;
      life.style.width = `${Math.round(share * 100)}%`; bar.classList.toggle('site', x.progress < 1);
      const q = x.queue[0];
      say(state, x.progress < 1 ? `${T.building}: ${Math.round(x.progress * 100)}%` : q ? `${T.queue}: ${x.queue.length} (${x.kind === 'townCenter' && h.s.view().me.ageLeft !== null ? T.waitAge : `${Math.ceil(q.left)} s`})` : `${Math.ceil(x.hp)} / ${full}`);
      for (const p of parts) p();
    },
  };
}

function upgradeCard(h: MenuHost, up: Upgrade): { el: HTMLElement; update(): void } {
  const o = balance.upgrades[up], pic = icon(up === 'attack' ? 'swords' : up === 'health' ? 'helmet' : 'pick');
  const c = card({ name: T.upgrades[up], pic, cost: o.cost, refused: h.toast, act() { send(h, { t: 'research', up }, T.upgrades[up]); } });
  return {
    el: c.el,
    update() {
      const v = h.s.view(), now = v.me.researching.find(r => r.up === up), bad = h.s.check({ t: 'research', up });
      c.set({ off: now ? `${T.underway}: ${Math.ceil(now.left)} s` : bad && why(bad, { cost: o.cost, have: v.me.res, age: o.age, needs: up === 'gather2' ? T.upgrades.gather1 : undefined }), note: T.upgradeUse[up] });
    },
  };
}

/** Food or wood for gold. */
function tradeCard(h: MenuHost, give: 'food' | 'wood'): { el: HTMLElement; update(): void } {
  const { trade } = balance, cost = { [give]: trade.give }, c = card({ name: T.trade[give], pic: icon('gold'), cost, refused: h.toast, act() { send(h, { t: 'trade', give }, T.trade[give]); } });
  return { el: c.el, update() { const v = h.s.view(), bad = h.s.check({ t: 'trade', give }); c.set({ off: bad && why(bad, { cost, have: v.me.res, age: trade.age }), note: T.trade.gives(trade.gold) }); } };
}
