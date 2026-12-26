// How a player's town looks: only for show, never an advantage. The same choice reaches
// everyone in the match, and everyone works out the same colours from it.

import data from '../../data/looks.json' with { type: 'json' };

/** A player's choices, by their ids in data/looks.json. */
export interface Look { color: string; flag: string; town: string }
/** The parts of a look. */
export const LOOK_PARTS = ['color', 'flag', 'town'] as const;
/** What there is to choose from, each with the level that opens it. */
export const CHOICES: Record<keyof Look, readonly { id: string; level: number }[]> = { color: data.colors, flag: data.flags, town: data.towns };
/** What everybody starts with. */
export const PLAIN: Look = { color: 'seat', flag: 'plain', town: 'timber' };

const SEATS = [{ id: 'blue', css: '#3d8bff' }, { id: 'red', css: '#ff4b3e' }, { id: 'yellow', css: '#ffc227' }, { id: 'green', css: '#37c25e' }] as const;

/** A look from outside, with anything unknown put back to the plain one. */
export function cleanLook(raw: unknown): Look {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>, out = { ...PLAIN };
  for (const p of LOOK_PARTS) if (CHOICES[p].some(c => c.id === r[p])) out[p] = r[p] as string;
  return out;
}

/** A colour for each player in the order of the match: their own wish when nobody before them has one too like it. */
export function colorsOf(looks: readonly Look[]): string[] {
  const taken: string[] = [], out: string[] = [];
  const clash = (id: string): boolean => taken.some(t => t === id || data.alike.some(pair => pair.includes(t) && pair.includes(id)));
  looks.forEach((l, i) => {
    const wish = data.colors.find(c => c.id === l.color && c.css), all = [...(wish ? [wish] : []), SEATS[i], ...SEATS, ...data.colors.filter(c => c.css)];
    const pick = all.find(c => !clash(c.id)) ?? SEATS[i];
    taken.push(pick.id); out.push(pick.css);
  });
  return out;
}

/** How much a town style lightens or darkens walls and roofs. */
export function tintOf(town: string): readonly number[] { return (data.towns.find(t => t.id === town) ?? data.towns[0]).tint; }
