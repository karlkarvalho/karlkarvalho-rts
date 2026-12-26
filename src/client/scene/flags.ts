// The flags before a town's great buildings, one shape for each design a player can choose.

import * as THREE from 'three';
import { painted } from './paint';

const ACROSS = 9, DOWN = 6, WIDE = 0.95, TALL = 0.6, POLE = 2.1;
type Cell = 'team' | 'white' | 'gold';
const DESIGNS: Record<string, (x: number, y: number) => Cell> = {
  plain: () => 'team',
  cross: (x, y) => (x === 3 || y === 2 || y === 3 ? 'white' : 'team'),
  stripes: (_, y) => (y % 2 ? 'white' : 'team'),
  checks: (x, y) => ((Math.floor(x / 1.5) + Math.floor(y / 1.5)) % 2 ? 'white' : 'team'),
  sun: (x, y) => (Math.hypot(x - 4, (y - 2.5) * 1.15) < 1.9 ? 'gold' : 'team'),
};
/** Which cloth each cell of a design is of, row by row, for a small drawing of it. */
export function flagCells(kind: string): { x: number; y: number; cell: Cell }[] { return Array.from({ length: ACROSS * DOWN }, (_, i) => { const x = i % ACROSS, y = Math.floor(i / ACROSS); return { x, y, cell: DESIGNS[kind](x, y) }; }); }
/** Every design's id. */
export const FLAG_KINDS = Object.keys(DESIGNS);

/** A pole with its cloth, standing at the origin. */
export function flagShape(kind: string): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], w = WIDE / ACROSS, h = TALL / DOWN;
  for (const cell of ['team', 'white', 'gold'] as const) {
    const pts: number[] = [];
    for (let y = 0; y < DOWN; y++) for (let x = 0; x < ACROSS; x++) if (DESIGNS[kind](x, y) === cell) {
      const l = 0.04 + x * w, r = l + w, t = POLE - 0.04 - y * h, b = t - h;
      pts.push(l, b, 0, r, b, 0, r, t, 0, l, b, 0, r, t, 0, l, t, 0);
    }
    if (!pts.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    parts.push(painted(g, cell === 'white' ? '#fff8ea' : '#ffcf3d', cell === 'team'));
  }
  parts.push(painted(new THREE.CylinderGeometry(0.028, 0.035, POLE, 5).translate(0, POLE / 2, 0), '#6b4526'), painted(new THREE.OctahedronGeometry(0.06).translate(0, POLE + 0.04, 0), '#ffcf3d'));
  return joined(parts);
}

/** Several painted shapes as one. */
export function joined(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 4], ['_team', 1]] as const) {
    const all = parts.map(p => p.attributes[name].array as Float32Array), data = new Float32Array(all.reduce((n, a) => n + a.length, 0));
    let at = 0; for (const a of all) { data.set(a, at); at += a.length; }
    out.setAttribute(name, new THREE.BufferAttribute(data, size));
  }
  return out;
}
