// What each age adds to a town: timber and barrels in the village, stone and paving in the
// feudal age, corner stones, torches and standards in the age of castles. Every piece stands on
// the ground its building already takes, so that nobody ever walks through one.

import * as THREE from 'three';
import feel from '../../../data/town_feel.json';
import { balance } from '../../sim/balance';
import type { Age, Building, BuildingKind, PlayerId, Vec } from '../../sim/types';
import { joined } from './flags';
import { painted } from './paint';

const WOOD = '#8a5a33', DARK = '#5d3b22', LOG = '#a8713f', CUT = '#e0b67c', IRON = '#7d8792', STONE = '#b9b4a8', SHADE = '#8f8a7f', PALE = '#d3cec1', GOLD = '#ffcf3d';
/** Those of stone from the start, which only the pad and the standard change. */
const STONEWORK: ReadonlySet<BuildingKind> = new Set(['tower', 'castle']);

const at = (g: THREE.BufferGeometry, css: string, x: number, y: number, z: number, ry = 0): THREE.BufferGeometry => painted(g.rotateY(ry).translate(x, y, z), css);
/** A box without the side it lies on, which nobody sees. */
function box(w: number, h: number, d: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d), i = Array.from(g.index!.array); i.splice(18, 6); g.setIndex(i); g.clearGroups(); return g;
}

/** A rail fence along z, so long. */
function fence(x: number, z: number, long: number): THREE.BufferGeometry[] {
  const posts = Math.max(2, Math.round(long / 0.55) + 1);
  return [...Array.from({ length: posts }, (_, i) => at(box(0.08, 0.36, 0.08), DARK, x, 0.18, z - long / 2 + long * i / (posts - 1))), ...[0.15, 0.28].map(y => at(box(0.04, 0.055, long), WOOD, x, y, z))];
}
/** Cut logs, lying along x, one on two; only the ends towards the player are there. */
function logs(x: number, z: number, long: number): THREE.BufferGeometry[] {
  return [[-0.1, 0.096], [0.1, 0.096], [0, 0.255]].flatMap(([dz, y]) => {
    const log = new THREE.CylinderGeometry(0.095, 0.095, long, 5, 1, true).rotateZ(Math.PI / 2), end = new THREE.CircleGeometry(0.095, 5).rotateY(-Math.PI / 2).translate(-long / 2, 0, 0);
    return [at(log, LOG, x, y, z + dz), at(end, CUT, x, y, z + dz)];
  });
}
function barrel(x: number, z: number): THREE.BufferGeometry[] {
  return [at(new THREE.CylinderGeometry(0.1, 0.1, 0.27, 6), WOOD, x, 0.135, z), at(new THREE.CylinderGeometry(0.112, 0.112, 0.05, 6, 1, true), IRON, x, 0.19, z)];
}
/** A corner of dressed stone: a post with a cap, and a low wall running from it both ways. */
function quoin(x: number, z: number, run: number, tall: number): THREE.BufferGeometry[] {
  const sx = Math.sign(x), sz = Math.sign(z);
  return [
    at(box(0.2, tall, 0.2), STONE, x, tall / 2, z), at(box(0.26, 0.07, 0.26), PALE, x, tall + 0.035, z),
    at(box(run, tall * 0.55, 0.13), SHADE, x - sx * (run / 2 + 0.1), tall * 0.275, z), at(box(0.13, tall * 0.55, run), SHADE, x, tall * 0.275, z - sz * (run / 2 + 0.1)),
  ];
}
/** An iron torch on a post; its flame is drawn apart, for it moves. */
function torch([x, z]: readonly [number, number]): THREE.BufferGeometry[] {
  return [at(box(0.07, 0.62, 0.07), DARK, x, 0.31, z), at(new THREE.CylinderGeometry(0.1, 0.05, 0.12, 6), IRON, x, 0.67, z)];
}

/** Where a building's torches burn, from its middle, in tiles. */
export function torches(kind: BuildingKind): (readonly [number, number])[] {
  const h = balance.buildings[kind].size / 2;
  return kind === 'townCenter' || kind === 'castle' ? [[-h * 0.42, h * 0.88], [h * 0.42, h * 0.88]] : [];
}
/** How high a flame burns. */
export const FLAME_AT = 0.8;

