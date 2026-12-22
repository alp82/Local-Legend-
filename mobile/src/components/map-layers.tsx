// The game overlays drawn on the base map. Each source is its own memoized component and
// takes its GeoJSON as a pre-serialized string, so unrelated map-screen renders (reveal
// animation ticks, banners, buttons) neither re-serialize nor resend large data (the
// 50 km² fake realm's fog is ~2.7 MB of JSON).
//
// Mount order is draw order (each layer is appended on top of the base style), so the
// map screen renders them bottom to top:
//   base map → Legend map (components/legend-map-layer.tsx: its parchment ground, the painting
//   and the names, pinned under the parchment) →
//   parchment → Mist (its base, textures and distance bands) → the closing Mist's front (map
//   reveal) → reveal → territory border → alignment grid → home castle → sites → "?" marks →
//   detour offers → track → the hero (components/hero-map-marker.tsx, a native view over the map,
//   always on top; the phone's own location dot only with the Debug screen's switch).
//
// Zoom behavior runs natively through `interpolate`/`step` on ['zoom']: below about z14.5
// the street map fades into parchment (0.9 opaque at z13), the inked border thickens, and
// site icons shrink and stop overlapping.
import { GeoJSONSource, Images, Layer, type PressEventWithFeatures } from '@maplibre/maplibre-react-native';
import { memo, useEffect, useRef, useState } from 'react';
import { AppState, type ImageRequireSource, type NativeSyntheticEvent } from 'react-native';

import type { MistLevel } from '@/lib/debugSettings';
import { type Emblem, LOOK_COLORS, type LookColor, type Trail, type TrailId, TRAILS } from '@/lib/look';
import { mineForSite, mineLook } from '@/lib/mines';

import { BANNER_FOOT, BANNER_SCALE, BANNERS, EMBLEM_ART, MINE_FLAGS } from './banner-art';
import { OVERLAY_ICONS } from './overlay-icons';

/** The Mist's deep purple-blue. */
export const FOG_COLOR = '#282462';
/**
 * The base Mist's opacity, over all unclaimed land: what it is at the claimed border, where
 * the land just past it stays readable. Its clouds bring it to about 60%; the distance bands
 * (lib/mistBands.ts) thicken it to solid 200 m out.
 */
export const MIST_NEAR_OPACITY = 0.55;
export const PARCHMENT = '#eadcb4';
const INK = '#3d2b1f';
/** Parchment starts fading in below this zoom… */
const FADE_START = 14.5;
/** …and is fully in (0.9) at this one. */
const FADE_END = 13;

export const WORLD = JSON.stringify({
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [-180, -85.0511],
        [180, -85.0511],
        [180, 85.0511],
        [-180, 85.0511],
        [-180, -85.0511],
      ],
    ],
  },
});

/** The base Mist's flat color, scaled by `k` (0..1) for the reveal fade. */
function baseOpacity(level: MistLevel, k = 1): number {
  return level === 'off' ? 0 : (level === 'full' ? 1 : MIST_NEAR_OPACITY) * k;
}

/** The base clouds over all unclaimed land; the bands add more further out. */
const CLOUDS = 0.45;

/**
 * The Mist's textures, repeated over all unclaimed land (scripts/generate-mist-texture.mjs):
 * layered clouds, and two tiles of swirling wisps with faint gold specks that the map
 * cross-fades slowly so the Mist drifts and the specks glimmer.
 */
const MIST_IMAGES = {
  'mist-clouds': require('@/assets/overlays/mist-clouds.png'),
  'mist-swirl-a': require('@/assets/overlays/mist-swirl-a.png'),
  'mist-swirl-b': require('@/assets/overlays/mist-swirl-b.png'),
};

/** One sweep of the swirl cross-fade. The map tweens it natively; JS only flips the target. */
const DRIFT_MS = 9000;
const SWIRL_HIGH = 0.85;
const SWIRL_LOW = 0.2;

/** Flips every DRIFT_MS while `on` and the app is in front. */
function useDrift(on: boolean): boolean {
  const [phase, setPhase] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') setPhase((p) => !p);
    }, DRIFT_MS);
    return () => clearInterval(timer);
  }, [on]);
  return phase;
}

/**
 * Marker auras: each kind of thing on the map gets its own light, so chests, lairs and mines
 * read apart at a glance. A chest glows in its cache's color and pulses quickly, a lair pulses
 * slowly with red light at the front of its base, a mine stands in gold light at the front of its
 * base and flies the player's flag once captured, as the castle stands in a ring of gold. The map
 * tweens each pulse natively; JS only flips the target.
 */
const CHEST_PULSE_MS = 1100;
const LAIR_PULSE_MS = 1900;
/** A place still under the Mist breathes slowly: a soft light that brightens and dims. */
const SITE_GLOW = '#FFD98A';
const LAIR_RED = '#E0342B';

// The helpers below build MapLibre expressions from stops. Their types can't follow a spread, so
// they return never, which every paint property accepts.

/** A radius (or width) that follows the zoom: [zoom, value] stops, times k. */
function byZoom(stops: [number, number][], k = 1, curve: unknown = ['linear']): never {
  return ['interpolate', curve, ['zoom'], ...stops.flatMap(([z, v]) => [z, v * k])] as never;
}

/** The y offset that lifts a glow from a bottom-anchored icon's foot to its middle. */
function lift(stops: [number, number][]): never {
  return ['interpolate', ['linear'], ['zoom'], ...stops.flatMap(([z, v]) => [z, ['literal', [0, -v]]])] as never;
}

/** Flips every `ms` while the app is in front: the beat of a marker's pulse. */
function usePulse(ms: number): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') setOn((p) => !p);
    }, ms);
    return () => clearInterval(timer);
  }, [ms]);
  return on;
}

/**
 * Parchment over the street map when zoomed out, for when there's no painted land under the
 * overlays (no Legend map). Off when there is: the painted land keeps its look at every zoom.
 * Stays mounted either way, since the Legend map's layers go under it.
 */
export const ParchmentLayer = memo(function ParchmentLayer({ off }: { off: boolean }) {
  return (
    <GeoJSONSource id="parchment" data={WORLD}>
      <Layer
        type="fill"
        id="parchment-fill"
        maxzoom={FADE_START + 0.5}
        paint={{
          'fill-color': PARCHMENT,
          'fill-opacity': off ? 0 : ['interpolate', ['linear'], ['zoom'], FADE_END, 0.9, FADE_START, 0],
        }}
      />
    </GeoJSONSource>
  );
});

