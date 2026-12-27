// A room's code: found in whatever a person copied.
import { expect, it } from 'vitest';
import { codeFrom, isCode, LETTERS } from '../../../src/net/code';

it.each([
  ['BCDF', 'BCDF'], [' bcdf\n', 'BCDF'], ['https://jogo.pt/?sala=BCDF', 'BCDF'], ['https://jogo.pt/?x=1&sala=bcdf#a', 'BCDF'],
  ['Joga Três Eras comigo! (código BCDF). https://jogo.pt/?sala=BCDF', 'BCDF'], ['Joga comigo (código BCDF).', 'BCDF'],
  ['AEIO', null], ['BCD', null], ['BCDFG', null], ['', null], ['olá, tudo bem?', null], ['https://jogo.pt/?sala=AEIO', null],
])('finds the code in %j', (text, code) => { expect(codeFrom(text)).toBe(code); });
it('believes the link before the words round it, and takes no more than a code', () => {
  expect(codeFrom('código BCDF, https://jogo.pt/?sala=GHJK')).toBe('GHJK'); expect(codeFrom('https://jogo.pt/?sala=BCDFG')).toBeNull(); expect(codeFrom('código BCDFG')).toBeNull(); expect(codeFrom('Código: bcdf')).toBe('BCDF');
});
it('knows a code by its four letters, none of them a vowel', () => {
  expect(LETTERS).toHaveLength(20); expect(isCode('BCDF')).toBe(true); for (const s of ['bcdf', 'BCD', 'BCDFG', 'BCDA', 'BCD1', '']) expect(isCode(s), s).toBe(false);
});
