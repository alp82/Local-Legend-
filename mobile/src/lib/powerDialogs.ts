// The words of the cards a spell, a trade, a beacon and moving the castle open
// (components/dialog-card.tsx): what each does, what it costs, and what came of it. Who casts it and where is the screen's business.

import type { Dialog } from '@/components/dialog-card';

import { offerTitle, rewardText } from './detours';
import type { MoveCastleResult } from './home';
import { type MapPower, refusalText, SPELL_GLYPHS, spellEffect, spellRow, tradeGet, tradeRow, tradeTerms } from './powers';
import type { Powers, SpellResult, TradeKind, TradeResult } from './powersApi';
import { type Resources, rules, type SpellId } from './rules.generated';

/** The resource whose picture stands for each kind of chest. */
const REWARD_RESOURCES = { common: 'gold', crystal: 'crystal', gem: 'gems' } as const;

/** A spell's card, with its cost against what the player has. With a `note`, it can't be cast now. */
export function spellDialog(spell: SpellId, powers: Powers, balances: Resources | undefined): Dialog {
  const def = rules.spells[spell];
  const base: Dialog = {
    tone: 'magic',
    kicker: 'Mage Guild',
    glyph: SPELL_GLYPHS[spell],
    title: def.name,
    body: `${spellEffect(spell)}.`,
    cost: def.cost,
    balances,
  };
  if (powers.mageGuildLevel < def.mageGuildLevel) return { ...base, note: `You need Mage Guild level ${def.mageGuildLevel}.` };
  if (spell === 'lure' && powers.lureCastToday) return { ...base, note: 'You’ve cast it today. Try again tomorrow.' };
  if (spell === 'rally' && powers.rallyReady) return { ...base, note: 'Your next army already has it.' };
  const row = balances ? spellRow(spell, powers, balances) : null;
  return row && !row.ready ? { ...base, note: row.note, noteBad: true } : base;
}

/** Tomorrow's detours, as Far Sight shows them. */
export function tomorrowDialog(powers: Powers, done = false): Dialog {
  const offers = powers.tomorrowOffers ?? [];
  return {
    tone: 'magic',
    kicker: 'Far Sight',
    glyph: SPELL_GLYPHS.farSight,
    title: 'Tomorrow’s detours',
    body: offers.length === 0 ? 'None yet. Try again later.' : undefined,
    lines: offers.map((o) => ({
      resource: REWARD_RESOURCES[o.rewardKind],
      title: `${offerTitle(o)}${o.name ? ` at ${o.name}` : ''}`,
      note: `${rewardText(o)} · +${o.addedMin} min`,
    })),
    done,
  };
}

function castLine(r: SpellResult & { ok: true }): string {
  switch (r.spell) {
    case 'lure':
      return `The chest is now ${Math.round(r.offRouteM ?? 0)} m from your route, a +${r.addedMin ?? 0} min detour.`;
    case 'scry':
      return 'You can now see what’s inside.';
    case 'ward':
      return 'The Mist can’t take this land for 7 days.';
    case 'rally':
      return `${spellEffect(r.spell)}.`;
    case 'farSight':
      return 'You can now see tomorrow’s detours.';
  }
}

/** What came of casting a spell. */
export function castDialog(r: SpellResult): Dialog {
  const base = { kicker: 'Mage Guild', glyph: SPELL_GLYPHS[r.spell] };
  if (!r.ok) return { ...base, tone: 'bad', title: 'The spell didn’t work', body: refusalText(r), close: 'Close' };
  if (r.spell === 'farSight') return tomorrowDialog(r.powers, true);
  return { ...base, tone: 'magic', title: `${rules.spells[r.spell].name} cast!`, body: castLine(r), done: true };
}

export function tradeDialog(kind: TradeKind, powers: Powers, balances: Resources): Dialog {
  const row = tradeRow(kind, powers, balances);
  const { give, get } = tradeTerms(kind, powers.tradingPostLevel);
  return { tone: 'gold', kicker: 'Trading Post', resource: tradeGet(kind), title: row.title, cost: give, balances, gain: get, note: row.note, noteBad: !row.ready };
}

/** What came of a trade. */
export function tradedDialog(r: TradeResult): Dialog {
  if (!r.ok) {
    return { tone: 'bad', kicker: 'Trading Post', resource: tradeGet(r.kind), title: 'You can’t trade this', body: refusalText(r), close: 'Close' };
  }
  return {
    tone: 'gold',
    kicker: 'Trading Post',
    glyph: '🤝',
    title: 'Trade done!',
    body: r.capped ? 'Your Treasury was full, so some of it was lost.' : undefined,
    gain: r.get,
    done: true,
  };
}

const BEACON = { tone: 'gold', kicker: 'Order of the Dawn', glyph: '🔥' } as const;
const BEACON_BODY = 'The land around it is safe from the Sunday surge, as long as you walk near it that week.';

/** Placing a beacon, from the Order of the Dawn: the spot is picked on the map. */
export function raiseBeaconDialog(): Dialog {
  return { ...BEACON, title: 'Place a beacon', body: `Pick a place you walked near this week. ${BEACON_BODY}` };
}

/** Taking a beacon down. */
export function removeBeaconDialog(): Dialog {
  return {
    ...BEACON,
    title: 'Remove this beacon?',
    body: 'The land around it is no longer safe. You can place the beacon somewhere else.',
    close: 'Keep it',
  };
}

/** A spell or a beacon aimed at a spot on the map. With a `note`, the spell can't be cast now. */
export function aimDialog(power: MapPower, powers: Powers, balances: Resources | undefined): Dialog {
  if (power === 'beacon') return { ...BEACON, title: 'Place a beacon here?', body: BEACON_BODY };
  return { ...spellDialog(power, powers, balances), title: `Cast ${rules.spells[power].name} here?` };
}

/** What came of raising a beacon. */
export function beaconDialog(r: { ok: true } | ({ ok: false; reason: string } & Record<string, unknown>)): Dialog {
  if (!r.ok) return { ...BEACON, tone: 'bad', title: 'Not here', body: refusalText(r), close: 'Close' };
  return { ...BEACON, title: 'Beacon placed!', body: BEACON_BODY, done: true };
}

const CASTLE = { tone: 'gold', kicker: 'Your castle', glyph: '🏰' } as const;
/** What the map says while it waits for the spot. */
export const CASTLE_AIM = 'Tap your land to move your castle there';

/** Moving the castle to a spot tapped on the map. */
export function moveCastleDialog(): Dialog {
  return {
    ...CASTLE,
    title: 'Move your castle here?',
    body: 'Detours and lairs appear around your castle, and the Mist never takes the land around it.',
    note: 'You can move it once a day.',
  };
}

const CASTLE_STAYS: Record<Extract<MoveCastleResult, { ok: false }>['reason'], Pick<Dialog, 'title' | 'body'>> = {
  no_land: { title: 'Go for a walk first', body: 'Your castle appears on the first land you claim.' },
  not_your_land: { title: 'Not your land yet', body: 'Your castle can only stand on your land. Pick another spot, or walk there first.' },
  once_a_day: { title: 'Already moved today', body: 'You can move it again tomorrow.' },
};

/** What came of moving it. */
export function castleMovedDialog(r: MoveCastleResult): Dialog {
  if (!r.ok) return { ...CASTLE, tone: 'bad', ...(CASTLE_STAYS[r.reason] ?? { title: 'Not here', body: refusalText(r) }), close: 'Close' };
  return {
    ...CASTLE,
    title: 'Castle moved!',
    body: 'Today’s detours moved with it. New lairs appear around it tomorrow.',
    done: true,
  };
}
