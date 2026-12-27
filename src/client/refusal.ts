// Why an order was not taken, with what is missing for it.

import { balance } from '../sim/balance';
import type { BuildingKind, Command, Cost, Reason } from '../sim/types';
import { RESOURCES } from '../sim/types';
import type { PlayerView } from '../sim/vision';
import { T, why } from './strings';

/** What an order costs; for a repair, one of each thing it takes. */
function costOf(c: Command, v: PlayerView): Cost {
  switch (c.t) {
    case 'train': return balance.units[c.kind].cost;
    case 'build': return balance.buildings[c.kind].cost;
    case 'buildFarm': return balance.buildings.farm.cost;
    case 'trade': return { [c.give]: balance.trade.give };
    case 'research': return balance.upgrades[c.up].cost;
    case 'advanceAge': return balance.ages[v.me.age + 1]?.cost ?? {};
    case 'repair': {
      const b = v.buildings.find(x => x.id === c.building), stats = b && balance.buildings[b.kind], bill = stats?.repairCost ?? stats?.cost ?? {};
      return Object.fromEntries(RESOURCES.filter(r => bill[r]).map(r => [r, 1]));
    }
    default: return {};
  }
}

/** What stands in the way of starting a building, away from the map: only age, number, price and, for a house, room for everybody. */
export function buildRefusal(kind: BuildingKind, v: PlayerView): string | null {
  const b = balance.buildings[kind], n = v.buildings.filter(x => x.owner === v.me.id && x.kind === kind).length;
  const bad = v.me.age < b.age ? 'age' : b.max && n >= b.max ? 'limit' : why('resources', { cost: b.cost, have: v.me.res }) ? 'resources' : null;
  if (bad) return why(bad, { cost: b.cost, have: v.me.res, age: b.age });
  return kind === 'house' && v.popCap >= balance.popMax ? T.housed : null; // one more would house nobody
}

/** The reason in the player's words. */
export function refusal(c: Command, reason: Reason, v: PlayerView): string {
  if (reason === 'population' && v.popCap >= balance.popMax) return T.popMax;
  if (c.t === 'repair' && reason === 'requirement') return why(reason, { needs: 'aldeões livres' });
  if (c.t === 'repair' && reason === 'limit') return T.crewFull;
  return why(reason, { cost: costOf(c, v), have: v.me.res });
}