// Draw order, bottom to top: the base Mist's color (exact to the claimed border), the bands'
// color under its textures (beforeId), the base clouds and swirls, then the bands' clouds.
// Every layer stays mounted and the Mist level only changes opacities: switching a layer's
// paint between a color and a pattern in place isn't reliable.
export const FogLayer = memo(function FogLayer({ data, bands, level }: { data: string; bands: string; level: MistLevel }) {
  const on = level !== 'off';
  const phase = useDrift(on);
  const drift = { duration: DRIFT_MS, delay: 0 };
  const swirl = (high: boolean) => (on ? (high ? SWIRL_HIGH : SWIRL_LOW) : 0);
  // The bands only shape the High Mist: the Full Mist is solid everywhere.
  const banded = level === 'high';
  return (
    <>
      <Images images={MIST_IMAGES} />
      <GeoJSONSource id="fog" data={data}>
        <Layer type="fill" id="fog-fill" paint={{ 'fill-color': FOG_COLOR, 'fill-opacity': baseOpacity(level) }} />
        <Layer
          type="fill"
          id="fog-clouds"
          paint={{ 'fill-pattern': 'mist-clouds', 'fill-opacity': on ? (level === 'full' ? 0.9 : CLOUDS) : 0 }}
        />
        <Layer
          type="fill"
          id="fog-swirl-a"
          paint={{ 'fill-pattern': 'mist-swirl-a', 'fill-opacity': swirl(phase), 'fill-opacity-transition': drift }}
        />
        <Layer
          type="fill"
          id="fog-swirl-b"
          paint={{ 'fill-pattern': 'mist-swirl-b', 'fill-opacity': swirl(!phase), 'fill-opacity-transition': drift }}
        />
      </GeoJSONSource>
      {/* Each band's `t` is how much it thickens the Mist: its color under the textures, more clouds over them.
          No antialiasing: neighboring bands share edges, and antialiased edges would show as seams. */}
      <GeoJSONSource id="mist-bands" data={bands}>
        <Layer
          type="fill"
          id="mist-band-fill"
          beforeId="fog-clouds"
          paint={{ 'fill-antialias': false, 'fill-color': FOG_COLOR, 'fill-opacity': banded ? ['get', 't'] : 0 }}
        />
        <Layer
          type="fill"
          id="mist-band-clouds"
          paint={{ 'fill-antialias': false, 'fill-pattern': 'mist-clouds', 'fill-opacity': banded ? ['*', 0.9, ['get', 't']] : 0 }}
        />
      </GeoJSONSource>
    </>
  );
});

/**
 * The front of the Mist closing in during the map reveal (lib/mapReveal.ts, `curtain`): bands
 * just past the clear circle around the player, each thickening the Mist by its `t`, so it rolls
 * in as a wall. The Mist itself is the FogLayer, drawn with the curtain's shape meanwhile.
 */
export const MistFrontLayer = memo(function MistFrontLayer({ data, level }: { data: string; level: MistLevel }) {
  const on = level !== 'off';
  return (
    <GeoJSONSource id="mist-front" data={data}>
      <Layer type="fill" id="mist-front-fill" paint={{ 'fill-antialias': false, 'fill-color': FOG_COLOR, 'fill-opacity': on ? ['get', 't'] : 0 }} />
      <Layer
        type="fill"
        id="mist-front-clouds"
        paint={{ 'fill-antialias': false, 'fill-pattern': 'mist-clouds', 'fill-opacity': on ? ['*', 1.6, ['get', 't']] : 0 }}
      />
    </GeoJSONSource>
  );
});

const REVEAL_MS = 1800;

/**
 * Land that just opened, covered by Mist that fades away over REVEAL_MS from when `data` changes.
 * It ticks by itself, so a fade doesn't render the whole map screen 20 times a second.
 */
export const RevealLayer = memo(function RevealLayer({ data, level }: { data: string; level: MistLevel }) {
  const [tick, setTick] = useState({ data, k: 0 });
  // New data starts covered, before its first tick.
  const k = tick.data === data ? tick.k : 1;
  const first = useRef(data);
  useEffect(() => {
    if (data === first.current) return;
    const start = Date.now();
    const timer = setInterval(() => {
      const t = Math.min(1, (Date.now() - start) / REVEAL_MS);
      setTick({ data, k: (1 - t) ** 2 });
      if (t >= 1) clearInterval(timer);
    }, 50);
    return () => clearInterval(timer);
  }, [data]);
  return (
    <GeoJSONSource id="reveal" data={data}>
      <Layer type="fill" id="reveal-fill" paint={{ 'fill-color': FOG_COLOR, 'fill-opacity': baseOpacity(level, k) }} />
      <Layer
        type="fill"
        id="reveal-clouds"
        paint={{ 'fill-pattern': 'mist-clouds', 'fill-opacity': level === 'off' ? 0 : (level === 'full' ? 0.9 : CLOUDS) * k }}
      />
    </GeoJSONSource>
  );
});

export const TerritoryLayer = memo(function TerritoryLayer({ data, color }: { data: string; color: LookColor }) {
  return (
    <GeoJSONSource id="claimed" data={data}>
      {/* A soft glow in the kingdom's color along the border, half over the land and half over the Mist. */}
      <Layer
        type="line"
        id="claimed-edge"
        layout={{ 'line-join': 'round' }}
        paint={{
          'line-color': LOOK_COLORS[color].border,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 3, 15, 8, 18, 16],
          'line-blur': ['interpolate', ['linear'], ['zoom'], 12, 3, 15, 7, 18, 14],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], FADE_END, 0.45, FADE_START, 0.8],
        }}
      />
      {/* Inked border, bold when zoomed out. */}
      <Layer
        type="line"
        id="claimed-border"
        layout={{ 'line-join': 'round' }}
        paint={{
          'line-color': INK,
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, FADE_END, 4, FADE_START, 2, 17, 1.2],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], FADE_END, 0.95, 17, 0.6],
        }}
      />
    </GeoJSONSource>
  );
});

