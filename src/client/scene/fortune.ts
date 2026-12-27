// The cart of gold that crosses the map, the chests, and the light over a relic that pays more.

import * as THREE from 'three';
import type { Vec } from '../../sim/types';
import type { PlayerView } from '../../sim/vision';
import type { Assets } from '../assets';
import { Batch } from './batch';

/** Draws what is going on in the middle of a match. */
export interface FortuneLayer { draw(prev: PlayerView, now: PlayerView, alpha: number, seconds: number, onScreen: (v: Vec) => boolean): void; dispose(): void }

/** Makes the layer. */
export function createFortune(parent: THREE.Object3D, a: Assets, material: THREE.Material): FortuneLayer {
  const cart = new Batch(parent, a.cart, material, { shadow: true }), chest = new Batch(parent, a.chest, material, { shadow: true });
  const light = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.6, 7, 20, 1, true).translate(0, 3.5, 0), new THREE.MeshBasicMaterial({ color: '#ffe27a', transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }));
  light.visible = false; parent.add(light);
  const ways = new Map<number, number>(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), one = new THREE.Vector3(1.4, 1.4, 1.4);
  return {
    draw(prev, now, alpha, seconds, onScreen) {
      cart.begin(); chest.begin();
      for (const x of now.fortune.prizes) {
        const from = prev.fortune.prizes.find(o => o.id === x.id)?.at ?? x.at, dx = x.at.x - from.x, dy = x.at.y - from.y, moving = Math.hypot(dx, dy) > 0.01;
        if (moving) { const to = Math.atan2(dx, dy), was = ways.get(x.id) ?? to; ways.set(x.id, was + Math.atan2(Math.sin(to - was), Math.cos(to - was)) * 0.15); }
        const at = { x: from.x + dx * alpha, y: from.y + dy * alpha }; if (!onScreen(at)) continue;
        p.set(at.x, x.kind === 'cart' && moving ? Math.abs(Math.sin(seconds * 9)) * 0.04 : 0, at.y); q.setFromAxisAngle(up, ways.get(x.id) ?? 0.6);
        (x.kind === 'cart' ? cart : chest).add(m.compose(p, q, one), undefined, 0.12 + Math.sin(seconds * 4) * 0.08);
      }
      cart.end(); chest.end();
      light.visible = now.fortune.blessed > 0 && onScreen(now.relic.at);
      if (light.visible) { light.position.set(now.relic.at.x, 0, now.relic.at.y); (light.material as THREE.MeshBasicMaterial).opacity = (0.24 + Math.sin(seconds * 3) * 0.08) * Math.min(1, now.fortune.blessed / 3); }
    },
    dispose() { cart.dispose(); chest.dispose(); parent.remove(light); light.geometry.dispose(); light.material.dispose(); },
  };
}
