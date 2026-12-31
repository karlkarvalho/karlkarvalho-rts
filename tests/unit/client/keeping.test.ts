import { describe, expect, it } from 'vitest';
import { createDaily } from '../../../src/client/daily';
import { createKeeping } from '../../../src/client/keeping';
import { createProfile } from '../../../src/client/profile';
import { createSelf } from '../../../src/client/self';
import { createSkill } from '../../../src/client/skill';
import { PLAIN } from '../../../src/net/look';
import { cleanProgress, type Progress } from '../../../src/net/progress';

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const memory = (): Store => { const m = new Map<string, string>(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } }; };
/** A phone; opened again when given what another kept. */
function phone(store: Store = memory()) {
  const self = createSelf(store), profile = createProfile(store), daily = createDaily(store), skill = createSkill(store, profile.now.played);
  return { store, self, profile, daily, skill, keeping: createKeeping(store, { self, profile, daily, skill }) };
}
const win = { won: true, resigned: false, points: 900, seconds: 700, challenges: 2 };
/** A phone somebody has played on, with no account. */
function played(name = 'Ana') { const p = phone(); p.self.rename(name); p.profile.add(win); p.profile.side('moors'); p.skill.add({ won: true, seconds: 700 }); p.daily.add(20000, { met: true, points: 300 }); return p; }
const account = (o: Partial<Progress> = {}): Progress => ({ ...cleanProgress({ xp: 5000, played: 40, won: 20, challenges: 30, best: 4000, fastest: 650, run: 3, longestRun: 6, civ: 'norse', name: 'Rui', skill: 2.5, daily: { last: 19000, run: 4, day: 19000, best: 800 } })!, ...o });
/** A phone whose progress is that of the account `u1`. */
function settled() { const p = played(); p.keeping.bring('u1'); p.keeping.take('u1', account()); return p; }

describe('whose the progress on this phone is', () => {
  it('is nobody\'s at first, and all of it goes to a first account', () => {
    const p = played(); expect(p.keeping.owner).toBe('');
    const k = p.keeping.bring('u1'); expect(k).toMatchObject({ t: 'keep', mine: false, progress: { xp: p.profile.now.xp, name: 'Ana', civ: 'moors', skill: p.skill.exact, daily: p.daily.now() } }); expect(p.keeping.owner).toBe('u1'); expect(p.keeping.unsent).toBe(true);
  });
  it('gives way to the account\'s choices until the account has answered once', () => {
    const p = played(); p.keeping.bring('u1'); p.profile.side('norse'); expect(phone(p.store).keeping.bring('u1')).toMatchObject({ mine: false });
  });
  it('has news only after something changed', () => {
    const p = settled(); expect(p.keeping.unsent).toBe(false); expect(p.keeping.bring('u1')).toEqual({ t: 'keep', mine: true });
    for (const change of [() => p.profile.wear('flag', PLAIN.flag), () => p.skill.set(p.skill.exact)]) { change(); expect(p.keeping.unsent).toBe(false); }
    p.skill.add({ won: false, seconds: 700 }); expect(p.keeping.unsent).toBe(true); expect(p.keeping.bring('u1')).toMatchObject({ mine: true, progress: { skill: p.skill.exact } });
  });
  it('asks when it is somebody else\'s, and touches nothing meanwhile', () => {
    const p = settled(), { xp } = p.profile.now; expect(p.keeping.bring('u2')).toBe('ask'); expect(p.keeping.owner).toBe('u1'); expect(p.profile.now.xp).toBe(xp); expect(p.self.name).toBe('Rui');
  });
  it('starts from nothing when only the account counts', () => {
    const p = settled(), { token } = p.self; expect(p.keeping.settle('u2', false)).toEqual({ t: 'keep', mine: false }); expect(p.keeping.owner).toBe('u2');
    expect(p.profile.now.xp).toBe(0); expect(p.self.name).toBe(''); expect(p.self.token).not.toBe(token); p.keeping.take('u2', null); expect(p.keeping.unsent).toBe(false);
  });
  it('joins the two when told to', () => { const p = settled(); expect(p.keeping.settle('u2', true)).toMatchObject({ mine: false, progress: { xp: 5000, name: 'Rui' } }); expect(p.keeping.owner).toBe('u2'); });
  it('becomes what comes back, and is still so when opened again', () => {
    const first = settled(); for (const p of [first, phone(first.store)]) {
      expect(p.profile.now).toMatchObject({ xp: 5000, civ: 'norse', run: 3 }); expect(p.daily.now()).toMatchObject({ last: 20000, run: 1 }); expect(p.skill.exact).toBe(2.5); expect(p.self.name).toBe('Rui'); expect(p.self.named).toBe(true);
      expect(p.keeping.owner).toBe('u1'); expect(p.keeping.unsent).toBe(false);
    }
  });
  it('does not lose what happened while the answer was on its way', () => {
    const p = settled(); p.skill.add({ won: true, seconds: 700 }); p.keeping.bring('u1'); p.profile.add(win); p.profile.side('moors'); const { xp } = p.profile.now;
    p.keeping.take('u1', account()); expect(p.profile.now).toMatchObject({ xp, civ: 'moors' }); expect(p.keeping.unsent).toBe(true);
    p.keeping.bring('u1'); p.keeping.take('u1', account({ xp, civ: 'moors' })); expect(p.keeping.unsent).toBe(false);
  });
  it('takes nothing meant for another account', () => { const p = settled(); p.keeping.take('u2', account({ xp: 9000 })); expect(p.profile.now.xp).toBe(5000); });
  it('wears no look that its level does not open', () => { const p = settled(); p.profile.set({ ...p.profile.now, xp: 0, look: { ...PLAIN, town: 'nonsense' } }); expect(p.profile.now.look).toEqual(PLAIN); });
  it('is as new once cleared, also when opened again', () => {
    const first = settled(), { token } = first.self; first.keeping.clear(); for (const p of [first, phone(first.store)]) {
      expect(p.keeping.owner).toBe(''); expect(p.keeping.unsent).toBe(false); expect(p.profile.now).toMatchObject({ xp: 0, played: 0 }); expect(p.skill.exact).toBe(0); expect(p.daily.now()).toEqual({ last: 0, run: 0, day: 0, best: 0 }); expect(p.self.name).toBe(''); expect(p.self.token).not.toBe(token);
    }
    expect(phone(first.store).self.token).toBe(first.self.token);
  });
  it('works where nothing can be stored, and with nonsense in store', () => {
    const none = phone({ getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } }); none.keeping.bring('u1'); none.keeping.take('u1', account()); expect(none.keeping.owner).toBe('u1'); expect(none.keeping.unsent).toBe(false);
    for (const raw of ['{', '7', '{"owner":7}', 'null']) { const store = memory(); store.setItem('tres-eras.conta', raw); expect(phone(store).keeping.owner).toBe(''); }
  });
});
