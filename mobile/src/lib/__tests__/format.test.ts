import { describe, expect, it } from '@jest/globals';

import { landSize, landSpoken } from '../format';

describe('land in acres', () => {
  it('shows one decimal under 10 acres and whole acres above', () => {
    expect(landSize(0, 'acres')).toBe('0 acres');
    expect(landSize(17_000, 'acres')).toBe('4.2 acres');
    expect(landSize(600_000, 'acres')).toBe('148 acres');
    expect(landSize(10_000_000, 'acres')).toBe('2,471 acres');
  });
  it('says 1 acre in the singular', () => {
    expect(landSize(4046.856, 'acres')).toBe('1 acre');
  });
});

describe('land in square meters and kilometers', () => {
  it('counts square meters while it’s small, then square kilometers', () => {
    expect(landSize(0, 'metric')).toBe('0 m²');
    expect(landSize(17_040, 'metric')).toBe('17,000 m²');
    expect(landSize(99_960, 'metric')).toBe('0.1 km²');
    expect(landSize(600_000, 'metric')).toBe('0.6 km²');
    expect(landSize(1_404_259, 'metric')).toBe('1.4 km²');
    expect(landSize(1_414_259, 'metric')).toBe('1.41 km²');
    expect(landSize(123_456_789, 'metric')).toBe('123 km²');
  });
  it('is read out in full words', () => {
    expect(landSpoken(1_404_259, 'metric')).toBe('1.4 square kilometers');
    expect(landSpoken(17_000, 'metric')).toBe('17,000 square meters');
    expect(landSpoken(17_000, 'acres')).toBe('4.2 acres');
  });
});
