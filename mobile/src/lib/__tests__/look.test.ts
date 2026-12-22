import { describe, expect, it, jest } from '@jest/globals';

import { COLOR_IDS, EMBLEM_IDS, FIRST_LOOK, friendLookColor, readLook, TRAIL_IDS } from '../look';

const fs = jest.requireActual<{ readdirSync(dir: string): string[]; readFileSync(file: string, encoding: 'utf8'): string }>('fs');
/** Jest runs in mobile/. */
const MIGRATIONS = '../supabase/migrations';

describe('a look', () => {
  it('is read back as it was saved', () => {
    expect(readLook({ color: 'teal', emblem: 'moon', trail: 'frost' })).toEqual({ color: 'teal', emblem: 'moon', trail: 'frost' });
  });

  it('falls back to the first choice for anything this version doesn’t know', () => {
    expect(readLook({ color: 'plaid', emblem: 'moon' })).toEqual({ ...FIRST_LOOK, emblem: 'moon' });
    for (const nothing of [null, undefined, 'teal', 3]) expect(readLook(nothing)).toEqual(FIRST_LOOK);
  });

  it('has the same choices on the server', () => {
    const sql = fs
      .readdirSync(MIGRATIONS)
      .sort()
      .map((f) => fs.readFileSync(`${MIGRATIONS}/${f}`, 'utf8'))
      .filter((text) => text.includes('function private.look_choices('))
      .pop();
    for (const ids of [COLOR_IDS, EMBLEM_IDS, TRAIL_IDS]) expect(sql).toContain(`array[${ids.map((id) => `'${id}'`).join(', ')}]`);
  });
});

describe('a friend’s color', () => {
  it('is the one they picked', () => {
    expect(friendLookColor({ color: 0, look: { color: 'rose' } }, 'gold')).toBe('rose');
  });

  it('goes by their place in the list before they pick', () => {
    expect(friendLookColor({ color: 0 }, 'gold')).toBe('teal');
    expect(friendLookColor({ color: 9, look: null }, 'gold')).toBe('coral');
  });

  it('is never the player’s own', () => {
    for (const mine of COLOR_IDS) {
      for (let color = 0; color < 8; color++) {
        expect(friendLookColor({ color }, mine)).not.toBe(mine);
        expect(friendLookColor({ color, look: { color: mine } }, mine)).not.toBe(mine);
      }
    }
  });
});
