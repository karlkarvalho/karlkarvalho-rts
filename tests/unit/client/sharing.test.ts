import { describe, expect, it } from 'vitest';
import { shiftOne } from '../../../src/client/sharing';

describe('moving one villager from one resource to another', () => {
  it('takes it from where there are most', () => expect(shiftOne({ food: 5, wood: 3, gold: 2 }, 'gold', 1, [])).toEqual({ food: 4, wood: 3, gold: 3 }));
  it('leaves alone what the player has just set, while the other has any', () => {
    expect(shiftOne({ food: 6, wood: 3, gold: 1 }, 'gold', 1, ['food'])).toEqual({ food: 6, wood: 2, gold: 2 });
    expect(shiftOne({ food: 6, wood: 0, gold: 4 }, 'gold', 1, ['food'])).toEqual({ food: 5, wood: 0, gold: 5 });
  });
  it('gives one back to where there are fewest, or to what was not just set', () => {
    expect(shiftOne({ food: 5, wood: 3, gold: 2 }, 'food', -1, [])).toEqual({ food: 4, wood: 3, gold: 3 });
    expect(shiftOne({ food: 5, wood: 3, gold: 2 }, 'food', -1, ['gold'])).toEqual({ food: 4, wood: 4, gold: 2 });
  });
  it('does nothing when there is nobody to move', () => {
    expect(shiftOne({ food: 5, wood: 0, gold: 0 }, 'food', 1, [])).toBeNull();
    expect(shiftOne({ food: 5, wood: 0, gold: 0 }, 'gold', -1, [])).toBeNull();
  });
});