/** The pieces of a building in an age, the earlier ones among them; null when it has none. */
export function trimShape(kind: BuildingKind, age: Age): THREE.BufferGeometry | null {
  if (kind === 'farm') return null;
  const size = balance.buildings[kind].size, h = size / 2, edge = h - 0.14, parts: THREE.BufferGeometry[] = [];
  if (!STONEWORK.has(kind)) {
    const long = size * 0.42;
    parts.push(...fence(-edge + 0.02, -h * 0.35, long), ...logs(h - 0.34, h - 0.22, size > 2 ? 0.5 : 0.36), ...barrel(-edge + 0.03, h * 0.42));
    if (size > 2) parts.push(...barrel(-edge + 0.03, h * 0.42 - 0.28));
    // Dressed stones round the edge of the paving.
    if (age >= 1) for (const [x, z] of [[-1, -1], [1, -1], [1, 1]] as const) parts.push(at(box(0.24, 0.26, 0.24), STONE, x * (h - 0.13), 0.13, z * (h - 0.13)));
    if (age >= 1) parts.push(at(box(size * 0.3, 0.1, 0.2), PALE, -h * 0.65, 0.05, h - 0.12), at(box(0.16, 0.2, size * 0.24), SHADE, -h + 0.1, 0.1, h * 0.72));
    if (age >= 2) for (const [x, z] of [[-1, 1], [-1, -1], [1, 1]] as const) parts.push(...quoin(x * (h - 0.14), z * (h - 0.14), size * 0.17, size > 2 ? 0.52 : 0.42));
  }
  if (age >= 2) for (const t of torches(kind)) parts.push(...torch(t));
  return parts.length ? joined(parts) : null;
}

/** The ground under a building one tile wide: trodden earth, or paving with its edge. */
export function padShape(of: 'earth' | 'stone'): THREE.BufferGeometry {
  const w = feel.pad.share;
  if (of === 'earth') return at(box(w, 0.03, w), feel.pad.earth, 0, 0.015, 0);
  return joined([at(box(w, 0.05, w), SHADE, 0, 0.025, 0), at(box(w * 0.93, 0.07, w * 0.93), feel.pad.stone, 0, 0.035, 0)]);
}

/** A standard one tile tall that hangs from a crossbar, facing +z, in its player's colour. */
export function standardShape(): THREE.BufferGeometry {
  const cloth = (pts: number[], css: string, team = false): THREE.BufferGeometry => painted(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), css, team);
  const l = -0.17, r = 0.17, top = 0.9, low = 0.42, tip = 0.3, z = 0.04;
  const both = (pts: number[]): number[] => { const back: number[] = []; for (let i = 0; i < pts.length; i += 9) back.push(...pts.slice(i, i + 3), ...pts.slice(i + 6, i + 9), ...pts.slice(i + 3, i + 6)); return [...pts, ...back.map((v, i) => i % 3 === 2 ? v - 0.004 : v)]; };
  const quad = (x0: number, y0: number, x1: number, y1: number, d = z): number[] => both([x0, y0, d, x1, y0, d, x1, y1, d, x0, y0, d, x1, y1, d, x0, y1, d]);
  return joined([
    painted(new THREE.CylinderGeometry(0.014, 0.02, 1, 5).translate(0, 0.5, 0), DARK), painted(box(0.42, 0.025, 0.025).translate(0, top, 0.02), DARK), painted(new THREE.OctahedronGeometry(0.04).translate(0, 1.01, 0), GOLD),
    cloth(quad(l, low, r, top), '#fff', true), cloth(both([l, low, z, 0, low, z, l, tip, z, 0, low, z, r, low, z, r, tip, z]), '#fff', true),
    cloth(quad(l, 0.82, r, 0.86, z + 0.005), GOLD), cloth(both([0, 0.52, z + 0.005, 0.075, 0.63, z + 0.005, 0, 0.74, z + 0.005, 0, 0.52, z + 0.005, 0, 0.74, z + 0.005, -0.075, 0.63, z + 0.005]), GOLD),
  ]);
}

/** A flame, brighter than anything else in the picture. */
export function flameShape(): THREE.BufferGeometry {
  return joined([painted(new THREE.OctahedronGeometry(1).scale(0.75, 1.5, 0.75), '#ff8a1e'), painted(new THREE.OctahedronGeometry(0.62).scale(0.75, 1.5, 0.75).translate(-0.3, -0.1, 0.3), '#ffe27a')]);
}

/** The farm a player's mill stands by: the oldest that is finished. */
export function firstFarm(buildings: readonly Pick<Building, 'id' | 'kind' | 'owner' | 'progress' | 'at'>[], owner: PlayerId): { id: number; at: Vec } | null {
  let best: { id: number; at: Vec } | null = null;
  for (const b of buildings) if (b.kind === 'farm' && b.owner === owner && b.progress >= 1 && (!best || b.id < best.id)) best = b;
  return best;
}