/** Debug: zoom-21 claim cell outlines, to check overlays line up with streets and land. */
export const GridLayer = memo(function GridLayer({ data }: { data: string }) {
  return (
    <GeoJSONSource id="cell-grid" data={data}>
      <Layer
        type="line"
        id="cell-grid-line"
        minzoom={17}
        paint={{ 'line-color': '#d0006f', 'line-width': 0.6, 'line-opacity': 0.75 }}
      />
    </GeoJSONSource>
  );
});

/**
 * The castle and painted mines are part of the map from street zoom (MAP_SCALE_FROM, where their
 * sizes are set): they double in size with each zoom level, like the streets, up to MAP_SCALE_TO.
 * Zoomed out they stay markers big enough to spot over the land and the Mist: AT_START of their
 * street-zoom size at MAP_SCALE_START, AT_FAR at zoom 11, growing smoothly in between. They turn
 * with the map when it's rotated, but stand upright when it's tilted.
 */
const MAP_SCALE_START = 14;
const MAP_SCALE_FROM = 16;
const MAP_SCALE_TO = 19;
const GROWTH = 2 ** (MAP_SCALE_TO - MAP_SCALE_FROM);
/** Share of the street-zoom size at MAP_SCALE_START: the castle about 40 dp across, a mine about 37. */
const AT_START = 0.6;
/** Share at zoom 11, the farthest the markers are drawn at. */
const AT_FAR = 0.5;

/** Full resolution (about 190 dp at 1x), so it stays sharp as the map draws it larger. */
const HOME_ICONS = {
  'home-castle-1': require('@/assets/map/home-castle-1.png'),
  'home-castle-2': require('@/assets/map/home-castle-2.png'),
  'home-castle-3': require('@/assets/map/home-castle-3.png'),
  'home-castle-1-glow': require('@/assets/map/home-castle-1-glow.png'),
  'home-castle-2-glow': require('@/assets/map/home-castle-2-glow.png'),
  'home-castle-3-glow': require('@/assets/map/home-castle-3-glow.png'),
};

/**
 * The gold light around the castle's base and a mine's (scripts/generate-map-paint.mjs). Each is
 * drawn on its art's canvas grown by a margin: the castle's below it (GLOW_PAD_BOTTOM px), so
 * its glow is drawn at the castle's size, shifted down by that margin to line up; a mine's on
 * all sides, so the mine's own center anchor lines it up. A mine's flag is on the same canvas.
 */
const GLOW_PAD_BOTTOM = 24;
/** The glows breathe slowly. */
const GLOW_PULSE_MS = 2200;

/**
 * A soft gold beacon behind the castle and the mines while they're small: bright when zoomed out
 * over the land and the Mist, gone by street zoom, where the paintings are large enough.
 */
const BEACON = '#FFD34D';
/** The beacon's opacity: k (a number, or an expression on the feature) zoomed out, fading to none. */
function beaconOpacity(k: unknown): never {
  // A zoom curve may only be the outermost expression, so k goes into each stop.
  return ['interpolate', ['linear'], ['zoom'], 11, k, 15, ['*', 0.7, k], 16.5, 0] as never;
}

/** The castle's size: a small marker far out, part of the map from street zoom. */
const castleSize = (k: number) => ['interpolate', ['exponential', 2], ['zoom'], 11, k * AT_FAR, MAP_SCALE_START, k * AT_START, MAP_SCALE_FROM, k, MAP_SCALE_TO, k * GROWTH] as never;
const CASTLE_SIZE = castleSize(0.34);

/**
 * Every banner and emblem, for the player's castle and their friends'. The FriendsLayer loads them for
 * both, because it's always on the map: a layer that leaves takes its images with it.
 */
const BANNER_ICONS: Record<string, ImageRequireSource> = {
  ...Object.fromEntries(Object.entries(BANNERS).map(([id, art]) => [`banner-${id}`, art])),
  ...Object.fromEntries(Object.entries(EMBLEM_ART).map(([id, art]) => [`emblem-${id}`, art])),
};

/** A banner on the map: standing beside its castle, growing and turning with it. */
const WITH_CASTLE = {
  'icon-anchor': 'bottom',
  'icon-size': castleSize(0.34 * BANNER_SCALE),
  'icon-rotation-alignment': 'map',
  'icon-pitch-alignment': 'viewport',
  'icon-allow-overlap': true,
  'icon-ignore-placement': true,
} as const;

/** Where the banner's foot goes, as an icon-offset: the map multiplies those by the icon's size. */
const bannerFoot = (look: 1 | 2 | 3): [number, number] => [BANNER_FOOT[look][0] / BANNER_SCALE, BANNER_FOOT[look][1] / BANNER_SCALE];

/**
 * The player's home as their castle (the Keep's painting, at the `look` of its level), standing on
 * the home point. A marker when zoomed out, part of the map from street zoom (MAP_SCALE_FROM), and
 * always drawn, with their banner beside it. A tap on the castle opens its panel; its light is a source of its own, so the glow
 * around it isn't part of the button. A mine, a chest or a lair over it wins the tap (they're drawn
 * above), and without `onPress` it goes to the map, for when the player is aiming there.
 */
