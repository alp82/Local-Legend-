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
  if (powers.mageGuildLevel < def.mageGuildLevel) return { ...base, note: `Your mages learn it at Mage Guild level ${def.mageGuildLevel}.` };
  if (spell === 'lure' && powers.lureCastToday) return { ...base, note: 'Cast today. Your mages can cast it again tomorrow.' };
  if (spell === 'rally' && powers.rallyReady) return { ...base, note: 'Already cast: your next army marches with it.' };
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
    body: offers.length === 0 ? 'Nothing yet: walk your usual routes and they’ll appear around them.' : undefined,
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
      return `The detour drifted closer: ${Math.round(r.offRouteM ?? 0)} m from your route now, +${r.addedMin ?? 0} min.`;
    case 'scry':
      return 'The Mist thins there for your eyes. See what it was hiding.';
    case 'ward':
      return 'For 7 days, the Mist can’t take that land.';
    case 'rally':
      return `${spellEffect(r.spell)}.`;
    case 'farSight':
      return 'Tomorrow’s detours are yours to see.';
  }
}

/** What came of casting a spell. */
export function castDialog(r: SpellResult): Dialog {
  const base = { kicker: 'Mage Guild', glyph: SPELL_GLYPHS[r.spell] };
  if (!r.ok) return { ...base, tone: 'bad', title: 'The spell fizzled', body: refusalText(r), close: 'Close' };
  if (r.spell === 'farSight') return tomorrowDialog(r.powers, true);
  return { ...base, tone: 'magic', title: `${rules.spells[r.spell].name} cast!`, body: castLine(r), done: true, close: 'Splendid' };
}

export function tradeDialog(kind: TradeKind, powers: Powers, balances: Resources): Dialog {
  const row = tradeRow(kind, powers, balances);
  const { give, get } = tradeTerms(kind, powers.tradingPostLevel);
  return { tone: 'gold', kicker: 'Trading Post', resource: tradeGet(kind), title: row.title, cost: give, balances, gain: get, note: row.note, noteBad: !row.ready };
}

/** What came of a trade. */
export function tradedDialog(r: TradeResult): Dialog {
  if (!r.ok) {
    return { tone: 'bad', kicker: 'Trading Post', resource: tradeGet(r.kind), title: 'No deal', body: refusalText(r), close: 'Close' };
  }
  return {
    tone: 'gold',
    kicker: 'Trading Post',
    glyph: '🤝',
    title: 'A fine deal!',
    body: r.capped ? 'Your Treasury was full, so some of it was lost.' : 'The merchant tips their hat and loads your cart.',
    gain: r.get,
    done: true,
    close: 'Splendid',
  };
}

const BEACON = { tone: 'gold', kicker: 'Order of the Dawn', glyph: '🔥' } as const;
const BEACON_BODY = 'Land around it is safe from the surge in every week you walk near it.';

/** Raising a beacon, from the Order of the Dawn: the spot is picked on the map. */
export function raiseBeaconDialog(): Dialog {
  return { ...BEACON, title: 'Raise a beacon', body: `Pick a place you walked near this week. ${BEACON_BODY}` };
}

/** Taking a beacon down. */
export function removeBeaconDialog(): Dialog {
  return {
    ...BEACON,
    title: 'Put it out?',
    body: 'The land around it loses its protection. Then you can raise the beacon somewhere else.',
    close: 'Keep it burning',
  };
}

/** A spell or a beacon aimed at a spot on the map. With a `note`, the spell can't be cast now. */
export function aimDialog(power: MapPower, powers: Powers, balances: Resources | undefined): Dialog {
  if (power === 'beacon') return { ...BEACON, title: 'A beacon here?', body: BEACON_BODY };
  return { ...spellDialog(power, powers, balances), title: `${rules.spells[power].name} here?` };
}

/** What came of raising a beacon. */
export function beaconDialog(r: { ok: true } | ({ ok: false; reason: string } & Record<string, unknown>)): Dialog {
  if (!r.ok) return { ...BEACON, tone: 'bad', title: 'Not here', body: refusalText(r), close: 'Close' };
  return { ...BEACON, title: 'The beacon burns!', body: BEACON_BODY, done: true, close: 'Splendid' };
}

const CASTLE = { tone: 'gold', kicker: 'Your castle', glyph: '🏰' } as const;
/** What the map says while it waits for the spot. */
export const CASTLE_AIM = 'Tap your land where your castle should stand';

/** Moving the castle to a spot tapped on the map. */
export function moveCastleDialog(): Dialog {
  return {
    ...CASTLE,
    title: 'Move castle here?',
    body: 'Detours, lairs and scouts all start from your castle, and the Mist never takes the land around it.',
    note: 'You can move it once a day. Today’s open detours come along, and lairs follow tomorrow.',
  };
}

const CASTLE_STAYS: Record<Extract<MoveCastleResult, { ok: false }>['reason'], Pick<Dialog, 'title' | 'body'>> = {
  no_land: { title: 'Walk first', body: 'Your castle rises where your first walk claims land.' },
  not_your_land: { title: 'Not your land yet', body: 'Your castle can only stand on land you’ve walked. Pick a spot in your realm, or walk there first.' },
  once_a_day: { title: 'Already moved today', body: 'Your masons need a rest. You can move it again tomorrow.' },
};

/** What came of moving it. */
export function castleMovedDialog(r: MoveCastleResult): Dialog {
  if (!r.ok) return { ...CASTLE, tone: 'bad', ...(CASTLE_STAYS[r.reason] ?? { title: 'Not here', body: refusalText(r) }), close: 'Close' };
  return {
    ...CASTLE,
    title: 'Castle moved!',
    body: 'Today’s open detours are around it now. Tomorrow’s lairs will be too.',
    done: true,
    close: 'Splendid',
  };
}
