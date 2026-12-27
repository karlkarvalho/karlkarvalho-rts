// The small life of the map that no rule knows about: smoke from the chimneys, hens in the
// yards, hares that run from people, birds overhead, and what falls from the sky. It reads the
// view like the rest of the picture, and every place is worked out from the time, not kept.

import * as THREE from 'three';
import { balance } from '../../sim/balance';
import type { BuildingKind, Vec } from '../../sim/types';
import type { PlayerView } from '../../sim/vision';
import { BIRDS, type BirdKind, flying, hare as hareShape, hen as henShape, PIGEON, standing } from './animals';
import { Batch } from './batch';
import { center } from './buildings';
import type { CameraRig } from './camera';
import { dress } from './paint';
import { speck } from './terrain';
import type { Drawn } from './units';

const HARES = 16, SCARE = 3.2; // how many on a map, and from how near they run
const FLOCK = 7, EVERY = 26, CROSS = 17; // birds together, seconds between flocks, seconds to cross
const YARDS = 7, PECKING = 5, FLIGHT = 5, BACK = 24; // places where pigeons peck, how many at each, seconds they fly when scared, and before they return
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

/** A flying bird in its three pieces, both wings from the same. */
interface Aloft { body: Batch; inner: Batch; outer: Batch; wrist: number; kind: BirdKind }
/** The small life of one match. */
export interface Living { draw(v: PlayerView, units: readonly Drawn[], seconds: number, cam: CameraRig, onScreen: (p: Vec) => boolean): void; dispose(): void }

/** Where a wanderer is at a moment: still, then on to the next of its spots, never far from home. */
export function wander(id: number, seconds: number, reach: number): { at: Vec; face: number; walking: boolean } {
  const pace = 5 + speck(id, 1) * 4, t = seconds / pace + speck(id, 2), i = Math.floor(t), part = Math.min(1, (t - i) * 4);
  const spot = (k: number): Vec => ({ x: (speck(id, k, 3) - 0.5) * 2 * reach, y: (speck(id, k, 4) - 0.5) * 2 * reach });
  const a = spot(i), b = spot(i + 1);
  return { at: { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part }, face: Math.atan2(b.x - a.x, b.y - a.y), walking: part < 1 };
}

/** What the view took in when a flock set out: its middle and how far it reached. */
export interface Sky { center: Vec; wide: number; high: number }
/** Keeps each flock's sky as it was when its number first came up, so that it flies over the map and not with the view. */
export function createFlight(): (turn: number, now: Sky) => Sky {
  let kept: Sky | null = null, of = NaN;
  return (turn, now) => { if (!kept || turn !== of) { of = turn; kept = { center: { x: now.center.x, y: now.center.y }, wide: now.wide, high: now.high }; } return kept; };
}

