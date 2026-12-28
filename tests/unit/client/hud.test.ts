import { describe, expect, it, vi } from 'vitest';
import { armyCall, rallySeen } from '../../../src/client/feel';
import type { Order, Unit, UnitKind, Vec } from '../../../src/sim/types';
import type { PlayerView } from '../../../src/sim/vision';

// The "Atacar" and "Recuar" buttons: there is no DOM here, so what they do is checked without one.
const to = { x: 30, y: 30 };
const unit = (id: number, kind: UnitKind, pos: Vec, order: Order): Unit => ({ id, owner: 0, kind, pos, order }) as unknown as Unit;
const idle = (id: number, x: number): Unit => unit(id, 'spearman', { x, y: 4 }, { t: 'idle' });
const busy = (id: number): Unit => unit(id, 'spearman', { x: 9, y: 9 }, { t: 'attackMove', to });
const view = (...units: Unit[]): PlayerView => ({ size: 64, units, me: { id: 0, base: { x: 10, y: 10 } } }) as unknown as PlayerView;

describe('the horn of an army order', () => {
  it('is not called when the order is refused, and the refusal comes back', () => {
    const called = vi.fn();
    for (const kind of ['attack', 'retreat'] as const) expect(armyCall(kind, view(idle(1, 4)), () => 'requirement', called)).toBe('requirement');
    expect(called).not.toHaveBeenCalled();
  });
  it('is not called when everyone is already attacking, and the order still goes', () => {
    const called = vi.fn(), send = vi.fn(() => null);
    expect(armyCall('attack', view(busy(1), busy(2)), send, called)).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
    expect(called).not.toHaveBeenCalled();
  });
  it('sounds from the middle of those still free, as they were before the order', () => {
    const called = vi.fn(), v = view(idle(1, 4), idle(2, 8), busy(3));
    armyCall('attack', v, () => { v.units = [busy(1), busy(2), busy(3)]; return null; }, called);
    expect(called.mock.calls).toEqual([['attack', { x: 6, y: 4 }]]);
  });
  it('is called once for five quick taps', () => {
    const called = vi.fn(), v = view(idle(1, 4));
    for (let i = 0; i < 5; i++) armyCall('attack', v, () => { v.units = [busy(1)]; return null; }, called);
    expect(called).toHaveBeenCalledTimes(1);
  });
  it('sounds a retreat from where it gathers', () => {
    const called = vi.fn(), v = view(busy(1));
    armyCall('retreat', v, () => null, called);
    expect(called.mock.calls).toEqual([['retreat', rallySeen(v)]]);
  });
  it('gives the order all the same where nobody listens', () => {
    const send = vi.fn(() => null);
    armyCall('attack', view(idle(1, 4)), send);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
