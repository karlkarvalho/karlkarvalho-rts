import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDaily } from '../../../src/client/daily';
import { createKeeping } from '../../../src/client/keeping';
import { createMembership } from '../../../src/client/membership';
import { createProfile } from '../../../src/client/profile';
import { createSelf } from '../../../src/client/self';
import type { Accounts } from '../../../src/client/signing';
import { createSkill } from '../../../src/client/skill';
import { cleanProgress, mergeProgress, type Progress } from '../../../src/net/progress';
import type { ToServer } from '../../../src/net/protocol';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const settle = (): Promise<unknown> => vi.advanceTimersByTimeAsync(0);
const win = { won: true, resigned: false, points: 900, seconds: 700, challenges: 0 };
const kept = (o: Partial<Progress> = {}): Progress => ({ ...cleanProgress({ xp: 5000, name: 'Rui' })!, ...o });

/** A phone, a server that keeps what it is given, and whoever signs in as `next`. */
function setup(o: { owner?: string; session?: string; on?: boolean } = {}) {
  const m = new Map<string, string>(), store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
  if (o.owner) m.set('tres-eras.conta', JSON.stringify({ owner: o.owner, last: null }));
  const self = createSelf(store), profile = createProfile(store), daily = createDaily(store), skill = createSkill(store), keeping = createKeeping(store, { self, profile, daily, skill });
  const s = { session: o.session ?? '', next: 'u1', broken: false, up: false, deaf: false, home: true, answer: 'only' as 'only' | 'both' | '', sure: true, said: [] as ToServer[], did: [] as string[], kept: new Map<string, Progress>() };
  const accounts: Accounts = {
    get now() { return s.session ? { uid: s.session, email: `${s.session}@x.pt`, google: false } : null; },
    google: async () => { s.session = s.next; }, enter: async () => { if (s.broken) throw { code: 'auth/invalid-credential' }; s.session = s.next; }, create: async () => { s.session = s.next; }, reset: async () => {},
    pass: async () => s.broken ? '' : `pass-${s.session}`, again: async p => { if (p === 'bad') throw { code: 'auth/invalid-credential' }; }, leave: async () => { s.did.push('leave'); s.session = ''; }, erase: async () => { s.did.push('erase'); s.session = ''; },
  };
  const hear = (x: ToServer): void => { s.said.push(x); if (s.deaf) return; queueMicrotask(() => {
    if (x.t === 'erase') { s.kept.delete(s.session); member.erased(); }
    if (x.t === 'keep') { const now = x.progress ? mergeProgress(s.kept.get(s.session) ?? null, x.progress, x.mine) : s.kept.get(s.session) ?? null; if (now) s.kept.set(s.session, now); member.kept(now); }
  }); };
  const member = createMembership({
    on: o.on ?? true, keeping, open: async () => { if (s.broken) throw new Error('no line'); return accounts; }, home: () => s.home,
    reach: x => { if (s.up) { hear(x); return true; } queueMicrotask(() => { if (!s.broken) { s.up = true; member.hello(true); } }); return false; },
    send: x => { if (s.up) hear(x); return s.up; }, spare: () => { s.did.push('spare'); }, whose: async () => { s.did.push('whose'); return s.answer; }, unsent: async () => { s.did.push('unsent'); return s.sure; },
    entered: () => { s.did.push('entered'); s.up = false; }, changed: () => {}, left: () => { s.did.push('left'); },
  });
  return { s, self, profile, keeping, member };
}
const enter = (x: ReturnType<typeof setup>) => x.member.enter(a => a.enter('a@x.pt', 'secret'));

describe('signing in', () => {
  it('sends all the phone has, and takes what comes back', async () => {
    const x = setup(); x.profile.add(win); const { xp } = x.profile.now; x.s.kept.set('u1', kept({ won: 7, xp: 1 })); await enter(x); await settle();
    expect(x.member.signed).toBe(true); expect(x.member.account).toMatchObject({ uid: 'u1', email: 'u1@x.pt' }); expect(x.s.did).toEqual(['entered', 'spare']); expect(x.profile.now).toMatchObject({ xp, won: 7 }); expect(x.self.name).toBe('Rui'); expect(x.member.asking).toBe(false);
  });
  it('that fails changes nothing, and can be tried again', async () => {
    const x = setup(); await x.member.load(); x.s.broken = true; await expect(enter(x)).rejects.toMatchObject({ code: 'auth/invalid-credential' }); expect(x.member.signed).toBe(false); x.s.broken = false; await enter(x); expect(x.member.signed).toBe(true);
  });
  it('asks first when the progress here is another\'s', async () => {
    const x = setup({ owner: 'u9' }); x.profile.add(win); x.member.begin(); await settle(); expect(x.member.signed).toBe(false); await enter(x); await settle();
    expect(x.s.did.filter(d => d !== 'spare')).toEqual(['whose', 'entered']); expect(x.profile.now.xp).toBe(0); expect(x.s.said).toEqual([{ t: 'keep', mine: false }]);
  });
  it('is undone when that question is not answered, with nothing lost', async () => {
    const x = setup({ owner: 'u9' }); x.profile.add(win); const { xp } = x.profile.now; x.s.answer = ''; x.member.begin(); await settle(); await enter(x); await settle(); expect(x.member.signed).toBe(false); expect(x.s.session).toBe(''); expect(x.keeping.owner).toBe('u9'); expect(x.profile.now.xp).toBe(xp); expect(x.s.said).toEqual([]);
  });
  it('waits for the first screen when they have gone to play meanwhile', async () => {
    const x = setup(); x.s.home = false; await enter(x); await settle(); expect(x.member.signed).toBe(false); expect(x.s.did).toEqual([]); x.s.home = true; x.member.welcome(); x.member.welcome(); await settle(); expect(x.member.signed).toBe(true); expect(x.s.did.filter(d => d === 'entered')).toHaveLength(1);
  });
});

