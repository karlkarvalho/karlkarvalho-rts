import { describe, expect, it } from 'vitest';
import { createGestures } from '../../../src/client/input';

function record() {
  const log: string[] = [], pans: number[][] = [], pinches: number[] = [];
  const g = createGestures({
    tap: (x, y) => log.push(`tap ${x},${y}`), doubleTap: (x, y) => log.push(`double ${x},${y}`),
    pan: (dx, dy) => { log.push('pan'); pans.push([dx, dy]); }, pinch: f => { log.push('pinch'); pinches.push(f); },
  });
  return { g, log, pans, pinches };
}

describe('fingers on the map', () => {
  it('a short touch that hardly moves is a tap', () => {
    const { g, log } = record();
    g.down(1, 100, 100, 0); g.move(1, 106, 104, 0.1); g.up(1, 106, 104, 0.2);
    expect(log).toEqual(['tap 100,100']);
  });
  it('a touch that travels is a drag and never a tap, and loses none of the way', () => {
    const { g, log, pans } = record();
    g.down(1, 100, 100, 0); g.move(1, 105, 100, 0.05); g.move(1, 130, 110, 0.1); g.up(1, 130, 110, 0.15);
    expect(log).not.toContain('tap 100,100');
    expect(pans.reduce((n, p) => n + p[0], 0)).toBe(30); expect(pans.reduce((n, p) => n + p[1], 0)).toBe(10);
  });
  it('a finger the phone never said had left is forgotten when a first finger lands', () => {
    const { g, log, pans, pinches } = record();
    g.down(1, 300, 300, 0); // its end never comes: a call, another app, a system swipe
    g.down(2, 100, 100, 5, true); g.move(2, 140, 100, 5.1); g.move(2, 180, 120, 5.2); g.up(2, 180, 120, 5.3);
    expect(pinches).toEqual([]); expect(log).not.toContain('tap 100,100');
    expect(pans.reduce((n, p) => n + p[0], 0)).toBe(80); expect(pans.reduce((n, p) => n + p[1], 0)).toBe(20);
    g.down(3, 50, 50, 9, true); g.up(3, 50, 50, 9.1);
    expect(log.at(-1)).toBe('tap 50,50');
  });
  it('a second finger beside a real first one still zooms', () => {
    const { g, pinches } = record();
    g.down(1, 100, 100, 0, true); g.down(2, 200, 100, 0.1); g.move(2, 300, 100, 0.2);
    expect(pinches).toEqual([2]);
  });
  it('forgets every finger when told the page was left', () => {
    const { g, log, pinches } = record();
    g.down(1, 300, 300, 0); g.reset();
    g.down(2, 100, 100, 5); g.move(2, 160, 100, 5.1); g.up(2, 160, 100, 5.2);
    expect(pinches).toEqual([]); expect(log).toContain('pan');
  });
  it('a finger left resting on the glass does nothing', () => {
    const { g, log } = record();
    g.down(1, 100, 100, 0); g.up(1, 100, 100, 0.8);
    expect(log).toEqual([]);
  });
  it('a second tap close by and soon after makes a double tap, without holding back the first', () => {
    const { g, log } = record();
    g.down(1, 100, 100, 0); g.up(1, 100, 100, 0.1);
    expect(log).toEqual(['tap 100,100']);
    g.down(2, 112, 108, 0.25); g.up(2, 112, 108, 0.35);
    expect(log).toEqual(['tap 100,100', 'double 112,108']);
  });
  it.each([['late', 100, 0.6], ['far', 160, 0.25]])('a second tap too %s is another tap', (_, x, t) => {
    const { g, log } = record();
    g.down(1, 100, 100, 0); g.up(1, 100, 100, 0.1); g.down(1, x, 100, t); g.up(1, x, 100, t + 0.05);
    expect(log).toEqual(['tap 100,100', `tap ${x},100`]);
  });
  it('two fingers zoom by how far apart they move, and lifting them one by one taps nothing', () => {
    const { g, log, pinches } = record();
    g.down(1, 100, 100, 0); g.down(2, 200, 100, 0.02); g.move(2, 300, 100, 0.06); g.up(1, 100, 100, 0.1); g.up(2, 300, 100, 0.12);
    expect(pinches.reduce((a, b) => a * b, 1)).toBeCloseTo(2);
    expect(log.some(l => l.startsWith('tap') || l.startsWith('double'))).toBe(false);
  });
  it('the finger left after a zoom goes on dragging without a jump', () => {
    const { g, pans } = record();
    g.down(1, 100, 100, 0); g.down(2, 200, 100, 0.02); g.up(1, 100, 100, 0.1); pans.length = 0;
    g.move(2, 205, 100, 0.12);
    expect(pans).toEqual([[5, 0]]);
  });
  it('word of a finger that is no longer there does not spoil a double tap', () => {
    const { g, log } = record();
    g.down(1, 100, 100, 0); g.up(1, 100, 100, 0.1); g.cancel(1); g.down(2, 102, 100, 0.2); g.up(2, 102, 100, 0.25);
    expect(log).toEqual(['tap 100,100', 'double 102,100']);
  });
  it('a touch the phone interrupts does nothing', () => {
    const { g, log } = record();
    g.down(1, 100, 100, 0); g.cancel(1); g.up(1, 100, 100, 0.1);
    expect(log).toEqual([]);
  });
});
