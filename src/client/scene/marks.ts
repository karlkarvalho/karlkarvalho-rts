// What the player reads on the map: rings under the units, bars over the hurt, the relic.

import * as THREE from 'three';
import feel from '../../../data/sound_feel.json';
import { balance } from '../../sim/balance';
import { maxHealth } from '../../sim/map';
import type { EntityId, Vec } from '../../sim/types';
import type { PlayerView } from '../../sim/vision';
import { cryers } from '../feel';
import { center } from './buildings';
import type { Drawn } from './units';
import { PLAYER_COLORS } from './paint';

const SIDES = [28, 4, 3, 6]; // each player's ring has its own shape, not only its own colour
const RADIUS = { villager: 0.34, spearman: 0.38, archer: 0.36, knight: 0.55, ram: 0.7, catapult: 0.7, crossbow: 0.36, berserker: 0.4, paladin: 0.57, horseArcher: 0.55 } as const;
const BAR = 0.11; // tiles thick
/** Signs over a unit, as lines: from where, across and up, at what angle, in tiles and radians. */
const PLUS = [[-0.15, 0, 0], [0, -0.15, Math.PI / 2]], CHEVRON = [[0, 0.1, -Math.PI / 4], [0, 0.1, -Math.PI * 3 / 4]];
const SIGNED = 1536; // room for a bar and both signs over four full armies, and bars over their buildings
const LINE = 0.3, HEALING = '#7dff6a', HEALED = 1; // tiles long; seconds the sign outlasts the last rise
/** With more units than this on the screen, each gets a plain dark disc instead of a cast shadow. */
export const CROWD = 45;

const FURY = '#ff9a1f', RAYS = 9; // the light under whoever has the war cry
/** A ring on the ground with points of light around it. */
function sunburst(): THREE.BufferGeometry {
  const at: number[] = [], put = (r: number, a: number): void => { at.push(Math.cos(a) * r, 0, -Math.sin(a) * r); };
  for (let i = 0; i < RAYS; i++) {
    const a = i / RAYS * Math.PI * 2, w = Math.PI / RAYS;
    put(0.62, a - w); put(0.86, a - w); put(0.86, a + w); put(0.62, a - w); put(0.86, a + w); put(0.62, a + w); put(0.9, a - w * 0.5); put(1.3, a); put(0.9, a + w * 0.5);
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
}

/** Copies of one flat shape, each with a colour of its own. */
class Marks {
  mesh: THREE.InstancedMesh; private n = 0; private m = new THREE.Matrix4(); private c = new THREE.Color();
  constructor(parent: THREE.Object3D, g: THREE.BufferGeometry, order: number, opacity: number, over: boolean, room = 256) {
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ transparent: true, opacity, depthWrite: false, depthTest: !over }), room);
    this.mesh.setColorAt(0, this.c); this.mesh.frustumCulled = false; this.mesh.renderOrder = order; parent.add(this.mesh);
  }
  begin(): void { this.n = 0; }
  add(pos: THREE.Vector3, q: THREE.Quaternion, scale: THREE.Vector3, css: string): void {
    if (this.n >= this.mesh.instanceMatrix.count) return;
    this.mesh.setMatrixAt(this.n, this.m.compose(pos, q, scale)); this.mesh.setColorAt(this.n++, this.c.set(css));
  }
  end(): void { this.mesh.count = this.n; this.mesh.visible = this.n > 0; for (const a of [this.mesh.instanceMatrix, this.mesh.instanceColor!]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; } }
}

/** Rings, bars and the relic of one match. */
export interface MarkLayer { draw(v: PlayerView, units: readonly Drawn[], sel: ReadonlySet<EntityId>, camera: THREE.Camera, seconds: number, onScreen: (v: Vec) => boolean): void; dispose(): void }

