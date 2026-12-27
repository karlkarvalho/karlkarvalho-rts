// The shapes of the animals no rule knows about. Each is a few rounded pieces, going towards +z.

import * as THREE from 'three';
import type { PlayerView } from '../../sim/vision';
import { joined } from './flags';
import { painted } from './paint';

/** A rounded lump: half its width, height and length, and where it is. */
function lump(w: number, h: number, l: number, css: string, x: number, y: number, z: number, tilt = 0, detail = 1): THREE.BufferGeometry {
  return painted(new THREE.IcosahedronGeometry(1, detail).scale(w, h, l).rotateX(tilt).translate(x, y, z), css);
}
/** A piece that tapers from one point to another. */
function taper(from: readonly [number, number, number], to: readonly [number, number, number], r0: number, r1: number, css: string, sides = 5): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), way = b.clone().sub(a), g = new THREE.CylinderGeometry(r1, r0, way.length(), sides);
  return painted(g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), css);
}
/** A thin sheet through some corners, in order round its edge. */
function sheet(css: string, ...corners: [number, number, number][]): THREE.BufferGeometry {
  const flat: number[] = []; for (let i = 1; i < corners.length - 1; i++) flat.push(...corners[0], ...corners[i + 1], ...corners[i]);
  return painted(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(flat, 3)), css);
}

/** A kind of bird: its colours, how long its neck and legs are, and how it flies. */
export interface BirdKind { body: string; wing: string; tip: string; head: string; beak: string; legs: string; neck: number; leg: number; size: number; /** Beats a second. */ beat: number; /** The share of the time it glides. */ glide: number; /** Flying in a V, or loosely. */ v: boolean }
/** Who flies over each land: storks over the meadows, geese in the autumn, ravens over the snow. */
export const BIRDS: Record<PlayerView['theme'], BirdKind> = {
  meadow: { body: '#fbf8f0', wing: '#fbf8f0', tip: '#23242a', head: '#fbf8f0', beak: '#e2512d', legs: '#e2512d', neck: 0.24, leg: 0.3, size: 1.25, beat: 1.5, glide: 0.6, v: false },
  autumn: { body: '#a8927a', wing: '#7d6a57', tip: '#40372f', head: '#2f2a28', beak: '#2b2624', legs: '#40372f', neck: 0.26, leg: 0.05, size: 1.05, beat: 2.4, glide: 0.15, v: true },
  snow: { body: '#2c2f3a', wing: '#262833', tip: '#191b24', head: '#2c2f3a', beak: '#4b4e59', legs: '#2c2f3a', neck: 0.06, leg: 0.03, size: 0.95, beat: 2.6, glide: 0.35, v: false },
};
/** The small ones that peck on the ground. */
export const PIGEON: BirdKind = { body: '#8f9bb0', wing: '#a9b4c6', tip: '#4d566b', head: '#5b6a86', beak: '#e8b04a', legs: '#d9695a', neck: 0.05, leg: 0.02, size: 0.62, beat: 6, glide: 0.1, v: false };

