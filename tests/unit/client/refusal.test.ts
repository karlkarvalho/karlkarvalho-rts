import { describe, expect, it } from 'vitest';
import { refusal } from '../../../src/client/refusal';
import { addBuilding } from '../../../src/sim/map';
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
    for (let i = 0; i < 10; i++) addBuilding(s, 0, 'house', { x: 10 + i * 3, y: 10 });
    expect(refusal({ t: 'train', kind: 'villager' }, 'population', viewFor(s, 0))).toBe('Chegaste ao máximo de população');
  });
});
