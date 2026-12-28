// The ground of the map, the water round it, and the small things that grow on it.

import * as THREE from 'three';
import catalog from '../../../data/model_catalog.json';
import type { GameState, Vec } from '../../sim/types';
import type { PlayerView } from '../../sim/vision';
import type { Assets } from '../assets';
import { Batch } from './batch';
import { dress, rgb, shared } from './paint';
import { reefs } from './variety';

type Look = { grass: string; worn: string; rich: string; shore: string; sky: string; tuft: string };
/** The colours of each kind of map. */
export const LOOKS: Record<GameState['theme'], Look> = {
  meadow: { grass: '#86b84f', worn: '#a9bd62', rich: '#6ba544', shore: '#dcc78a', sky: '#5fb6d6', tuft: '#5f9a3c' },
  autumn: { grass: '#b9a650', worn: '#cdb068', rich: '#9b9747', shore: '#d8bd84', sky: '#5aa3bd', tuft: '#a8762e' },
  snow: { grass: '#dfe8ef', worn: '#c9d5de', rich: '#eef4f8', shore: '#c4cdd2', sky: '#7fb4cf', tuft: '#93a7a0' },
};
const SEA = -0.55; // how high the water stands
const SHORE = 5; // tiles of beach outside the map
const PIECE = 19; // tiles across each piece of ground, so that only those in sight are drawn
const STRAY = 4; // tiles the view may move before the small plants are chosen again

/** A repeatable number from 0 to 1 for a point of the map. */
export function speck(x: number, y: number, salt = 0): number {
  const v = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453;
  return v - Math.floor(v);
}
/** Smooth patches, 0 to 1. */
function patch(x: number, y: number, size: number): number {
  const u = x / size, v = y / size, i = Math.floor(u), j = Math.floor(v), s = (t: number): number => t * t * (3 - 2 * t), a = s(u - i), b = s(v - j);
  return (speck(i, j) * (1 - a) + speck(i + 1, j) * a) * (1 - b) + (speck(i, j + 1) * (1 - a) + speck(i + 1, j + 1) * a) * b;
}

/** The ground of one match. */
export interface Terrain { draw(v: PlayerView, seconds: number, view: { center: Vec; reach: number }): void; dispose(): void }

