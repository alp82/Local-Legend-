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
    return { ...row, note: `${t.weeklyCrystalLimit} crystal a week; bought them all`, ready: false };
  }
  if (kind === 'buy_gem' && powers.gemsBoughtThisWeek + 1 > t.weeklyGemLimit) {
    return { ...row, note: `${t.weeklyGemLimit} gems a week; bought them all`, ready: false };
  }
  if (powers.tradeTickets < 1) return { ...row, note: 'No tickets left: hold a surge, or wait for Monday', ready: false };
  const short = missing(balances, give);
  if (short) return { ...row, note: `Missing ${formatResources(short)} · ${tickets}`, ready: false };
  return { ...row, note: `Uses a ticket · ${tickets}`, ready: true };
}

export const SPELL_ORDER: SpellId[] = ['lure', 'scry', 'ward', 'rally', 'farSight'];

export const SPELL_GLYPHS: Record<SpellId, string> = { lure: '🧲', scry: '🔮', ward: '🛡️', rally: '📯', farSight: '👁️' };

/** What a spell does, in the game's words: the sheet's line, without its notes to the designer. */
export function spellEffect(spell: SpellId): string {
  return spell === 'rally' ? 'Your next army marches 25% stronger' : rules.spells[spell].effect.replace(/ \([^)]*\)$/, '');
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
    return { ...row, note: spell === 'farSight' ? 'Cast today: tap to see tomorrow’s detours' : 'Cast today; again tomorrow', ready: spell === 'farSight' };
  }
  if (spell === 'rally' && powers.rallyReady) return { ...row, note: 'Ready: your next army marches with it', ready: false };
  const short = missing(balances, def.cost);
  if (short) return { ...row, note: `Missing ${formatResources(short)}`, ready: false };
  const where =
    SPELL_WHERE[spell] === 'map' ? 'On the map: ✦ Magic' : SPELL_WHERE[spell] === 'detour' ? 'From a detour’s card' : 'Tap to cast';
  return { ...row, note: `${spellEffect(spell)} · ${where}`, ready: true };
}

/** Why the server said no, in words. */
export function refusalText(result: { ok: false; reason: string } & Record<string, unknown>): string {
  switch (result.reason) {
    case 'needs_building':
      return typeof result.required === 'number' ? `That needs Mage Guild level ${result.required}.` : 'That needs its building first.';
    case 'no_tickets':
      return 'No trade tickets left. Hold a surge, or wait for next week’s.';
    case 'weekly_limit':
      return 'That’s this week’s limit. More on Monday.';
    case 'not_enough':
      return `Missing ${formatResources((result.missing ?? {}) as Partial<Resources>)}.`;
    case 'once_a_day':
      return 'Once a day. Again tomorrow.';
    case 'no_offer':
      return 'That detour is gone or already collected.';
    case 'already_close':
      return 'That detour is already as close as Lure can bring it.';
    case 'already_ready':
      return 'Rally is already waiting for your next army.';
    case 'all_placed':
      return 'All your beacons are up. Take one down in the Order of the Dawn to raise it elsewhere.';
    case 'not_visited':
      return `A beacon goes where you walked this week: within ${result.radiusM} m of your walks.`;
    default:
      return 'That didn’t work. Try again.';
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

export const MAP_POWER_TEXT: Record<MapPower, { label: string; aim: string }> = {
  scry: { label: `🔮 Scry · ${formatResources(rules.spells.scry.cost)}`, aim: 'Tap the Mist to see what’s inside, 500 m around' },
  ward: { label: `🛡️ Ward · ${formatResources(rules.spells.ward.cost)}`, aim: 'Tap the middle of the land to keep safe for 7 days' },
  beacon: { label: '🔥 Raise a beacon', aim: 'Tap a place you walked near this week' },
};
