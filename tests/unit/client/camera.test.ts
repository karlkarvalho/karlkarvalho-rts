import { describe, expect, it } from 'vitest';
import { createCamera } from '../../../src/client/scene/camera';

const rig = (base = { x: 13, y: 13 }) => createCamera({ size: 64, base, width: 844, height: 390 });
const POINTS = [{ x: 13, y: 13 }, { x: 20, y: 9 }, { x: 32, y: 32 }, { x: 5, y: 50 }, { x: 60, y: 61 }];

describe('the camera', () => {
  it.each([0.6, 1, 1.8])('turns a screen point back into the ground point it came from, at zoom %d', z => {
    const c = rig();
    c.zoom(z, { x: 422, y: 195 });
    for (const p of POINTS) {
      const s = c.toScreen(p), g = c.toGround(s.x, s.y);
      expect(Math.abs(g.x - p.x)).toBeLessThan(0.01);
      expect(Math.abs(g.y - p.y)).toBeLessThan(0.01);
    }
  });

  it('never looks at a point off the map', () => {
    const c = rig();
    for (const [dx, dy] of [[9999, 0], [-9999, 0], [0, 9999], [0, -9999]]) {
      c.pan(dx, dy);
      const g = c.toGround(422, 195);
      for (const v of [g.x, g.y]) { expect(v).toBeGreaterThanOrEqual(-0.01); expect(v).toBeLessThanOrEqual(64.01); }
    }
  });

  it('keeps the ground under the fingers while zooming', () => {
    const c = rig({ x: 32, y: 32 }), finger = { x: 600, y: 120 }, before = c.toGround(finger.x, finger.y);
    c.zoom(1.3, finger);
    const after = c.toGround(finger.x, finger.y);
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(0.02);
  });

  it('follows a dragging finger', () => {
    const c = rig({ x: 32, y: 32 }), g = c.toGround(400, 200);
    c.pan(50, 30);
    const s = c.toScreen(g);
    expect(s.x).toBeCloseTo(450, 1); expect(s.y).toBeCloseTo(230, 1);
  });

  it('puts every player\'s own base below the middle of the map', () => {
    for (const base of [{ x: 13, y: 13 }, { x: 51, y: 51 }, { x: 13, y: 51 }, { x: 51, y: 13 }]) {
      const c = rig(base);
      expect(c.toScreen(base).y).toBeGreaterThan(c.toScreen({ x: 32, y: 32 }).y);
    }
  });
});
