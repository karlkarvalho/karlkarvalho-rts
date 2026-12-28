// The short-lived things of a match: arrows, stones, chips, dust, smoke, sparks, and the
// rings of the orders given. All run on match time, so a pause stops them too.

import * as THREE from 'three';
import feel from '../../../data/sound_feel.json';
import { MOUNTED } from '../assets';
import { balance } from '../../sim/balance';
import type { BuildingKind, GameEvent, UnitKind, Vec } from '../../sim/types';
import type { PlayerView } from '../../sim/vision';
import { cryers, dustLeft, marchers } from '../feel';
import type { Assets } from '../assets';
import { Batch } from './batch';
import { center } from './buildings';
import type { CameraRig } from './camera';
import { speck } from './terrain';
import type { Drawn } from './units';

const MOST = 300; // particles at once
const FLIGHT = feel.flight.arrow, LOB = feel.flight.stone; // tiles a second an arrow and a stone fly
const RUBBLE = 9; // seconds the remains of a building stay
const EMBER = feel.ember, SMOKE = 0.65; // share of health below which a building burns, and smokes

interface Bit { p: THREE.Vector3; v: THREE.Vector3; born: number; life: number; size: number; grow: number; fall: number; css: string; /** Raised by an army on foot. */ march?: boolean }
interface Shot { from: THREE.Vector3; to: THREE.Vector3; at: number; time: number; arc: number; stone: boolean }

/** The effects of one match. */
export interface Effects {
  hear(events: readonly GameEvent[], v: PlayerView): void;
  /** Marks where an order sent the chosen. */
  mark(at: Vec, attack: boolean): void;
  /** Rings out from where the army was called to attack, or to fall back. */
  call(at: Vec, kind: 'attack' | 'retreat'): void;
  /** The dust and the jolt of a charge that lands. */
  charge(at: Vec): void;
  /** The dust and sparks of a building that has just come into a new age. */
  grown(at: Vec, size: number): void;
  draw(v: PlayerView, units: readonly Drawn[], seconds: number, onScreen: (p: Vec) => boolean): void;
  dispose(): void;
}

