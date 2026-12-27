// Sharing the villagers out: one more here means one fewer somewhere else.

import { type Resource, RESOURCES, type Split } from '../sim/types';

/**
 * One villager more (`by` 1) or fewer (-1) on a resource, or null when there is nobody to move.
 * What the player set lately, the latest first, is left as it is while the other can give or take;
 * otherwise it comes from where there are most, or goes to where there are fewest.
 */
export function shiftOne(now: Split, res: Resource, by: 1 | -1, lately: readonly Resource[]): Split | null {
  const recent = (r: Resource): number => { const i = lately.indexOf(r); return i < 0 ? 0 : lately.length - i; };
  const other = RESOURCES.filter(r => r !== res && (by < 0 || now[r] > 0)).sort((a, b) => recent(a) - recent(b) || by * (now[b] - now[a]))[0];
  if (!other || now[res] + by < 0) return null;
  return { ...now, [res]: now[res] + by, [other]: now[other] - by };
}
