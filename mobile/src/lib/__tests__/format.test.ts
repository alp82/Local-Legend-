import { describe, expect, it } from '@jest/globals';

import { acres, pitches } from '../format';

describe('acres', () => {
  it('shows one decimal under 10 acres and whole acres above', () => {
    expect(acres(0)).toBe('0 acres');
    expect(acres(17_000)).toBe('4.2 acres');
    expect(acres(600_000)).toBe('148 acres');
    expect(acres(10_000_000)).toBe('2,471 acres');
  });
  it('says 1 acre in the singular', () => {
    expect(acres(4046.856)).toBe('1 acre');
  });
});

describe('pitches', () => {
  it('compares the land with football pitches', () => {
    expect(pitches(1000)).toBe('less than a football pitch');
    expect(pitches(7140)).toBe('about 1 football pitch');
    expect(pitches(600_000)).toBe('about 84 football pitches');
  });
});
