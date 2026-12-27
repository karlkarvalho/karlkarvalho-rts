// The player's hands on the map: choosing, ordering, and putting a building in its place.

import { balance } from '../sim/balance';
import { middle } from '../sim/map';
import type { BuildingKind, Command, EntityId, Reason, UnitKind, Vec } from '../sim/types';
import type { Session } from '../session/session';
import { listen } from './input';
import type { Scene } from './scene/scene';
import { groupAround, orderFor, pick, sameKind } from './selection';

const FINGER = 26; // pixels round a touch that count as touched
const BODY = 0.55, ROOF = 1.3; // tiles above the ground where people touch a figure, and a building
const EDGE = 56, DRIFT = 420; // pixels from the edge where the view follows a dragged building, and how fast

/** What the interface shares with the hands. */
export interface Controls {
  /** The chosen: units, or one building of the player's. */
  readonly sel: Set<EntityId>;
  readonly placing: { kind: BuildingKind; at: Vec; ok: boolean } | null;
  place(kind: BuildingKind): void;
  /** Builds where the shadow stands; false when it cannot. */
  confirm(): boolean;
  cancelPlacing(): void;
  army(): void;
  only(kind: UnitKind): void;
  clear(): void;
  update(dt: number): void;
  dispose(): void;
}
/** Told of what the hands did, for marks and sounds. */
export interface HandEvents { ordered(at: Vec, attack: boolean): void; refused(c: Command, why: Reason): void; chosen(): void }