describe('a page opened anew', () => {
  it('goes on with the account it had, and hears of it', async () => {
    const x = setup({ owner: 'u1', session: 'u1' }); x.s.kept.set('u1', kept()); expect(x.member.signed).toBe(true); x.member.begin(); await settle(); expect(await x.member.pass()).toBe('pass-u1'); expect(x.profile.now.xp).toBe(5000);
  });
  it('has none once the session is gone, but keeps the progress for when they return', async () => {
    const x = setup({ owner: 'u1' }); x.profile.add(win); x.member.begin(); await settle(); expect(x.member.signed).toBe(false); expect(x.s.said).toEqual([]); expect(x.keeping.owner).toBe('u1'); await enter(x); await settle(); expect(x.s.did).not.toContain('whose'); expect(x.keeping.unsent).toBe(false);
  });
  it('is still theirs with Firebase out of reach, with no pass', async () => {
    const x = setup({ owner: 'u1', session: 'u1' }); x.s.broken = true; x.member.begin(); await settle(); expect(x.member.signed).toBe(true); expect(await x.member.pass()).toBe(''); x.s.broken = false; expect(await x.member.pass()).toBe('pass-u1');
  });
  it('sends nothing as another who signed in on another page meanwhile, and asks', async () => {
    const x = setup({ owner: 'u1', session: 'u1' }); x.profile.add(win); x.member.begin(); await settle(); x.s.said.length = 0; x.s.did.length = 0; x.s.home = false; x.s.session = 'u2'; x.s.up = false;
    expect(await x.member.pass()).toBe(''); expect(x.member.signed).toBe(false); x.profile.add(win); x.member.owe(); x.member.hello(true); await settle(); expect(x.s.said).toEqual([]); expect(x.s.kept.has('u2')).toBe(false);
    x.s.home = true; x.s.answer = 'only'; x.member.welcome(); await settle(); expect(x.s.did.filter(d => d === 'whose')).toHaveLength(1); expect(x.keeping.owner).toBe('u2'); expect(x.s.kept.get('u2')?.xp ?? 0).toBe(0);
  });
  it('sends nothing over a line already open either, once another has signed in', async () => {
    const x = setup({ owner: 'u1', session: 'u1' }); x.member.begin(); await settle(); x.s.said.length = 0; x.s.session = 'u2'; x.s.home = false; x.profile.add(win); x.member.owe(); await settle(); expect(x.s.said).toEqual([]); expect(x.member.signed).toBe(false); expect(x.member.asking).toBe(false); expect(x.keeping.owner).toBe('u1');
  });
  it('neither signs out nor erases another who signed in on another page', async () => {
    for (const go of [(x: ReturnType<typeof setup>) => x.member.erase('secret').catch(() => {}), (x: ReturnType<typeof setup>) => x.member.leave()]) {
      const x = setup({ owner: 'u1', session: 'u1' }); x.member.begin(); await settle(); x.s.home = false; x.s.said.length = x.s.did.length = 0; x.s.session = 'u2'; await go(x); await settle();
      expect(x.s.said).toEqual([]); expect(x.s.did.filter(d => d !== 'spare')).toEqual([]); expect(x.s.session).toBe('u2'); expect(x.member.signed).toBe(false);
    }
  });
  it('asks only once when both the page and the line find it out', async () => {
    const x = setup({ owner: 'u1', session: 'u2' }); x.member.begin(); await x.member.pass(); await settle(); await settle(); expect(x.s.did.filter(d => d === 'whose')).toHaveLength(1);
  });
  it('fetches what the account has on the next line, when the first did not answer', async () => {
    const x = setup(); x.s.kept.set('u1', kept()); x.s.deaf = true; await enter(x); await vi.advanceTimersByTimeAsync(5000); expect(x.profile.now.xp).toBe(0); expect(x.member.asking).toBe(false);
    x.s.deaf = false; x.member.cut(); x.member.hello(true); await settle(); expect(x.profile.now.xp).toBe(5000);
  });
  it('has no account at all where there are none', async () => { const x = setup({ owner: 'u1', session: 'u1', on: false }); x.member.begin(); x.member.owe(); await settle(); expect(x.member.signed).toBe(false); expect(x.s.said).toEqual([]); });
});

