// What the late buildings offer, from the rules: the Trading Post's trades at its level, the
// Mage Guild's spells and whether each can be cast now, the Order of the Dawn's beacons, and the
// circles beacons, Wards and Scry patches draw on the map. The server
// (supabase/migrations/*_building_powers.sql) has the last word on every one.

import { formatResources, shortfall } from './kingdom';
import type { Powers, TradeKind } from './powersApi';
import { type ResourceId, type Resources, rules, type SpellId } from './rules.generated';

export const TRADES: { kind: TradeKind; title: string }[] = [
  { kind: 'buy_crystal', title: 'Buy 3 crystal' },
  { kind: 'buy_gem', title: 'Buy a gem' },
  { kind: 'swap_wood', title: 'Wood for stone' },
  { kind: 'swap_stone', title: 'Stone for wood' },
  { kind: 'sell_wood', title: 'Sell 20 wood' },
  { kind: 'sell_stone', title: 'Sell 20 stone' },
  { kind: 'sell_crystal', title: 'Sell a crystal' },
  { kind: 'sell_gem', title: 'Sell a gem' },
];

/** What a trade takes and gives at a Trading Post level (private.trade_terms on the server). */
export function tradeTerms(kind: TradeKind, level: number): { give: Partial<Resources>; get: Partial<Resources> } {
  const t = rules.trading.levels[Math.max(1, Math.min(level, rules.trading.levels.length)) - 1];
  switch (kind) {
    case 'buy_crystal':
      return { give: { gold: t.buy3CrystalGold }, get: { crystal: 3 } };
    case 'buy_gem':
      return { give: { gold: t.buy1GemGold }, get: { gems: 1 } };
    case 'swap_wood':
      return { give: { wood: t.swapGive }, get: { stone: t.swapGet } };
    case 'swap_stone':
      return { give: { stone: t.swapGive }, get: { wood: t.swapGet } };
    case 'sell_wood':
      return { give: { wood: 20 }, get: { gold: t.sell20MaterialGold } };
    case 'sell_stone':
      return { give: { stone: 20 }, get: { gold: t.sell20MaterialGold } };
    case 'sell_crystal':
      return { give: { crystal: 1 }, get: { gold: t.sell1CrystalGold } };
    case 'sell_gem':
      return { give: { gems: 1 }, get: { gold: t.sell1GemGold } };
  }
}

/** The resource a trade is for: its picture stands for the trade. */
export function tradeGet(kind: TradeKind): ResourceId {
  return Object.keys(tradeTerms(kind, 1).get)[0] as ResourceId;
}

const ZERO: Resources = { gold: 0, wood: 0, stone: 0, crystal: 0, gems: 0 };

function missing(balances: Resources, cost: Partial<Resources>): Partial<Resources> | null {
  return shortfall(balances, { ...ZERO, ...cost });
}

export type TradeRow = { kind: TradeKind; title: string; give: string; get: string; note: string; ready: boolean };

/** A trade's row on the Trading Post's screen. */
export function tradeRow(kind: TradeKind, powers: Powers, balances: Resources): TradeRow {
  const def = TRADES.find((t) => t.kind === kind)!;
  const level = powers.tradingPostLevel;
  const { give, get } = tradeTerms(kind, level);
  const t = rules.trading.levels[Math.max(1, level) - 1];
  const row = { kind, title: def.title, give: formatResources(give), get: formatResources(get) };
  const tickets = `${powers.tradeTickets} ticket${powers.tradeTickets === 1 ? '' : 's'} left`;
  if (kind === 'buy_crystal' && powers.crystalBoughtThisWeek + 3 > t.weeklyCrystalLimit) {
    return { ...row, note: `You’ve bought this week’s ${t.weeklyCrystalLimit} crystal`, ready: false };
  }
  if (kind === 'buy_gem' && powers.gemsBoughtThisWeek + 1 > t.weeklyGemLimit) {
    return { ...row, note: `You’ve bought this week’s ${t.weeklyGemLimit} gems`, ready: false };
  }
  if (powers.tradeTickets < 1) return { ...row, note: 'No tickets left. You get more on Monday.', ready: false };
  const short = missing(balances, give);
  if (short) return { ...row, note: `Missing ${formatResources(short)} · ${tickets}`, ready: false };
  return { ...row, note: `Uses a ticket · ${tickets}`, ready: true };
}

export const SPELL_ORDER: SpellId[] = ['lure', 'scry', 'ward', 'rally', 'farSight'];

export const SPELL_GLYPHS: Record<SpellId, string> = { lure: '🧲', scry: '🔮', ward: '🛡️', rally: '📯', farSight: '👁️' };

/** What a spell does, in the app's words (docs/words.md); the sheet's own lines are notes for the designer. */
const SPELL_EFFECTS: Record<SpellId, string> = {
  lure: 'Moves a chest up to 300 m closer to your route',
  scry: 'Shows what’s inside a 500 m patch of Mist',
  ward: 'Keeps one area safe from the Mist for 7 days',
  rally: 'Gives your next army 25% more Attack',
  farSight: 'Shows tomorrow’s detours',
};

export function spellEffect(spell: SpellId): string {
  return SPELL_EFFECTS[spell];
}

/** Where a spell is cast: here on its row, on the map, or from a detour's card. */
export const SPELL_WHERE: Record<SpellId, 'here' | 'map' | 'detour'> = {
  lure: 'detour',
  scry: 'map',
  ward: 'map',
  rally: 'here',
  farSight: 'here',
};

