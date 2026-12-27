import { describe, expect, it } from 'vitest';
import { keyOf, memoryStore } from '../../../server/store';
import { contract } from './store-contract';

contract(memoryStore);

describe('the key of a player', () => {
  it('is a SHA-256 of their token, in hexadecimal', () => {
    expect(keyOf('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(keyOf('abc')).toHaveLength(64);
    expect(keyOf('abd')).not.toBe(keyOf('abc'));
  });
});
