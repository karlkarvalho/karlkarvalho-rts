import { describe, expect, it } from 'vitest';
import { createSkill } from '../../../src/client/skill';
import { balance } from '../../../src/sim/balance';

const store = (first?: string) => { let kept = first ?? null; return { getItem: () => kept, setItem: (_: string, v: string) => { kept = v; } }; };
const top = balance.bot.levels.length - 1, won = { won: true, seconds: 600 }, lost = { won: false, seconds: 600 };

describe('how good the next opponent is', () => {
  it('is the gentlest for whoever has never played', () => expect(createSkill(store()).level).toBe(0));
  it('starts where they left off for whoever already played before there were levels', () => expect(createSkill(store(), 5).level).toBe(balance.bot.usual - 1));
  it('goes up with wins, a step at a time, and down with defeats', () => {
    const s = createSkill(store()); let last = 0;
    for (let i = 0; i < 20; i++) { s.add(won); expect(s.level - last).toBeLessThanOrEqual(1); expect(s.level).toBeGreaterThanOrEqual(last); last = s.level; }
    expect(last).toBe(top); s.add(lost); s.add(lost); expect(s.level).toBeLessThan(top); for (let i = 0; i < 20; i++) s.add(lost); expect(s.level).toBe(0);
  });
  it('goes up sooner after an easy win than after a close one', () => {
    const easy = createSkill(store()), close = createSkill(store());
    for (let i = 0; i < 3; i++) { easy.add({ won: true, seconds: 300 }); close.add({ won: true, seconds: 720 }); }
    expect(easy.level).toBeGreaterThan(close.level);
  });
  it('settles where the player wins about half', () => {
    const s = createSkill(store()); let wins = 0;
    for (let i = 0; i < 400; i++) { const w = (i * 0.618) % 1 < 1 / (1 + Math.exp((s.level - 2.5) * 1.5)); s.add(w ? won : lost); if (i >= 40 && w) wins++; }
    expect(wins / 360).toBeGreaterThan(0.42); expect(wins / 360).toBeLessThan(0.6);
  });
  it('is remembered, and survives nonsense', () => {
    const k = store(), s = createSkill(k); for (let i = 0; i < 6; i++) s.add(won); expect(createSkill(k).level).toBe(s.level);
    for (const x of ['', 'x', '-4', '99', 'null']) { const l = createSkill(store(x)).level; expect(l).toBeGreaterThanOrEqual(0); expect(l).toBeLessThanOrEqual(top); }
  });
});
