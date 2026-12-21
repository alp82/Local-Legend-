// Playing without location (docs/map-reveal.md): a new player can pick on the map where their
// kingdom starts. The place stands in for their position until the app knows better: the reveal
// plays there, the first mines and detours are looked for around it, and its streets are painted.
// Land still takes a walk, and a walk takes location.
//
// This file is the pure part; hooks/use-start-place.ts keeps the place on the phone.

import { TIME_ZONE_PLACES } from './timeZonePlaces';

export type LngLat = [lng: number, lat: number];

/** How far out the map opens when only the time zone hints at where the player is. */
export const ROUGH_ZOOM = 5;
/** Closer than this, a place on the map is a neighborhood; further out it's a whole city. */
export const START_MIN_ZOOM = 13;

/** Roughly where a phone is, from its time zone alone: the zone's city, or else its longitude. */
export function roughPlace(timeZone: string | null, offsetMinutes: number): LngLat {
  const slash = timeZone?.indexOf('/') ?? -1;
  const city = timeZone && slash > 0 ? TIME_ZONE_PLACES[timeZone.slice(0, slash)]?.[timeZone.slice(slash + 1)] : undefined;
  // Date.getTimezoneOffset counts minutes behind UTC: 15 degrees west an hour.
  return city ?? [Math.max(-180, Math.min(180, -offsetMinutes / 4)), 30];
}

/** A place read back from the phone's store, or null for anything that isn't one. */
export function parsePlace(raw: string | null): LngLat | null {
  try {
    const v: unknown = JSON.parse(raw ?? 'null');
    if (!Array.isArray(v) || v.length !== 2) return null;
    const [lng, lat] = v;
    return Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 85 ? [lng, lat] : null;
  } catch {
    return null;
  }
}

/** The start button on the map: too far out it zooms in, a few levels at a time. */
export function startStep(zoom: number): { label: string; zoomTo: number | null } {
  if (zoom >= START_MIN_ZOOM) return { label: 'Start here', zoomTo: null };
  return { label: 'Zoom in', zoomTo: Math.min(zoom + 4, START_MIN_ZOOM + 1) };
}
