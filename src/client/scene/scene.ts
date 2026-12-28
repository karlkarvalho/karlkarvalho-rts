// The match as a picture. It reads the session and draws; it never changes anything.

import * as THREE from 'three';
import { trainable } from '../../sim/civs';
import { balance, TICK } from '../../sim/balance';
import type { EntityId, GameEvent, Vec } from '../../sim/types';
import feel from '../../../data/town_feel.json';
import type { Session } from '../../session/session';
import type { Assets } from '../assets';
import { type Buildings, center, createBuildings } from './buildings';
import { type CameraRig, createCamera } from './camera';
import { daylight } from './daylight';
import { createEffects, type Effects } from './effects';
import { createFortune } from './fortune';
import { createGrowth } from './growth';
import { createLiving } from './living';
import { createMarks, CROWD } from './marks';
import { shared } from './paint';
import { createTerrain, LOOKS, stillMaterial } from './terrain';
import { createUnits } from './units';

const SHARPEST = 2; // screen pixels drawn per CSS pixel: more is lost on a phone and costs heat
const SHADOW = 1024;

/** One match on the screen. */
export interface Scene {
  readonly camera: CameraRig;
  readonly ghost: Buildings['ghost'];
  draw(s: Session, sel: ReadonlySet<EntityId>): void;
  /** Tells the figures what just happened. */
  play(events: readonly GameEvent[]): void;
  /** Marks where an order sent the chosen. */
  mark(at: Vec, attack: boolean): void;
  readonly call: Effects['call'];
  readonly charge: Effects['charge'];
  /** Lets the picture run on when the match itself has ended. */
  linger(dt: number): void;
  /** Pixels drawn per CSS pixel: fewer on a phone that cannot keep up. */
  sharpness(n: number): void;
  /** Match time in seconds, between steps included; every animation runs on it. */
  readonly seconds: number;
  resize(): void;
  dispose(): void;
}

/** The one renderer of the page, which every match shares. */
export function createRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
  return r;
}

/** Sets a match out on the screen. */
export function createScene(renderer: THREE.WebGLRenderer, a: Assets, session: Session): Scene {
  const v = session.view(), look = LOOKS[v.theme], root = new THREE.Scene(), still = stillMaterial();
  const water = new THREE.Color(look.sky), dome = new THREE.HemisphereLight('#eaf3ff', v.theme === 'snow' ? '#8d9db0' : '#7d7a4e', 1.9);
  root.background = water.clone(); root.add(dome);
  const sun = new THREE.DirectionalLight('#fff0d2', 2.6);
  sun.castShadow = true; sun.shadow.mapSize.set(SHADOW, SHADOW); sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.03;
  root.add(sun, sun.target);
  const camera = createCamera({ size: v.size, base: v.me.base, width: innerWidth, height: innerHeight });
  // Everyone's clothes are made ready now, so that nothing stops when the first soldier comes out.
  for (const p of [v.me, ...v.others]) for (const k of trainable(p.civ)) a.dressed(k, p.civ);
  const terrain = createTerrain(root, v, a, still), buildings = createBuildings(root, a, v.theme, camera.yaw, still, session.me), units = createUnits(root, a, camera, () => calm.matches), marks = createMarks(root), effects = createEffects(root, a, still, camera, tiles => { if (!calm.matches) camera.shake(tiles); }), living = createLiving(root, v, still), fortune = createFortune(root, a, still);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const growth = createGrowth(() => calm.matches);
  let seconds = 0, extra = 0, sharp = SHARPEST;

  function resize(): void {
    renderer.setPixelRatio(Math.min(sharp, devicePixelRatio));
    // The canvas itself, not the window: an installed iPhone reports a window shorter than the screen.
    const { clientWidth: w, clientHeight: h } = renderer.domElement;
    renderer.setSize(w, h, false);
    camera.resize(w, h);
  }
  resize();

  // The water has one colour with what lies beyond it, whatever the light.
  const sea = root.getObjectByName('water'); if (sea) ((sea as THREE.Mesh).material as THREE.MeshBasicMaterial).color = root.background as THREE.Color;
  function light(): void {
    const day = daylight(seconds); sun.color.copy(day.sun); sun.intensity = day.strength; dome.color.copy(day.sky); dome.intensity = day.fill; (root.background as THREE.Color).copy(water).multiply(day.tint);
    // The sun's shadow covers what the screen shows, moved in whole texels so edges do not crawl.
    const r = Math.max(camera.camera.right, camera.camera.top * 1.6) + 3, texel = r * 2 / SHADOW, c = sun.shadow.camera;
    const x = Math.round(camera.center.x / texel) * texel, z = Math.round(camera.center.y / texel) * texel;
    // From behind the player's left shoulder.
    const side = camera.yaw + day.side;
    sun.target.position.set(x, 0, z); sun.position.set(x + Math.sin(side) * 24, day.height, z + Math.cos(side) * 24);
    if (c.right !== r) { c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = 100; c.updateProjectionMatrix(); }
  }

  return {
    camera, ghost: buildings.ghost,
    get seconds() { return seconds; },
    draw(s, sel) {
      const now = s.view(), prev = s.prevView(), alpha = s.alpha();
      seconds = (now.tick + alpha) * TICK + extra;
      const { clientWidth: w, clientHeight: h } = renderer.domElement, margin = camera.scale * 3;
      const onScreen = (p: Vec): boolean => { const q = camera.toScreen(p); return q.x > -margin && q.y > -margin && q.x < w + margin && q.y < h + margin * 1.5; };
      light();
      const { right, top } = camera.camera;
      terrain.draw(now, seconds, { center: camera.center, reach: Math.hypot(right, top / 0.66) + 1 });
      shared.uTime.value = seconds;
      for (const b of growth.look(now, seconds)) { const at = center(b); if (onScreen(at) && !b.stale) effects.grown(at, balance.buildings[b.kind].size); }
      let here = 0; for (const u of now.units) if (onScreen(u.pos)) here++;
      buildings.draw(now, seconds, onScreen, top * 2 <= feel.details_within && here <= CROWD, growth);
      const drawn = units.draw(prev, now, alpha, seconds, onScreen);
      marks.draw(now, drawn, sel, camera.camera, seconds, onScreen);
      effects.draw(now, drawn, seconds, onScreen);
      fortune.draw(prev, now, alpha, seconds, onScreen);
      living.draw(now, drawn, seconds, camera, onScreen);
      camera.tremble(seconds);
      renderer.render(root, camera.camera);
    },
    play(events) { units.play(events, seconds); buildings.hear(events, seconds); effects.hear(events, session.view()); },
    mark: effects.mark, call: effects.call, charge: effects.charge,
    linger(dt) { extra += dt; },
    sharpness(n) { sharp = n; resize(); },
    resize,
    dispose() { terrain.dispose(); buildings.dispose(); units.dispose(); marks.dispose(); effects.dispose(); living.dispose(); fortune.dispose(); still.dispose(); sun.shadow.map?.dispose(); },
  };
}
