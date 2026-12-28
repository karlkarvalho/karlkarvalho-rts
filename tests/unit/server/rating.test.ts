import { describe, expect, it } from 'vitest';
import { type Ended, leagueOf, settle, type Side, standing } from '../../../server/rating';

const side = (points: number, counted = 20, id = 'a', met: Side['met'] = []): Side => ({ points, counted, met, id });
const ended = (o: Partial<Ended> = {}): Ended => ({ winner: 0, seconds: 600, resigned: null, awayAtEnd: [false, false], day: 100, ...o });

describe('the sums of the league', () => {
  it('iguais: quem ganha sobe 12 e quem perde desce 12', () => { const [a, b] = settle([side(1000), side(1000, 20, 'b')], ended()); expect([a.points, b.points]).toEqual([1012, 988]); });
  it('nas 5 primeiras o peso é 40', () => { expect(settle([side(1000, 2), side(1000, 20, 'b')], ended())[0].points).toBe(1020); });
  it('ganhar a um mais forte dá mais', () => { expect(settle([side(1000), side(1200, 20, 'b')], ended())[0].points).toBe(1018); });
  it('empate entre iguais não mexe, e conta', () => { const [a] = settle([side(1000), side(1000, 20, 'b')], ended({ winner: null })); expect(a).toMatchObject({ points: 1000, counts: true, won: false }); });
  it('os pontos nunca descem de 0', () => { expect(settle([side(5), side(5, 20, 'b')], ended({ winner: 1 }))[0].points).toBe(0); });
  it('desistência antes dos 120 s: quem desiste perde e conta-lhe, quem ganha não recebe nem lhe conta', () => {
    const [a, b] = settle([side(1000), side(1000, 20, 'b')], ended({ winner: 0, resigned: 1, seconds: 119 }));
    expect(a).toMatchObject({ points: 1000, counts: false, why: 'short' }); expect(b).toMatchObject({ points: 988, counts: true });
  });
  it('aos 120 s a desistência já conta para os dois', () => {
    const [a, b] = settle([side(1000), side(1000, 20, 'b')], ended({ winner: 0, resigned: 1, seconds: 120 }));
    expect(a).toMatchObject({ points: 1012, counts: true, won: true }); expect(b.points).toBe(988);
  });
  it('a quarta partida do dia contra o mesmo não mexe em ninguém', () => {
    const met = [1, 2, 3].map(() => ({ id: 'b', day: 100 }));
    const [a, b] = settle([side(1000, 20, 'a', met), side(1000, 20, 'b')], ended());
    expect(a).toMatchObject({ points: 1000, counts: false, why: 'same' }); expect(b).toMatchObject({ points: 1000, counts: false, why: 'same' });
  });
  it('basta a memória do segundo lado', () => {
    const met = [1, 2, 3].map(() => ({ id: 'a', day: 100 }));
    expect(settle([side(1000), side(1000, 20, 'b', met)], ended())[0]).toMatchObject({ points: 1000, why: 'same' });
  });
  it('três de ontem não contam para hoje', () => { const met = [1, 2, 3].map(() => ({ id: 'b', day: 99 })); expect(settle([side(1000, 20, 'a', met), side(1000, 20, 'b')], ended())[0].points).toBe(1012); });
  it('vitória do substituto com o jogador fora: ele não recebe, o adversário perde', () => {
    const [a, b] = settle([side(1000), side(1000, 20, 'b')], ended({ awayAtEnd: [true, false] }));
    expect(a).toMatchObject({ points: 1000, counts: false, why: 'away' }); expect(b.points).toBe(988);
  });
  it('empate do substituto também não dá nem conta', () => {
    const [a, b] = settle([side(1000), side(1400, 20, 'b')], ended({ winner: null, awayAtEnd: [true, false] }));
    expect(a).toMatchObject({ points: 1000, counts: false, why: 'away' }); expect(b).toMatchObject({ points: 1390, counts: true });
  });
  it('derrota com o jogador fora conta', () => { expect(settle([side(1000), side(1000, 20, 'b')], ended({ winner: 1, awayAtEnd: [true, false] }))[0]).toMatchObject({ points: 988, counts: true }); });
  it('o peso fixo do elenco vale mais do que o das primeiras partidas', () => { expect(settle([side(1000), { ...side(1000, 0, 'b'), weight: 12 }], ended())[1].points).toBe(994); });
  it('ligas e classificação', () => {
    expect([0, 899, 900, 1049, 1050, 1200, 1350, 1500, 2400].map(leagueOf)).toEqual(['iron', 'iron', 'bronze', 'bronze', 'silver', 'gold', 'diamond', 'legend', 'legend']);
    expect(standing({ points: 1020, counted: 2 })).toEqual({ points: 1020, league: null, left: 3, next: null });
    expect(standing({ points: 1132, counted: 9 })).toEqual({ points: 1132, league: 'silver', left: 0, next: 1200 });
    expect(standing({ points: 1600, counted: 9 }).next).toBeNull();
  });
});
