// Training units, advancing through the ages and researching upgrades.

import { balance, TICK } from './balance';
import { groundOf, partAt } from './ground';
import { addUnit, middle } from './map';
import type { Age, Building, GameState, Vec } from './types';

/** One step of every queue, age and upgrade in progress. */
export function stepProduction(s: GameState): void {
  for (const b of s.buildings.values()) {
    const next = b.queue[0], p = s.players[b.owner];
    if (!next || b.progress < 1 || (b.kind === 'townCenter' && p.ageLeft !== null)) continue;
    next.left -= TICK;
    if (next.left > 1e-9) continue;
    b.queue.shift();
    addUnit(s, b.owner, next.kind, doorstep(s, b));
    if (next.kind === 'villager') p.stats.villagers++; else p.stats.soldiers++;
  }
  for (const p of s.players) {
    if (!p.alive) continue;
    if (p.ageLeft !== null && (p.ageLeft -= TICK) <= 1e-9) {
      p.ageLeft = null;
      p.age = (p.age + 1) as Age;
      p.score.ages += balance.score.perAge;
      const home = [...s.buildings.values()].find(b => b.owner === p.id && b.kind === 'townCenter');
      s.events.push({ t: 'age', at: home ? middle(home) : s.relic.at, player: p.id });
    }
    for (const r of [...p.researching]) {
      r.left -= TICK;
      if (r.left > 1e-9) continue;
      p.researching.splice(p.researching.indexOf(r), 1);
      p.upgrades.push(r.up);
      if (r.up === 'health') for (const u of s.units.values()) if (u.owner === p.id && u.kind !== 'villager') u.hp *= 1 + balance.upgrades.health.bonus;
    }
  }
}

/** The open tile beside a building nearest to the middle of the map. */
function doorstep(s: GameState, b: Building): Vec {
  const n = balance.buildings[b.kind].size, goal = s.relic.at, g = groundOf(s);
  for (let r = 1; r < s.size; r++) {
    let best: Vec | null = null, near = Infinity;
    for (let y = b.at.y - r; y < b.at.y + n + r; y++) for (let x = b.at.x - r; x < b.at.x + n + r; x++) {
      const edge = x === b.at.x - r || y === b.at.y - r || x === b.at.x + n + r - 1 || y === b.at.y + n + r - 1;
      const d = Math.hypot(x + 0.5 - goal.x, y + 0.5 - goal.y);
      if (edge && x >= 0 && y >= 0 && x < s.size && y < s.size && partAt(g, { x, y }) === g.main && d < near) { near = d; best = { x: x + 0.5, y: y + 0.5 }; }
    }
    if (best) return best;
  }
  return middle(b);
}
