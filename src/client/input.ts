// Turns fingers into gestures. Only this file knows what a tap, a drag and a zoom are.

const STILL = 10; // pixels a finger may wander and still be tapping
const TAP = 0.5; // seconds a tap may last
const AGAIN = 0.3, NEARBY = 24; // seconds and pixels between the taps of a double tap

/** What a gesture leads to. Points and distances are in CSS pixels. */
export interface GestureHandlers {
  tap(x: number, y: number): void;
  doubleTap(x: number, y: number): void;
  pan(dx: number, dy: number): void;
  pinch(factor: number, x: number, y: number): void;
}
/** Fed by the screen; `t` is in seconds. */
export interface Gestures {
  /** `first` says no other finger is on the glass, whatever was heard before. */
  down(id: number, x: number, y: number, t: number, first?: boolean): void;
  move(id: number, x: number, y: number, t: number): void;
  up(id: number, x: number, y: number, t: number): void;
  cancel(id: number): void;
  /** Forgets every finger: the page was left, and their ends may never be told. */
  reset(): void;
}

/** Makes a reader of gestures. A tap is told at once; a second one close by adds a double tap. */
export function createGestures(cb: GestureHandlers): Gestures {
  const fingers = new Map<number, { x: number; y: number }>();
  let start = { x: 0, y: 0, t: 0 }, tapping = false, dragging = false, last: { x: number; y: number; t: number } | null = null;
  const span = (): { d: number; x: number; y: number } => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  return {
    down(id, x, y, t, first = false) {
      // A finger whose end was never told would turn every drag after it into a zoom.
      if (first) fingers.clear();
      fingers.set(id, { x, y });
      if (fingers.size === 1) { start = { x, y, t }; tapping = true; dragging = false; } else { tapping = false; dragging = true; last = null; }
    },
    move(id, x, y) {
      const f = fingers.get(id);
      if (!f) return;
      if (fingers.size === 2) {
        const a = span(); f.x = x; f.y = y; const b = span();
        if (a.d > 1 && b.d > 1) cb.pinch(b.d / a.d, b.x, b.y);
        cb.pan(b.x - a.x, b.y - a.y);
        return;
      }
      if (fingers.size > 2) { f.x = x; f.y = y; return; }
      if (!dragging && Math.hypot(x - start.x, y - start.y) < STILL) return; // f stays put: the way is made up at once later
      tapping = false; dragging = true;
      cb.pan(x - f.x, y - f.y); f.x = x; f.y = y;
    },
    up(id, _x, _y, t) {
      if (!fingers.delete(id) || !tapping || fingers.size) return;
      tapping = false;
      if (t - start.t > TAP) return;
      if (last && t - last.t < AGAIN + (t - start.t) && Math.hypot(start.x - last.x, start.y - last.y) < NEARBY) { last = null; cb.doubleTap(start.x, start.y); return; }
      last = { x: start.x, y: start.y, t };
      cb.tap(start.x, start.y);
    },
    cancel(id) { if (fingers.delete(id)) { tapping = false; last = null; } },
    reset() { fingers.clear(); tapping = false; dragging = false; last = null; },
  };
}

/** Listens to an element's pointers, mouse and wheel included. Returns how to stop. */
export function listen(el: HTMLElement, cb: GestureHandlers): () => void {
  const g = createGestures(cb), off = new AbortController(), o = { signal: off.signal };
  const at = (e: PointerEvent): [number, number, number, number] => { const r = el.getBoundingClientRect(); return [e.pointerId, e.clientX - r.left, e.clientY - r.top, e.timeStamp / 1000]; };
  el.addEventListener('pointerdown', e => { if (e.button) return; try { el.setPointerCapture(e.pointerId); } catch { /* a check's pointer is not a real one */ } g.down(...at(e), e.isPrimary); }, o);
  el.addEventListener('pointermove', e => g.move(...at(e)), o);
  el.addEventListener('pointerup', e => g.up(...at(e)), o);
  el.addEventListener('pointercancel', e => g.cancel(e.pointerId), o);
  // A phone that goes to a call or to another app may never say that the fingers left.
  el.addEventListener('lostpointercapture', e => g.cancel(e.pointerId), o);
  addEventListener('blur', () => g.reset(), o); document.addEventListener('visibilitychange', () => { if (document.hidden) g.reset(); }, o);
  el.addEventListener('contextmenu', e => e.preventDefault(), o);
  el.addEventListener('wheel', e => { e.preventDefault(); const r = el.getBoundingClientRect(); cb.pinch(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); }, { ...o, passive: false });
  return () => off.abort();
}
