// The small life of the map that no rule knows about: smoke from the chimneys, hens in the
// yards, hares that run from people, birds overhead, and what falls from the sky. It reads the
// view like the rest of the picture, and every place is worked out from the time, not kept.

import * as THREE from 'three';
import { balance } from '../../sim/balance';
import type { BuildingKind, Vec } from '../../sim/types';
import type { PlayerView } from '../../sim/vision';
import { Batch } from './batch';
import { center } from './buildings';
import type { CameraRig } from './camera';
import { joined } from './flags';
import { painted } from './paint';
import { speck } from './terrain';
import type { Drawn } from './units';

const HARES = 16, SCARE = 3.2; // how many on a map, and from how near they run
const FLOCK = 7, EVERY = 26, CROSS = 15; // birds together, seconds between flocks, seconds to cross
const PUFFS = 5, RISE = 3.4; // puffs over each chimney, seconds each lasts
/** Where the smoke comes out, in shares of the building's side, and how high in tiles. */
const CHIMNEY: Partial<Record<BuildingKind, [number, number, number]>> = { house: [0.12, -0.1, 1.5], townCenter: [-0.22, 0.05, 1.7] };
const SMITHY = [0.2, -0.12, 1.7] as const;
type Fall = { many: number; css: string[]; size: [number, number]; speed: number; drift: number };
const SKY: Record<PlayerView['theme'], Fall> = {
  snow: { many: 260, css: ['#ffffff', '#c3dcf2'], size: [0.075, 0.075], speed: 1.1, drift: 0.5 },
  autumn: { many: 80, css: ['#d9722b', '#c9962f', '#b5481f'], size: [0.11, 0.07], speed: 0.8, drift: 1 },
  meadow: { many: 50, css: ['#fff3c4', '#ffd9ec'], size: [0.05, 0.05], speed: 0.22, drift: 1.3 },
};

/** The small life of one match. */
export interface Living { draw(v: PlayerView, units: readonly Drawn[], seconds: number, cam: CameraRig, onScreen: (p: Vec) => boolean): void; dispose(): void }

/** Where a wanderer is at a moment: still, then on to the next of its spots, never far from home. */
export function wander(id: number, seconds: number, reach: number): { at: Vec; face: number; walking: boolean } {
  const pace = 5 + speck(id, 1) * 4, t = seconds / pace + speck(id, 2), i = Math.floor(t), part = Math.min(1, (t - i) * 4);
  const spot = (k: number): Vec => ({ x: (speck(id, k, 3) - 0.5) * 2 * reach, y: (speck(id, k, 4) - 0.5) * 2 * reach });
  const a = spot(i), b = spot(i + 1);
  return { at: { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part }, face: Math.atan2(b.x - a.x, b.y - a.y), walking: part < 1 };
}

