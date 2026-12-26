import { describe, expect, it } from 'vitest';
import { summary } from '../../../src/client/summary';
import { startGame, step } from '../../../src/sim/step';
import type { GameState } from '../../../src/sim/types';
import { viewFor } from '../../../src/sim/vision';

const over = (teams: number[], losers: number[], me = 0): ReturnType<typeof summary> => {
  const s: GameState = startGame({ seed: 1, players: teams.map(team => ({ team, bot: false })) });
  s.players.forEach((p, i) => { p.stats.gathered = { food: 100 * i + 0.4, wood: 50, gold: 0 }; p.stats.soldiers = i; p.score.economy = 10 * i; });
  s.tick = 6145; step(s, losers.map(player => ({ player, command: { t: 'resign' } as const })));
  return summary(viewFor(s, me), ['Ana', 'Rui', 'Eva', 'Zé']);
};

describe('the summary of a match', () => {
  it('puts the winners first and then the others by points, each in their own colour', () => {
    const r = over([0, 1, 2, 3], [0, 1, 3]); expect(r.players.map(p => [p.name, p.won])).toEqual([['Eva', true], ['Zé', false], ['Rui', false], ['Ana', false]]); expect(r.players[0].id).toBe(2); expect(r.players.find(p => p.me)!.name).toBe('Ana');
  });
  it('gives every player each figure, and marks the best when there is one', () => {
    const r = over([0, 1], [0]), row = (k: string) => r.rows.find(x => x.key === k)!; expect(row('gathered').values).toEqual([150, 50]); expect(row('gathered').best).toEqual([true, false]); expect(row('soldiers').values).toEqual([1, 0]); expect(row('built').best).toEqual([false, false]);
    expect(r.rows.map(x => x.key)).toEqual(['total', 'gathered', 'villagers', 'soldiers', 'defeated', 'lost', 'built', 'razed']);
  });
  it('says the fewest lost is the best, and how long it took', () => {
    const s = startGame({ seed: 1, players: [{ team: 0, bot: false }, { team: 1, bot: false }] }); s.players[0].stats.lost = 9; s.players[1].stats.lost = 3; s.tick = 6145; step(s, [{ player: 0, command: { t: 'resign' } }]);
    const r = summary(viewFor(s, 0), ['Ana', 'Rui']); expect(r.rows.find(x => x.key === 'lost')!.best).toEqual([true, false]); expect(r.players[0].name).toBe('Rui'); expect(r.length).toBe('10:14');
  });
});
