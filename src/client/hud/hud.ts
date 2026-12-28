// The interface over the map. It shows what the session says and passes on what is touched;
// it holds nothing of the match itself.

import { balance, TICK } from '../../sim/balance';
import { attacking } from '../../sim/commands';
import { type Age, type BuildingKind, type FortuneKind, type GameEvent, RESOURCES, UNIT_KINDS, type UnitKind, type Vec } from '../../sim/types';
import type { Session } from '../../session/session';
import type { Controls } from '../controls';
import { armyCall } from '../feel';
import type { Pictures } from '../pictures';
import type { CameraRig } from '../scene/camera';
import type { PlayerView } from '../../sim/vision';
import { PLAYER_COLORS } from '../scene/paint';
import { T, why } from '../strings';
import { button, el, icon, say } from './dom';
import { isFace, type Saying } from '../../net/protocol';
import { face } from './faces';
import online from '../../../data/online.json' with { type: 'json' };
import { buildingPanel, buildMenu, type Menu, type MenuHost, talkMenu, trainMenu, villagerMenu } from './menus';
import { createMinimap } from './minimap';

const TOAST = 2.6, ALERT = 6, QUIET = 12; // seconds a line stays, the alarm stays, and between alarms
const SPOKEN = 6, FADING = 1.2; // seconds a message stays, the last of them fading away
const KEPT = 20; // messages at most
const EVERY = 0.2; // seconds between refreshes of an open menu

/** The interface of one match. */
export interface Hud {
  /** Brings everything up to date; `dt` in seconds of real time. */
  update(dt: number): void;
  hear(events: readonly GameEvent[]): void;
  toast(text: string): void;
  /** True once each time the alarm goes up, for its sound. */
  alarmed(): boolean;
  /** Somebody said something, perhaps about a place. */
  said(by: number, what: Saying, at?: Vec): void;
  /** Makes what a lesson is about stand out; null for nothing. */
  hint(lesson: string | null): void;
  dispose(): void;
}
/** What only some matches have. */
const HUSH = online.speak * 1000 + 300; // milliseconds
export interface HudExtras {
  /** Says something to the others; not there in the challenge of the day. */
  speak?(what: Saying, at: Vec): void;
  /** An army order was taken, with where its horn sounds from; or the war cry was given. */
  called?(kind: 'attack' | 'retreat' | 'cry', at: Vec): void;
}

/** The player's own points. */
const own = (v: PlayerView): number => Math.round(Object.values(v.me.score).reduce((a, b) => a + b, 0));
/** The points of the player's side, and of the best of the others with the player who leads it. */
export function standings(v: PlayerView): { mine: number; best: { points: number; id: number } } {
  const mine = own(v) + v.others.reduce((n, o) => n + (o.team === v.me.team ? o.score : 0), 0), sides = new Map<number, { points: number; id: number; top: number }>();
  for (const o of v.others) if (o.team !== v.me.team) { const x = sides.get(o.team) ?? { points: 0, id: o.id, top: -1 }; x.points += o.score; if (o.score > x.top) { x.top = o.score; x.id = o.id; } sides.set(o.team, x); }
  return { mine, best: [...sides.values()].reduce((a, b) => b.points > a.points ? b : a) };
}

