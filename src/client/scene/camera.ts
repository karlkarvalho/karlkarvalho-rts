// The view over the map: a tilted camera without perspective, so a finger's drag moves
// the ground by the same amount everywhere. Map x, y are the world's x, z.

import * as THREE from 'three';
import type { Vec } from '../../sim/types';

const TILT = 0.72; // radians above the horizon
const FAR = 90; // from the ground looked at to the camera; only clipping depends on it
const JOLT = 0.3, SETTLE = 0.55; // the hardest jolt, in tiles, and the seconds it lasts
const START = 17, CLOSEST = 9, WIDEST = 34; // tiles seen from top to bottom of the screen, before the tilt

/** What the hands and the panels may do with the view. Screen points are in CSS pixels. */
export interface CameraRig {
  readonly camera: THREE.OrthographicCamera;
  /** The way the camera looks, around the vertical; buildings turn their fronts to it. */
  readonly yaw: number;
  readonly center: Vec;
  /** Pixels a tile takes across the screen. */
  readonly scale: number;
  pan(dx: number, dy: number): void;
  zoom(factor: number, at: Vec): void;
  centerOn(v: Vec): void;
  toGround(px: number, py: number): Vec;
  toScreen(v: Vec, height?: number): Vec;
  /** Whether any of a body could be in the picture, jolted or not: where it stands, how far it reaches to the sides and how tall it is, in tiles. What is under the ground does not count. */
  sees(at: Vec, reach: number, tall: number): boolean;
  resize(width: number, height: number): void;
  /** Jolts the picture by so many tiles, dying away at once. It never moves where a touch lands. */
  shake(tiles: number): void;
  /** Puts the jolt of this moment on the camera, just before the picture is taken. */
  tremble(seconds: number): void;
}

/** Makes the view, starting over a player's base, which it keeps towards the bottom of the screen. */
export function createCamera(o: { size: number; base: Vec; width: number; height: number }): CameraRig {
  const camera = new THREE.OrthographicCamera(), mid = o.size / 2;
  // From the base towards the middle of the map is "up", snapped to a diagonal.
  const yaw = Math.atan2(o.base.x - mid >= 0 ? 1 : -1, o.base.y - mid >= 0 ? 1 : -1);
  const right = { x: Math.cos(yaw), y: -Math.sin(yaw) }, up = { x: -Math.sin(yaw), y: -Math.cos(yaw) }; // on the ground
  const squash = Math.sin(TILT);
  let width = o.width, height = o.height, span = START;
  const center = { ...o.base };
  let jolt = 0, since = 0, lately = 0;

  function place(): void {
    center.x = Math.min(o.size, Math.max(0, center.x)); center.y = Math.min(o.size, Math.max(0, center.y));
    const h = span / 2, w = h * width / height;
    camera.left = -w; camera.right = w; camera.top = h; camera.bottom = -h; camera.near = 1; camera.far = FAR * 2;
    camera.position.set(center.x - up.x * Math.cos(TILT) * FAR, squash * FAR, center.y - up.y * Math.cos(TILT) * FAR);
    camera.up.set(0, 1, 0);
    camera.lookAt(center.x, 0, center.y);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }
  const scale = (): number => height / span;
  const offset = (px: number, py: number): Vec => {
    const a = (px - width / 2) / scale(), b = (height / 2 - py) / scale() / squash;
    return { x: right.x * a + up.x * b, y: right.y * a + up.y * b };
  };
  const toGround = (px: number, py: number): Vec => { const d = offset(px, py); return { x: center.x + d.x, y: center.y + d.y }; };
  place();

  const toScreen = (v: Vec, up3 = 0): Vec => {
    const dx = v.x - center.x, dy = v.y - center.y;
    return {
      x: width / 2 + (dx * right.x + dy * right.y) * scale(),
      y: height / 2 - ((dx * up.x + dy * up.y) * squash + up3 * Math.cos(TILT)) * scale(),
    };
  };

  return {
    camera, yaw, center,
    get scale() { return scale(); },
    toGround,
    toScreen,
    sees(at, reach, tall) {
      const feet = toScreen(at), head = toScreen(at, tall), s = scale(), slack = JOLT * Math.SQRT2, wide = (reach + slack) * s, deep = (reach * squash + slack) * s;
      return feet.x + wide >= 0 && feet.x - wide <= width && feet.y + deep >= 0 && head.y - deep <= height;
    },
    pan(dx, dy) { const a = offset(width / 2 - dx, height / 2 - dy); center.x += a.x; center.y += a.y; place(); },
    zoom(factor, at) {
      const before = toGround(at.x, at.y);
      span = Math.min(WIDEST, Math.max(CLOSEST, span / factor));
      const after = toGround(at.x, at.y);
      center.x += before.x - after.x; center.y += before.y - after.y;
      place();
    },
    centerOn(v) { center.x = v.x; center.y = v.y; place(); },
    shake(tiles) { const left = jolt * Math.max(0, 1 - (lately - since) / SETTLE); if (tiles > left) { jolt = Math.min(tiles, JOLT); since = lately; } },
    tremble(seconds) {
      lately = seconds;
      const left = jolt * Math.max(0, 1 - (seconds - since) / SETTLE) ** 2;
      if (left <= 0 && !jolt) return;
      if (left <= 0) jolt = 0;
      place();
      camera.position.x += Math.sin(seconds * 71) * left; camera.position.y += Math.sin(seconds * 53 + 1) * left; camera.updateMatrixWorld();
    },
    resize(w, h) { width = Math.max(1, w); height = Math.max(1, h); place(); },
  };
}