/** Lays the ground out for a match. */
export function createTerrain(parent: THREE.Object3D, v: PlayerView, a: Assets, material: THREE.Material): Terrain {
  const look = LOOKS[v.theme], n = v.size, side = n + SHORE * 2, group = new THREE.Group();
  parent.add(group);

  const ground = new THREE.PlaneGeometry(side, side, side, side).rotateX(-Math.PI / 2).translate(n / 2, 0, n / 2);
  const p = ground.attributes.position, color = new Float32Array(p.count * 4), team = new Float32Array(p.count);
  const mix = (x: readonly number[], y: readonly number[], t: number): number[] => x.map((c, i) => c + (y[i] - c) * t);
  const [grass, worn, rich, shore] = [look.grass, look.worn, look.rich, look.shore].map(rgb);
  const bases = [v.me.base, ...v.others.map(o => o.base), { x: n / 2, y: n / 2 }];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getZ(i), out = Math.max(-x, -y, x - n, y - n, 0);
    let c = mix(grass, rich, Math.max(0, patch(x, y, 7) * 1.6 - 0.6));
    c = mix(c, worn, Math.max(0, patch(x + 90, y + 40, 5) * 1.8 - 1));
    // Trodden earth round the bases and the relic.
    const near = Math.min(...bases.map(b => Math.hypot(b.x - x, b.y - y)));
    c = mix(c, shore, Math.max(0, Math.min(0.6, (6.5 - near + patch(x, y, 2) * 2) / 7)));
    const beach = out + patch(x, y, 3) * 1.4;
    c = mix(c, shore, Math.min(1, Math.max(0, beach - 0.7)));
    const shade = 0.96 + speck(x, y) * 0.08;
    color.set([c[0] * shade, c[1] * shade, c[2] * shade, 1], i * 4);
    if (out > 1) p.setY(i, -Math.max(0, out - 1.6 + patch(x, y, 4)) * 0.45);
  }
  ground.setAttribute('color', new THREE.BufferAttribute(color, 4)); ground.setAttribute('_team', new THREE.BufferAttribute(team, 1));
  ground.computeVertexNormals();
  // Cut in squares that share the same points; the card draws only those the camera sees.
  const index = ground.index!, squares = new Map<number, number[]>(), pieces: THREE.Mesh[] = [];
  for (let i = 0; i < index.count; i += 6) {
    const quad = i / 6, col = quad % side, row = (quad - col) / side, key = Math.floor(row / PIECE) * 100 + Math.floor(col / PIECE), list = squares.get(key) ?? [];
    for (let k = 0; k < 6; k++) list.push(index.getX(i + k));
    squares.set(key, list);
  }
  for (const list of squares.values()) {
    const g = new THREE.BufferGeometry(); for (const name of ['position', 'normal', 'color', '_team']) g.setAttribute(name, ground.attributes[name]);
    g.setIndex(list);
    const box = new THREE.Box3(), at = new THREE.Vector3(); for (const i of list) box.expandByPoint(at.fromBufferAttribute(p, i));
    g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const piece = new THREE.Mesh(g, material); piece.receiveShadow = true; pieces.push(piece);
  }
  const water = new THREE.Mesh(new THREE.PlaneGeometry(n * 4, n * 4).rotateX(-Math.PI / 2).translate(n / 2, SEA, n / 2), new THREE.MeshBasicMaterial({ color: look.sky })); water.name = 'water';
  group.add(...pieces, water);

  // Tufts, pebbles and flowers where nothing stands, chosen again as the view moves.
  const taken = new Set(v.nodes.map(o => o.at.y * n + o.at.x));
  const breeze = dress(new THREE.MeshLambertMaterial({ vertexColors: true }), undefined, 'crown'), tuft = new Batch(group, tuftShape(look.tuft), breeze), stone = new Batch(group, a.prop('rock_single_A'), material);
  const flower = v.theme === 'snow' ? null : new Batch(group, flowerShape(v.theme === 'autumn' ? '#e2572f' : '#fff3c4'), material), rocks = catalog.reefs.map(r => new Batch(group, a.prop(r), material)), small = [tuft, stone, flower, ...rocks];
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), plants: { b: Batch; x: number; y: number; m: THREE.Matrix4 }[] = [];
  const put = (b: Batch, x: number, y: number, size: number, up0 = 0): void => { plants.push({ b, x, y, m: new THREE.Matrix4().compose(new THREE.Vector3(x, up0, y), q.setFromAxisAngle(up, speck(x, y, 5) * 6.3), new THREE.Vector3(size, size, size)) }); };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (taken.has(y * n + x)) continue;
    const r = speck(x, y, 1), px = x + speck(x, y, 2), py = y + speck(x, y, 3), lush = patch(x, y, 7);
    if (r < 0.05 + lush * 0.12) put(tuft, px, py, 0.7 + speck(x, y, 4) * 0.6);
    else if (r > 0.985) put(stone, px, py, 0.5 + speck(x, y, 4) * 0.6);
    else if (flower && r > 0.955 && lush > 0.55) put(flower, px, py, 0.8 + speck(x, y, 4) * 0.5);
  }
  for (const r of reefs(n)) put(rocks[r.which], r.x, r.y, r.size, SEA - 0.1);
  let chosen = { x: -99, y: -99, reach: 0 };
  function choose(at: Vec, reach: number): void {
    if (reach === chosen.reach && Math.hypot(at.x - chosen.x, at.y - chosen.y) < STRAY) return;
    chosen = { x: at.x, y: at.y, reach };
    for (const b of small) b?.begin();
    for (const o of plants) if (Math.hypot(o.x - at.x, o.y - at.y) < reach + STRAY) o.b.add(o.m);
    for (const b of small) b?.end();
  }

  // Sight, eased so that the dark opens and closes softly.
  const texels = new Uint8Array(n * n), eased = new Float32Array(n * n);
  const sight = new THREE.DataTexture(texels, n, n, THREE.RedFormat, THREE.UnsignedByteType);
  sight.minFilter = sight.magFilter = THREE.LinearFilter;
  shared.uSight.value = sight; shared.uMapSize.value = n;
  let last = -1;
  return {
    draw(now, seconds, view) {
      choose(view.center, view.reach);
      const step = last < 0 ? 1 : Math.min(1, Math.max(0, seconds - last) * 5);
      last = seconds;
      for (let i = 0; i < texels.length; i++) {
        const want = now.visible[i] ? 255 : now.me.explored[i] ? 90 : 0;
        eased[i] += (want - eased[i]) * step;
        texels[i] = eased[i];
      }
      sight.needsUpdate = true;
    },
    dispose() {
      parent.remove(group); sight.dispose(); breeze.dispose(); for (const x of pieces) x.geometry.dispose(); ground.dispose(); water.geometry.dispose(); (water.material as THREE.Material).dispose();
      for (const b of small) b?.dispose();
    },
  };
}

function flat(points: number[][], css: string): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), c = rgb(css), n = points.length;
  g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(points.flatMap(() => [0, 1, 0]), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(points.flatMap(q => [...c.map(k => k * (0.75 + q[1] * 1.2)), 1]), 4));
  g.setAttribute('_team', new THREE.Float32BufferAttribute(new Array(n).fill(0), 1));
  return g;
}
/** Both sides of a triangle, so it shows from anywhere. */
const both = (a: number[], b: number[], c: number[]): number[][] => [a, b, c, a, c, b];
function tuftShape(css: string): THREE.BufferGeometry {
  const pts: number[][] = [];
  for (let i = 0; i < 5; i++) { const a = i * 1.26, x = Math.cos(a) * 0.09, z = Math.sin(a) * 0.09; pts.push(...both([x - z * 0.35, 0, z + x * 0.35], [x + z * 0.35, 0, z - x * 0.35], [x * 2.1, 0.22 + (i % 2) * 0.08, z * 2.1])); }
  return flat(pts, css);
}
function flowerShape(css: string): THREE.BufferGeometry {
  const pts: number[][] = [];
  for (let i = 0; i < 3; i++) { const x = Math.cos(i * 2.1) * 0.16, z = Math.sin(i * 2.1) * 0.16, r = 0.06; pts.push(...both([x - r, 0.14, z - r], [x - r, 0.14, z + r], [x + r, 0.14, z + r]), ...both([x - r, 0.14, z - r], [x + r, 0.14, z + r], [x + r, 0.14, z - r])); }
  return flat(pts, css);
}

/** Dresses the material everything still is drawn with. */
export function stillMaterial(): THREE.MeshLambertMaterial { return dress(new THREE.MeshLambertMaterial({ vertexColors: true })); }
