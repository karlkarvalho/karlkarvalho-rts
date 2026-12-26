import { describe, expect, it } from 'vitest';
import { CHOICES, cleanLook, colorsOf, PLAIN } from '../../../src/net/look';

const wish = (color: string) => ({ ...PLAIN, color });

describe('a player\'s look', () => {
  it('gives everyone the colour of their place when nobody asks for another', () => {
    expect(colorsOf([PLAIN, PLAIN, PLAIN, PLAIN])).toEqual(['#3d8bff', '#ff4b3e', '#ffc227', '#37c25e']);
  });
  it('gives a wish to whoever comes first, and another colour to the next', () => {
    const c = colorsOf([wish('purple'), wish('purple')]);
    expect(c[0]).toBe('#a45bff'); expect(c[1]).toBe('#ff4b3e');
  });
  it('never gives two players the same colour, whatever they wish', () => {
    const ids = CHOICES.color.map(c => c.id);
    for (const a of ids) for (const b of ids) for (const c of ids) for (const d of ids) expect(new Set(colorsOf([a, b, c, d].map(wish))).size).toBe(4);
  });
  it('does not put colours that look alike in the same match', () => {
    expect(colorsOf([PLAIN, wish('orange')])[1]).toBe('#ff8a1e');
    expect(colorsOf([wish('orange'), PLAIN])[1]).not.toBe('#ff4b3e');
    expect(colorsOf([wish('teal'), PLAIN, PLAIN, PLAIN])).not.toContain('#37c25e');
  });
  it('takes only what exists from outside', () => {
    expect(cleanLook({ color: 'purple', flag: '<b>', town: 7, more: 1 })).toEqual({ ...PLAIN, color: 'purple' });
    for (const x of [null, 3, 'a', []]) expect(cleanLook(x)).toEqual(PLAIN);
  });
});
