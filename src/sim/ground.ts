// Which free ground hangs together. Buildings close tiles, and nobody may end up in a
// corner that leads nowhere.

import { balance } from './balance';
import { footprint } from './map';
import type { Building, GameState, Vec } from './types';

const POCKET = 40; // tiles: whoever is in a smaller corner steps out of it; a bigger one may not be cut off

/** The free ground in parts: every tile's part, 0 for a closed one, and the largest part. */
export interface Ground { part: Uint16Array; main: number; size: number }

/** Works out the parts, as if `also` were closed too. */
export function groundOf(s: GameState, also: readonly Vec[] = []): Ground {
  const n = s.size, part = new Uint16Array(n * n), shut = s.blocked.slice(), stack: number[] = [];
  for (const c of also) shut[c.y * n + c.x] = 1;
  let main = 0, most = 0, id = 0;
  for (let start = 0; start < n * n; start++) {
    if (shut[start] || part[start]) continue;
    let count = 0; part[start] = ++id; stack.push(start);
    while (stack.length) {
      const at = stack.pop()!, x = at % n; count++;
      // Straight steps are enough: walking never cuts a corner.
      if (x > 0) visit(at - 1); if (x < n - 1) visit(at + 1); if (at >= n) visit(at - n); if (at < n * (n - 1)) visit(at + n);
    }
    if (count > most) { most = count; main = id; }
  }
  function visit(to: number): void { if (!shut[to] && !part[to]) { part[to] = id; stack.push(to); } }
  return { part, main, size: n };
}

/** The part a point is in. */
export function partAt(g: Ground, p: Vec): number { return g.part[Math.floor(p.y) * g.size + Math.floor(p.x)] ?? 0; }

/** The parts from which a building can be reached. */
export function partsRound(g: Ground, b: Pick<Building, 'kind' | 'at'>): Set<number> {
  const size = balance.buildings[b.kind].size, out = new Set<number>();
  for (let y = b.at.y - 1; y <= b.at.y + size; y++) for (let x = b.at.x - 1; x <= b.at.x + size; x++) if (x >= 0 && y >= 0 && x < g.size && y < g.size) out.add(g.part[y * g.size + x]);
  out.delete(0);
  return out;
}

/** Whether a building would cut off a big piece of ground or another building, or could not be reached itself. */
export function wouldShut(s: GameState, b: Pick<Building, 'kind' | 'at'>): boolean {
  const before = groundOf(s), after = groundOf(s, b.kind === 'farm' ? [] : footprint(b));
  if (!partsRound(after, b).has(after.main)) return true;
  if (b.kind === 'farm') return false;
  let lost = 0;
  for (let i = 0; i < before.part.length; i++) if (before.part[i] === before.main && after.part[i] && after.part[i] !== after.main) lost++;
  if (!lost) return false;
  if (lost > POCKET) return true;
  for (const o of s.buildings.values()) if (partsRound(before, o).has(before.main) && !partsRound(after, o).has(after.main)) return true;
  return false;
}