/** Makes the marks. */
export function createMarks(parent: THREE.Object3D): MarkLayer {
  const group = new THREE.Group(); parent.add(group);
  const flat = (inner: number, sides: number): THREE.BufferGeometry => new THREE.RingGeometry(inner, 1, sides).rotateX(-Math.PI / 2);
  const rings = SIDES.map(s => new Marks(group, flat(0.72, s), 1, 0.85, false));
  const chosen = SIDES.map(s => new Marks(group, flat(0.8, s), 2, 1, false));
  const zone = new Marks(group, flat(0.965, 64), 1, 0.7, false, 8), claim = new Marks(group, new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), 1, 0.25, false, 8);
  const back = new Marks(group, new THREE.PlaneGeometry(1, 1), 10, 0.65, true, SIGNED), fill = new Marks(group, new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0), 11, 1, true, SIGNED);
  const blob = new Marks(group, new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2), 0, 0.28, false);
  const fury = new Marks(group, sunburst(), 1, 0.85, false, 512), wave = new Marks(group, flat(0.86, 20), 1, 0.7, false, 512); fury.mesh.name = 'fury'; wave.mesh.name = 'wave';
  const began = new Map<number, number>(); // when each player's war cry was first seen
  const layers = [fury, wave, blob, ...rings, ...chosen, zone, claim, back, fill];
  const pos = new THREE.Vector3(), scale = new THREE.Vector3(), none = new THREE.Quaternion(), right = new THREE.Vector3(), up = new THREE.Vector3(), front = new THREE.Vector3(0, 0, 1), sky = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion();
  const health = new Map<EntityId, { hp: number; rose: number }>(); // of the player's own

  const cup = new THREE.Group(), gold = new THREE.MeshLambertMaterial({ color: '#ffcf3d', emissive: '#7a4a00' }), marble = new THREE.MeshLambertMaterial({ color: '#d9d4c5' });
  const profile = [[0, 0], [0.32, 0], [0.3, 0.08], [0.08, 0.16], [0.07, 0.42], [0.2, 0.52], [0.36, 0.78], [0.38, 1.05], [0.32, 1.05], [0.26, 0.7], [0, 0.6]].map(([x, y]) => new THREE.Vector2(x, y));
  const chalice = new THREE.Mesh(new THREE.LatheGeometry(profile, 10), gold), plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, 0.55, 8), marble), step = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.15, 0.2, 8), marble);
  plinth.position.y = 0.45; step.position.y = 0.1; for (const o of [chalice, plinth, step]) { o.castShadow = true; o.receiveShadow = true; cup.add(o); }
  group.add(cup);

  return {
    draw(v, units, sel, camera, seconds, onScreen) {
      for (const l of layers) l.begin();
      right.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
      const own = v.units.filter(u => u.owner === v.me.id), cries = cryers(v);
      for (const id of began.keys()) if (!cries.has(id)) began.delete(id);
      for (const id of cries) if (!began.has(id)) began.set(id, seconds);
      for (const u of own) { const was = health.get(u.id); health.set(u.id, { hp: u.hp, rose: was && u.hp > was.hp ? seconds : was?.rose ?? -Infinity }); }
      if (health.size > own.length) { const here = new Set(own.map(u => u.id)); for (const id of health.keys()) if (!here.has(id)) health.delete(id); }
      const sign = (lines: number[][], at: Vec, height: number, css: string): void => {
        for (const [x, y, angle] of lines) {
          const cos = Math.cos(angle), sin = Math.sin(angle), half = LINE / 2; turn.setFromAxisAngle(front, angle).premultiply(camera.quaternion);
          fill.add(pos.set(at.x, height, at.y).addScaledVector(right, x).addScaledVector(up, y), turn, scale.set(LINE, BAR, 1), css);
          back.add(pos.addScaledVector(right, cos * half).addScaledVector(up, sin * half), turn, scale.set(LINE + 0.1, BAR + 0.1, 1), '#101418');
        }
      };
      const bar = (at: Vec, height: number, wide: number, share: number, css = share > 0.6 ? '#5fe05a' : share > 0.3 ? '#ffd23d' : '#ff5340'): void => {
        pos.set(at.x, height, at.y);
        back.add(pos, camera.quaternion, scale.set(wide + 0.08, BAR + 0.08, 1), '#101418');
        fill.add(pos.addScaledVector(right, -wide / 2), camera.quaternion, scale.set(wide * Math.max(0.02, share), BAR, 1), css);
      };
      for (const { unit: u, at, height } of units) {
        const r = RADIUS[u.kind], on = sel.has(u.id), shape = u.owner % SIDES.length;
        if (units.length > CROWD) blob.add(pos.set(at.x, 0.02, at.y), none, scale.setScalar(r * 1.1), '#101820');
        rings[shape].add(pos.set(at.x, 0.03, at.y), none, scale.setScalar(r), PLAYER_COLORS[u.owner]);
        if (on) chosen[shape].add(pos.set(at.x, 0.05, at.y), none, scale.setScalar(r * 1.32), '#ffffff');
        const full = u.owner === v.me.id ? maxHealth(v.me, u.kind) : balance.units[u.kind].hp, share = Math.min(1, u.hp / full);
        if (share < 0.999) bar(at, height + 0.25, r * 2, share);
        if (seconds - (health.get(u.id)?.rose ?? -Infinity) < HEALED) sign(PLUS, at, height + 0.65, HEALING);
        if (u.kind !== 'villager' && cries.has(u.owner)) {
          sign(CHEVRON, at, height + 1.1, PLAYER_COLORS[u.owner]);
          turn.setFromAxisAngle(sky, seconds * 1.6 + u.id); fury.add(pos.set(at.x, 0.04, at.y), turn, scale.setScalar(r * (1.75 + 0.18 * Math.sin(seconds * 8 + u.id))), FURY);
          const { seconds: long, size } = feel.war_cry.wave, t = (seconds - began.get(u.owner)!) / long; if (t < 1) wave.add(pos.set(at.x, 0.06, at.y), none, scale.setScalar(r + size * Math.sqrt(t)), FURY);
        }
      }
      for (const b of v.buildings) {
        const at = center(b), size = balance.buildings[b.kind].size;
        if (!onScreen(at)) continue;
        if (sel.has(b.id)) chosen[1].add(pos.set(at.x, 0.05, at.y), none, scale.setScalar(size * 0.78), '#ffffff');
        const share = b.hp / (balance.buildings[b.kind].hp * b.progress);
        if (b.progress < 1) bar(at, size * 0.55 + 0.9, size * 0.7, b.progress, '#7fd0ff'); else if (share < 0.995 && !b.stale) bar(at, size * 0.55 + 1.1, size * 0.7, share);
      }
      const r = v.relic, owner = r.owner === null ? '#fff1c0' : PLAYER_COLORS[r.owner];
      cup.position.set(r.at.x, 0, r.at.y); chalice.position.y = 0.85 + Math.sin(seconds * 2) * 0.07; chalice.rotation.y = seconds * 0.9;
      zone.add(pos.set(r.at.x, 0.03, r.at.y), none, scale.setScalar(balance.relic.radius), owner);
      if (r.claim) claim.add(pos.set(r.at.x, 0.025, r.at.y), none, scale.setScalar(balance.relic.radius * (1 - r.claim.left / balance.relic.seconds)), PLAYER_COLORS[r.claim.by]);
      for (const x of v.fortune.prizes) {
        const { radius, seconds: need } = balance.fortune[x.kind]; if (!onScreen(x.at)) continue;
        zone.add(pos.set(x.at.x, 0.03, x.at.y), none, scale.setScalar(radius), '#ffcf3d');
        if (x.claim) claim.add(pos.set(x.at.x, 0.025, x.at.y), none, scale.setScalar(radius * (1 - x.claim.left / need)), PLAYER_COLORS[x.claim.by]);
      }
      for (const l of layers) l.end();
    },
    dispose() { parent.remove(group); for (const l of layers) { l.mesh.geometry.dispose(); (l.mesh.material as THREE.Material).dispose(); l.mesh.dispose(); } for (const o of [chalice, plinth, step]) o.geometry.dispose(); gold.dispose(); marble.dispose(); },
  };
}
