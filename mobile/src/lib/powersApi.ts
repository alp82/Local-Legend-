// Contract between the app and what the late buildings do: the Trading Post's trades, the Mage
// Guild's spells and the Order of the Dawn's beacons. The server decides everything; the app
// previews from the rules (lib/powers.ts).
// Server side: supabase/migrations/*_building_powers.sql (get_powers, trade, cast_spell,
// place_beacon, remove_beacon). docs/kingdom.md#trading, #spells and #beacons have the rules.

import { randomUUID } from 'expo-crypto';

import type { DetourOffer } from './detoursApi';
import type { Economy } from './economyApi';
import { client, withRetries } from './kingdomApi';
import type { Resources, SpellId } from './rules.generated';

export type TradeKind = 'buy_crystal' | 'buy_gem' | 'swap_wood' | 'swap_stone' | 'sell_wood' | 'sell_stone' | 'sell_crystal' | 'sell_gem';

/** A circle on the map: a beacon, a Ward or a Scry patch. */
export type Zone = { id: number; lat: number; lng: number };

export type Powers = {
  tradeTickets: number;
  tradingPostLevel: number;
  crystalBoughtThisWeek: number;
  gemsBoughtThisWeek: number;
  mageGuildLevel: number;
  lureCastToday: boolean;
  farSightCastToday: boolean;
  /** Rally is cast and waits for the next army. */
  rallyReady: boolean;
  /** Tomorrow's detour offers, once Far Sight is cast today. */
  tomorrowOffers: DetourOffer[] | null;
  beaconSlots: number;
  beaconRadiusM: number;
  beacons: (Zone & { placedAt: string; visitedThisWeek: boolean })[];
  wards: (Zone & { radiusM: number; until: string })[];
  scries: (Zone & { radiusM: number; until: string })[];
};

export type TradeResult = { kind: TradeKind; economy: Economy; powers: Powers } & (
  | { ok: true; duplicate: boolean; give: Partial<Resources>; get: Partial<Resources>; capped: Partial<Resources> | null; tickets: number }
  | { ok: false; reason: 'needs_building' | 'no_tickets' }
  | { ok: false; reason: 'weekly_limit'; left: number }
  | { ok: false; reason: 'not_enough'; missing: Partial<Resources> }
);

export type SpellResult = { spell: SpellId; economy: Economy; powers: Powers } & (
  | {
      ok: true;
      duplicate: boolean;
      cost: Resources;
      until: string | null;
      radiusM: number | null;
      /** Lure: where the offer moved. */
      offerId?: number;
      offRouteM?: number;
      addedMin?: number;
      /** Far Sight: tomorrow's offers. */
      offers?: DetourOffer[];
    }
  | { ok: false; reason: 'needs_building'; required: number }
  | { ok: false; reason: 'once_a_day' | 'no_offer' | 'already_close' | 'already_ready' }
  | { ok: false; reason: 'not_enough'; missing: Partial<Resources> }
);

export type BeaconResult = { powers: Powers } & (
  | { ok: true; duplicate: boolean; beaconId: number }
  | { ok: false; reason: 'needs_building' }
  | { ok: false; reason: 'all_placed'; slots: number }
  | { ok: false; reason: 'not_visited'; radiusM: number }
);

export async function fetchPowers(): Promise<Powers> {
  return withRetries(async () => {
    const { data, error } = await client().rpc('get_powers');
    if (error) throw error;
    return data as Powers;
  });
}

/** One trade, with one request id across retries. */
export async function trade(kind: TradeKind): Promise<TradeResult> {
  const requestId = randomUUID();
  return withRetries(async () => {
    const { data, error } = await client().rpc('trade', { p_kind: kind, p_request_id: requestId });
    if (error) throw error;
    return data as TradeResult;
  });
}

/** Casts a spell. Scry and Ward need a point; Lure needs one of today's offers. */
export async function castSpell(spell: SpellId, target: { lat?: number; lng?: number; offer?: number } = {}): Promise<SpellResult> {
  const requestId = randomUUID();
  return withRetries(async () => {
    const { data, error } = await client().rpc('cast_spell', {
      p_spell: spell,
      p_request_id: requestId,
      p_lat: target.lat,
      p_lng: target.lng,
      p_offer: target.offer,
    });
    if (error) throw error;
    return data as SpellResult;
  });
}

export async function placeBeacon(lat: number, lng: number): Promise<BeaconResult> {
  const requestId = randomUUID();
  return withRetries(async () => {
    const { data, error } = await client().rpc('place_beacon', { p_lat: lat, p_lng: lng, p_request_id: requestId });
    if (error) throw error;
    return data as BeaconResult;
  });
}

export async function removeBeacon(id: number): Promise<{ ok: boolean; powers: Powers }> {
  return withRetries(async () => {
    const { data, error } = await client().rpc('remove_beacon', { p_id: id });
    if (error) throw error;
    return data as { ok: boolean; powers: Powers };
  });
}
