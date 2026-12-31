import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLink, type LineState } from '../../../src/client/link';
import { createSelf } from '../../../src/client/self';
import type { ToPage, ToServer } from '../../../src/net/protocol';

/** A socket whose other end is the test. */
class Wire {
  static all: Wire[] = []; readyState = 0; sent: string[] = [];
  onopen: (() => void) | null = null; onmessage: ((e: { data: string }) => void) | null = null; onclose: (() => void) | null = null;
  constructor(readonly url: string) { Wire.all.push(this); }
  send(t: string): void { this.sent.push(t); } close(): void { this.readyState = 3; }
  answer(): void { this.readyState = 1; this.onopen!(); this.onmessage!({ data: '{"t":"hi","name":"Ana","back":false}' }); }
  break(): void { this.readyState = 3; this.onclose!(); }
}
function line() { const states: LineState[] = [], heard: ToPage[] = []; Wire.all = []; const link = createLink('ws://x', () => ({ t: 'hi', v: 1, token: 'k', name: 'Ana' }), m => heard.push(m), s => states.push(s), Wire as never); return { link, states, heard }; }
beforeEach(() => { vi.useFakeTimers(); }); afterEach(() => { vi.useRealTimers(); });

describe('the line to the server', () => {
  it('says who it is first, and is open once answered', () => {
    const { link, states } = line(); link.start(); expect(link.send({ t: 'make' })).toBe(false); Wire.all[0].answer();
    expect(JSON.parse(Wire.all[0].sent[0]).t).toBe('hi'); expect(states).toEqual(['opening', 'open']); expect(link.send({ t: 'make' })).toBe(true);
  });
  it('comes back by itself when it breaks, each time a little later', () => {
    const { link } = line(); link.start(); Wire.all[0].answer(); Wire.all[0].break(); expect(link.state).toBe('lost'); vi.advanceTimersByTime(350); expect(Wire.all).toHaveLength(2);
    Wire.all[1].break(); vi.advanceTimersByTime(350); expect(Wire.all).toHaveLength(2); vi.advanceTimersByTime(700); expect(Wire.all).toHaveLength(3); Wire.all[2].answer(); expect(link.state).toBe('open');
  });
  it('gives up on a line gone silent, sooner when the page comes back to sight', () => {
    const { link } = line(); link.start(); Wire.all[0].answer(); vi.advanceTimersByTime(5000); link.wake(); expect(Wire.all).toHaveLength(2); Wire.all[1].answer();
    link.wake(); expect(Wire.all).toHaveLength(2); vi.advanceTimersByTime(13_000); expect(Wire.all.length).toBeGreaterThan(2);
  });
  it('starts over on demand, deaf to the old line', () => { const { link, heard } = line(); link.start(); const old = Wire.all[0]; link.renew(); expect(Wire.all).toHaveLength(2); expect(old.onmessage).toBeNull(); Wire.all[1].answer(); expect(heard).toHaveLength(1); });
  it('waits for its first words, and drops them if the line changed meanwhile', async () => {
    const waits: ((m: ToServer) => void)[] = []; Wire.all = [];
    const link = createLink('ws://x', () => new Promise<ToServer>(ok => { waits.push(ok); }), () => {}, () => {}, Wire as unknown as typeof WebSocket);
    link.start(); Wire.all[0].readyState = 1; Wire.all[0].onopen!(); expect(Wire.all[0].sent).toEqual([]);
    link.renew(); Wire.all[1].readyState = 1; Wire.all[1].onopen!();
    for (const go of waits) go({ t: 'hi', v: 11, token: 'k', name: 'Ana' }); await vi.advanceTimersByTimeAsync(0);
    expect(Wire.all[0].sent).toEqual([]); expect(Wire.all[1].sent).toHaveLength(1); link.stop();
  });
  it('stays closed once stopped', () => { const { link } = line(); link.start(); Wire.all[0].answer(); link.stop(); vi.advanceTimersByTime(60_000); link.wake(); expect(Wire.all).toHaveLength(1); expect(link.state).toBe('off'); });
});

describe('the player on this phone', () => {
  const box = (): Storage => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } } as Storage; };
  it('stays the same between visits', () => { const b = box(), a = createSelf(b); expect(createSelf(b).token).toBe(a.token); expect(createSelf(box()).token).not.toBe(a.token); });
  it('takes a new name, but not an insult', () => { const b = box(), a = createSelf(b); expect(a.rename(' Zé ')).toBe(true); expect(a.rename('merda')).toBe(false); expect(createSelf(b).name).toBe('Zé'); });
  it('remembers for twenty minutes that it was playing', () => { let t = 1e9; const a = createSelf(box(), () => t); expect(a.wasBusy()).toBe(false); a.busy(true); expect(a.wasBusy()).toBe(true); t += 21 * 60_000; expect(a.wasBusy()).toBe(false); });
  it('works where nothing can be stored', () => { const no = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } }; const s = createSelf(no); expect(s.token).toHaveLength(32); expect(s.rename('Rita')).toBe(true); expect(s).toMatchObject({ name: 'Rita', named: true }); });
});