/** Makes the small life. */
export function createLiving(parent: THREE.Object3D, start: PlayerView, material: THREE.Material): Living {
  const group = new THREE.Group(), sky = SKY[start.theme], n = start.size; parent.add(group);
  const make = (g: THREE.BufferGeometry, m: THREE.Material, most: number): THREE.InstancedMesh => { const x = new THREE.InstancedMesh(g, m, most); x.frustumCulled = false; x.count = 0; x.setColorAt(0, new THREE.Color()); group.add(x); return x; };
  const hen = new Batch(group, henShape(), material), hare = new Batch(group, hareShape(start.theme === 'snow' ? '#eef1f4' : '#a07a50'), material, { shadow: true });
  const smoke = make(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ flatShading: true, transparent: true, opacity: 0.5, depthWrite: false }), 120);
  const fall = make(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false }), sky.many); fall.renderOrder = 8;
  const wing = make(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.1, 0, 0, 0.12, 0.42, 0.05, -0.04], 3)), new THREE.MeshBasicMaterial({ color: '#2b2f38', side: THREE.DoubleSide }), FLOCK * 2);
  // Hares live on open ground, away from the bases and from all there is to gather.
  const bases = [start.me.base, ...start.others.map(o => o.base), start.relic.at], homes: Vec[] = [];
  for (let i = 0; i < 400 && homes.length < HARES * n / 64; i++) {
    const at = { x: 3 + speck(i, 11) * (n - 6), y: 3 + speck(i, 12) * (n - 6) };
    if (bases.every(b => Math.hypot(b.x - at.x, b.y - at.y) > 9) && start.nodes.every(o => Math.hypot(o.at.x + 0.5 - at.x, o.at.y + 0.5 - at.y) > 2.2)) homes.push(at);
  }
  const scared = homes.map(() => ({ x: 0, y: 0 })), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  let last = 0;
  for (let i = 0; i < sky.many; i++) fall.setColorAt(i, c.set(sky.css[i % sky.css.length]));

  return {
    draw(v, units, seconds, cam, onScreen) {
      const dt = Math.max(0, Math.min(0.1, seconds - last)); last = seconds;
      const lit = (at: Vec): boolean => v.visible[Math.floor(at.y) * v.size + Math.floor(at.x)] === 1;

      hen.begin(); let k = 0;
      for (const b of v.buildings) {
        if (b.progress < 1 || b.stale || !(b.kind === 'house' || b.kind === 'townCenter')) continue;
        const at = center(b), half = balance.buildings[b.kind].size / 2; if (!onScreen(at)) continue;
        for (let i = 0; i < (b.kind === 'house' ? 1 : 3); i++) {
          const w = wander(b.id * 7 + i, seconds, 0.45), side = speck(b.id, i, 6) < 0.5 ? 1 : -1, x = at.x + (i % 2 ? w.at.x * half * 2 : (half + 0.45) * side + w.at.x), y = at.y + (i % 2 ? (half + 0.45) * side + w.at.y : w.at.y * half * 2);
          hen.add(m.compose(p.set(x, w.walking ? Math.abs(Math.sin(seconds * 14)) * 0.04 : 0, y), q.setFromEuler(e.set(w.walking ? 0 : Math.max(0, Math.sin(seconds * 5 + b.id)) * 0.5, w.face, 0)), s.setScalar(1)));
        }
        const pipe = CHIMNEY[b.kind]; if (!pipe || b.hp < balance.buildings[b.kind].hp * 0.65) continue;
        for (let i = 0; i < PUFFS && k < 120; i++) {
          const t = ((seconds + speck(b.id, 3) * 9) / RISE + i / PUFFS) % 1, blow = t * t * 1.1;
          smoke.setMatrixAt(k, m.compose(p.set(at.x + pipe[0] * half * 2 + blow, pipe[2] + t * 1.7, at.y + pipe[1] * half * 2 + blow * 0.3), q.identity(), s.setScalar((0.07 + t * 0.2) * Math.min(1, (1 - t) * 3)))); smoke.setColorAt(k++, c.set('#e8e6e2'));
        }
      }
      for (const b of v.buildings) if (b.kind === 'smith' && b.progress >= 1 && !b.stale && onScreen(center(b))) for (let i = 0; i < PUFFS && k < 120; i++) {
        const at = center(b), [px, py, h] = SMITHY, t = (seconds / RISE + i / PUFFS) % 1;
        smoke.setMatrixAt(k, m.compose(p.set(at.x + px * 3 + t * t * 1.1, h + t * 1.8, at.y + py * 3), q.identity(), s.setScalar((0.1 + t * 0.24) * Math.min(1, (1 - t) * 3)))); smoke.setColorAt(k++, c.set('#8f8c89'));
      }
      hen.end(); done(smoke, k);

      hare.begin();
      homes.forEach((home, i) => {
        if (!onScreen(home) || !lit(home) || v.buildings.some(b => Math.hypot(center(b).x - home.x, center(b).y - home.y) < balance.buildings[b.kind].size / 2 + 2)) return;
        const w = wander(i + 500, seconds, 1), off = scared[i], here = { x: home.x + w.at.x + off.x, y: home.y + w.at.y + off.y };
        let near: Drawn | null = null, d = SCARE; for (const u of units) { const f = Math.hypot(u.at.x - here.x, u.at.y - here.y); if (f < d) { d = f; near = u; } }
        const run = near !== null && d > 0.01, far = Math.hypot(off.x, off.y);
        if (run && far < 4) { off.x += (here.x - near!.at.x) / d * dt * 5; off.y += (here.y - near!.at.y) / d * dt * 5; } else if (!run) { const back = Math.max(0, 1 - dt * 0.4); off.x *= back; off.y *= back; }
        const going = run && far < 4 || w.walking, face = run ? Math.atan2(here.x - near!.at.x, here.y - near!.at.y) : w.face;
        hare.add(m.compose(p.set(here.x, going ? Math.abs(Math.sin(seconds * (run ? 13 : 8))) * 0.16 : 0, here.y), q.setFromAxisAngle(up, face), s.setScalar(1)));
      });
      hare.end();

      // Birds cross the view now and then, each time by another way.
      const turn = Math.floor(seconds / EVERY), t = (seconds - turn * EVERY) / CROSS; let w = 0;
      if (t < 1) {
        const a = speck(turn, 21) * 6.3, wide = cam.camera.right + 6, from = (t - 0.5) * 2 * wide, side = (speck(turn, 22) - 0.5) * cam.camera.top, face = Math.atan2(Math.sin(a), Math.cos(a));
        for (let i = 0; i < FLOCK; i++) {
          const row = Math.ceil(i / 2), lane = (i % 2 ? 1 : -1) * row * 0.75 + side, back = from - row * 0.7, flap = Math.sin(seconds * 9 + i * 1.3) * 0.6;
          for (const k2 of [1, -1]) wing.setMatrixAt(w++, m.compose(p.set(cam.center.x + Math.sin(face) * back + Math.cos(face) * lane, 5.5 + Math.sin(seconds + i) * 0.15, cam.center.y + Math.cos(face) * back - Math.sin(face) * lane), q.setFromEuler(e.set(0, face, flap * k2, 'YXZ')), s.set(k2, 1, 1)));
        }
      }
      done(wing, w);

      // Falling things fill the view and wrap round its edges, so there is no end to them.
      const wide = Math.hypot(cam.camera.right, cam.camera.top / 0.66) * 2 + 2, deep = wide, wrap = (x: number, by: number): number => ((x % by) + by) % by, top = 6;
      for (let i = 0; i < sky.many; i++) {
        const y = top - wrap(speck(i, 31) * top + seconds * sky.speed * (0.7 + speck(i, 32) * 0.6), top), sway = Math.sin(seconds * 0.9 + i) * sky.drift;
        const x = wrap(speck(i, 33) * wide + sway + seconds * 0.25 - cam.center.x, wide) - wide / 2, z = wrap(speck(i, 34) * deep + sway * 0.4 - cam.center.y, deep) - deep / 2;
        p.set(cam.center.x + x, y, cam.center.y + z);
        if (start.theme === 'autumn') q.setFromEuler(e.set(seconds * 1.7 + i, seconds + i * 2, seconds * 1.3)); else q.copy(cam.camera.quaternion);
        fall.setMatrixAt(i, m.compose(p, q, s.set(sky.size[0], sky.size[1], 1)));
      }
      done(fall, sky.many);
    },
    dispose() { parent.remove(group); hen.dispose(); hare.dispose(); for (const x of [smoke, fall, wing]) { x.geometry.dispose(); (x.material as THREE.Material).dispose(); x.dispose(); } },
  };
}
function done(x: THREE.InstancedMesh, n: number): void { x.count = n; x.visible = n > 0; x.instanceMatrix.needsUpdate = true; if (x.instanceColor) x.instanceColor.needsUpdate = true; }

