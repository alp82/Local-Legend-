import { describe, expect, it } from '@jest/globals';

import { aimDialog, beaconDialog, castDialog, castleMovedDialog, moveCastleDialog, spellDialog, tomorrowDialog, tradeDialog, tradedDialog } from '../powerDialogs';
import { spellEffect } from '../powers';
import type { Powers } from '../powersApi';
import { rules, type SpellId } from '../rules.generated';

const powers: Powers = {
  tradeTickets: 1,
  tradingPostLevel: 2,
  crystalBoughtThisWeek: 0,
  gemsBoughtThisWeek: 0,
  mageGuildLevel: 5,
  lureCastToday: false,
  farSightCastToday: false,
  rallyReady: false,
  tomorrowOffers: null,
  beaconSlots: 1,
  beaconRadiusM: 300,
  beacons: [],
  wards: [],
  scries: [],
};
const rich = { gold: 1e6, wood: 1e4, stone: 1e4, crystal: 1e3, gems: 1e3 };
const broke = { gold: 0, wood: 0, stone: 0, crystal: 0, gems: 0 };

describe('spellDialog', () => {
  it('can be cast with the goods in hand: its cost, and no note', () => {
    const d = spellDialog('rally', powers, rich);
    expect(d).toMatchObject({ title: 'Rally', cost: rules.spells.rally.cost });
    expect(d.note).toBeUndefined();
  });

  it('says why it can’t be cast', () => {
    expect(spellDialog('ward', powers, broke)).toMatchObject({ noteBad: true, note: expect.stringContaining('Missing') });
    expect(spellDialog('ward', { ...powers, mageGuildLevel: 0 }, rich).note).toContain(`Mage Guild level ${rules.spells.ward.mageGuildLevel}`);
    expect(spellDialog('lure', { ...powers, lureCastToday: true }, rich).note).toContain('tomorrow');
    expect(spellDialog('rally', { ...powers, rallyReady: true }, rich).note).toContain('already');
  });

  it('describes each spell with the numbers in the sheet', () => {
    const numbers = (text: string) => text.match(/\d+/g) ?? [];
    for (const spell of Object.keys(rules.spells) as SpellId[]) {
      expect(spellEffect(spell)).not.toMatch(/[()_]/);
      if (spell !== 'rally') expect(numbers(spellEffect(spell))).toEqual(numbers(rules.spells[spell].effect));
    }
  });
});

describe('what came of it', () => {
  it('names the spell that was cast, and why one failed', () => {
    expect(castDialog({ ok: true, spell: 'rally', powers } as never)).toMatchObject({ title: 'Rally cast!', done: true });
    const failed = castDialog({ ok: false, spell: 'rally', reason: 'not_enough', missing: { crystal: 2 } } as never);
    expect(failed).toMatchObject({ tone: 'bad', body: 'Missing 2 crystal.' });
    expect(failed.done).toBeUndefined();
  });

  it('turns Far Sight into tomorrow’s detours', () => {
    const offer = { id: 1, rewardKind: 'crystal', name: 'Old Mill', addedMin: 4, reward: { crystal: 1 }, xp: 10 };
    const seen = { ...powers, tomorrowOffers: [offer] } as unknown as Powers;
    expect(castDialog({ ok: true, spell: 'farSight', powers: seen } as never).lines).toHaveLength(1);
    expect(tomorrowDialog(powers).body).toContain('None yet');
  });

  it('shows a trade’s two sides, then its outcome', () => {
    const d = tradeDialog('buy_crystal', powers, rich);
    expect(d.cost).toBeDefined();
    expect(d.gain).toBeDefined();
    expect(d.noteBad).toBe(false);
    expect(tradeDialog('buy_crystal', powers, broke).noteBad).toBe(true);
    expect(tradedDialog({ ok: true, kind: 'buy_crystal', get: { crystal: 3 }, capped: { crystal: 1 } } as never).body).toContain('full');
    expect(tradedDialog({ ok: false, kind: 'buy_crystal', reason: 'no_tickets' } as never).tone).toBe('bad');
  });

  it('asks about the spot for an aimed spell and a beacon', () => {
    expect(aimDialog('scry', powers, rich).title).toBe('Cast Scry here?');
    expect(aimDialog('beacon', powers, rich).title).toBe('Place a beacon here?');
    expect(beaconDialog({ ok: false, reason: 'not_visited', radiusM: 150 }).tone).toBe('bad');
  });
});

describe('moving the castle', () => {
  it('says what moves with it before it does', () => {
    expect(moveCastleDialog()).toMatchObject({ title: 'Move your castle here?', note: expect.stringContaining('once a day') });
  });

  it('celebrates the move, and says why it stayed', () => {
    expect(castleMovedDialog({ ok: true, lat: 0, lng: 0 })).toMatchObject({ done: true, tone: 'gold' });
    for (const reason of ['no_land', 'not_your_land', 'once_a_day'] as const) {
      const d = castleMovedDialog({ ok: false, reason });
      expect(d).toMatchObject({ tone: 'bad', close: 'Close' });
      expect(d.done).toBeUndefined();
    }
    expect(castleMovedDialog({ ok: false, reason: 'once_a_day' }).body).toContain('tomorrow');
  });
});
