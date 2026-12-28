import { describe, expect, it } from 'vitest';
import { buildRefusal, refusal } from '../../../src/client/refusal';
import { T } from '../../../src/client/strings';
import { balance } from '../../../src/sim/balance';
import { applyCommand } from '../../../src/sim/commands';
import { addBuilding, addUnit } from '../../../src/sim/map';
import { viewFor } from '../../../src/sim/vision';
import { arena } from '../sim/helpers';

describe('why an order was not taken', () => {
  it('always says what is missing', () => {
    const s = arena({ keepBases: true }), tower = addBuilding(s, 0, 'tower', { x: 20, y: 20 }); s.players[0].res = { food: 10, wood: 10, gold: 0 };
    const v = viewFor(s, 0);
    expect(refusal({ t: 'train', kind: 'villager' }, 'resources', v)).toBe('Faltam 40 de comida');
    expect(refusal({ t: 'build', kind: 'house', at: { x: 1, y: 1 } }, 'resources', v)).toBe('Faltam 40 de madeira');
    expect(refusal({ t: 'repair', building: tower.id }, 'resources', v)).toBe('Falta 1 de ouro');
    expect(refusal({ t: 'repair', building: tower.id }, 'requirement', v)).toBe('Precisas de aldeões livres');
    expect(refusal({ t: 'repair', building: tower.id }, 'limit', v)).toBe('Já lá estão aldeões que cheguem');
  });
  it('does not ask for houses once houses no longer help', () => {
    const s = arena(); expect(refusal({ t: 'train', kind: 'villager' }, 'population', viewFor(s, 0))).toBe('Faltam casas');
    for (let i = 0; i < balance.popMax / balance.buildings.house.pop!; i++) addBuilding(s, 0, 'house', { x: 4 + (i % 12) * 3, y: 4 + Math.floor(i / 12) * 3 });
    expect(refusal({ t: 'train', kind: 'villager' }, 'population', viewFor(s, 0))).toBe('Chegaste ao máximo de população');
  });
  it('sends whoever has every villager to train soldiers', () => { expect(refusal({ t: 'train', kind: 'villager' }, 'villagers', viewFor(arena(), 0))).toBe('Já tens todos os aldeões. Treina tropas.'); });
  it('says a war cry is still recharging', () => {
    const s = arena(); addUnit(s, 0, 'spearman', { x: 10, y: 10 }); expect(applyCommand(s, 0, { t: 'warCry' })).toBeNull();
    const again = applyCommand(s, 0, { t: 'warCry' })!; expect(again).toBe('notReady');
    expect(refusal({ t: 'warCry' }, again, viewFor(s, 0))).toBe('Ainda a recarregar');
  });
  it('lets a Castle be built with room for everybody, and no more houses', () => {
    const s = arena(); s.players[0].age = 2; s.players[0].res = { food: 900, wood: 900, gold: 900 };
    for (let i = 0; i < balance.popMax / balance.buildings.house.pop!; i++) addBuilding(s, 0, 'house', { x: 4 + (i % 12) * 3, y: 4 + Math.floor(i / 12) * 3 });
    const v = viewFor(s, 0); expect(v.popCap).toBe(balance.popMax);
    expect(buildRefusal('castle', v)).toBeNull();
    expect(buildRefusal('house', v)).toBe('Já tens lugar para toda a gente');
  });
  it('still says what a building lacks', () => {
    const s = arena(); s.players[0].res = { food: 0, wood: 10, gold: 0 };
    expect(buildRefusal('house', viewFor(s, 0))).toBe('Faltam 40 de madeira');
    expect(buildRefusal('castle', viewFor(s, 0))).toBe(T.ageOf[2]);
  });
});