export type SpellRow = { spell: SpellId; title: string; glyph: string; cost: string; note: string; ready: boolean };

/** A spell's row on the Mage Guild's screen: what it costs and whether it can be cast now. */
export function spellRow(spell: SpellId, powers: Powers, balances: Resources): SpellRow {
  const def = rules.spells[spell];
  const row = { spell, title: def.name, glyph: SPELL_GLYPHS[spell], cost: formatResources(def.cost) };
  if (powers.mageGuildLevel < def.mageGuildLevel) {
    return { ...row, note: `Mage Guild level ${def.mageGuildLevel} · ${spellEffect(spell)}`, ready: false };
  }
  if ((spell === 'lure' && powers.lureCastToday) || (spell === 'farSight' && powers.farSightCastToday)) {
    return { ...row, note: spell === 'farSight' ? 'Cast today. Tap to see tomorrow’s detours.' : 'Cast today. Try again tomorrow.', ready: spell === 'farSight' };
  }
  if (spell === 'rally' && powers.rallyReady) return { ...row, note: 'Cast. Your next army gets it.', ready: false };
  const short = missing(balances, def.cost);
  if (short) return { ...row, note: `Missing ${formatResources(short)}`, ready: false };
  const where =
    SPELL_WHERE[spell] === 'map' ? 'cast it on the map' : SPELL_WHERE[spell] === 'detour' ? 'cast it on a detour' : null;
  return { ...row, note: where ? `${spellEffect(spell)} · ${where}` : spellEffect(spell), ready: true };
}

/** Why the server said no, in words. */
export function refusalText(result: { ok: false; reason: string } & Record<string, unknown>): string {
  switch (result.reason) {
    case 'needs_building':
      return typeof result.required === 'number' ? `You need Mage Guild level ${result.required}.` : 'You need its building first.';
    case 'no_tickets':
      return 'No trade tickets left. You get more on Monday.';
    case 'weekly_limit':
      return 'You’ve reached this week’s limit. Try again on Monday.';
    case 'not_enough':
      return `Missing ${formatResources((result.missing ?? {}) as Partial<Resources>)}.`;
    case 'once_a_day':
      return 'You can do this once a day. Try again tomorrow.';
    case 'no_offer':
      return 'This chest is gone or already open.';
    case 'already_close':
      return 'This chest can’t come any closer.';
    case 'already_ready':
      return 'Your next army already has it.';
    case 'all_placed':
      return 'You’ve placed all your beacons. Remove one in the Order of the Dawn first.';
    case 'not_visited':
      return `Pick a place within ${result.radiusM} m of where you walked this week.`;
    default:
      return 'Something went wrong. Try again.';
  }
}

/** A circle as a closed GeoJSON ring of n points, radiusM around a point. */
export function circleRing(lat: number, lng: number, radiusM: number, n = 48): [number, number][] {
  const dLat = radiusM / 111_320;
  const dLng = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180));
  const ring: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = (2 * Math.PI * (i % n)) / n;
    ring.push([lng + dLng * Math.sin(a), lat + dLat * Math.cos(a)]);
  }
  return ring;
}

/** Beacons, Wards and Scry patches for the map: polygons with a `kind` the layer colors by. */
export function zonesJson(powers: Powers | null): string {
  if (!powers) return JSON.stringify({ type: 'FeatureCollection', features: [] });
  const zone = (kind: 'beacon' | 'ward' | 'scry', z: { id: number; lat: number; lng: number }, r: number, faded = false) => ({
    type: 'Feature',
    properties: { kind, id: z.id, faded },
    geometry: { type: 'Polygon', coordinates: [circleRing(z.lat, z.lng, r)] },
  });
  return JSON.stringify({
    type: 'FeatureCollection',
    features: [
      ...powers.scries.map((z) => zone('scry', z, z.radiusM)),
      ...powers.wards.map((z) => zone('ward', z, z.radiusM)),
      ...powers.beacons.map((z) => zone('beacon', z, powers.beaconRadiusM, !z.visitedThisWeek)),
    ],
  });
}

/** The map's ✦ Magic choices: what can be aimed at a point now. */
export type MapPower = 'scry' | 'ward' | 'beacon';

export function mapPowers(powers: Powers | null): MapPower[] {
  if (!powers) return [];
  const out: MapPower[] = [];
  if (powers.mageGuildLevel >= rules.spells.scry.mageGuildLevel) out.push('scry');
  if (powers.mageGuildLevel >= rules.spells.ward.mageGuildLevel) out.push('ward');
  if (powers.beaconSlots > 0) out.push('beacon');
  return out;
}

/** Each one's button in the castle's panel, and what the map asks for once it's picked. */
export const MAP_POWER_TEXT: Record<MapPower, { label: string; glyph: string; cost?: string; aim: string }> = {
  scry: { label: 'Scry', glyph: SPELL_GLYPHS.scry, cost: formatResources(rules.spells.scry.cost), aim: 'Tap the Mist to see what’s inside' },
  ward: { label: 'Ward', glyph: SPELL_GLYPHS.ward, cost: formatResources(rules.spells.ward.cost), aim: 'Tap the land you want to keep safe' },
  beacon: { label: 'Place a beacon', glyph: '🔥', aim: 'Tap a place you walked near this week' },
};
