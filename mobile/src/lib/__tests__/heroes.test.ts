import { describe, expect, it } from '@jest/globals';

import { heroLook } from '../heroes';

describe('who walks the map', () => {
  it('looks like the Ruler the player picked', () => {
    for (const hero of ['wayfinder', 'warden', 'pathfinder', 'seer'] as const) expect(heroLook(hero)).toBe('heroine');
    for (const hero of ['treasurer', 'warlord', 'builder', 'rider'] as const) expect(heroLook(hero)).toBe('hero');
  });

  it('is the man until there is one', () => {
    expect(heroLook(null)).toBe('hero');
    expect(heroLook(undefined)).toBe('hero');
  });
});
