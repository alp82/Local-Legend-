// What the map shows for detour offers: titles, labels, and map features. The
// server decides every offer and collection; this only formats them.

import type { DetourOffer, Detours, RewardKind } from './detoursApi';
import { formatResources } from './kingdom';

/** What the chest at the end of a detour is called, by what's inside: supplies are gold, wood and stone. */
export const CHEST_NAMES: Record<RewardKind, string> = {
  common: 'Supply chest',
  crystal: 'Crystal chest',
  gem: 'Gem chest',
};

/** Chest colors by reward kind, matching the resource bar: the chest's glow on the map and its card. */
export const REWARD_COLORS: Record<RewardKind, string> = {
  common: '#E8B23A',
  crystal: '#8FD3F4',
  gem: '#E58FD8',
};

export function offerTitle(offer: Pick<DetourOffer, 'rewardKind'>): string {
  return CHEST_NAMES[offer.rewardKind];
}

/** The pennant label: the time the detour adds, or a check mark once collected. */
export function offerLabel(offer: Pick<DetourOffer, 'addedMin' | 'collectedAt'>): string {
  return offer.collectedAt ? '✓' : `+${offer.addedMin} min`;
}

/** "600 gold, 8 wood, 8 stone · 75 XP". */
export function rewardText(offer: Pick<DetourOffer, 'reward' | 'xp'>): string {
  return `${formatResources(offer.reward)} · ${Math.round(offer.xp)} XP`;
}

const UNNAMED: Record<string, string> = {
  artwork: 'by an artwork',
  monument: 'by a monument',
  viewpoint: 'at a viewpoint',
  attraction: 'by a landmark',
  castle: 'by a castle',
  ruins: 'by ruins',
};

/** Where the offer is, for the card: "at Smok Wawelski", "by an artwork", "on a path". */
export function offerPlace(offer: Pick<DetourOffer, 'name' | 'spotKind' | 'spotSubtype'>): string {
  if (offer.name) return `at ${offer.name}`;
  switch (offer.spotKind) {
    case 'place':
      return UNNAMED[offer.spotSubtype ?? ''] ?? 'by a landmark';
    case 'square':
      return 'on a square';
    case 'path':
      return 'on a path';
    case 'street':
      return 'on a side street';
    default:
      return 'nearby';
  }
}

const MEASURED_FROM: Record<NonNullable<Detours['source']>, string> = {
  home: 'from your castle',
  routes: 'off your usual route',
  recent: 'from a recent walk',
  land: 'from your land',
  position: 'from where you were',
};

/**
 * How far the offer is from what the server placed it around, for the card:
 * "81 m off your usual route", or "81 m from a recent walk" for a player
 * without usual routes yet (docs/detours.md lists the fallbacks).
 */
export function offerDistance(offer: Pick<DetourOffer, 'offRouteM'>, source: Detours['source']): string {
  const meters = `${Math.round(offer.offRouteM)} m`;
  return source ? `${meters} ${MEASURED_FROM[source]}` : `${meters} away`;
}

/** The chest card's line on where it is: "At Smok Wawelski · 81 m off your usual route". */
export function cachePlace(offer: Pick<DetourOffer, 'name' | 'spotKind' | 'spotSubtype' | 'offRouteM'>, source: Detours['source']): string {
  const place = offerPlace(offer);
  return `${place.charAt(0).toUpperCase()}${place.slice(1)} · ${offerDistance(offer, source)}`;
}

/**
 * Offers as map features: a point per offer, and a line from the route to it
 * so the player sees which way to step off. Collected offers stay on the map,
 * faded, until the day ends.
 */
export function detoursJson(offers: DetourOffer[]): string {
  const features: GeoJSON.Feature[] = [];
  for (const o of offers) {
    const collected = o.collectedAt !== null;
    features.push({
      type: 'Feature',
      properties: { kind: 'route', collected },
      geometry: { type: 'LineString', coordinates: [[o.anchor.lng, o.anchor.lat], [o.lng, o.lat]] },
    });
    features.push({
      type: 'Feature',
      properties: {
        id: o.id,
        kind: 'offer',
        label: offerLabel(o),
        icon: collected ? 'cache-collected' : `cache-${o.rewardKind}`,
        color: REWARD_COLORS[o.rewardKind],
        collected,
      },
      geometry: { type: 'Point', coordinates: [o.lng, o.lat] },
    });
  }
  return JSON.stringify({ type: 'FeatureCollection', features });
}
