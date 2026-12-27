import { describe, expect, it } from 'vitest';
import { createSelf } from '../../../src/client/self';

const phone = (kept: Record<string, string> = {}) => { const m = new Map(Object.entries(kept)); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe('who this phone is', () => {
  it('makes up no name', () => { const s = createSelf(phone()); expect(s.name).toBe(''); expect(s.named).toBe(false); });
  it('keeps a name from before, but still asks for one', () => { const s = createSelf(phone({ 'tres-eras.alcunha': 'Lobo_Rita' })); expect(s.name).toBe('Lobo_Rita'); expect(s.named).toBe(false); });
  it('remembers that a name was chosen', () => {
    const p = phone(), s = createSelf(p); expect(s.rename('  ')).toBe(false); expect(s.named).toBe(false);
    expect(s.rename('Rita')).toBe(true); expect(s.named).toBe(true); expect(createSelf(p)).toMatchObject({ name: 'Rita', named: true });
  });
  it('takes no insult kept from before for a name', () => { expect(createSelf(phone({ 'tres-eras.alcunha': 'merda', 'tres-eras.alcunha-escolhida': '1' })).named).toBe(false); });
});