/** Makes the small life. */
export function createLiving(parent: THREE.Object3D, start: PlayerView, material: THREE.Material): Living {
  const group = new THREE.Group(), sky = SKY[start.theme], n = start.size; parent.add(group);
  const make = (g: THREE.BufferGeometry, m: THREE.Material, most: number): THREE.InstancedMesh => { const x = new THREE.InstancedMesh(g, m, most); x.frustumCulled = false; x.count = 0; x.setColorAt(0, new THREE.Color()); group.add(x); return x; };
  const hen = new Batch(group, henShape(), material), hare = new Batch(group, hareShape(start.theme === 'snow' ? '#eef1f4' : '#a07a50'), material, { shadow: true });
  const smoke = make(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ flatShading: true, transparent: true, opacity: 0.5, depthWrite: false }), 120);
  const fall = make(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false }), sky.many); fall.renderOrder = 8;
  const feathers = dress(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })), kind = BIRDS[start.theme];
  const aloft = (k: BirdKind): Aloft => { const g = flying(k); return { body: new Batch(group, g.body, feathers, { shadow: true }), inner: new Batch(group, g.inner, feathers, { shadow: true }), outer: new Batch(group, g.outer, feathers, { shadow: true }), wrist: g.wrist, kind: k }; };
  const flock = aloft(kind), pigeons = aloft(PIGEON), pecking = new Batch(group, standing(PIGEON), feathers, { shadow: true }), root = new THREE.Matrix4(), part = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  /** One bird in the air: its wings beat from the shoulder, and their ends follow a little later. */
  function bird(b: Aloft, x: number, y: number, z: number, face: number, seconds: number, own: number, hard = false): void {
    const phase = seconds * b.kind.beat * Math.PI * 2 + own * 1.7, rest = hard ? 0 : THREE.MathUtils.smoothstep(Math.sin(seconds * 0.8 + own * 2.1), 1 - b.kind.glide * 2, 1.2 - b.kind.glide * 2);
    const lift = Math.sin(phase) * 0.62 * (1 - rest) + 0.1, bend = Math.sin(phase - 1.1) * 0.55 * (1 - rest) - 0.1;
    root.compose(p.set(x, y - Math.sin(phase) * 0.03 * (1 - rest), z), q.setFromEuler(e.set(0, face, Math.sin(seconds * 0.7 + own) * 0.12, 'YXZ')), one); b.body.add(root);
    for (const side of [1, -1]) {
      root.multiply(part.makeScale(side === 1 ? 1 : -1, 1, 1)); // the second time round it turns back what the first did
      m.copy(root).multiply(part.makeRotationZ(lift)); b.inner.add(m);
      m.multiply(part.makeTranslation(b.wrist, 0.03 * b.kind.size, 0)).multiply(part.makeRotationZ(bend)); b.outer.add(m);
    }
  }
  // Hares live on open ground, away from the bases and from all there is to gather.
  const bases = [start.me.base, ...start.others.map(o => o.base), start.relic.at], homes: Vec[] = [];
  for (let i = 0; i < 400 && homes.length < HARES * n / 64; i++) {
    const at = { x: 3 + speck(i, 11) * (n - 6), y: 3 + speck(i, 12) * (n - 6) };
    if (bases.every(b => Math.hypot(b.x - at.x, b.y - at.y) > 9) && start.nodes.every(o => Math.hypot(o.at.x + 0.5 - at.x, o.at.y + 0.5 - at.y) > 2.2)) homes.push(at);
  }
  const yards: { at: Vec; fled: number; way: number }[] = [];
  for (let i = 0; i < 300 && yards.length < YARDS; i++) {
    const at = { x: 4 + speck(i, 41) * (n - 8), y: 4 + speck(i, 42) * (n - 8) };
    if (bases.every(b => Math.hypot(b.x - at.x, b.y - at.y) > 6) && [...homes, ...yards.map(y => y.at)].every(h => Math.hypot(h.x - at.x, h.y - at.y) > 5) && start.nodes.every(o => Math.hypot(o.at.x + 0.5 - at.x, o.at.y + 0.5 - at.y) > 2.2)) yards.push({ at, fled: -Infinity, way: 0 });
  }
  const scared = homes.map(() => ({ x: 0, y: 0 })), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  const flight = createFlight();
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

      // Pigeons peck in the open and take to the air when somebody comes, to return later.
      pecking.begin(); for (const b of [flock, pigeons]) { b.body.begin(); b.inner.begin(); b.outer.begin(); }
      for (const [i, y] of yards.entries()) {
        const gone = seconds - y.fled, near = units.find(u => Math.hypot(u.at.x - y.at.x, u.at.y - y.at.y) < SCARE + 1);
        if (near && gone > BACK + FLIGHT) { y.fled = seconds; y.way = Math.atan2(y.at.x - near.at.x, y.at.y - near.at.y); }
        if (!lit(y.at) || v.buildings.some(b => Math.hypot(center(b).x - y.at.x, center(b).y - y.at.y) < balance.buildings[b.kind].size / 2 + 2)) continue;
        const up = gone < FLIGHT ? gone : gone > BACK && gone < BACK + FLIGHT && !near ? BACK + FLIGHT - gone : -1; // away, or the same way back
        if (up < 0 && gone < BACK + FLIGHT) continue;
        for (let k = 0; k < PECKING; k++) {
          const w = wander(i * 31 + k + 900, seconds * 1.6, 0.35), x = y.at.x + (speck(i, k, 7) - 0.5) * 1.7 + w.at.x, z = y.at.y + (speck(i, k, 8) - 0.5) * 1.7 + w.at.y;
          if (up < 0) { if (onScreen(y.at)) pecking.add(m.compose(p.set(x, 0, z), q.setFromEuler(e.set(w.walking ? 0 : Math.max(0, Math.sin(seconds * 6 + k * 2)) * 0.7, w.face, 0)), one)); continue; }
          const t = Math.max(0, up - speck(i, k, 9) * 0.35), way = y.way + (speck(i, k, 10) - 0.5) * 0.9, far = t * (1.6 + t * 0.7);
          bird(pigeons, x + Math.sin(way) * far, 0.15 + t * 1.25, z + Math.cos(way) * far, gone < FLIGHT ? way : way + Math.PI, seconds, k, t < 2.5);
        }
      }
      pecking.end();

      // Birds cross the view now and then, each time by another way, their shadows below them.
      const turn = Math.floor(seconds / EVERY), t = (seconds - turn * EVERY) / CROSS;
      if (t < 1) {
        const over = flight(turn, { center: cam.center, wide: cam.camera.right + 6, high: cam.camera.top });
        const a = speck(turn, 21) * 6.3, from = (t - 0.5) * 2 * over.wide, side = (speck(turn, 22) - 0.5) * over.high, loose = kind.v ? 0.12 : 0.9;
        for (let i = 0; i < FLOCK; i++) {
          const row = Math.ceil(i / 2), lane = (i % 2 ? 1 : -1) * row * 0.95 + side + (speck(turn, i, 23) - 0.5) * loose * 2 + Math.sin(seconds * 0.5 + i * 2) * loose * 0.4, back = from - row * 0.85 + (speck(turn, i, 24) - 0.5) * loose * 2;
          bird(flock, over.center.x + Math.sin(a) * back + Math.cos(a) * lane, 5.2 + speck(turn, i, 25) * loose + Math.sin(seconds + i) * 0.15, over.center.y + Math.cos(a) * back - Math.sin(a) * lane, a, seconds, i);
        }
      }
      for (const b of [flock, pigeons]) { b.body.end(); b.inner.end(); b.outer.end(); }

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
    dispose() { parent.remove(group); hen.dispose(); hare.dispose(); pecking.dispose(); for (const b of [flock, pigeons]) { b.body.dispose(); b.inner.dispose(); b.outer.dispose(); } feathers.dispose(); for (const x of [smoke, fall]) { x.geometry.dispose(); (x.material as THREE.Material).dispose(); x.dispose(); } },
  };
}
function done(x: THREE.InstancedMesh, n: number): void { x.count = n; x.visible = n > 0; x.instanceMatrix.needsUpdate = true; if (x.instanceColor) x.instanceColor.needsUpdate = true; }