describe('what a match changed', () => {
  it('is sent, and nothing is for whoever has no account', async () => {
    const g = setup(); g.profile.add(win); g.member.owe(); await settle(); expect(g.s.said).toEqual([]); expect(g.member.asking).toBe(false);
    const x = setup(); await enter(x); await settle(); x.profile.add(win); x.member.owe(); expect(x.member.asking).toBe(true); await settle(); expect(x.s.kept.get('u1')!.xp).toBe(x.profile.now.xp); expect(x.keeping.unsent).toBe(false);
  });
  it('is tried for five seconds, then let be until the next line', async () => {
    const x = setup(); await enter(x); await settle(); x.s.deaf = true; x.profile.add(win); x.member.owe(); await vi.advanceTimersByTimeAsync(4999); expect(x.member.asking).toBe(true); await vi.advanceTimersByTimeAsync(1); expect(x.member.asking).toBe(false); expect(x.keeping.unsent).toBe(true);
    x.s.deaf = false; x.member.cut(); x.member.hello(true); await settle(); expect(x.keeping.unsent).toBe(false);
  });
  it('and changes again while on its way is sent again, one at a time', async () => {
    const x = setup(); await enter(x); await settle(); x.s.said.length = 0; x.profile.add(win); x.member.owe(); x.profile.add(win); x.member.owe(); expect(x.s.said).toHaveLength(1); await settle(); expect(x.s.said).toHaveLength(2); expect(x.s.kept.get('u1')!.xp).toBe(x.profile.now.xp); expect(x.keeping.unsent).toBe(false);
  });
  it('goes again on a new line, when the one it went by broke', async () => {
    const x = setup(); await enter(x); await settle(); x.s.deaf = true; x.profile.add(win); x.member.owe(); x.member.cut(); x.s.deaf = false; x.member.hello(true); await settle(); expect(x.keeping.unsent).toBe(false);
  });
});

describe('signing out', () => {
  it('sends what is left and leaves the phone as new', async () => {
    const x = setup(); await enter(x); await settle(); x.profile.add(win); const { xp } = x.profile.now, { token } = x.self; await x.member.leave();
    expect(x.s.kept.get('u1')!.xp).toBe(xp); expect(x.s.did.filter(d => d !== 'spare').slice(-2)).toEqual(['leave', 'left']); expect(x.s.did).not.toContain('unsent'); expect(x.member.signed).toBe(false); expect(x.profile.now.xp).toBe(0); expect(x.self.token).not.toBe(token); expect(x.keeping.owner).toBe('');
  });
  it('warns when it could not be sent, and stays if they would rather', async () => {
    const x = setup(); await enter(x); await settle(); x.s.deaf = true; x.profile.add(win); x.s.sure = false; const go = x.member.leave(); await vi.advanceTimersByTimeAsync(5000); await go; expect(x.s.did.at(-1)).toBe('unsent'); expect(x.member.signed).toBe(true); expect(x.profile.now.xp).toBeGreaterThan(0);
    x.s.sure = true; const again = x.member.leave(); await vi.advanceTimersByTimeAsync(5000); await again; expect(x.member.signed).toBe(false); expect(x.profile.now.xp).toBe(0);
  });
});

describe('erasing the account', () => {
  it('goes from the server first, then from Firebase, then from the phone', async () => {
    const x = setup(); await enter(x); await settle(); x.profile.add(win); await x.member.erase('secret'); expect(x.s.kept.size).toBe(0); expect(x.s.did.filter(d => d !== 'spare').slice(-2)).toEqual(['erase', 'left']); expect(x.member.signed).toBe(false); expect(x.profile.now.xp).toBe(0);
  });
  it('goes nowhere with the wrong password', async () => { const x = setup(); await enter(x); await settle(); await expect(x.member.erase('bad')).rejects.toMatchObject({ code: 'auth/invalid-credential' }); expect(x.s.said.some(m => m.t === 'erase')).toBe(false); expect(x.member.signed).toBe(true); });
  it('fails after five seconds without an answer, with all still there', async () => {
    const x = setup(); await enter(x); await settle(); x.profile.add(win); x.s.deaf = true; const go = expect(x.member.erase('secret')).rejects.toThrow(); await vi.advanceTimersByTimeAsync(5000); await go; expect(x.s.did).not.toContain('erase'); expect(x.member.signed).toBe(true); expect(x.profile.now.xp).toBeGreaterThan(0); expect(x.member.asking).toBe(false);
  });
});
