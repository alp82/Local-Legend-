import { describe, expect, it } from '@jest/globals';

import { type News, pickNews } from '../newsApi';

const NEWS: News = {
  mines: [{ id: 'mine:quarry:1:a', subtype: 'quarry', name: 'Old Quarry', lat: 45.5, lng: -73.57, at: '2026-12-09T12:10:00Z' }],
  chests: [{ id: 7, name: 'Planty', rewardKind: 'crystal', reward: { gold: 120, crystal: 2 }, xp: 30, at: '2026-12-09T12:05:00Z' }],
};

describe('pickNews', () => {
  it('announces nothing on the first run, and remembers the week', () => {
    expect(pickNews(NEWS, null)).toEqual({ show: [], seen: ['chest:7', 'mine:mine:quarry:1:a'] });
  });

  it('announces what is new, oldest first', () => {
    const { show, seen } = pickNews(NEWS, []);
    expect(show.map((i) => i.kind)).toEqual(['chest', 'mine']);
    expect(seen).toEqual(['chest:7', 'mine:mine:quarry:1:a']);
  });

  it('announces each thing once, and forgets what left the week', () => {
    expect(pickNews(NEWS, ['chest:7', 'chest:3']).show.map((i) => i.id)).toEqual(['mine:quarry:1:a']);
    expect(pickNews(NEWS, ['chest:7', 'chest:3']).seen).toEqual(['chest:7', 'mine:mine:quarry:1:a']);
  });
});