export const HomeLayer = memo(function HomeLayer({
  lng,
  lat,
  look,
  color,
  emblem,
  onPress,
}: {
  lng: number;
  lat: number;
  look: 1 | 2 | 3;
  color: LookColor;
  emblem: Emblem;
  onPress?: () => void;
}) {
  const data = JSON.stringify({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [lng, lat] } });
  const beat = usePulse(GLOW_PULSE_MS);
  return (
    <>
      <Images images={HOME_ICONS} />
      <GeoJSONSource id="home-light" data={data}>
        {/* The beacon, raised to the middle of the castle (its anchor is its foot). */}
        <Layer
          type="circle"
          id="home-beacon"
          maxzoom={16.5}
          paint={{
            'circle-radius': byZoom([[11, 30], [14, 38], [16, 50]], beat ? 1.1 : 0.95),
            'circle-radius-transition': { duration: GLOW_PULSE_MS, delay: 0 },
            'circle-color': BEACON,
            'circle-blur': 0.75,
            'circle-opacity': beaconOpacity(beat ? 0.75 : 0.5),
            'circle-opacity-transition': { duration: GLOW_PULSE_MS, delay: 0 },
            'circle-translate': lift([[11, 12], [14, 18], [16, 28]]),
            'circle-pitch-alignment': 'viewport',
          }}
        />
        {/* A ring of gold light around the castle's base, under the castle. */}
        <Layer
          type="symbol"
          id="home-castle-glow"
          layout={{
            'icon-image': `home-castle-${look}-glow`,
            'icon-anchor': 'bottom',
            'icon-size': CASTLE_SIZE,
            'icon-offset': [0, GLOW_PAD_BOTTOM],
            'icon-rotation-alignment': 'map',
            'icon-pitch-alignment': 'viewport',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          }}
          paint={{ 'icon-opacity': beat ? 1 : 0.6, 'icon-opacity-transition': { duration: GLOW_PULSE_MS, delay: 0 } }}
        />
      </GeoJSONSource>
      <GeoJSONSource
        id="home"
        data={data}
        hitbox={{ top: 28, right: 18, bottom: 10, left: 18 }}
        onPress={
          onPress &&
          ((e: NativeSyntheticEvent<PressEventWithFeatures>) => {
            e.stopPropagation();
            onPress();
          })
        }>
        <Layer
          type="symbol"
          id="home-castle"
          layout={{
            'icon-image': `home-castle-${look}`,
            'icon-anchor': 'bottom',
            // Grows with the map, doubling each zoom level like the streets around it (about 50 m
            // across); a small marker further out.
            'icon-size': CASTLE_SIZE,
            'icon-rotation-alignment': 'map',
            'icon-pitch-alignment': 'viewport',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'text-field': ['step', ['zoom'], '', 14, 'Home'],
            'text-font': ['Noto Sans Bold'],
            'text-size': 12,
            'text-anchor': 'top',
            'text-offset': [0, 0.2],
            'text-optional': true,
          }}
          paint={{ 'text-color': INK, 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 }}
        />
        <Layer type="symbol" id="home-banner" layout={{ ...WITH_CASTLE, 'icon-image': `banner-${color}`, 'icon-offset': bannerFoot(look) }} />
        <Layer type="symbol" id="home-emblem" layout={{ ...WITH_CASTLE, 'icon-image': `emblem-${emblem}`, 'icon-offset': bannerFoot(look) }} />
      </GeoJSONSource>
    </>
  );
});

/** Where a friend's banner stands, by their castle's look. */
const FRIEND_BANNER_FOOT = ['match', ['get', 'look'], 3, ['literal', bannerFoot(3)], 2, ['literal', bannerFoot(2)], ['literal', bannerFoot(1)]] as never;

/** The same castles for friends', without the player's gold light. */
const FRIEND_CASTLES = {
  'friend-castle-1': require('@/assets/map/home-castle-1.png'),
  'friend-castle-2': require('@/assets/map/home-castle-2.png'),
  'friend-castle-3': require('@/assets/map/home-castle-3.png'),
};

/**
 * Friends' kingdoms (docs/friends.md), over the Mist: each one's land in a light wash of their color
 * with a dashed border, so it's never taken for the player's own, and their castle in the middle of
 * it on a disc of that color, with their banner and name. What lies under the Mist there stays hidden. Only the
 * castle can be tapped, so the land never gets in the way of what's on it.
 */
export const FriendsLayer = memo(function FriendsLayer({
  land,
  castles,
  onPress,
}: {
  land: string;
  castles: string;
  onPress: (feature: GeoJSON.Feature) => void;
}) {
  const color = ['get', 'color'] as never;
  return (
    <>
      <Images images={FRIEND_CASTLES} />
      <Images images={BANNER_ICONS} />
      <GeoJSONSource id="friends-land" data={land}>
        <Layer type="fill" id="friends-fill" paint={{ 'fill-color': color, 'fill-opacity': 0.2 }} />
        <Layer
          type="line"
          id="friends-edge"
          layout={{ 'line-join': 'round' }}
          paint={{
            'line-color': color,
            'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2, 15, 3, 18, 4],
            'line-dasharray': [2, 1.4],
            'line-opacity': 0.95,
          }}
        />
      </GeoJSONSource>
      <GeoJSONSource
        id="friends-castles"
        data={castles}
        hitbox={{ top: 28, right: 18, bottom: 10, left: 18 }}
        onPress={(e: NativeSyntheticEvent<PressEventWithFeatures>) => {
          e.stopPropagation();
          const feature = e.nativeEvent.features[0];
          if (feature) onPress(feature);
        }}>
        <Layer
          type="circle"
          id="friends-disc"
          paint={{
            'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 11, 9, MAP_SCALE_FROM, 23, MAP_SCALE_TO, 23 * GROWTH],
            'circle-color': color,
            'circle-opacity': 0.55,
            'circle-stroke-color': color,
            'circle-stroke-width': 2,
            'circle-pitch-alignment': 'map',
          }}
        />
        <Layer
          type="symbol"
          id="friends-castle"
          layout={{
            'icon-image': ['get', 'icon'],
            'icon-anchor': 'bottom',
            'icon-size': CASTLE_SIZE,
            'icon-rotation-alignment': 'map',
            'icon-pitch-alignment': 'viewport',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'text-field': ['get', 'name'],
            'text-font': ['Noto Sans Bold'],
            'text-size': 13,
            'text-anchor': 'top',
            'text-offset': ['interpolate', ['exponential', 2], ['zoom'], MAP_SCALE_FROM, ['literal', [0, 0.6]], MAP_SCALE_TO, ['literal', [0, 0.6 * GROWTH]]],
            'text-optional': true,
          }}
          paint={{ 'text-color': INK, 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 }}
        />
        <Layer type="symbol" id="friends-banner" layout={{ ...WITH_CASTLE, 'icon-image': ['get', 'banner'], 'icon-offset': FRIEND_BANNER_FOOT }} />
        <Layer type="symbol" id="friends-emblem" layout={{ ...WITH_CASTLE, 'icon-image': ['get', 'emblem'], 'icon-offset': FRIEND_BANNER_FOOT }} />
      </GeoJSONSource>
    </>
  );
});

/**
 * The painted mines from UI Assets/, used as their map icons (feature property `painted`).
 * Keyed by `mine-<site subtype>-<look>`; see `mineIcon`.
 */
