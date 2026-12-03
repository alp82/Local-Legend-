// The game overlays drawn on the base map. Each source is its own memoized component and
// takes its GeoJSON as a pre-serialized string, so unrelated map-screen renders (reveal
// animation ticks, banners, buttons) neither re-serialize nor resend large data (the
// 50 km² fake realm's fog is ~2.7 MB of JSON).
//
// Mount order is draw order (each layer is appended on top of the base style), so the
// map screen renders them bottom to top:
//   base map → Legend map (components/legend-map-layer.tsx: its parchment ground, the painting
//   and the names, pinned under the parchment) →
//   parchment → Mist → reveal → territory border → alignment grid → home castle → sites →
//   detour offers → track → user location (native puck, always on top).
//
// Zoom behavior runs natively through `interpolate`/`step` on ['zoom']: below about z14.5
// the street map fades into parchment (0.9 opaque at z13), the Mist darkens, the inked
// border thickens, and site icons shrink and stop overlapping.
import {
  type FillLayerSpecification,
  GeoJSONSource,
  Images,
  Layer,
  type PressEventWithFeatures,
} from '@maplibre/maplibre-react-native';
import { memo } from 'react';
import type { NativeSyntheticEvent } from 'react-native';

import { OVERLAY_ICONS } from './overlay-icons';

export const FOG_COLOR = '#5b6b85';
/** The High Mist's opacity at street zoom: the streets only just show through. */
export const FOG_OPACITY = 0.87;
/** Its opacity on the zoomed-out parchment map. */
const FOG_OPACITY_FAR = 0.9;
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

/** How thick the Mist is: `full` hides everything under it, `high` lets the map just show through. */
export type MistLevel = 'full' | 'high' | 'off';

type FillOpacity = NonNullable<FillLayerSpecification['paint']>['fill-opacity'];

/** The flat High Mist's opacity by zoom, scaled by `k` (0..1) for the reveal fade. */
function fogOpacity(level: MistLevel, k = 1): FillOpacity {
  if (level !== 'high') return 0;
  return ['interpolate', ['linear'], ['zoom'], FADE_END, FOG_OPACITY_FAR * k, FADE_START, FOG_OPACITY * k];
}

/** The painted Full Mist's opacity: solid, fading with `k` during a reveal. */
function mistPatternOpacity(level: MistLevel, k = 1): FillOpacity {
  return level === 'full' ? k : 0;
}

/**
 * The Full Mist's texture: swirling night clouds with a few gold glints, repeated over all
 * unwalked land (scripts/generate-mist-texture.mjs).
 */
const MIST_IMAGES = { 'mist-pattern': require('@/assets/overlays/mist-pattern.png') };
/** Pale mist curling over the border of walked land, under the Full Mist only. */
const MIST_EDGE = '#C9C6DD';

export const ParchmentLayer = memo(function ParchmentLayer() {
  return (
    <GeoJSONSource id="parchment" data={WORLD}>
      <Layer
        type="fill"
        id="parchment-fill"
        maxzoom={FADE_START + 0.5}
        paint={{
          'fill-color': PARCHMENT,
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], FADE_END, 0.9, FADE_START, 0],
        }}
      />
    </GeoJSONSource>
  );
});

// Both Mist looks are always mounted and switched by opacity: changing a layer's paint
// between a color and a pattern in place isn't reliable.
export const FogLayer = memo(function FogLayer({ data, level }: { data: string; level: MistLevel }) {
  return (
    <>
      <Images images={MIST_IMAGES} />
      <GeoJSONSource id="fog" data={data}>
        <Layer type="fill" id="fog-fill" paint={{ 'fill-color': FOG_COLOR, 'fill-opacity': fogOpacity(level) }} />
        <Layer type="fill" id="fog-pattern" paint={{ 'fill-pattern': 'mist-pattern', 'fill-opacity': mistPatternOpacity(level) }} />
        {/* Half of this soft line spills over walked land, so the Mist seems to creep in. */}
        <Layer
          type="line"
          id="fog-edge"
          layout={{ 'line-join': 'round' }}
          paint={{
            'line-color': MIST_EDGE,
            'line-width': ['interpolate', ['linear'], ['zoom'], 12, 6, 15, 16, 18, 36],
            'line-blur': ['interpolate', ['linear'], ['zoom'], 12, 5, 15, 14, 18, 30],
            'line-opacity': level === 'full' ? 0.55 : 0,
          }}
        />
      </GeoJSONSource>
    </>
  );
});