const WRIST = 0.27; // where a wing bends
/** A bird's body in the air, and its left wing as far as the wrist and from there on. */
export function flying(k: BirdKind): { body: THREE.BufferGeometry; inner: THREE.BufferGeometry; outer: THREE.BufferGeometry; wrist: number } {
  const s = k.size, head = 0.2 + k.neck, parts = [
    lump(0.075, 0.07, 0.2, k.body, 0, 0, 0), taper([0, 0.01, 0.14], [0, 0.045, head], 0.05, 0.03, k.neck > 0.1 ? k.head : k.body), lump(0.042, 0.042, 0.055, k.head, 0, 0.05, head + 0.02, 0, 0),
    taper([0, 0.045, head + 0.06], [0, 0.03, head + 0.1 + k.leg * 0.4], 0.018, 0.002, k.beak, 4),
    sheet(k.wing, [-0.03, 0.01, -0.15], [0.03, 0.01, -0.15], [0.085, 0, -0.34], [0, 0, -0.37], [-0.085, 0, -0.34]),
  ];
  if (k.leg > 0.1) for (const x of [-0.02, 0.02]) parts.push(taper([x, -0.02, -0.15], [x, -0.03, -0.2 - k.leg], 0.01, 0.007, k.legs, 3));
  // The front edge is thick and the back edge is feathers, darker towards the end.
  const inner = joined([sheet(k.wing, [0.04, 0.03, 0.1], [WRIST, 0.05, 0.13], [WRIST, 0.02, -0.02], [0.04, 0.01, -0.05]), sheet(k.neck > 0.1 && k.wing === k.body ? k.tip : k.wing, [0.04, 0.01, -0.05], [WRIST, 0.02, -0.02], [WRIST, 0.01, -0.12], [0.05, 0, -0.13])]);
  const outer = joined([sheet(k.wing, [0, 0, 0.13], [0.16, 0, 0.09], [0.16, -0.01, -0.02], [0, -0.03, -0.02]), sheet(k.tip, [0.16, 0, 0.09], [0.38, 0, -0.06], [0.36, 0, -0.09], [0.16, -0.01, -0.03]), sheet(k.tip, [0, -0.03, -0.02], [0.16, -0.01, -0.03], [0.35, 0, -0.1], [0.27, 0, -0.13], [0, -0.04, -0.12]), sheet(k.tip, [0.16, 0, -0.06], [0.3, 0, -0.13], [0.24, 0, -0.17], [0.1, 0, -0.12])]);
  return { body: joined(parts).scale(s, s, s), inner: inner.scale(s, s, s), outer: outer.scale(s, s, s), wrist: WRIST * s };
}
/** A bird on the ground, its wings folded. */
export function standing(k: BirdKind): THREE.BufferGeometry {
  const s = k.size;
  return joined([lump(0.08, 0.08, 0.15, k.body, 0, 0.17, 0, 0.35), ...[-1, 1].flatMap(x => [lump(0.022, 0.06, 0.15, k.wing, x * 0.07, 0.18, -0.03, 0.3, 0), taper([x * 0.03, 0.12, 0], [x * 0.035, 0, 0.01], 0.009, 0.009, k.legs, 3)]),
    taper([0, 0.2, 0.09], [0, 0.29, 0.13], 0.05, 0.035, k.head), lump(0.04, 0.042, 0.05, k.head, 0, 0.31, 0.145, 0, 0), taper([0, 0.31, 0.18], [0, 0.295, 0.235], 0.014, 0.002, k.beak, 4), sheet(k.tip, [-0.03, 0.17, -0.1], [0.03, 0.17, -0.1], [0.045, 0.1, -0.29], [-0.045, 0.1, -0.29])]).scale(s, s, s);
}

/** A hen. */
export function hen(css = '#f6efe2'): THREE.BufferGeometry {
  return joined([lump(0.085, 0.09, 0.125, css, 0, 0.16, 0), lump(0.03, 0.055, 0.09, '#e3d5bb', -0.075, 0.17, -0.01, 0, 0), lump(0.03, 0.055, 0.09, '#e3d5bb', 0.075, 0.17, -0.01, 0, 0), taper([0, 0.19, 0.07], [0, 0.31, 0.11], 0.055, 0.032, css), lump(0.036, 0.038, 0.042, css, 0, 0.32, 0.12, 0, 0),
    taper([0, 0.315, 0.15], [0, 0.305, 0.2], 0.014, 0.002, '#f0a52c', 4), lump(0.01, 0.03, 0.035, '#e23b30', 0, 0.365, 0.115, 0, 0), lump(0.01, 0.02, 0.012, '#e23b30', 0, 0.28, 0.155, 0, 0),
    sheet('#cdbb99', [-0.02, 0.2, -0.08], [0.02, 0.2, -0.08], [0.045, 0.34, -0.17], [0, 0.37, -0.15], [-0.045, 0.34, -0.17]), ...[-0.035, 0.035].map(x => taper([x, 0.09, 0.01], [x, 0, 0.02], 0.01, 0.01, '#f0a52c', 3))]);
}
/** A hare, sitting up on its haunches. */
export function hare(css: string): THREE.BufferGeometry {
  return joined([lump(0.095, 0.11, 0.17, css, 0, 0.15, -0.02, -0.2), lump(0.055, 0.08, 0.09, css, -0.075, 0.1, -0.09, 0, 0), lump(0.055, 0.08, 0.09, css, 0.075, 0.1, -0.09, 0, 0), lump(0.062, 0.065, 0.085, css, 0, 0.28, 0.14, 0.15), lump(0.022, 0.02, 0.02, '#fffaf0', 0, 0.26, 0.22, 0, 0),
    ...[-1, 1].flatMap(x => [taper([x * 0.03, 0.32, 0.11], [x * 0.05, 0.53, 0.04], 0.026, 0.012, css, 4), taper([x * 0.045, 0.12, 0.1], [x * 0.045, 0, 0.13], 0.024, 0.018, css, 4)]), lump(0.045, 0.045, 0.045, '#fffaf0', 0, 0.17, -0.19, 0, 0)]);
}
