// The small map, turned the same way as the big one and round, so that up is up on both. The
// far corners, which are sea or woods behind the bases, fall outside the circle.

import type { PlayerView } from '../../sim/vision';
import type { Vec } from '../../sim/types';
import { center } from '../scene/buildings';
import type { CameraRig } from '../scene/camera';
import { PLAYER_COLORS } from '../scene/paint';
import { T } from '../strings';
import { el } from './dom';

const SIDE = 112, RIM = 3; // CSS pixels
const REACH = 0.5; // of the map's side, from its middle to the edge of the circle: any more and the map's own edges show
const GROUND = { meadow: [118, 160, 72], autumn: [170, 146, 74], snow: [206, 218, 226] } as const, NODE = { tree: [54, 92, 48], bush: [214, 60, 70], mine: [255, 207, 61] } as const;

/** The small map. */
export interface Minimap { el: HTMLElement; update(v: PlayerView, blink: Vec | null, pin?: Vec | null): void }

/** Makes it; touching or dragging on it moves the view. */
export function createMinimap(cam: CameraRig, size: number): Minimap {
  const canvas = el('canvas'), root = el('div', 'minimap', '', canvas), dpr = Math.min(2, devicePixelRatio || 1), g = canvas.getContext('2d')!;
  canvas.width = canvas.height = SIDE * dpr; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', T.minimap);
  const land = document.createElement('canvas'); land.width = land.height = size;
  const lg = land.getContext('2d')!, px = lg.createImageData(size, size), k = (SIDE / 2 - RIM) / (size * REACH), round = SIDE / 2 - RIM, half = size / 2;
  const turn = (v: Vec): Vec => ({ x: ((v.x - half) * Math.cos(cam.yaw) - (v.y - half) * Math.sin(cam.yaw)) * k + SIDE / 2, y: ((v.x - half) * Math.sin(cam.yaw) + (v.y - half) * Math.cos(cam.yaw)) * k + SIDE / 2 });
  const back = (x: number, y: number): Vec => { const a = (x - SIDE / 2) / k, b = (y - SIDE / 2) / k; return { x: a * Math.cos(cam.yaw) + b * Math.sin(cam.yaw) + half, y: -a * Math.sin(cam.yaw) + b * Math.cos(cam.yaw) + half }; };
  const go = (e: PointerEvent): void => {
    const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * SIDE - SIDE / 2, y = (e.clientY - r.top) / r.height * SIDE - SIDE / 2, in1 = Math.min(1, round / Math.hypot(x, y));
    cam.centerOn(back(x * in1 + SIDE / 2, y * in1 + SIDE / 2));
  };
  const ring = (): void => { g.beginPath(); g.arc(SIDE / 2, SIDE / 2, round, 0, 7); };
  canvas.addEventListener('pointerdown', e => { try { canvas.setPointerCapture(e.pointerId); } catch { /* not a real pointer */ } go(e); });
  canvas.addEventListener('pointermove', e => { if (e.buttons) go(e); });
  return {
    el: root,
    update(v, blink, pin = null) {
      const n = v.size, d = px.data, base = GROUND[v.theme];
      for (let i = 0; i < n * n; i++) { const s = v.visible[i] ? 1 : v.me.explored[i] ? 0.72 : 0.48; for (let c = 0; c < 3; c++) d[i * 4 + c] = base[c] * s; d[i * 4 + 3] = 255; }
      for (const o of v.nodes) { const i = (o.at.y * n + o.at.x) * 4, s = v.visible[i / 4] ? 1 : 0.7; for (let c = 0; c < 3; c++) d[i + c] = NODE[o.kind][c] * s; }
      lg.putImageData(px, 0, 0);
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, SIDE, SIDE);
      g.save(); ring(); g.clip();
      g.save(); g.translate(SIDE / 2, SIDE / 2); g.rotate(cam.yaw); g.scale(k, k); g.imageSmoothingEnabled = false; g.drawImage(land, -half, -half); g.restore();
      const dot = (at: Vec, r: number, css: string, edge = '#10151b'): void => { const p = turn(at); g.fillStyle = edge; g.fillRect(p.x - r - 0.8, p.y - r - 0.8, r * 2 + 1.6, r * 2 + 1.6); g.fillStyle = css; g.fillRect(p.x - r, p.y - r, r * 2, r * 2); };
      for (const b of v.buildings) if (b.kind !== 'farm') dot(center(b), 1.6, PLAYER_COLORS[b.owner]);
      for (const u of v.units) dot(u.pos, 1, PLAYER_COLORS[u.owner]);
      for (const p of [{ id: v.me.id, base: v.me.base, alive: v.me.alive }, ...v.others]) if (p.alive) dot(p.base, 3.6, PLAYER_COLORS[p.id], '#fff');
      const r = turn(v.relic.at); g.fillStyle = v.relic.owner === null ? '#ffe98a' : PLAYER_COLORS[v.relic.owner]; g.strokeStyle = '#3a2a08'; g.lineWidth = 1; g.beginPath(); g.moveTo(r.x, r.y - 5); g.lineTo(r.x + 4, r.y); g.lineTo(r.x, r.y + 5); g.lineTo(r.x - 4, r.y); g.closePath(); g.fill(); g.stroke();
      for (const x of [...v.fortune.prizes.map(o => o.at), ...(v.fortune.blessed > 0 ? [v.relic.at] : [])]) { const p = turn(x), beat = v.tick % 16 / 16; g.strokeStyle = `rgba(255,226,122,${1 - beat})`; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, 3 + beat * 7, 0, 7); g.stroke(); }
      for (const x of v.fortune.prizes) { const p = turn(x.at); g.fillStyle = '#ffcf3d'; g.strokeStyle = '#3a2a08'; g.lineWidth = 1.2; g.beginPath(); g.arc(p.x, p.y, 3.4, 0, 7); g.fill(); g.stroke(); }
      if (blink) { const p = turn(blink); g.strokeStyle = '#ff4a3a'; g.lineWidth = 2.5; g.beginPath(); g.arc(p.x, p.y, 5 + (v.tick % 8), 0, 7); g.stroke(); }
      if (pin) { const p = turn(pin); g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, 4 + (v.tick % 10), 0, 7); g.stroke(); g.fillStyle = '#ffd36a'; g.beginPath(); g.arc(p.x, p.y, 3, 0, 7); g.fill(); }
      const a = turn(cam.toGround(0, 0)), z = turn(cam.toGround(innerWidth, innerHeight));
      g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.strokeRect(a.x, a.y, z.x - a.x, z.y - a.y);
      g.restore();
      ring(); g.strokeStyle = '#2a1c11'; g.lineWidth = RIM * 1.6; g.stroke(); ring(); g.strokeStyle = '#8a6238'; g.lineWidth = 1.4; g.stroke();
    },
  };
}
