import { describe, expect, it } from '@jest/globals';

import { acceptedDialog, friendColor, friendsCastlesJson, friendsLandJson, inviteDialog, inviteMessage, kingdomLine, readCode, shownCode } from '../friends';
import type { Friend } from '../friendsApi';
import { LOOK_COLORS } from '../look';

const area = (x: number): GeoJSON.Feature => ({
  type: 'Feature',
  properties: null,
  geometry: { type: 'Polygon', coordinates: [[[x, 50], [x + 0.01, 50], [x + 0.01, 50.01], [x, 50]]] },
});

const ada: Friend = {
  id: 'a',
  name: 'Ada',
  since: '2026-12-20T10:00:00Z',
  color: 0,
  hidden: false,
  kingdom: {
    day: '2026-12-20',
    hero: 'warden',
    rulerLevel: 5,
    keepLevel: 1,
    areaM2: 40468.56,
    castle: [19.9, 50.05],
    outline: { type: 'FeatureCollection', features: [area(19.9), area(20)] },
  },
};
const hidden: Friend = { ...ada, id: 'h', name: null, color: 9, hidden: true, kingdom: null };
const landless: Friend = { ...ada, id: 'l', kingdom: { ...ada.kingdom!, areaM2: 0, castle: null, outline: { type: 'FeatureCollection', features: [] } } };

describe('invite codes', () => {
  it('read back however they were typed or pasted', () => {
    for (const typed of ['K7QM4XRP', ' k7qm-4xrp ', 'k7qm 4xrp', 'https://x.supabase.co/functions/v1/friend/K7QM4XRP', 'locallegend://friend/K7QM4XRP']) {
      expect(readCode(typed)).toBe('K7QM4XRP');
    }
    expect(readCode(inviteMessage('K7QM4XRP', 'https://x.supabase.co/'))).toBe('K7QM4XRP');
  });

  it('are refused when they can’t be one', () => {
    for (const typed of ['', 'K7QM4XR', 'K7QM4XRPP', 'K7QM4XR0', 'hello there']) expect(readCode(typed)).toBeNull();
  });

  it('are shared with a link that opens the app, the code, and where to get the app', () => {
    const text = inviteMessage('K7QM4XRP', 'https://x.supabase.co');
    expect(text).toContain('https://x.supabase.co/functions/v1/friend/K7QM4XRP');
    expect(text).toContain(shownCode('K7QM4XRP'));
    expect(shownCode('K7QM4XRP')).toBe('K7QM-4XRP');
    expect(text).toContain('testflight.apple.com');
    expect(inviteMessage('K7QM4XRP', undefined)).not.toContain('undefined');
  });
});

describe('invite cards', () => {
  const accept = async () => acceptedDialog({ ok: true, duplicate: false, friend: ada });

  it('ask before becoming friends, and say what friends see', () => {
    const card = inviteDialog({ found: true, name: 'Ada', own: false, alreadyFriends: false }, accept);
    expect(card.title).toBe('Ada');
    expect(card.body).toContain('never see your home');
    expect(card.confirm?.run).toBe(accept);
  });

  it('have nothing to accept for an unknown code, your own, or a friend’s', () => {
    expect(inviteDialog({ found: false }, accept).confirm).toBeUndefined();
    expect(inviteDialog({ found: true, name: 'Me', own: true, alreadyFriends: false }, accept).confirm).toBeUndefined();
    expect(inviteDialog({ found: true, name: 'Ada', own: false, alreadyFriends: true }, accept).confirm).toBeUndefined();
  });

  it('say why a friendship couldn’t be made', () => {
    expect(acceptedDialog({ ok: false, reason: 'too_many_friends', max: 50 })).toMatchObject({ tone: 'bad', body: expect.stringContaining('50') });
    expect(acceptedDialog({ ok: true, duplicate: false, friend: ada }).done).toBe(true);
  });
});

describe('friends on the map', () => {
  it('draw each area and one castle in the friend’s color', () => {
    const land = JSON.parse(friendsLandJson([ada, hidden, landless], 'gold')).features;
    expect(land.map((f: GeoJSON.Feature) => f.properties)).toEqual([
      { id: 'a', color: LOOK_COLORS.teal.border },
      { id: 'a', color: LOOK_COLORS.teal.border },
    ]);
    const castles = JSON.parse(friendsCastlesJson([ada, hidden, landless], 'gold')).features;
    expect(castles).toHaveLength(1);
    expect(castles[0]).toMatchObject({ properties: { id: 'a', name: 'Ada', icon: 'friend-castle-1', look: 1, banner: 'banner-teal', emblem: 'emblem-crown' }, geometry: { coordinates: [19.9, 50.05] } });
  });

  it('fly the banner the friend picked', () => {
    const picked = { ...ada, look: { color: 'rose', emblem: 'moon' } };
    expect(JSON.parse(friendsCastlesJson([picked], 'gold')).features[0].properties).toMatchObject({ color: LOOK_COLORS.rose.border, banner: 'banner-rose', emblem: 'emblem-moon' });
  });

  it('reuse the colors after the last', () => {
    expect(friendColor(hidden, 'gold')).toBe(LOOK_COLORS.coral.border);
  });

  it('say what there is to see', () => {
    expect(kingdomLine(ada, 'acres')).toBe('Ruler Lv 5 · Keep Lv 1 · 10 acres');
    expect(kingdomLine(ada, 'metric')).toBe('Ruler Lv 5 · Keep Lv 1 · 40,500 m²');
    expect(kingdomLine(hidden, 'acres')).toBe('Their kingdom is hidden');
    expect(kingdomLine(landless, 'acres')).toContain('no land yet');
    expect(kingdomLine({ ...ada, kingdom: null }, 'acres')).toBe('Shows on your map by tomorrow');
  });
});
