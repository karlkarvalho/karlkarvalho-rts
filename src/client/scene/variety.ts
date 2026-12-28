// Which of several shapes stands in a place. The place alone decides, so everyone sees the
// same town and the same forest, and nothing about it needs to be sent or remembered.

import catalog from '../../../data/model_catalog.json';
import type { Vec } from '../../sim/types';
import { speck } from './terrain';

/** Which one of a list a number from 0 to 1 falls on, by their shares. */
function pick(list: readonly { share: number }[], r: number): number {
  let i = 0;
  while (i < list.length - 1 && r >= list[i].share) r -= list[i++].share;
  return i;
}
/** Which house stands here, of the catalogue's. */
export const houseAt = (at: Vec): number => pick(catalog.houses, speck(at.x, at.y, 21));
/** Which tree grows here, of the catalogue's. */
export const treeAt = (at: Vec): number => pick(catalog.trees, speck(at.x, at.y));

/** How far from the map the first rocks of the sea are, in tiles: past the beach. */
export const REEF_FROM = 6;
/** The rocks in the sea round a map so many tiles wide. */
export function reefs(n: number): { x: number; y: number; which: number; size: number }[] {
  return Array.from({ length: 16 }, (_, i) => {
    const along = speck(i, 3, 31) * (n + REEF_FROM * 2) - REEF_FROM, away = REEF_FROM + speck(i, 5, 32) * 5, k = i % 4;
    const [x, y] = k === 0 ? [along, -away] : k === 1 ? [n + away, along] : k === 2 ? [along, n + away] : [-away, along];
    // One tall rock and two smaller ones at its foot, on the side away from the map.
    return [0, 1, 2].map(j => {
      const far = j && 0.7 + speck(i, j, 35) * 0.4, side = (j === 1 ? 1 : -1) * far, out = far * 0.5, [dx, dy] = k === 0 ? [side, -out] : k === 1 ? [out, side] : k === 2 ? [side, out] : [-out, side];
      return { x: x + dx, y: y + dy, which: (i + j) % catalog.reefs.length, size: (j ? 0.28 : 0.55) + speck(i, j, 34) * 0.25 };
    });
  }).flat();
}
