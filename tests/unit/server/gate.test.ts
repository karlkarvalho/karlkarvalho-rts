import { describe, expect, it } from 'vitest';
import data from '../../../data/online.json' with { type: 'json' };
import { addressOf, createGate, sameSite } from '../../../server/gate';

describe('the door of the server', () => {
  it('lets in only the pages of the game itself', () => {
    expect(sameSite('https://jogo.pt', 'jogo.pt')).toBe(true); expect(sameSite('http://localhost:8080', 'localhost:8080')).toBe(true);
    expect(sameSite('https://jogo.pt', 'Jogo.PT')).toBe(true); expect(sameSite('https://jogo.pt:443', 'jogo.pt')).toBe(true);
    for (const o of ['https://outro.pt', 'https://jogo.pt.outro.pt', 'null', 'lixo', undefined]) expect(sameSite(o, 'jogo.pt')).toBe(false);
    expect(sameSite('https://jogo.pt', undefined)).toBe(false); expect(sameSite('http://localhost:5173', 'localhost:8080')).toBe(false);
  });
  it('believes the address the proxy adds, and never the ones before it', () => {
    expect(addressOf('1.1.1.1, 2.2.2.2', '10.0.0.1', true)).toBe('2.2.2.2'); expect(addressOf('1.1.1.1', '10.0.0.1', false)).toBe('10.0.0.1'); expect(addressOf(undefined, '10.0.0.1', true)).toBe('10.0.0.1');
  });
  it('holds twenty from one address, and gives a place back', () => {
    expect(data.perAddress).toBe(20);
    const g = createGate(20); for (let i = 0; i < 20; i++) expect(g.enter('a')).toBe(true);
    expect(g.enter('a')).toBe(false); expect(g.enter('b')).toBe(true); g.leave('a'); expect(g.enter('a')).toBe(true);
    expect(g.enter('a')).toBe(false);
  });
  it('has no limit when the number is zero', () => {
    const g = createGate(0); for (let i = 0; i < 1000; i++) expect(g.enter('a')).toBe(true);
  });
});
