// What a person may be called.

import data from '../../data/names.json' with { type: 'json' };

/** The most characters in a name. */
export const LONGEST_NAME = data.longest;
const plain = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const LOOKS: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };

/** The name as it will be shown, or '' when there is nothing in it or it is an insult. */
export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // Letters, numbers and the usual marks: nothing invisible, and nothing that turns the line around.
  const name = [...raw.slice(0, 200).normalize('NFC').replace(/[^\p{L}\p{N} ._\-!]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, LONGEST_NAME).join('').trim();
  if (!/[\p{L}\p{N}]/u.test(name)) return '';
  const read = (s: string): string => plain(s).replace(/[0134579@$!]/g, c => LOOKS[c] ?? c);
  const whole = read(name).replace(/[^\p{L}]/gu, ''), words = [plain(name), read(name)].flatMap(s => s.split(/[^\p{L}]+/u));
  return data.never.some(w => whole.includes(w)) || data.neverAlone.some(w => words.includes(plain(w)) || whole === plain(w)) ? '' : name;
}