/** Newly claimed land, covered by Mist that fades out as `k` goes from 1 to 0. */
export const RevealLayer = memo(function RevealLayer({ data, level, k }: { data: string; level: MistLevel; k: number }) {
  return (
    <GeoJSONSource id="reveal" data={data}>
      <Layer type="fill" id="reveal-fill" paint={{ 'fill-color': FOG_COLOR, 'fill-opacity': fogOpacity(level, k) }} />
      <Layer type="fill" id="reveal-pattern" paint={{ 'fill-pattern': 'mist-pattern', 'fill-opacity': mistPatternOpacity(level, k) }} />
    </GeoJSONSource>
  );
});

export const TerritoryLayer = memo(function TerritoryLayer({ data }: { data: string }) {
  return (
    <GeoJSONSource id="claimed" data={data}>
      {/* Soft light edge at street zoom, gone on the parchment map. */}
      <Layer
        type="line"
        id="claimed-edge"
        paint={{
          'line-color': '#eef3ff',
          'line-width': 8,
          'line-blur': 6,
          'line-opacity': ['interpolate', ['linear'], ['zoom'], FADE_END, 0, FADE_START, 0.7],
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
 * From this zoom, the castle and painted mines are part of the map: they double in size with each
 * zoom level, like the streets, up to MAP_SCALE_TO. Below it they're markers of a readable size.
 */
const MAP_SCALE_FROM = 16;
const MAP_SCALE_TO = 19;
const GROWTH = 2 ** (MAP_SCALE_TO - MAP_SCALE_FROM);

/** Full resolution (about 190 dp at 1x), so it stays sharp as the map draws it larger. */
const HOME_ICONS = { 'home-castle': require('@/assets/map/home-castle.png') };

/**
 * The player's home as their castle (the Keep's painting), standing on the home point. A marker
 * when zoomed out, part of the map from street zoom (MAP_SCALE_FROM), and always drawn.
 */
export const HomeLayer = memo(function HomeLayer({ lng, lat }: { lng: number; lat: number }) {
  const data = JSON.stringify({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [lng, lat] } });
  return (
    <>
      <Images images={HOME_ICONS} />
      <GeoJSONSource id="home" data={data}>
        <Layer
          type="symbol"
          id="home-castle"
          layout={{
            'icon-image': 'home-castle',
            'icon-anchor': 'bottom',
            // A marker when zoomed out; from street zoom it grows with the map, doubling each
            // zoom level like the streets around it (about 50 m across).
            'icon-size': ['interpolate', ['exponential', 2], ['zoom'], 11, 0.15, 14, 0.28, MAP_SCALE_FROM, 0.34, MAP_SCALE_TO, 0.34 * GROWTH],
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
      </GeoJSONSource>
    </>
  );
});

/**
 * The painted mines from UI Assets/, used as their map icons (feature property `painted`).
 * Keyed by `mine-<site subtype>`; see `mineIcon`.
 */
const MINE_ICONS = {
  'mine-sawmill': require('@/assets/map/sawmill-1.png'),
  'mine-quarry': require('@/assets/map/quarry-1.png'),
  'mine-gold_mine': require('@/assets/map/gold-mine-1.png'),
};

/** The painted icon for a mine site, or null to use its placeholder badge. */
export function mineIcon(subtype: string): string | null {
  const key = `mine-${subtype}`;
  return key in MINE_ICONS ? key : null;
}

/**
 * Painted mines are about 200 dp wide at 1x (full resolution, for the map's close zooms); this
 * shows them about 60 dp wide at street zoom.
 */
const PAINTED_SCALE = 0.31;

/**
 * Site icons. Badges are round (places) or square (mines) and anchored at their center
 * (`icon-anchor: center`), so the coordinate is the middle of the badge. Mines with a painting
 * show it instead of a badge. Owned sites show their name from z15; silhouettes are faint and
 * nameless.
 */
export const SitesLayer = memo(function SitesLayer({
  data,
  onPress,
}: {
  data: string;
  onPress: (feature: GeoJSON.Feature) => void;
}) {
  return (
    <>
      <Images images={OVERLAY_ICONS} />
      <Images images={MINE_ICONS} />
      <GeoJSONSource
        id="sites"
        data={data}
        hitbox={{ top: 12, right: 12, bottom: 12, left: 12 }}
        onPress={(e: NativeSyntheticEvent<PressEventWithFeatures>) => {
          e.stopPropagation();
          const feature = e.nativeEvent.features[0];
          if (feature) onPress(feature);
        }}>
        <Layer
          type="symbol"
          id="sites-symbol"
          layout={{
            'icon-image': ['get', 'icon'],
            'icon-anchor': 'center',
            // Painted mines grow with the map from street zoom (see MAP_SCALE_FROM); badges don't.
            'icon-size': [
              'interpolate',
              ['exponential', 2],
              ['zoom'],
              11,
              ['case', ['get', 'painted'], 0.55 * PAINTED_SCALE * 0.7, 0.55],
              14,
              ['case', ['get', 'painted'], 0.8 * PAINTED_SCALE * 0.8, 0.8],
              MAP_SCALE_FROM,
              ['case', ['get', 'painted'], PAINTED_SCALE, 1],
              MAP_SCALE_TO,
              ['case', ['get', 'painted'], PAINTED_SCALE * GROWTH, 1],
            ],
            'icon-allow-overlap': ['step', ['zoom'], false, 16, true],
            'symbol-sort-key': ['get', 'rank'],
            'text-field': ['step', ['zoom'], '', 15, ['get', 'label']],
            'text-font': ['Noto Sans Bold'],
            'text-size': 12,
            'text-anchor': 'top',
            // Under the icon: a painted mine's label moves down as the mine grows.
            'text-offset': [
              'interpolate',
              ['exponential', 2],
              ['zoom'],
              MAP_SCALE_FROM,
              ['case', ['get', 'painted'], ['literal', [0, 1.1]], ['literal', [0, 1.1]]],
              MAP_SCALE_TO,
              ['case', ['get', 'painted'], ['literal', [0, 1.1 * GROWTH]], ['literal', [0, 1.1]]],
            ],
            'text-max-width': 8,
            'text-optional': true,
          }}
          paint={{
            'icon-opacity': ['case', ['==', ['get', 'vis'], 'owned'], 1, 0.4],
            'text-color': '#1d2433',
            'text-halo-color': '#ffffff',
            'text-halo-width': 1.5,
          }}
        />
      </GeoJSONSource>
    </>
  );
});

/**
 * Detour caches: the hidden chest, overgrown with ivy, glowing in the cache's color (gold supplies, blue crystal,
 * pink gems; scripts/cut-ui-assets.mjs) labeled with the time it adds, and a dashed line from the
 * usual route to it. Collected caches turn grey, fade and show a check mark. Caches always draw,
 * at every zoom, above the sites.
 */
const CACHE_ICONS = {
  'cache-common': require('@/assets/map/cache-common.png'),
  'cache-crystal': require('@/assets/map/cache-crystal.png'),
  'cache-gem': require('@/assets/map/cache-gem.png'),
  'cache-collected': require('@/assets/map/cache-collected.png'),
};

export const DetoursLayer = memo(function DetoursLayer({
  data,
  onPress,
}: {
  data: string;
  onPress: (feature: GeoJSON.Feature) => void;
}) {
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
          type="symbol"
          id="detours-cache"
          filter={['==', ['get', 'kind'], 'offer']}
          layout={{
            'icon-image': ['get', 'icon'],
            // The chest sits on the spot; the label goes under it.
            'icon-anchor': 'bottom',
            'icon-offset': [0, 2],
            'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.5, 15, 0.8, 17, 1],
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'text-field': ['get', 'label'],
            'text-font': ['Noto Sans Bold'],
            'text-size': 13,
            'text-anchor': 'top',
            'text-offset': [0, 0.4],
            'text-allow-overlap': true,
            'text-ignore-placement': true,
          }}
          paint={{
            'icon-opacity': ['case', ['get', 'collected'], 0.7, 1],
            'text-color': INK,
            'text-halo-color': '#ffffff',
            'text-halo-width': 2,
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
  'march-army': require('@/assets/map/march-army.png'),
};

export const CampsLayer = memo(function CampsLayer({
  data,
  army,
  onPress,
}: {
  data: string;
  army: string;
  onPress: (feature: GeoJSON.Feature) => void;
}) {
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
          type="symbol"
          id="camps-symbol"
          layout={{
            'icon-image': ['get', 'icon'],
            'icon-anchor': 'bottom',
            'icon-offset': [0, 2],
            'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.5, 15, 0.85, 17, 1.1],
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

export const TrackLayer = memo(function TrackLayer({ data }: { data: string }) {
  return (
    <GeoJSONSource id="track" data={data}>
      <Layer
        type="line"
        id="track-line"
        layout={{ 'line-cap': 'round', 'line-join': 'round' }}
        paint={{ 'line-color': '#ff8a00', 'line-width': 3 }}
      />
    </GeoJSONSource>
  );
});
