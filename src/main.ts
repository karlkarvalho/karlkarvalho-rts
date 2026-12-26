// The page: loads the models, takes the player from the first screen through a match to the
// last, and draws. The rules are in sim/; what the checks drive is in hook.ts.

import './client/hud/hud.css';
import './client/screens.css';
import { type Assets, loadAssets } from './client/assets';
import { type Controls, createControls } from './client/controls';
import { createHud, type Hud } from './client/hud/hud';
import { createOpponents, FOUND_FOR } from './client/opponents';
import { type Pictures, takePictures } from './client/pictures';
import { createRenderer, createScene, type Scene } from './client/scene/scene';
import { createScreens, type ScreenName } from './client/screens';
import { createSounds } from './client/sound';
import { clock, install, manual, params, seedFrom } from './hook';
import { localSession } from './session/localSession';
import type { Session } from './session/session';
import { TICK } from './sim/balance';
import { STAGES } from './stage';

const AFTERMATH = 2.6; // seconds between a match's end and the last screen
const SLOW = 1 / 30, SAMPLE = 60, LOWEST = 1, STEP = 0.25; // when the picture gets less sharp, judged over how many frames
const NOBODY: ReadonlySet<number> = new Set();

const canvas = document.querySelector<HTMLCanvasElement>('#game')!, ui = document.querySelector<HTMLElement>('#ui')!;
const opponents = createOpponents({ getItem: k => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) });
let search: { spent: number; takes: number; foe: string } | null = null;
const renderer = createRenderer(canvas), sounds = createSounds();
type Match = { session: Session; scene: Scene; hands: Controls; hud: Hud; foe: string; over: number };
let match: Match | null = null, backdrop: { session: Session; scene: Scene } | null = null;
let assets: Assets | null = null, pictures: Pictures | null = null, name: ScreenName = 'home', last = clock.now();
let sharp = Math.min(2, devicePixelRatio || 1), frames = 0, spent = 0;
let nextSeed = seedFrom(Math.floor(Math.random() * 1e9) + 1);

const screens = createScreens(ui, {
  play, home: goHome, retry: () => location.reload(),
  resign() { match?.session.send({ t: 'resign' }); },
  sound: on => sounds.turn(on), soundOn: () => sounds.on,
});
function go(to: ScreenName): void { name = to; screens.showScreen(to); }

function leave(): void {
  search = null;
  screens.closeAll();
  if (match) { match.hands.dispose(); match.hud.dispose(); match.scene.dispose(); match.session.dispose(); match = null; }
  if (backdrop) { backdrop.scene.dispose(); backdrop.session.dispose(); backdrop = null; }
}
/** Looks for an opponent, over the first screen's map; the match starts when one is found. */
function play(): void {
  if (!backdrop) goHome();
  search = { spent: 0, takes: opponents.wait(), foe: '' }; screens.search(0, ''); go('search');
}
/** Moves the search on. The models load meanwhile; only a slow connection ever sees them do it. */
function look(dt: number): void {
  if (!search) return;
  search.spent += dt;
  if (!search.foe && search.spent >= search.takes) { search.foe = opponents.name(); sounds.play('relic'); }
  screens.search(search.spent, search.foe);
  if (search.spent < search.takes + FOUND_FOR) return;
  if (!assets) { if (name !== 'loading') go('loading'); return; }
  const { foe } = search;
  begin(localSession(nextSeed), foe);
  nextSeed = (nextSeed * 48271 + 11) % 2147483647; // another map next time
}
function begin(session: Session, foe: string): void {
  leave();
  const scene = createScene(renderer, assets!, session); scene.sharpness(sharp);
  const hands = createControls(canvas, session, scene, { ordered(at, attack) { scene.mark(at, attack); sounds.play('order'); }, chosen() { sounds.play('tap'); } });
  match = { session, scene, hands, foe, hud: createHud(ui, session, scene.camera, hands, pictures!, foe, () => screens.menu()), over: 0 };
  last = clock.now(); go('match'); screens.tips(); draw(0);
}
/** The first screen, over a map where the villagers are already at work. */
function goHome(): void {
  leave(); go('home');
  if (!assets) return;
  const session = localSession(HOME_SEED), scene = createScene(renderer, assets, session); scene.sharpness(sharp);
  const { camera } = scene; camera.zoom(1.25, { x: innerWidth / 2, y: innerHeight / 2 }); camera.pan(innerWidth * 0.2, 0);
  backdrop = { session, scene }; draw(0);
}
const HOME_SEED = 12; // a green map

function draw(dt: number): void {
  if (backdrop) { backdrop.scene.play(backdrop.session.takeEvents()); backdrop.scene.draw(backdrop.session, NOBODY); return; }
  if (!match) return;
  const { session, scene, hands, hud } = match, events = session.takeEvents(), v = session.view();
  scene.play(events); hud.hear(events); sounds.hear(events, session.me, scene.camera.center);
  if (hud.alarmed()) sounds.play('alarm');
  if (v.result && name === 'match') {
    if (!match.over) sounds.play(v.result.winners.includes(session.me) ? 'victory' : 'defeat');
    match.over += dt; if (match.over >= AFTERMATH) { screens.end(v, match.foe); name = 'end'; }
  }
  if (v.result) scene.linger(dt);
  hands.update(dt); hud.update(dt);
  scene.draw(session, hands.sel);
}

/** Moves the match on by the page's clock. Nothing moves while the page is hidden. */
function frame(): void {
  const now = clock.now(), dt = now - last;
  last = now;
  if (document.hidden) return;
  (match ?? backdrop)?.session.update(dt);
  look(Math.min(dt, 0.25)); draw(Math.min(dt, 0.1));
  // A phone that cannot keep up gets a softer picture rather than a slower one.
  spent += dt;
  if (++frames < SAMPLE) return;
  if (spent / frames > SLOW && sharp > LOWEST) { sharp = Math.max(LOWEST, sharp - STEP); (match ?? backdrop)?.scene.sharpness(sharp); }
  frames = 0; spent = 0;
}
document.addEventListener('visibilitychange', () => { last = clock.now(); frames = 0; spent = 0; sounds.sleep(document.hidden); });
addEventListener('resize', () => { (match ?? backdrop)?.scene.resize(); draw(0); });
// The first touch anywhere is what lets a phone make sound; every button then clicks.
addEventListener('pointerup', () => sounds.wake(), { capture: true });
ui.addEventListener('click', e => { const b = (e.target as Element).closest('button'); if (b) { sounds.wake(); sounds.play(b.getAttribute('aria-disabled') === 'true' ? 'refused' : 'tap'); } }, { capture: true });

install({
  get scene() { return name; }, get state() { return match?.session.view() ?? null; },
  get camera() { return match ? { ...match.scene.camera.center } : undefined; },
  get drawn() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; },
  toScreen: at => match!.scene.camera.toScreen(at),
  press() {}, hold() {},
  step(n = 1, show = true) { for (let i = 0; i < n; i++) (match ?? backdrop)?.session.update(TICK); look(TICK * n); if (show) draw(TICK * n); },
});
go('home');
if (!manual) renderer.setAnimationLoop(frame);

try {
  assets = await loadAssets(share => screens.loading(share));
  pictures = takePictures(renderer, assets);
  const asked = params.get('scene');
  if (asked === 'match' || (asked && STAGES[asked])) begin(localSession(nextSeed, STAGES[asked]), opponents.name());
  else if (!search) goHome();
} catch (e) { console.error(e); go('loading'); screens.failed(); }