const MINE_ICONS = {
  'mine-sawmill-1': require('@/assets/map/sawmill-1.png'),
  'mine-sawmill-2': require('@/assets/map/sawmill-2.png'),
  'mine-sawmill-3': require('@/assets/map/sawmill-3.png'),
  'mine-quarry-1': require('@/assets/map/quarry-1.png'),
  'mine-quarry-2': require('@/assets/map/quarry-2.png'),
  'mine-quarry-3': require('@/assets/map/quarry-3.png'),
  'mine-gold_mine-1': require('@/assets/map/gold-mine-1.png'),
  'mine-gold_mine-2': require('@/assets/map/gold-mine-2.png'),
  'mine-gold_mine-3': require('@/assets/map/gold-mine-3.png'),
  // Gold light at the front of the base (see GLOW_PAD_BOTTOM). The flags are in banner-art.ts.
  'mine-sawmill-1-glow': require('@/assets/map/sawmill-1-glow.png'),
  'mine-sawmill-2-glow': require('@/assets/map/sawmill-2-glow.png'),
  'mine-sawmill-3-glow': require('@/assets/map/sawmill-3-glow.png'),
  'mine-quarry-1-glow': require('@/assets/map/quarry-1-glow.png'),
  'mine-quarry-2-glow': require('@/assets/map/quarry-2-glow.png'),
  'mine-quarry-3-glow': require('@/assets/map/quarry-3-glow.png'),
  'mine-gold_mine-1-glow': require('@/assets/map/gold-mine-1-glow.png'),
  'mine-gold_mine-2-glow': require('@/assets/map/gold-mine-2-glow.png'),
  'mine-gold_mine-3-glow': require('@/assets/map/gold-mine-3-glow.png'),
};

/** The painted icon for a mine site at a level, or null to use its placeholder badge. */
export function mineIcon(subtype: string, level = 1): string | null {
  const mine = mineForSite(subtype);
  const key = `mine-${subtype}-${mine ? mineLook(mine, level) : 1}`;
  return key in MINE_ICONS ? key : null;
}

/**
 * Painted mines are about 200 dp wide at 1x (full resolution, for the map's close zooms); this
 * shows them about 60 dp wide at street zoom.
 */
const PAINTED_SCALE = 0.31;

/** A painted mine's size, and its glow's and flag's. */
const PAINTED_SIZE = [
  'interpolate',
  ['exponential', 2],
  ['zoom'],
  11,
  PAINTED_SCALE * AT_FAR,
  MAP_SCALE_START,
  PAINTED_SCALE * AT_START,
  MAP_SCALE_FROM,
  PAINTED_SCALE,
  MAP_SCALE_TO,
  PAINTED_SCALE * GROWTH,
] as never;

/** Drawn with a painted mine: on the map with it, turning with it, never hiding other icons. */
const WITH_MINE = {
  'icon-anchor': 'center',
  'icon-size': PAINTED_SIZE,
  'icon-rotation-alignment': 'map',
  'icon-pitch-alignment': 'viewport',
  'icon-allow-overlap': true,
  'icon-ignore-placement': true,
} as const;

/**
 * The sites on the player's land. Badges are round (places) or square (mines) and anchored at
 * their center (`icon-anchor: center`), so the coordinate is the middle of the badge. Mines with a
 * painting show it instead of a badge. Names show from z15. A mine still under the Mist is a "?"
 * (MysteryLayer).
 */
export const SitesLayer = memo(function SitesLayer({
  data,
  color,
  onPress,
}: {
  data: string;
  color: LookColor;
  onPress: (feature: GeoJSON.Feature) => void;
}) {
  const glowBeat = usePulse(GLOW_PULSE_MS);
  const glowBreathe = { duration: GLOW_PULSE_MS, delay: 0 };
  return (
    <>
      <Images images={OVERLAY_ICONS} />
      <Images images={MINE_ICONS} />
      <Images images={MINE_FLAGS[color]} />
      <GeoJSONSource
        id="sites"
        data={data}
        hitbox={{ top: 12, right: 12, bottom: 12, left: 12 }}
        onPress={(e: NativeSyntheticEvent<PressEventWithFeatures>) => {
          e.stopPropagation();
          const feature = e.nativeEvent.features[0];
          if (feature) onPress(feature);
        }}>
        {/* The beacon behind a painted mine. */}
        <Layer
          type="circle"
          id="sites-mine-beacon"
          maxzoom={16.5}
          filter={['==', ['get', 'painted'], true]}
          paint={{
            'circle-radius': byZoom([[11, 22], [14, 30], [16, 40]], glowBeat ? 1.1 : 0.95),
            'circle-radius-transition': glowBreathe,
            'circle-color': BEACON,
            'circle-blur': 0.75,
            'circle-opacity': beaconOpacity(glowBeat ? 0.7 : 0.5),
            'circle-opacity-transition': glowBreathe,
            'circle-pitch-alignment': 'viewport',
          }}
        />
        {/* Gold light at the front of a painted mine's base. */}
        <Layer
          type="symbol"
          id="sites-mine-glow"
          filter={['==', ['get', 'painted'], true]}
          layout={{ ...WITH_MINE, 'icon-image': ['concat', ['get', 'icon'], '-glow'] }}
          paint={{
            'icon-opacity': glowBeat ? 1 : 0.75,
            'icon-opacity-transition': glowBreathe,
          }}
        />
        <Layer
          type="symbol"
          id="sites-symbol"
          filter={['!', ['get', 'painted']]}
          layout={{
            'icon-image': ['get', 'icon'],
            'icon-anchor': 'center',
            // Badges keep a readable size at every zoom.
            'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.55, 14, 0.8, MAP_SCALE_FROM, 1],
            'icon-allow-overlap': ['step', ['zoom'], false, 16, true],
            'text-field': ['step', ['zoom'], '', 15, ['get', 'label']],
            'text-font': ['Noto Sans Bold'],
            'text-size': 12,
            'text-anchor': 'top',
            'text-offset': [0, 1.1],
            'text-max-width': 8,
            'text-optional': true,
          }}
          paint={{
            'text-color': '#1d2433',
            'text-halo-color': '#ffffff',
            'text-halo-width': 1.5,
          }}
        />
        {/* Painted mines: part of the map, growing and turning with it like the castle. */}
        <Layer
          type="symbol"
          id="sites-painted"
          filter={['==', ['get', 'painted'], true]}
          layout={{
            'icon-image': ['get', 'icon'],
            'icon-anchor': 'center',
            'icon-size': PAINTED_SIZE,
            'icon-rotation-alignment': 'map',
            'icon-pitch-alignment': 'viewport',
            'icon-allow-overlap': ['step', ['zoom'], false, 16, true],
            'text-field': ['step', ['zoom'], '', 15, ['get', 'label']],
            'text-font': ['Noto Sans Bold'],
            'text-size': 12,
            'text-anchor': 'top',
            // Under the mine: its label moves down as the mine grows.
            'text-offset': ['interpolate', ['exponential', 2], ['zoom'], MAP_SCALE_FROM, ['literal', [0, 1.1]], MAP_SCALE_TO, ['literal', [0, 1.1 * GROWTH]]],
            'text-max-width': 8,
            'text-optional': true,
          }}
          paint={{
            'text-color': '#1d2433',
            'text-halo-color': '#ffffff',
            'text-halo-width': 1.5,
          }}
        />
        {/* A mine flies the player's flag, in their color, with its resource. */}
        <Layer
          type="symbol"
          id="sites-mine-flag"
          filter={['==', ['get', 'painted'], true]}
          layout={{ ...WITH_MINE, 'icon-image': ['concat', ['get', 'icon'], `-flag-${color}`] }}
        />
      </GeoJSONSource>
    </>
  );
});