/** Makes the effects. */
export function createEffects(parent: THREE.Object3D, a: Assets, material: THREE.Material, cam: CameraRig, shake: (tiles: number) => void): Effects {
  const group = new THREE.Group(); parent.add(group);
  const make = (g: THREE.BufferGeometry, m: THREE.Material, n: number): THREE.InstancedMesh => { const x = new THREE.InstancedMesh(g, m, n); x.frustumCulled = false; x.count = 0; group.add(x); return x; };
  const puff = make(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ flatShading: true }), MOST); puff.setColorAt(0, new THREE.Color());
  const arrows = make(new THREE.BoxGeometry(0.045, 0.045, 0.62), new THREE.MeshLambertMaterial({ color: '#7a4a24' }), 64);
  const trails = make(new THREE.BoxGeometry(0.03, 0.03, 1.5).translate(0, 0, -1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false }), 64);
  const stones = make(new THREE.DodecahedronGeometry(0.2), new THREE.MeshLambertMaterial({ color: '#8b9099', flatShading: true }), 32);
  const ring = make(new THREE.RingGeometry(0.72, 1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false }), 8); ring.setColorAt(0, new THREE.Color());
  const flames = make(new THREE.ConeGeometry(0.5, 1, 5).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false }), 96); flames.setColorAt(0, new THREE.Color());
  const ruins = new Batch(parent, a.prop('building_destroyed'), material, { shadow: true });
  const bits: Bit[] = [], shots: Shot[] = [], rings: { at: Vec; born: number; css: string; size: number; life: number }[] = [], fallen: { at: Vec; size: number; born: number }[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color(), ahead = new THREE.Vector3(0, 0, 1), dir = new THREE.Vector3();
  let cried = new Set<number>(); // whose war cry was under way a picture ago
  let now = 0, last = 0, marching = 0; // specks of march dust alive
  const toCamera = new THREE.Vector3().setFromMatrixColumn(cam.camera.matrixWorld, 2); // it never turns
  /** The nearer to the middle of the screen, the harder the ground shakes. */
  const quake = (at: Vec, tiles: number): void => { const near = 1 - Math.hypot(at.x - cam.center.x, at.y - cam.center.y) / 18; if (near > 0) shake(tiles * near); };
  const any = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);

  const burst = (at: Vec, up: number, n: number, css: readonly string[], o: { speed?: number; size?: number; life?: number; fall?: number; grow?: number; wide?: number; rise?: number; march?: boolean } = {}): void => {
    for (let i = 0; i < n && bits.length < MOST; i++) {
      const t = any(0, 6.3), r = any(0, o.wide ?? 0.1), v = any(0.3, 1) * (o.speed ?? 1.5);
      bits.push({ p: new THREE.Vector3(at.x + Math.cos(t) * r, up, at.y + Math.sin(t) * r), v: new THREE.Vector3(Math.cos(t) * v, any(0.4, 1) * (o.rise ?? o.speed ?? 1.5), Math.sin(t) * v), born: now, life: any(0.6, 1) * (o.life ?? 0.6), size: any(0.6, 1) * (o.size ?? 0.07), grow: o.grow ?? 0, fall: o.fall ?? 5, css: css[Math.floor(any(0, css.length))], march: o.march });
    }
  };
  const DUST = ['#d8c29a', '#c4ab80', '#e8d8b6'], CHIPS = ['#c98d52', '#8d5a2e', '#e3b77e'], SPARKS = ['#ffe27a', '#ffcf3d', '#fff6c8'], STONE = ['#8b9099', '#a9adb5', '#6d727a'], FIRE = ['#ff8a2a', '#ffcf3d', '#ff5a2a'], SOOT = ['#4c4a4a', '#6a6767', '#3a3838'];
  /** A ring for an order: eight at most, the oldest giving way. */
  const order = (at: Vec, css: string, size: number, life: number, born = now): void => { rings.push({ at: { ...at }, born, css, size, life }); if (rings.length > 8) rings.shift(); };
  const height = (k: UnitKind | BuildingKind): number => k === 'castle' ? 4 : k === 'townCenter' ? 3 : k === 'tower' ? 2.4 : k === 'catapult' ? 1.3 : 0.75;

  return {
    hear(events, v) {
      for (const e of events) {
        if (e.t === 'shot' && e.to) {
          const stone = e.kind === 'catapult', d = Math.hypot(e.to.x - e.at.x, e.to.y - e.at.y);
          shots.push({ from: new THREE.Vector3(e.at.x, height(e.kind!), e.at.y), to: new THREE.Vector3(e.to.x, stone ? 0.1 : 0.55, e.to.y), at: now, time: Math.max(0.12, d / (stone ? LOB : FLIGHT)), arc: stone ? d * 0.32 : d * 0.08, stone });
        } else if (e.t === 'hit') {
          const at = e.to ?? e.at, ram = e.kind === 'ram';
          burst(at, 0.65, ram ? 9 : 6, ram ? CHIPS : ['#ffffff', '#ffe9a8', '#ffcf3d'], { speed: ram ? 2.6 : 2.4, life: 0.32, size: ram ? 0.09 : 0.06 });
          if (ram) { burst(at, 0.2, 5, DUST, { speed: 1.2, size: 0.15, life: 0.7, fall: 1, grow: 1 }); quake(at, 0.07); }
        }
        else if (e.t === 'death') burst(e.at, 0.2, MOUNTED.has(e.kind!) || e.kind === 'ram' || e.kind === 'catapult' ? 14 : 8, DUST, { speed: 1, size: 0.13, fall: 1, grow: 1 });
        else if (e.t === 'built') { const n = balance.buildings[e.kind as BuildingKind].size; burst(e.at, 0.1, 18, DUST, { wide: n * 0.55, speed: 1.4, size: 0.17, life: 0.9, fall: 1.2, grow: 1 }); burst(e.at, n * 0.6, 8, SPARKS, { wide: n * 0.4, speed: 1.3, life: 0.8 }); }
        else if (e.t === 'collapse') { const n = balance.buildings[e.kind as BuildingKind].size; burst(e.at, 0.4, 26, [...DUST, ...STONE], { wide: n * 0.55, speed: 2.6, size: 0.26, life: 1.5, fall: 3, grow: 0.8 }); burst(e.at, 0.15, 22, DUST, { wide: n * 0.6, speed: 3.4, rise: 0.5, size: 0.34, life: 1.9, fall: 0.2, grow: 1.2 }); if (e.kind !== 'farm') { rings.push({ at: e.at, born: now, css: '#e8d8b6', size: n * 1.3, life: 0.6 }); quake(e.at, 0.07 * n + (e.kind === 'townCenter' || e.kind === 'castle' ? 0.1 : 0)); } if (e.kind !== 'farm') fallen.push({ at: e.at, size: n, born: now }); }
        else if (e.t === 'age') { const mine = e.player === v.me.id, at = mine ? v.me.base : v.others.find(o => o.id === e.player)?.base; if (at && (mine || v.visible[Math.floor(at.y) * v.size + Math.floor(at.x)])) { burst(at, 0.4, 60, SPARKS, { wide: 2.8, speed: 0.7, rise: 4.4, size: 0.11, life: 1.9, fall: 1.6 }); for (const k of [0, 0.25]) rings.push({ at, born: now + k, css: '#ffcf3d', size: 6, life: 1.1 }); } }
        else if (e.t === 'prize' || e.t === 'fortune') { burst(e.at, 0.8, e.t === 'prize' ? 44 : 20, SPARKS, { wide: 0.7, speed: 2.2, rise: 3.6, size: 0.11, life: 1.5, fall: 3.5 }); rings.push({ at: e.at, born: now, css: '#ffcf3d', size: 2.5, life: 1 }); }
        else if (e.t === 'relic') { burst(e.at, 1.2, 30, SPARKS, { wide: 0.5, speed: 1.8, rise: 3, size: 0.09, life: 1.4, fall: 2.5 }); rings.push({ at: e.at, born: now, css: '#ffcf3d', size: balance.relic.radius, life: 1 }); }
      }
    },
    grown(at, size) { burst(at, 0.1, 9, DUST, { wide: size * 0.55, speed: 1.3, size: 0.17, life: 0.8, fall: 1.2, grow: 1 }); burst(at, size * 0.5, 6, SPARKS, { wide: size * 0.4, speed: 0.8, rise: 2, life: 0.8, fall: 2.5 }); },
    mark(at, attack) { order(at, attack ? '#ff4a3a' : '#ffffff', 0.75, 0.55); },
    call(at, kind) {
      const { size, life, gap } = feel.calls.ring;
      if (kind === 'attack') order(at, '#ff4a3a', size, life);
      else for (const after of [0, gap]) order(at, '#ffffff', size, life, now + after);
    },
    charge(at) { const { up, ...how } = feel.charge.burst; burst(at, up, feel.charge.dust, DUST, how); quake(at, feel.charge.shake); },
    draw(v, units, seconds, onScreen) {
      last = now; now = seconds;
      const dt = Math.max(0, Math.min(0.1, now - last)), beat = Math.floor(now * 4) !== Math.floor(last * 4);
      // Work leaves its traces: chips from a tree, sparks from a mine, dust from a site.
      if (beat && dt > 0) for (const u of units) if (u.busy && u.unit.id % 4 === Math.floor(now * 4) % 4) {
        const w = u.busy, at = { x: u.at.x + (w.at.x - u.at.x) * 0.6, y: u.at.y + (w.at.y - u.at.y) * 0.6 };
        if (w.clip === 'chop') burst(at, 0.5, 3, CHIPS, { speed: 1.3, life: 0.5 }); else if (w.clip === 'mine') burst(at, 0.4, 3, [...SPARKS, ...STONE], { speed: 1.5, life: 0.4, size: 0.055 }); else if (w.clip === 'build') burst(at, 0.4, 3, DUST, { speed: 0.8, size: 0.1, fall: 1, grow: 1 });
      }
      if (beat && dt > 0) for (const b of v.buildings) if (b.progress >= 1 && !b.stale && b.kind !== 'farm') {
        const share = b.hp / balance.buildings[b.kind].hp, at = center(b), n = balance.buildings[b.kind].size;
        if (share >= SMOKE || !onScreen(at)) continue;
        burst(at, n * 0.55, 1, SOOT, { wide: n * 0.25, speed: 0.3, rise: 1.5, size: 0.2, life: 1.8, fall: -0.3, grow: 1.4 });
        if (share < EMBER) burst(at, n * 0.4, 3, FIRE, { wide: n * 0.35, speed: 0.2, rise: 1.5, size: 0.17, life: 0.6, fall: -1 });
      }

      // Embers fly from whoever has the war cry: a handful as it begins, then a few at a time. They leave the blows their room.
      const cries = cryers(v), { up: from, most, first, speck: ember } = feel.war_cry.embers;
      if (cries.size) for (const u of units) if (u.unit.kind !== 'villager' && cries.has(u.unit.owner) && bits.length < most) {
        if (!cried.has(u.unit.owner)) burst(u.at, from, first, FIRE, ember); else if (beat && dt > 0 && u.unit.id % 2 === Math.floor(now * 4) % 2) burst(u.at, from, 1, FIRE, ember);
      }
      cried = cries;

      // Hooves and wheels raise dust.
      if (beat && dt > 0) for (const u of units) if ((MOUNTED.has(u.unit.kind) || u.unit.kind === 'ram' || u.unit.kind === 'catapult') && u.moving && u.unit.id % 2 === Math.floor(now * 4) % 2) burst(u.at, 0.08, 2, DUST, { wide: 0.3, speed: 0.5, size: 0.11, life: 0.8, fall: 0.3, grow: 1.4 });
      // So does a group on foot, a quarter of them at a time.
      if (beat && dt > 0) {
        const onFoot = units.filter(u => u.moving && u.unit.kind !== 'villager' && !MOUNTED.has(u.unit.kind) && u.unit.kind !== 'ram' && u.unit.kind !== 'catapult');
        const group = marchers(onFoot.map(u => ({ id: u.unit.id, at: u.at }))), { up, ...how } = feel.march_dust.speck;
        let left = dustLeft(marching);
        for (const u of onFoot) if (left > 0 && group.has(u.unit.id) && u.unit.id % 4 === Math.floor(now * 4) % 4) { burst(u.at, up, 1, DUST, { ...how, march: true }); left--; }
      }

      // Tongues of fire on what is about to fall.
      let f = 0;
      for (const b of v.buildings) if (b.progress >= 1 && !b.stale && b.kind !== 'farm') {
        const share = b.hp / balance.buildings[b.kind].hp, at = center(b), side = balance.buildings[b.kind].size;
        if (share >= SMOKE || !onScreen(at)) continue;
        const many = Math.min(9, Math.ceil((SMOKE - share) / SMOKE * side * 2.6));
        for (let i = 0; i < many && f < 94; i++) {
          const a = speck(b.id, i) * 6.3, r = Math.sqrt(speck(b.id, i, 1)) * side * 0.4, lick = 0.75 + 0.25 * Math.sin(now * (9 + i) + i * 2) + 0.15 * Math.sin(now * 23 + i), big = (0.3 + speck(b.id, i, 2) * 0.28) * (share < EMBER ? 1.4 : 0.95);
          // Nearer to the camera by the building's size: the same place on the screen, but never lost inside a wall.
          p.set(at.x + Math.cos(a) * r, side * (0.2 + speck(b.id, i, 3) * 0.35), at.y + Math.sin(a) * r).addScaledVector(toCamera, side * 0.8);
          for (const [k, css] of [[1, '#ff6a1f'], [0.55, '#ffe06a']] as const) { flames.setMatrixAt(f, m.compose(p, q.identity(), s.set(big * k, big * 2.1 * k * lick, big * k))); flames.setColorAt(f++, c.set(css)); }
        }
      }
      finish(flames, f);

      let n = 0; marching = 0;
      for (let i = bits.length; i--;) {
        const b = bits[i], t = (now - b.born) / b.life;
        if (t >= 1 || t < 0) { bits[i] = bits[bits.length - 1]; bits.pop(); continue; }
        if (b.march) marching++;
        b.v.y -= b.fall * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < 0.03) { b.p.y = 0.03; b.v.multiplyScalar(0.6); }
        const size = b.size * (1 + b.grow * t) * (t > 0.6 ? (1 - t) / 0.4 : 1);
        puff.setMatrixAt(n, m.compose(b.p, q.identity(), s.setScalar(size))); puff.setColorAt(n++, c.set(b.css));
      }
      finish(puff, n);

      let ar = 0, st = 0;
      for (let i = shots.length; i--;) {
        const o = shots[i], t = (now - o.at) / o.time;
        if (t >= 1 || t < 0) {
          shots.splice(i, 1);
          if (t >= 1) { const at = { x: o.to.x, y: o.to.z }; if (o.stone) { burst(at, 0.15, 14, [...STONE, ...DUST], { speed: 2.6, size: 0.14, life: 0.7, wide: 0.4 }); rings.push({ at, born: now, css: '#fff1c0', size: 1.5, life: 0.35 }); quake(at, 0.1); } else burst(at, 0.55, 2, ['#ffffff', '#ffe9a8'], { speed: 1.2, life: 0.22, size: 0.05 }); }
          continue;
        }
        p.lerpVectors(o.from, o.to, t); p.y += Math.sin(t * Math.PI) * o.arc;
        if (o.stone) { if (st < 32) stones.setMatrixAt(st++, m.compose(p, q.setFromAxisAngle(ahead, now * 9), s.setScalar(1))); continue; }
        dir.subVectors(o.to, o.from); dir.y += Math.cos(t * Math.PI) * o.arc * Math.PI; q.setFromUnitVectors(ahead, dir.normalize());
        if (ar < 64) { arrows.setMatrixAt(ar, m.compose(p, q, s.setScalar(1))); trails.setMatrixAt(ar++, m); }
      }
      finish(arrows, ar); finish(trails, ar); finish(stones, st);

      let r = 0;
      for (let i = rings.length; i--;) {
        const o = rings[i], t = (now - o.born) / o.life;
        if (t >= 1) { rings.splice(i, 1); continue; }
        if (t < 0 || r >= 8) continue;
        const wide = o.size * (o.size < 1 ? 1.25 - t * 0.9 : 0.15 + t);
        ring.setMatrixAt(r, m.compose(p.set(o.at.x, 0.07, o.at.y), q.identity(), s.setScalar(wide))); ring.setColorAt(r++, c.set(o.css));
      }
      finish(ring, r);

      ruins.begin();
      for (let i = fallen.length; i--;) {
        const o = fallen[i], t = now - o.born;
        if (t > RUBBLE) { fallen.splice(i, 1); continue; }
        if (t > 0.7 && onScreen(o.at)) ruins.add(m.compose(p.set(o.at.x, -Math.max(0, t - RUBBLE + 2) * 0.5, o.at.y), q.identity(), s.setScalar(o.size * 0.6)));
      }
      ruins.end();
    },
    dispose() { parent.remove(group); ruins.dispose(); for (const x of [puff, arrows, trails, stones, ring, flames]) { x.geometry.dispose(); (x.material as THREE.Material).dispose(); x.dispose(); } },
  };
}

function finish(x: THREE.InstancedMesh, n: number): void { x.count = n; x.visible = n > 0; x.instanceMatrix.needsUpdate = true; if (x.instanceColor) x.instanceColor.needsUpdate = true; }
