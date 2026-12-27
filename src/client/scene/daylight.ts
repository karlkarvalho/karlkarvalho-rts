// The light of the day, which goes from morning to dusk and round again as a match goes on. It
// is never too dark to play: at its lowest there is still most of the light of noon.

import * as THREE from 'three';

/** The light at a moment. */
export interface Daylight { /** The sun's colour and strength. */ sun: THREE.Color; strength: number; /** The light from the whole sky. */ sky: THREE.Color; fill: number; /** Which way the sun stands from the camera's, in radians, and how high, in tiles. */ side: number; height: number; /** What the water and the edge of the world are tinted with. */ tint: THREE.Color }

const LONG = 960; // seconds from one morning to the next
type Moment = { at: number; sun: string; strength: number; sky: string; fill: number; side: number; height: number; tint: string };
const MOMENTS: readonly Moment[] = [
  { at: 0, sun: '#ffeccb', strength: 2.6, sky: '#eaf3ff', fill: 1.9, side: 1.15, height: 30, tint: '#ffffff' },
  { at: 240, sun: '#fff6e2', strength: 2.7, sky: '#eef6ff', fill: 1.95, side: 0.9, height: 38, tint: '#ffffff' },
  { at: 520, sun: '#ffcb82', strength: 2.7, sky: '#fbeadb', fill: 1.75, side: 0.55, height: 23, tint: '#ffe6c8' },
  { at: 680, sun: '#ff9d6e', strength: 2.2, sky: '#d9cdf2', fill: 1.8, side: 0.35, height: 18, tint: '#e6b9b4' },
  { at: 780, sun: '#a9bcff', strength: 1.5, sky: '#b3c1ff', fill: 1.8, side: 0.7, height: 28, tint: '#8f9fd6' },
  { at: 880, sun: '#ffc7a0', strength: 2, sky: '#d5dcff', fill: 1.8, side: 1.25, height: 22, tint: '#d3cbe6' },
  { at: LONG, sun: '#ffeccb', strength: 2.6, sky: '#eaf3ff', fill: 1.9, side: 1.15, height: 30, tint: '#ffffff' },
];
const PAINTS = MOMENTS.map(m => ({ sun: new THREE.Color(m.sun), sky: new THREE.Color(m.sky), tint: new THREE.Color(m.tint) }));

/** The light so many seconds into a match. */
export function daylight(seconds: number): Daylight {
  const t = seconds % LONG, i = Math.max(0, MOMENTS.findIndex(m => m.at > t) - 1), a = MOMENTS[i], b = MOMENTS[i + 1], k = (t - a.at) / (b.at - a.at), f = k * k * (3 - 2 * k);
  const mix = (x: number, y: number): number => x + (y - x) * f, blend = (part: 'sun' | 'sky' | 'tint'): THREE.Color => PAINTS[i][part].clone().lerp(PAINTS[i + 1][part], f);
  return { sun: blend('sun'), strength: mix(a.strength, b.strength), sky: blend('sky'), fill: mix(a.fill, b.fill), side: mix(a.side, b.side), height: mix(a.height, b.height), tint: blend('tint') };
}