/**
 * Detour caches: the hidden chest, overgrown with ivy, glowing in the cache's color (gold supplies, blue crystal,
 * pink gems; scripts/cut-ui-assets.mjs) with the time it adds on a dark tag under it (cache-tag,
 * scripts/generate-map-paint.mjs), and a dashed line from the usual route to it. Collected caches turn grey, fade and show a check mark. Caches always draw,
 * at every zoom, above the sites.
 */
const CACHE_ICONS = {
  'cache-common': require('@/assets/map/cache-common.png'),
  'cache-crystal': require('@/assets/map/cache-crystal.png'),
  'cache-gem': require('@/assets/map/cache-gem.png'),
  'cache-collected': require('@/assets/map/cache-collected.png'),
  'cache-tag': require('@/assets/map/cache-tag.png'),
};
/** The tag's size at zoom 15 and up; smaller zoomed out, with the chest. */
const TAG_SCALE: [number, number][] = [
  [11, 0.75],
  [15, 1],
];
/** How far below the spot the tag starts, and its height, in dp (cache-tag is 64 × 22). */
const TAG_GAP = 4;
const TAG_H = 22;
const TAG_TEXT = 12;

export const DetoursLayer = memo(function DetoursLayer({
  data,
  onPress,
}: {
  data: string;
  onPress: (feature: GeoJSON.Feature) => void;
}) {
  const beat = usePulse(CHEST_PULSE_MS);
  const glow = [[11, 22], [15, 36], [17, 46]] as [number, number][];
  return (
    <>
      <Images images={CACHE_ICONS} />
      <GeoJSONSource
        id="detours"
        data={data}
        hitbox={{ top: 16, right: 16, bottom: 16, left: 16 }}
        onPress={(e: NativeSyntheticEvent<PressEventWithFeatures>) => {
          e.stopPropagation();
          const feature = e.nativeEvent.features.find((f) => f.properties?.kind === 'offer');
          if (feature) onPress(feature);
        }}>
        <Layer
          type="line"
          id="detours-route"
          filter={['==', ['get', 'kind'], 'route']}
          layout={{ 'line-cap': 'round' }}
          paint={{
            'line-color': INK,
            'line-width': 2,
            'line-dasharray': [1, 2],
            'line-opacity': ['case', ['get', 'collected'], 0.25, 0.8],
          }}
        />
        <Layer
          type="circle"
          id="detours-glow"
          filter={['all', ['==', ['get', 'kind'], 'offer'], ['!', ['get', 'collected']]]}
          paint={{
            'circle-radius': byZoom(glow, beat ? 1.2 : 0.85),
            'circle-radius-transition': { duration: CHEST_PULSE_MS, delay: 0 },
            'circle-color': ['get', 'color'],
            'circle-opacity': beat ? 0.95 : 0.6,
            'circle-opacity-transition': { duration: CHEST_PULSE_MS, delay: 0 },
            'circle-blur': 0.75,
            'circle-translate': lift([[11, 11], [15, 18], [17, 23]]),
          }}
        />
        <Layer
          type="symbol"
          id="detours-cache"
          filter={['==', ['get', 'kind'], 'offer']}
          layout={{
            'icon-image': ['get', 'icon'],
            // The chest sits on the spot; its tag goes under it.
            'icon-anchor': 'bottom',
            'icon-offset': [0, 2],
            'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.5, 15, 0.8, 17, 1],
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          }}
          paint={{ 'icon-opacity': ['case', ['get', 'collected'], 0.7, 1] }}
        />
        <Layer
          type="symbol"
          id="detours-tag"
          filter={['==', ['get', 'kind'], 'offer']}
          layout={{
            // The tag hangs TAG_GAP under the spot, with the time centered on it: both scale
            // together, so the text's offset (in ems of its size) stays in the tag's middle.
            'icon-image': 'cache-tag',
            'icon-anchor': 'top',
            'icon-offset': [0, TAG_GAP],
            'icon-size': ['interpolate', ['linear'], ['zoom'], ...TAG_SCALE.flat()],
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'text-field': ['get', 'label'],
            'text-font': ['Noto Sans Bold'],
            'text-size': ['interpolate', ['linear'], ['zoom'], ...TAG_SCALE.flatMap(([z, k]) => [z, TAG_TEXT * k])],
            'text-anchor': 'center',
            'text-offset': [0, (TAG_GAP + TAG_H / 2) / TAG_TEXT],
            'text-allow-overlap': true,
            'text-ignore-placement': true,
          }}
          paint={{
            'icon-opacity': ['case', ['get', 'collected'], 0.7, 1],
            'text-color': '#F6E7C1',
            'text-opacity': ['case', ['get', 'collected'], 0.8, 1],
          }}
        />
      </GeoJSONSource>
    </>
  );
});