/** Listens to the map. */
export function createControls(canvas: HTMLElement, s: Session, scene: Scene, on: HandEvents): Controls {
  const sel = new Set<EntityId>(), cam = scene.camera;
  let placing: { kind: BuildingKind; at: Vec; ok: boolean } | null = null, held = { x: 0, y: 0 }, dragging = 0;

  const above = (x: number, y: number, tiles: number): Vec => { const o = cam.toScreen({ x: 0, y: 0 }), p = cam.toScreen({ x: 0, y: 0 }, tiles); return cam.toGround(x, y + o.y - p.y); };
  /** What a touch is meant for: a figure at its body, then the ground, then a roof. */
  const aim = (x: number, y: number): { at: Vec; reach: number } => {
    const v = s.view(), reach = Math.max(0.6, FINGER / cam.scale), body = above(x, y, BODY), hit = pick(v, body, reach);
    if (hit.t === 'unit') return { at: v.units.find(u => u.id === hit.id)!.pos, reach: 0.05 };
    const ground = cam.toGround(x, y), node = (p: Vec): boolean => v.nodes.some(n => Math.hypot(n.at.x + 0.5 - p.x, n.at.y + 0.5 - p.y) < 0.75);
    if (pick(v, ground, 0).t === 'building' || node(ground)) return { at: ground, reach: 0 };
    const roof = above(x, y, ROOF);
    if (pick(v, roof, 0).t === 'building') return { at: roof, reach: 0 };
    return { at: node(body) ? body : ground, reach: 0 };
  };
  const choose = (ids: Iterable<EntityId>): void => { sel.clear(); for (const i of ids) sel.add(i); if (sel.size) on.chosen(); };

  /** Where food is taken nearest to the middle of the screen: the place for a farm to start from. */
  const home = (): Vec => {
    const v = s.view(), c = cam.toGround(innerWidth / 2, innerHeight / 2);
    const all = v.buildings.filter(b => b.owner === v.me.id && b.progress >= 1 && (b.kind === 'townCenter' || b.kind === 'warehouse')).map(middle);
    return all.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0] ?? c;
  };
  function show(): void {
    if (!placing) { scene.ghost(null); return; }
    const bad = s.check({ t: 'build', kind: placing.kind, at: placing.at });
    placing.ok = bad === null;
    scene.ghost(placing);
  }
  const shadowTo = (at: Vec): void => {
    if (!placing) return;
    const n = balance.buildings[placing.kind].size;
    placing.at = { x: Math.round(at.x - n / 2), y: Math.round(at.y - n / 2) };
    show();
  };
  const hand = { tap(x: number, y: number): void {
    if (placing) { held = { x, y }; shadowTo(cam.toGround(x, y)); return; }
    const v = s.view(), { at, reach } = aim(x, y), p = pick(v, at, reach);
    if (p.t === 'unit' && p.mine) { choose(groupAround(v, v.units.find(u => u.id === p.id)!)); return; }
    const order = orderFor(v, sel, at, reach);
    if (order) { const bad = s.send(order); if (bad) on.refused(order, bad); else on.ordered(order.t === 'move' ? order.to : at, order.t === 'attack'); return; }
    if (p.t === 'building' && p.mine) choose([p.id]); else sel.clear();
  } };
  const stop = listen(canvas, {
    tap: hand.tap,
    doubleTap(x, y) {
      const v = s.view(), { at, reach } = aim(x, y), p = pick(v, at, reach);
      if (placing || p.t !== 'unit' || !p.mine) { hand.tap(x, y); return; }
      choose(sameKind(v, v.units.find(u => u.id === p.id)!.kind, q => { const o = cam.toScreen(q); return o.x > 0 && o.y > 0 && o.x < innerWidth && o.y < innerHeight; }));
    },
    pan(dx, dy) {
      if (!placing || dragging === 2) { cam.pan(dx, dy); if (placing) show(); return; }
      held = { x: Math.min(innerWidth, Math.max(0, held.x + dx)), y: Math.min(innerHeight, Math.max(0, held.y + dy)) }; dragging = 1;
      shadowTo(cam.toGround(held.x, held.y));
    },
    pinch(f, x, y) { cam.zoom(f, { x, y }); if (placing) { const n = balance.buildings[placing.kind].size / 2; held = cam.toScreen({ x: placing.at.x + n, y: placing.at.y + n }); } },
  });
  // Two fingers always move the map, even while a building is being placed.
  const off = new AbortController(), touching = new Set<number>(); let down = 0;
  const count = (): void => { down = touching.size; dragging = down >= 2 ? 2 : down ? dragging === 2 ? 2 : 0 : 0; };
  canvas.addEventListener('pointerdown', e => { if (e.isPrimary) touching.clear(); touching.add(e.pointerId); count(); }, { signal: off.signal, capture: true });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(t, e => { if (touching.delete(e.pointerId)) count(); }, { signal: off.signal });

  return {
    sel, get placing() { return placing; },
    place(kind) {
      sel.clear();
      const n = balance.buildings[kind].size, c = kind === 'farm' ? home() : cam.toGround(innerWidth / 2, innerHeight / 2), from = { x: Math.round(c.x - n / 2), y: Math.round(c.y - n / 2) };
      placing = { kind, at: from, ok: false };
      // Starts on the free spot nearest to the middle of the screen, or for a farm to where its
      // food is taken, with a tile to spare round it.
      const around: { at: Vec; d: number }[] = [];
      for (let y = -12; y <= 12; y++) for (let x = -12; x <= 12; x++) around.push({ at: { x: from.x + x, y: from.y + y }, d: Math.hypot(x, y) });
      around.sort((a, b) => a.d - b.d);
      const built = s.view().buildings.map(b => ({ ...b.at, n: balance.buildings[b.kind].size }));
      const roomy = (at: Vec): boolean => !built.some(b => b.x < at.x + n + 1 && b.x + b.n > at.x - 1 && b.y < at.y + n + 1 && b.y + b.n > at.y - 1);
      const fits = (at: Vec): boolean => s.check({ t: 'build', kind, at }) === null;
      placing.at = (around.find(o => roomy(o.at) && fits(o.at)) ?? around.find(o => fits(o.at)))?.at ?? from;
      const mid = { x: placing.at.x + n / 2, y: placing.at.y + n / 2 }, p = cam.toScreen(mid);
      if (p.x < EDGE || p.y < EDGE || p.x > innerWidth - EDGE || p.y > innerHeight - EDGE) cam.centerOn(mid);
      held = cam.toScreen(mid);
      show();
    },
    confirm() {
      if (!placing) return false;
      const done = s.send({ t: 'build', kind: placing.kind, at: placing.at }) === null;
      if (done) placing = null;
      show();
      return done;
    },
    cancelPlacing() { placing = null; show(); },
    army() { const v = s.view(); choose(v.units.filter(u => u.owner === v.me.id && u.kind !== 'villager').map(u => u.id)); },
    only(kind) { const v = s.view(); choose(v.units.filter(u => sel.has(u.id) && u.kind === kind).map(u => u.id)); },
    clear() { sel.clear(); },
    update(dt) {
      if (sel.size) { const v = s.view(), alive = new Set([...v.units.filter(u => u.owner === v.me.id), ...v.buildings.filter(b => b.owner === v.me.id)].map(e => e.id)); for (const id of sel) if (!alive.has(id)) sel.delete(id); }
      if (!placing) return;
      if (dragging === 1 && down === 1) {
        const push = (p: number, end: number): number => p < EDGE ? 1 - p / EDGE : p > end - EDGE ? -(1 - (end - p) / EDGE) : 0;
        const x = push(held.x, innerWidth), y = push(held.y, innerHeight);
        if (x || y) { cam.pan(x * DRIFT * dt, y * DRIFT * dt); shadowTo(cam.toGround(held.x, held.y)); }
      }
      show();
    },
    dispose() { stop(); off.abort(); scene.ghost(null); },
  };
}
