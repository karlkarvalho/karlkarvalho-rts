import { afterEach, expect, test, vi } from 'vitest';
import { createBuzz } from '../../../src/client/buzz';

const memory = (): Pick<Storage, 'getItem' | 'setItem'> => { const m = new Map<string, string>(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } }; };
const phone = () => ({ vibrate: vi.fn<(p: number[]) => boolean>(() => true) });
afterEach(() => { vi.unstubAllGlobals(); });

test('a phone that cannot vibrate has nothing to turn on, and nothing breaks', () => {
  const b = createBuzz({}, memory());
  expect(b.able).toBe(false);
  expect(() => b.pulse('alarm')).not.toThrow();
});

test('a phone that refuses to vibrate does not break the match', () => {
  const vibrate = vi.fn((): boolean => { throw new Error('no'); });
  const b = createBuzz({ vibrate }, memory());
  expect(() => b.pulse('end')).not.toThrow();
  expect(vibrate).toHaveBeenCalled();
});

test('each moment has its own pattern', () => {
  const nav = phone(), b = createBuzz(nav, memory());
  expect(b.able).toBe(true); expect(b.on).toBe(true);
  b.pulse('alarm'); b.pulse('collapse'); b.pulse('end');
  expect(nav.vibrate.mock.calls).toEqual([[[60]], [[40, 60, 40]], [[120]]]);
});

test('the navigator is the one asked, as browsers insist', () => {
  const nav = { asked: null as unknown, vibrate(): boolean { this.asked = this; return true; } };
  createBuzz(nav, memory()).pulse('end');
  expect(nav.asked).toBe(nav);
});

test('turned off it stays still, and is remembered', () => {
  const nav = phone(), store = memory(), b = createBuzz(nav, store);
  b.turn(false); b.pulse('collapse');
  expect(b.on).toBe(false); expect(nav.vibrate).not.toHaveBeenCalled();
  expect(store.getItem('tres-eras.vibra')).toBe('nao');
  expect(createBuzz(nav, store).on).toBe(false);
  b.turn(true); b.pulse('collapse');
  expect(store.getItem('tres-eras.vibra')).toBe('sim');
  expect(nav.vibrate).toHaveBeenCalledWith([40, 60, 40]);
});

test('a hidden page leaves the phone alone', () => {
  const nav = phone(), b = createBuzz(nav, memory());
  vi.stubGlobal('document', { hidden: true }); b.pulse('alarm');
  expect(nav.vibrate).not.toHaveBeenCalled();
  vi.stubGlobal('document', { hidden: false }); b.pulse('alarm');
  expect(nav.vibrate).toHaveBeenCalledTimes(1);
});

test('private browsing, where nothing is remembered, stops nothing', () => {
  const nav = phone(), locked = (): never => { throw new Error('locked'); };
  const b = createBuzz(nav, { getItem: locked, setItem: locked });
  expect(b.on).toBe(true);
  expect(() => b.turn(false)).not.toThrow();
  expect(b.on).toBe(false);
  // Some browsers throw at the mere mention of the store.
  vi.stubGlobal('localStorage', undefined);
  expect(createBuzz(nav).on).toBe(true);
});