/** The "?" over a mine still under the Mist (scripts/generate-mystery-mark.mjs). */
const MYSTERY_ICONS = { 'mystery-mark': require('@/assets/map/mystery-mark.png') };
/** One bob of the "?": up, then down. The map tweens it natively; JS only flips the target. */
const MYSTERY_BOB_MS = 1300;

/**
 * The mines still under the Mist, a new player's first ones among them (docs/map-reveal.md): a gold
 * "?" bobbing over each one, over a glow on the ground that breathes with it. Their kind stays
 * hidden until their land is the player's. Tapping one says it's a mine and how far.
 */
export const MysteryLayer = memo(function MysteryLayer({
  data,
  onPress,
}: {
  data: string;
  onPress: (feature: GeoJSON.Feature) => void;
}) {
  const up = usePulse(MYSTERY_BOB_MS);
  const bob = { duration: MYSTERY_BOB_MS, delay: 0 };
  return (
    <>
      <Images images={MYSTERY_ICONS} />
      <GeoJSONSource
        id="mystery"
        data={data}
        hitbox={{ top: 40, right: 16, bottom: 8, left: 16 }}
        onPress={(e: NativeSyntheticEvent<PressEventWithFeatures>) => {
          e.stopPropagation();
          const feature = e.nativeEvent.features[0];
          if (feature) onPress(feature);
        }}>
        <Layer
          type="circle"
          id="mystery-glow"
          paint={{
            'circle-radius': byZoom([[11, 8], [14, 26], [17, 46]], up ? 1.15 : 0.85),
            'circle-radius-transition': bob,
            'circle-color': SITE_GLOW,
            'circle-blur': 0.8,
            'circle-opacity': up ? 0.9 : 0.5,
            'circle-opacity-transition': bob,
            'circle-pitch-alignment': 'map',
          }}
        />
        <Layer
          type="symbol"
          id="mystery-mark"
          layout={{
            'icon-image': 'mystery-mark',
            'icon-anchor': 'bottom',
            // Small zoomed out, where a city's marks sit close together.
            'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.09, 14, 0.25, 17, 0.36],
            'icon-pitch-alignment': 'viewport',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          }}
          paint={{
            'icon-translate': up ? [0, -14] : [0, -4],
            'icon-translate-anchor': 'viewport',
            'icon-translate-transition': bob,
          }}
        />
      </GeoJSONSource>
    </>
  );
});

/**
 * Mist camps: the monster lair (scripts/cut-ui-assets.mjs), bigger for a warband and bigger
 * still for a stronghold, grey
 * once defeated, each labeled with its Defense. While an army is out, a dashed line runs from
 * home to its camp and the army's badge moves along it (`army`: features of kind 'route' and
 * 'army', from lib/army.ts's marchJson). Camps always draw, at every zoom.
 */
const CAMP_ICONS = {
  'camp-raiders': require('@/assets/map/camp-raiders.png'),
  'camp-warband': require('@/assets/map/camp-warband.png'),
  'camp-stronghold': require('@/assets/map/camp-stronghold.png'),
  'camp-raiders-defeated': require('@/assets/map/camp-raiders-defeated.png'),
  'camp-warband-defeated': require('@/assets/map/camp-warband-defeated.png'),
  'camp-stronghold-defeated': require('@/assets/map/camp-stronghold-defeated.png'),
  'camp-raiders-glow': require('@/assets/map/camp-raiders-glow.png'),
  'camp-warband-glow': require('@/assets/map/camp-warband-glow.png'),
  'camp-stronghold-glow': require('@/assets/map/camp-stronghold-glow.png'),
  'march-army': require('@/assets/map/march-army.png'),
};
const CAMP_SIZE = ['interpolate', ['linear'], ['zoom'], 11, 0.5, 15, 0.85, 17, 1.1] as never;
/** The glow's canvas reaches this far below the lair's (scripts/generate-map-paint.mjs), in dp. */
const LAIR_GLOW_PAD = 8;

export const CampsLayer = memo(function CampsLayer({
  data,
  army,
  onPress,
}: {
  data: string;
  army: string;
  onPress: (feature: GeoJSON.Feature) => void;
}) {
  const beat = usePulse(LAIR_PULSE_MS);
  const size = [[11, 14], [15, 24], [17, 31]] as [number, number][];
  const middle = lift([[11, 10], [15, 18], [17, 24]]);
  return (
    <>
      <Images images={CAMP_ICONS} />
      <GeoJSONSource id="march" data={army}>
        <Layer
          type="line"
          id="march-route"
          filter={['==', ['get', 'kind'], 'route']}
          layout={{ 'line-cap': 'round' }}
          paint={{ 'line-color': '#2563C9', 'line-width': 3, 'line-dasharray': [1.5, 1.5], 'line-opacity': 0.85 }}
        />
      </GeoJSONSource>
      <GeoJSONSource
        id="camps"
        data={data}
        hitbox={{ top: 16, right: 16, bottom: 16, left: 16 }}
        onPress={(e: NativeSyntheticEvent<PressEventWithFeatures>) => {
          e.stopPropagation();
          const feature = e.nativeEvent.features[0];
          if (feature) onPress(feature);
        }}>
        <Layer
          type="circle"
          id="camps-glow"
          filter={['!', ['get', 'defeated']]}
          paint={{
            'circle-radius': byZoom(size, beat ? 1.35 : 1.05),
            'circle-radius-transition': { duration: LAIR_PULSE_MS, delay: 0 },
            'circle-color': LAIR_RED,
            'circle-opacity': beat ? 0.75 : 0.4,
            'circle-opacity-transition': { duration: LAIR_PULSE_MS, delay: 0 },
            'circle-blur': 0.8,
            'circle-translate': middle,
          }}
        />
        {/* Red light at the front of the lair's base, as gold lies under the mines. */}
        <Layer
          type="symbol"
          id="camps-base-glow"
          filter={['!', ['get', 'defeated']]}
          layout={{
            'icon-image': ['concat', ['get', 'icon'], '-glow'],
            'icon-anchor': 'bottom',
            'icon-offset': [0, 2 + LAIR_GLOW_PAD],
            'icon-size': CAMP_SIZE,
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          }}
          paint={{ 'icon-opacity': beat ? 1 : 0.6, 'icon-opacity-transition': { duration: LAIR_PULSE_MS, delay: 0 } }}
        />
        <Layer
          type="symbol"
          id="camps-symbol"
          layout={{
            'icon-image': ['get', 'icon'],
            'icon-anchor': 'bottom',
            'icon-offset': [0, 2],
            'icon-size': CAMP_SIZE,
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'text-field': ['get', 'label'],
            'text-font': ['Noto Sans Bold'],
            'text-size': 12,
            'text-anchor': 'top',
            'text-offset': [0, 0.5],
            'text-allow-overlap': true,
            'text-ignore-placement': true,
          }}
          paint={{
            'icon-opacity': ['case', ['get', 'defeated'], 0.75, 1],
            'text-color': '#ffffff',
            'text-halo-color': '#3a2f4a',
            'text-halo-width': 2,
          }}
        />
      </GeoJSONSource>
      <GeoJSONSource id="march-army" data={army}>
        <Layer
          type="symbol"
          id="march-army-symbol"
          filter={['==', ['get', 'kind'], 'army']}
          layout={{
            'icon-image': 'march-army',
            'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.55, 16, 0.9],
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          }}
        />
      </GeoJSONSource>
    </>
  );
});

