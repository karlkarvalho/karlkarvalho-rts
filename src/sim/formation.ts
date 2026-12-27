// The places of a formation: where each soldier stands, seen from the point that
// leads a march. Geometry only, with no state of a match. A place has x tiles
// ahead of the guide (negative is behind) and y tiles to its right.

import { balance } from './balance';
import { roleOf } from './civs';
import type { EntityId, UnitKind, Vec } from './types';

/** The place of each soldier. Villagers have none. The order the units come in does not matter. */
export function slotsFor(units: { id: EntityId; kind: UnitKind }[]): Map<EntityId, Vec> {
  const { rows, flanks, width, spacing, rowGap, flankFiles } = balance.formation;
  const sorted = [...units].sort((a, b) => a.id - b.id);
  const of = (role: UnitKind): EntityId[] => sorted.filter(u => roleOf(u.kind) === role).map(u => u.id);
  let lines = rows.map(of), sides = flanks.flatMap(of).sort((a, b) => a - b);
  // With nobody to make the front line, those of the flanks make it themselves.
  if (lines[0].length === 0) { lines = [sides, ...lines.slice(1)]; sides = []; }

  const slots = new Map<EntityId, Vec>();
  let back = 0, widest = 0;
  for (const line of lines) {
    for (let from = 0; from < line.length; from += width) {
      const row = line.slice(from, from + width);
      // From the middle out: right, then left, then one further out on each side.
      row.forEach((id, i) => {
        const out = row.length % 2 ? Math.ceil(i / 2) : Math.floor(i / 2) + 0.5;
        slots.set(id, { x: 0 - back * rowGap, y: (i % 2 === row.length % 2 ? out : 0 - out) * spacing });
      });
      back++; widest = Math.max(widest, row.length);
    }
  }
  // Beside the front line, and clear of any wider line behind it; each side fills its files, then grows backwards.
  const edge = (widest - 1) / 2 * spacing;
  sides.forEach((id, i) => {
    const n = Math.floor(i / 2), out = edge + (n % flankFiles + 1) * spacing;
    slots.set(id, { x: 0 - Math.floor(n / flankFiles) * rowGap, y: i % 2 ? -out : out });
  });
  return slots;
}

/** The point of the map for a place, with the guide at `guide` facing `heading`, a unit vector. */
export function spotOf(guide: Vec, heading: Vec, slot: Vec): Vec {
  return { x: guide.x + heading.x * slot.x - heading.y * slot.y, y: guide.y + heading.y * slot.x + heading.x * slot.y };
}
