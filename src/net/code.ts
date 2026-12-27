// The code of a room: its letters, and how to find one in what a person copied.

/** The letters of a code. No vowels: no code ever spells a word. */
export const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
/** Whether it is a code: four of those letters, in capitals. */
export function isCode(s: string): boolean { return s.length === 4 && [...s].every(x => LETTERS.includes(x)); }
/** The code in a link, by itself, or in the words of an invitation; null when there is none. */
export function codeFrom(text: string): string | null {
  const t = text.normalize('NFC');
  for (const c of [/[?&]sala=([a-z]+)(?![\p{L}\p{N}])/iu.exec(t)?.[1], t.replace(/\s+/g, ''), /c[oó]digo:?\s+([a-z]+)(?![\p{L}\p{N}])/iu.exec(t)?.[1]]) if (c && isCode(c.toUpperCase())) return c.toUpperCase();
  return null;
}