/** The cells an army could reclaim around the spot the player picked: gold, with an inked edge. */
export const ReclaimLayer = memo(function ReclaimLayer({ data }: { data: string }) {
  return (
    <GeoJSONSource id="reclaim" data={data}>
      <Layer type="fill" id="reclaim-fill" paint={{ 'fill-color': '#E8B23A', 'fill-opacity': 0.45 }} />
      <Layer type="line" id="reclaim-edge" paint={{ 'line-color': INK, 'line-width': 1, 'line-opacity': 0.6 }} />
    </GeoJSONSource>
  );
});

/** Beacons (fire orange), Wards (blue) and Scry patches (violet): circles from lib/powers.ts zonesJson. */
export const PowersLayer = memo(function PowersLayer({ data }: { data: string }) {
  const color = ['match', ['get', 'kind'], 'beacon', '#F08A24', 'ward', '#4FA3E8', '#A77BE8'] as const;
  return (
    <GeoJSONSource id="powers" data={data}>
      <Layer
        type="fill"
        id="powers-fill"
        paint={{ 'fill-color': color as unknown as string, 'fill-opacity': ['case', ['get', 'faded'], 0.06, 0.16] as unknown as number }}
      />
      <Layer
        type="line"
        id="powers-edge"
        paint={{ 'line-color': color as unknown as string, 'line-width': 2, 'line-dasharray': [2, 1.5], 'line-opacity': 0.9 }}
      />
    </GeoJSONSource>
  );
});

/** The walk being recorded, in the line the player picked (TRAILS in lib/look.ts). */
export const TrackLayer = memo(function TrackLayer({ data, trail }: { data: string; trail: TrailId }) {
  const { color, width, dash, under }: Trail = TRAILS[trail];
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  // Each trail is a source of its own: a line can't reliably turn dotted in place.
  return (
    <GeoJSONSource key={trail} id={`track-${trail}`} data={data}>
      {under && (
        <Layer
          type="line"
          id={`track-${trail}-under`}
          layout={round}
          paint={{ 'line-color': under.color, 'line-width': under.width, 'line-blur': under.blur, 'line-opacity': under.opacity }}
        />
      )}
      <Layer
        type="line"
        id={`track-${trail}-line`}
        layout={round}
        paint={{ 'line-color': color, 'line-width': width, ...(dash && { 'line-dasharray': [...dash] }) }}
      />
    </GeoJSONSource>
  );
});

/** The weekend bosses' faces in their spiked rings (scripts/cut-boss-art.mjs). */
const BOSS_ICONS = {
  'boss-brute': require('@/assets/map/boss-brute.png'),
  'boss-goblin': require('@/assets/map/boss-goblin.png'),
  'boss-shaman': require('@/assets/map/boss-shaman.png'),
  'boss-elder': require('@/assets/map/boss-elder.png'),
};
const BOSS_SIZE = ['interpolate', ['linear'], ['zoom'], 11, 0.6, 14, 0.9, 17, 1.15] as never;

/**
 * The weekend's boss at its place (docs/bosses.md): faint with "Saturday" under it until it
 * comes, glowing with its name while it's here, faint again once it's fought. A tap opens its card.
 */
export const BossLayer = memo(function BossLayer({ data, onPress }: { data: string; onPress: () => void }) {
  const beat = usePulse(LAIR_PULSE_MS);
  return (
    <>
      <Images images={BOSS_ICONS} />
      <GeoJSONSource
        id="bosses"
        data={data}
        hitbox={{ top: 22, right: 16, bottom: 12, left: 16 }}
        onPress={(e: NativeSyntheticEvent<PressEventWithFeatures>) => {
          e.stopPropagation();
          onPress();
        }}>
        <Layer
          type="circle"
          id="bosses-glow"
          filter={['get', 'here']}
          paint={{
            'circle-radius': byZoom([[11, 26], [14, 40], [17, 52]], beat ? 1.25 : 1),
            'circle-radius-transition': { duration: LAIR_PULSE_MS, delay: 0 },
            'circle-color': LAIR_RED,
            'circle-opacity': beat ? 0.8 : 0.45,
            'circle-opacity-transition': { duration: LAIR_PULSE_MS, delay: 0 },
            'circle-blur': 0.8,
            'circle-translate': lift([[11, 22], [14, 34], [17, 44]]),
          }}
        />
        <Layer
          type="symbol"
          id="bosses-symbol"
          layout={{
            'icon-image': ['get', 'icon'],
            'icon-anchor': 'bottom',
            'icon-size': BOSS_SIZE,
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'text-field': ['get', 'label'],
            'text-font': ['Noto Sans Bold'],
            'text-size': 12,
            'text-anchor': 'top',
            'text-offset': [0, 0.3],
            'text-allow-overlap': true,
            'text-ignore-placement': true,
          }}
          paint={{
            'icon-opacity': ['case', ['get', 'here'], 1, 0.7],
            'text-color': '#ffffff',
            'text-halo-color': '#5A1420',
            'text-halo-width': 2,
          }}
        />
      </GeoJSONSource>
    </>
  );
});