/** Builds the interface. `openMenu` is for the button that leads out of the match. */
export function createHud(root: HTMLElement, s: Session, cam: CameraRig, ui: Controls, pics: Pictures, names: readonly string[], openMenu: () => void, extras: HudExtras = {}): Hud {
  const me = PLAYER_COLORS[s.me], hud = el('div', 'hud'); hud.style.setProperty('--mine', me);
  root.append(hud);

  // Above: what the player has, the way to the next age, the clock and the small map.
  const res = Object.fromEntries(RESOURCES.map(r => [r, el('b', `res-${r}`)])) as Record<typeof RESOURCES[number], HTMLElement>, pop = el('b', 'pop');
  const stock = el('div', 'stock panel', '', ...RESOURCES.map(r => el('span', '', '', icon(r), res[r])), el('span', '', '', icon('people'), pop));
  stock.setAttribute('role', 'status'); stock.setAttribute('aria-live', 'off');
  const ageName = el('span', 'age-name'), ageNote = el('small'), ageFill = el('i');
  const age = button('age', '', () => {
    const v = s.view(), next = balance.ages[v.me.age + 1], bad = next ? s.send({ t: 'advanceAge' }) : 'alreadyDone';
    if (bad) toast(ageWhy(bad)); 
  }, ageFill, icon('crown'), el('span', 'age-words', '', ageName, ageNote));
  const ageWhy = (bad: NonNullable<ReturnType<Session['check']>>): string => {
    const v = s.view(), next = v.me.age + 1;
    if (v.me.age >= 2) return T.lastAge;
    if (v.me.ageLeft !== null) return T.advancing[next];
    return why(bad, { cost: balance.ages[next].cost, have: v.me.res, needs: next === 1 ? `um ${T.buildings.barracks}` : `${balance.castleAgeBuildings} edifícios feudais` });
  };
  /** The line under the age's name, made again only when it differs. */
  let noted = '';
  const note = (key: string, kids: (string | Node)[] = [key]): void => { if (key !== noted) { noted = key; ageNote.replaceChildren(...kids); } };
  /** What `ageWhy` says, short enough for the button: what is missing of the price is a number and its sign. */
  const noteWhy = (bad: NonNullable<ReturnType<Session['check']>>): void => {
    const v = s.view(), next = v.me.age + 1, { cost } = balance.ages[next];
    if (bad !== 'resources') return note(bad === 'requirement' ? T.ageNeeds(next, balance.castleAgeBuildings) : ageWhy(bad));
    const short = RESOURCES.map(r => [r, Math.ceil((cost[r] ?? 0) - v.me.res[r])] as const).filter(([, n]) => n > 0);
    note(short.join(), [T.lack(short.length === 1 ? short[0][1] : 2), ...short.flatMap(([r, n]) => [` ${n}`, icon(r)])]);
  };
  const map = createMinimap(cam, s.view().size), clock = el('b', 'clock'), scoreMine = el('span', 'mine'), scoreTheirs = el('span', 'theirs');
  const corner = el('div', 'corner', '', map.el, el('div', 'time panel', '', clock, el('span', 'scores', '', scoreMine, scoreTheirs)));
  const menuButton = button('round menu-button', T.menu, openMenu, icon('menu'));
  const { speak } = extras, partner = s.view().others.some(o => o.team === s.view().me.team);
  /** The server lets nobody speak again at once, so the button rests too. */
  const hush = (): void => { if (talkButton) { talkButton.disabled = true; setTimeout(() => { talkButton.disabled = false; }, HUSH); } };
  const talkButton: HTMLButtonElement | null = speak ? button('round menu-button', T.messages, () => { ui.clear(); panelOf = null; show(talk = talkMenu(host, partner, PLAYER_COLORS[s.me], w => { speak(w, w === 'help' ? (troubleLeft > 0 && trouble) || s.view().me.base : { ...cam.center }); hush(); })); }, icon('talk')) : null;
  const top = el('div', 'top', '', stock, age, el('span', 'gap'), talkButton, menuButton, corner), heard = el('div', 'heard'); heard.setAttribute('role', 'log');

  // Below: the economy under the left thumb, the army under the right.
  const big = (cls: string, name: string, i: Parameters<typeof icon>[0], act: () => void): HTMLButtonElement => button(`round ${cls}`, name, act, icon(i), el('span', '', name));
  const mark = el('i', 'mark', '!'); mark.hidden = true;
  const buildButton = big('big build', T.build, 'hammer', () => open('build')); buildButton.append(mark);
  const workButton = big('mid work', T.villagers, 'people', () => open('villagers')), idle = el('i', 'count'); workButton.append(idle);
  const trainButton = big('mid drill', T.train, 'helmet', () => open('train')), allButton = big('small everyone', T.everyone, 'flag', () => { ui.army(); if (!ui.sel.size) toast(why('requirement', { needs: 'tropas' })); });
  const attackButton = big('big war', T.attack, 'swords', () => { const bad = armyCall('attack', s.view(), () => s.send({ t: 'attackNearest' }), extras.called); toast(bad ? why(bad, { needs: 'tropas' }) : T.toBattle); });
  const retreatButton = big('small fall-back', T.retreat, 'back', () => { const bad = armyCall('retreat', s.view(), () => s.send({ t: 'retreat' }), extras.called); toast(bad ? why(bad, { needs: 'tropas' }) : T.goingHome); }); retreatButton.hidden = true;
  const cryButton = big('small cry', T.cry, 'sound', () => { const bad = s.send({ t: 'warCry' }); if (!bad) extras.called?.('cry', { ...cam.center }); toast(bad ? why(bad, { needs: 'tropas' }) : T.warCry); }), cryText = cryButton.lastElementChild as HTMLElement; cryButton.hidden = true;
  const gains = T.cryGains(balance.warCry.damage, balance.warCry.speed); cryButton.append(...gains.map((g, i) => el('small', '', '', icon(i ? 'fast' : 'sword'), el('b', '', g.split(' ')[0])))); cryButton.setAttribute('aria-description', gains.join(', '));
  const chosen = el('div', 'chosen panel'); chosen.hidden = true;
  const bottom = el('div', 'bottom', '', el('div', 'side', '', buildButton, workButton), chosen, el('div', 'side right', '', trainButton, el('div', 'stack', '', allButton, attackButton, retreatButton, cryButton)));

  // Over the bottom row: an open menu, or the bar for putting a building in place.
  const title = el('h2'), shut = button('round close', T.close, () => close(), icon('close')), body = el('div', 'sheet-body');
  const sheet = el('section', 'sheet panel', '', el('header', '', '', title, shut), body); sheet.hidden = true;
  const placeName = el('b'), placeNote = el('small'), yes = button('round yes', T.placeHere, () => { if (ui.confirm()) refresh(); }, icon('check')), no = button('round no', T.dontPlace, () => { ui.cancelPlacing(); refresh(); }, icon('close'));
  const placing = el('div', 'placing panel', '', no, el('span', '', '', placeName, placeNote), yes); placing.hidden = true;

  const line = el('div', 'toast panel'); line.hidden = true; line.setAttribute('role', 'status');
  let pin: Vec | null = null, pinLeft = 0; const words: { row: HTMLElement; left: number }[] = [];
  let trouble: Vec | null = null, troubleLeft = 0, quiet = 0, lineLeft = 0, rang = false;
  const alarm = button('alarm', T.underAttack, () => { if (trouble) cam.centerOn(trouble); troubleLeft = 0; }, icon('alarm'), el('span', '', T.underAttack)); alarm.hidden = true;
  // What is going on on the map stays named, with the seconds it has left, and a touch goes there.
  const fortuneText = el('span'), fortune = button('fortune panel', '', () => { const v = s.view(), c = cam.center, all = v.fortune.prizes.map(p => p.at); const to = all.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0] ?? v.relic.at; cam.centerOn(to); }, icon('gold'), fortuneText); fortune.hidden = true;
  const going = (): void => {
    const f = s.view().fortune, kind: FortuneKind | null = f.prizes.length ? f.prizes[0].kind : f.blessed > 0 ? 'blessing' : null; fortune.hidden = !kind || !!placingNow(); if (!kind) return;
    const t = T.fortune[kind].name + (kind === 'blessing' ? `: ${Math.ceil(f.blessed)} s` : ''); say(fortuneText, t); if (fortune.getAttribute('aria-label') !== t) fortune.setAttribute('aria-label', t);
  };
  const placingNow = (): unknown => ui.placing;
  // Who is who, when there are more than two.
  const who = el('div', 'who'), rows = names.length > 2 ? names.map((name, id) => { const n = el('b'), row = el('span', id === s.me ? 'me' : '', '', el('i'), el('span', '', name), n); row.style.setProperty('--c', PLAYER_COLORS[id]); who.append(row); return { id, row, n }; }) : [];
  corner.append(who);
  // Whoever is reading back keeps them all there meanwhile.
  heard.addEventListener('pointerdown', () => { for (const w of words) w.left = SPOKEN; }); heard.addEventListener('scroll', () => heard.classList.toggle('more', heard.scrollTop > 2), { passive: true });
  hud.append(top, bottom, heard, sheet, placing, el('div', 'middle', '', alarm, fortune, line));

  function toast(text: string): void { if (!text) return; say(line, text); line.hidden = false; lineLeft = TOAST; }
  const host: MenuHost = { s, pics, toast, close: () => close(), place(kind: BuildingKind) { close(); ui.place(kind); refresh(); } };
  let menu: Menu | null = null, talk: Menu | null = null, panelOf: number | null = null, wait = 0, tick = -1;
  function show(m: Menu | null): void {
    menu = m; sheet.hidden = !m; bottom.hidden = !!m;
    if (!m) return;
    say(title, m.title); sheet.setAttribute('aria-label', m.title); body.replaceChildren(m.body); body.scrollLeft = 0; m.update(); wait = EVERY;
  }
  function open(which: 'build' | 'villagers' | 'train'): void { ui.clear(); panelOf = null; show(which === 'build' ? buildMenu(host) : which === 'villagers' ? villagerMenu(host) : trainMenu(host)); }
  function close(): void { if (panelOf !== null) { ui.clear(); panelOf = null; } show(null); }

  let shown = '';
  function showChosen(): void {
    const v = s.view(), counts = new Map<UnitKind, number>();
    for (const u of v.units) if (ui.sel.has(u.id)) counts.set(u.kind, (counts.get(u.kind) ?? 0) + 1);
    const key = [...counts].join();
    if (key === shown) return;
    shown = key; chosen.hidden = !counts.size; chosen.replaceChildren();
    if (!counts.size) return;
    for (const k of UNIT_KINDS) if (counts.has(k)) { const i = el('img'); i.src = pics.units[k]; i.alt = ''; chosen.append(button('kind', `${T.units[k]}: ${counts.get(k)}`, () => { ui.only(k); showChosen(); }, i, el('b', '', String(counts.get(k))))); }
    chosen.append(button('kind drop', T.deselect, () => { ui.clear(); showChosen(); }, icon('close')));
  }

  function figures(): void {
    const v = s.view(), next = (v.me.age + 1) as Age;
    for (const r of RESOURCES) say(res[r], String(Math.floor(v.me.res[r] + 1e-6)));
    say(pop, `${v.pop}/${v.popCap}`); pop.classList.toggle('full', v.pop >= v.popCap && v.popCap < balance.popMax);
    const t = Math.floor(v.tick * TICK + 1e-6);
    say(clock, `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`);
    const { mine, best } = standings(v);
    say(scoreMine, String(mine)); say(scoreTheirs, String(best.points)); scoreMine.style.color = me; scoreTheirs.style.color = PLAYER_COLORS[best.id]; scoreTheirs.title = names[best.id] ?? '';
    for (const { id, row, n } of rows) { const o = v.others.find(x => x.id === id); say(n, String(o ? o.score : own(v))); row.classList.toggle('out', !(o ?? v.me).alive); }
    hud.classList.toggle('watching', !v.me.alive);
    if (v.me.age >= 2) { ageFill.style.width = '0'; say(ageName, T.lastAge); note(''); age.className = 'age last'; age.setAttribute('aria-label', T.lastAge); }
    else if (v.me.ageLeft !== null) { say(ageName, T.ageOf[next]); note(T.ageIn(Math.ceil(v.me.ageLeft))); ageFill.style.width = `${100 - v.me.ageLeft / balance.ages[next].time * 100}%`; age.className = 'age going'; age.setAttribute('aria-label', T.advancing[next]); }
    else { const bad = s.check({ t: 'advanceAge' }); ageFill.style.width = '0'; say(ageName, T.ageOf[next]); if (bad) noteWhy(bad); else note('Avançar'); age.className = bad ? 'age' : 'age ready'; age.setAttribute('aria-label', T.advanceTo[next]); }
    needs(); going();
  }
  /** Marks Build when food or gold has run out near every drop-off. */
  let need = '';
  function needs(): void {
    const v = s.view(), mine = v.buildings.filter(b => b.owner === v.me.id && b.progress >= 1), drops = mine.filter(b => b.kind === 'townCenter' || b.kind === 'warehouse');
    const close = (kind: 'bush' | 'mine'): boolean => v.nodes.some(n => n.kind === kind && drops.some(d => Math.hypot(n.at.x - d.at.x - 1, n.at.y - d.at.y - 1) <= balance.gather.reach[kind]));
    const workers = v.units.filter(u => u.owner === v.me.id && u.kind === 'villager').length, farms = v.buildings.filter(b => b.owner === v.me.id && b.kind === 'farm').length;
    const now = !close('bush') && farms < Math.max(2, workers * 0.3) ? T.needFarms : v.me.age >= 1 && !close('mine') && v.me.res.gold < 200 ? v.nodes.some(n => n.kind === 'mine') || !mine.some(b => b.kind === balance.trade.at) ? T.needGold : T.trade.hint : '';
    mark.hidden = !now;
    if (now && now !== need) toast(now);
    need = now;
    const lazy = v.units.filter(u => u.owner === v.me.id && u.kind === 'villager' && u.order.t === 'idle').length;
    say(idle, String(workers)); idle.classList.toggle('lazy', lazy > 2);
  }

  function refresh(): void {
    const v = s.view();
    if (v.tick !== tick) { tick = v.tick; if (tick % 2 === 0 || tick < 3) figures(); map.update(v, troubleLeft > 0 ? trouble : null, pinLeft > 0 ? pin : null); }
    // One of the player's own buildings chosen on the map opens its panel.
    const only = ui.sel.size === 1 ? v.buildings.find(b => ui.sel.has(b.id))?.id ?? null : null;
    if (only !== null && only !== panelOf) { panelOf = only; show(buildingPanel(host, only)); } else if (only === null && panelOf !== null) { panelOf = null; show(null); }
    if (ui.sel.size && only === null && menu) show(null);
    // Nothing more is said once it is over.
    if (talkButton && v.result) { talkButton.hidden = true; if (menu && menu === talk) close(); }
    showChosen();
    // Only while some of the player's own are attacking; a partner's are in the view too.
    retreatButton.hidden = !!v.result || !v.me.alive || !v.units.some(u => u.owner === v.me.id && attacking(u));
    // There from the first soldier on; while it recharges it counts the seconds.
    cryButton.hidden = !!v.result || !v.me.alive || !v.units.some(u => u.owner === v.me.id && u.kind !== 'villager');
    const left = Math.ceil(v.me.cry.ready - 1e-6); cryButton.classList.toggle('waiting', left > 0);
    if (cryText.textContent !== (left > 0 ? String(left) : T.cry)) { say(cryText, left > 0 ? String(left) : T.cry); cryButton.setAttribute('aria-label', left > 0 ? T.cryIn(left) : T.cry); }
    const p = ui.placing;
    placing.hidden = !p; if (p) { bottom.hidden = true; say(placeName, T.buildings[p.kind]); say(placeNote, p.ok ? T.drag : T.badPlace); yes.disabled = !p.ok; } else bottom.hidden = !!menu;
  }
  figures(); refresh();

  return {
    toast,
    alarmed() { const r = rang; rang = false; return r; },
    update(dt) {
      wait -= dt; if (menu && wait <= 0) { menu.update(); say(title, menu.title); wait = EVERY; }
      lineLeft -= dt; if (lineLeft <= 0) line.hidden = true;
      quiet -= dt; troubleLeft -= dt; alarm.hidden = troubleLeft <= 0;
      pinLeft -= dt; for (let i = words.length; i--;) { const w = words[i]; w.left -= dt; w.row.classList.toggle('going', w.left <= FADING); if (w.left <= 0) { w.row.remove(); words.splice(i, 1); } }
      refresh();
    },
    hear(events) {
      const v = s.view();
      for (const e of events) {
        const mine = e.player === v.me.id;
        if (e.t === 'underAttack' && mine) { trouble = e.at; if (quiet <= 0) { quiet = QUIET; troubleLeft = ALERT; rang = true; } }
        else if (e.t === 'age') toast(T.newAge(mine, T.ageOf[mine ? v.me.age : v.others.find(o => o.id === e.player)?.age ?? 1], names[e.player!] ?? ''));
        else if (e.t === 'fortune') toast(T.fortune[e.what!].begins);
        else if (e.t === 'prize' && e.what && e.what !== 'blessing') toast(T.fortune.taken(mine, names[e.player!] ?? '', e.what, balance.fortune[e.what].gold, balance.fortune[e.what].points));
        else if (e.t === 'relic') toast(T.relic(mine, names[e.player!] ?? ''));
        else if (e.t === 'built' && mine) toast(T.built(T.buildings[e.kind as BuildingKind]));
      }
    },
    said(by, what, at) {
      const row = at ? button('word panel', `${names[by]}: ${T.say[what]}`, () => cam.centerOn(at)) : el('div', 'word panel');
      const who = el('b', '', names[by] ?? ''); who.style.color = PLAYER_COLORS[by]; if (isFace(what)) { const f = face(what, PLAYER_COLORS[by]); f.setAttribute('role', 'img'); f.setAttribute('aria-label', T.say[what]); f.removeAttribute('aria-hidden'); row.classList.add('felt'); row.append(who, f); } else row.append(who, el('span', '', T.say[what]));
      heard.append(row); words.push({ row, left: SPOKEN }); if (words.length > KEPT) words.shift()!.row.remove();
      heard.scrollTop = heard.scrollHeight;
      if (at) { pin = at; pinLeft = SPOKEN; }
    },
    hint(lesson) { if (lesson) hud.dataset.hint = lesson; else delete hud.dataset.hint; },
    dispose() { hud.remove(); },
  };
}
