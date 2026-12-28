// Small pictures of the units and buildings for the menus, taken from the models themselves,
// so a menu never shows anything that does not look like what appears on the map.

import * as THREE from 'three';
import { BUILDING_KINDS, type BuildingKind, type Civ, UNIT_KINDS, type UnitKind } from '../sim/types';
import { type Assets, MOUNTED } from './assets';
import { Batch } from './scene/batch';
import { rowAt } from './scene/figure';
import { dress, shared } from './scene/paint';

const SIDE = 160, LARGE = 560;

/** Image addresses by kind. */
export interface Pictures { units: Record<UnitKind, string>; buildings: Record<BuildingKind, string> }

/** Draws one unit or building in a player's colour, large. */
export type Portraits = (kind: UnitKind | BuildingKind, player: number) => Promise<HTMLCanvasElement>;
/** For pictures one at a time, when they are asked for. */
export function portraits(renderer: THREE.WebGLRenderer, a: Assets, civ: Civ | null = null): Portraits {
  return async (kind, player) => {
    const s = studio(renderer, a, LARGE, civ); s.take(kind, player); s.dispose();
    return s.flat;
  };
}

/** Takes all the menus' pictures, in the colours of one player and the clothes of a civilization. */
export function takePictures(renderer: THREE.WebGLRenderer, a: Assets, player = 0, civ: Civ | null = null): Pictures {
  const s = studio(renderer, a, SIDE, civ), out: Pictures = { units: {} as Pictures['units'], buildings: {} as Pictures['buildings'] };
  for (const k of BUILDING_KINDS) { s.take(k, player); out.buildings[k] = s.flat.toDataURL('image/png'); }
  for (const k of UNIT_KINDS) { s.take(k, player); out.units[k] = s.flat.toDataURL('image/png'); }
  s.dispose();
  return out;
}

/** A lit corner with a camera; what it last took is in `flat`. The renderer comes back as it was. */
function studio(renderer: THREE.WebGLRenderer, a: Assets, SIDE: number, civ: Civ | null): { flat: HTMLCanvasElement; take(kind: UnitKind | BuildingKind, player: number): void; dispose(): void } {
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 50), target = new THREE.WebGLRenderTarget(SIDE, SIDE, { samples: 4 });
  target.texture.colorSpace = THREE.SRGBColorSpace;
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a8468', 2.2));
  const sun = new THREE.DirectionalLight('#fff0d2', 2.8); sun.position.set(3, 5, 4); scene.add(sun);
  const lit = new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat); lit.needsUpdate = true;
  const sight = shared.uSight.value; shared.uSight.value = lit;
  const flat = document.createElement('canvas'); flat.width = flat.height = SIDE;
  const g = flat.getContext('2d')!, raw = new Uint8Array(SIDE * SIDE * 4), img = g.createImageData(SIDE, SIDE);
  const shoot = (size: number, middle: number): void => {
    cam.left = cam.bottom = -size / 2; cam.right = cam.top = size / 2; cam.position.set(5, middle + 4.2, 8); cam.lookAt(0, middle, 0); cam.updateProjectionMatrix();
    renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, cam);
    renderer.readRenderTargetPixels(target, 0, 0, SIDE, SIDE, raw); renderer.setRenderTarget(null);
    for (let y = 0; y < SIDE; y++) img.data.set(raw.subarray((SIDE - 1 - y) * SIDE * 4, (SIDE - y) * SIDE * 4), y * SIDE * 4);
    g.putImageData(img, 0, 0);
  };
  const m = new THREE.Matrix4();
  const still = dress(new THREE.MeshLambertMaterial({ vertexColors: true }));
  const building = (k: BuildingKind, player: number): void => {
    const b = new Batch(scene, a.buildings[k], still), box = (a.buildings[k].computeBoundingBox(), a.buildings[k].boundingBox!), wide = Math.max(box.max.x - box.min.x, box.max.z - box.min.z), tall = box.max.y;
    b.begin(); b.add(m.identity(), player); b.end();
    shoot(Math.max(wide * 1.32, tall * 0.88 + wide * 0.6), tall * 0.46);
    b.dispose();
  }, unit = (k: UnitKind, player: number): void => {
    const f = a.dressed(k, civ), mat = dress(new THREE.MeshLambertMaterial({ vertexColors: true }), f.poses), b = new Batch(scene, f.geometry, mat, { posed: true });
    const horse = MOUNTED.has(k), size = horse ? 5.2 : k === 'ram' || k === 'catapult' ? 3.6 : 2.9;
    b.begin(); b.add(m.makeRotationY(horse || k === 'ram' || k === 'catapult' ? 1 : 0.35), player, 0, rowAt(f.clips.idle, 0), k === 'villager' ? 1 : 0); b.end();
    shoot(size, horse ? 2.15 : k === 'ram' || k === 'catapult' ? 1.05 : 1.12);
    b.dispose(); mat.dispose();
  };
  return {
    flat,
    take(kind, player) { if ((UNIT_KINDS as readonly string[]).includes(kind)) unit(kind as UnitKind, player); else building(kind as BuildingKind, player); },
    dispose() { still.dispose(); target.dispose(); lit.dispose(); shared.uSight.value = sight; },
  };
}
