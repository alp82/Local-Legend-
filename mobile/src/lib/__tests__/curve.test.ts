import { describe, expect, it } from '@jest/globals';

import { curve, dotsAlong } from '../curve';

describe('curve', () => {
  it('goes through every point', () => {
    const through = [[0, 0], [10, 5], [20, 0]] as const;
    const line = curve(through, 4);
    expect(line).toHaveLength(9);
    expect([line[0], line[4], line[8]]).toEqual(through);
  });
});

describe('dots', () => {
  it('are evenly spaced, also around corners', () => {
    expect(dotsAlong([[0, 0], [5, 0], [5, 5]], 3)).toEqual([[0, 0], [3, 0], [5, 1], [5, 4]]);
  });
});