const block = (w: number, h: number, d: number, css: string, x: number, y: number, z: number, tilt = 0): THREE.BufferGeometry => painted(new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z), css);
function henShape(): THREE.BufferGeometry {
  return joined([block(0.13, 0.12, 0.2, '#f6efe2', 0, 0.13, 0), block(0.08, 0.13, 0.08, '#f6efe2', 0, 0.23, 0.1), block(0.03, 0.05, 0.07, '#e23b30', 0, 0.31, 0.1), block(0.03, 0.03, 0.05, '#f0a52c', 0, 0.23, 0.16), block(0.05, 0.12, 0.08, '#d8cdb8', 0, 0.2, -0.11, -0.6), block(0.09, 0.07, 0.02, '#f0a52c', 0, 0.035, 0)]);
}
function hareShape(css: string): THREE.BufferGeometry {
  return joined([block(0.17, 0.17, 0.3, css, 0, 0.15, 0), block(0.13, 0.14, 0.15, css, 0, 0.27, 0.17), block(0.035, 0.17, 0.04, css, -0.04, 0.4, 0.13, -0.25), block(0.035, 0.17, 0.04, css, 0.04, 0.4, 0.13, -0.25), block(0.08, 0.08, 0.07, '#fffaf0', 0, 0.2, -0.17), block(0.16, 0.05, 0.1, css, 0, 0.03, -0.06)]);
}
