import { describe, expect, it } from 'vitest';
import { createCamera } from '../../../src/client/scene/camera';
import { wander } from '../../../src/client/scene/living';

describe('the small life of the map', () => {
  it('moves each animal without jumps and never far from its home', () => {
    for (let id = 0; id < 20; id++) {
      let was = wander(id, 0, 1).at;
      for (let t = 0.05; t < 40; t += 0.05) {
        const { at } = wander(id, t, 1);
        expect(Math.hypot(at.x - was.x, at.y - was.y)).toBeLessThan(0.15);
        expect(Math.max(Math.abs(at.x), Math.abs(at.y))).toBeLessThanOrEqual(1);
        was = at;
      }
    }
  });
});

describe('a jolt of the picture', () => {
  const rig = () => createCamera({ size: 64, base: { x: 20, y: 20 }, width: 844, height: 390 });
  it('dies away within a second and leaves the camera where it was', () => {
    const c = rig(), still = c.camera.position.clone(); c.tremble(10); c.shake(0.2);
    let most = 0; for (let t = 10; t < 10.5; t += 0.016) { c.tremble(t); most = Math.max(most, c.camera.position.distanceTo(still)); }
    expect(most).toBeGreaterThan(0.05); expect(most).toBeLessThan(0.45);
    c.tremble(11.5); expect(c.camera.position.distanceTo(still)).toBeLessThan(1e-9);
  });
  it('never moves where a touch lands', () => {
    const c = rig(), before = c.toGround(100, 100); c.tremble(1); c.shake(0.3); c.tremble(1.03);
    expect(c.toGround(100, 100)).toEqual(before);
  });
});
