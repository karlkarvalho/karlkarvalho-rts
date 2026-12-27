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

  it('tells a body that reaches into the screen from one wholly outside it', () => {
    const c = rig({ x: 32, y: 32 }), at = (x: number, y: number) => c.toGround(x, y), tile = c.scale;
    expect(c.sees(at(422, 195), 0.5, 1)).toBe(true);
    // Feet below the bottom edge, head in the picture; the same feet with a low body are out.
    expect(c.sees(at(422, 390 + tile * 2), 0.5, 2.5)).toBe(true);
    expect(c.sees(at(422, 390 + tile * 2), 0.5, 0.5)).toBe(false);
    // Above the top edge nothing but its reach can come down into the picture.
    expect(c.sees(at(422, -tile * 1.5), 0.5, 3)).toBe(false);
    expect(c.sees(at(422, -tile * 1.5), 2.5, 3)).toBe(true);
    for (const x of [-tile * 1.5, 844 + tile * 1.5]) { expect(c.sees(at(x, 195), 0.5, 1)).toBe(false); expect(c.sees(at(x, 195), 1.6, 1)).toBe(true); }
  });

  it('still sees a body that only a jolt brings into the picture', () => {
    const c = rig({ x: 32, y: 32 }), at = c.toGround(-c.scale * 0.6, 195);
    expect(c.sees(at, 0.3, 1)).toBe(true);
  });
});
