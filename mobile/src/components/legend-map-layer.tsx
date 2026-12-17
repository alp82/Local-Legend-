// The painted Legend map: server-painted raster tiles (supabase/legend-map-renderer) drawn
// above the street map and under every game overlay.
//
// Tiles exist at z15 and z16 (1024 px, shown at 512 to match the painter's 2x resolution).
// MapLibre picks the nearest tile zoom for raster sources, so z16 tiles cover zooms 15.5 to
// 16.5 and are stretched above that; z15 tiles cover 14.5 to 15.5. Zooming out, the painting
// fades into the painted land under it between zoom 15 and LEGEND_MAP_MIN_ZOOM.
//
// Under the painting lies the painted land (painted-land-layer.tsx), at every zoom: meadow,
// woods, fields, water and roads drawn from the street map's data in the painting's colors. So
// ground not painted yet, out of the painter's reach, or zoomed out past the painting never
// shows the plain street map, and keeps the kingdom's look.
//
// Village names are painted into the tiles. Road and water names are live labels from each
// tile's label file: the painter places them at fixed spots, only on roads it drew and on
// rivers and canals, turned with the line. MapLibre hides the ones that collide. They're
// styled like the prototype's (lm-names in its app.js) in the italic the street map's font
// server has.
import { GeoJSONSource, Layer, LogManager, RasterSource } from '@maplibre/maplibre-react-native';
import { memo, useState } from 'react';

import { LEGEND_MAP_MIN_ZOOM } from '@/lib/legendMapTiles';

import { WORLD } from './map-layers';
import { FADE, MEADOW, PaintedLand } from './painted-land-layer';

/**
 * Every layer goes under the parchment, the first game overlay, whenever it mounts: the
 * config arrives after the overlays are on the map. The names mount first and the raster goes
 * under them, also when a revision mounts it again.
 */
const BELOW = 'parchment-fill';

// A tile that isn't painted yet answers 400 from Storage, which MapLibre logs as an error
// for every such tile. That is the expected fallback, not a fault.
LogManager.onLog(({ message }) => /for source legend-map-\d/.test(message));

/** Mounts so far: each mount gets ids of its own (see the RasterSource comment). */
let mounts = 0;

export const LegendMapLayer = memo(function LegendMapLayer({
  tiles,
  revision,
  labels,
  visible,
  fade = 1,
}: {
  /** The painted tiles' URL template, or null for the painted land alone (no painting, no names). */
  tiles: string | null;
  revision: number;
  /** Road and water names, GeoJSON points with name, rot (degrees) and water (0 or 1). */
  labels: string;
  visible: boolean;
  /** How much shows, 0 to 1: the map reveal washes it in over the streets (PaintedLand's FADE). */
  fade?: number;
}) {
  const [m] = useState(() => ++mounts);
  const visibility = visible ? 'visible' : 'none';
  const names = `legend-map-names-${m}`;
  return (
    <>
      <GeoJSONSource id={`legend-map-labels-${m}`} data={labels}>
        <Layer
          type="symbol"
          id={names}
          beforeId={BELOW}
          minzoom={LEGEND_MAP_MIN_ZOOM}
          layout={{
            visibility,
            'text-field': ['get', 'name'],
            'text-font': ['Noto Sans Italic'],
            'text-size': ['interpolate', ['linear'], ['zoom'], 14.6, 12, 16, 14, 17, 16],
            'text-rotate': ['get', 'rot'],
            'text-rotation-alignment': 'map',
            'text-pitch-alignment': 'map',
            'text-letter-spacing': ['case', ['==', ['get', 'water'], 1], 0.15, 0.05],
            'text-padding': 4,
            'symbol-sort-key': ['case', ['==', ['get', 'water'], 1], 0, 1],
          }}
          paint={{
            'text-color': ['case', ['==', ['get', 'water'], 1], '#24506e', '#3a2410'],
            'text-halo-color': ['case', ['==', ['get', 'water'], 1], 'rgba(200,226,240,0.8)', 'rgba(252,240,205,0.85)'],
            'text-halo-width': 1.4,
            'text-halo-blur': 0.8,
            'text-opacity': fade,
            'text-opacity-transition': FADE,
          }}
        />
      </GeoJSONSource>
      {/* Mounted before the raster, which then goes between them and the names. */}
      <GeoJSONSource id={`legend-map-ground-${m}`} data={WORLD}>
        <Layer
          type="fill"
          id={`legend-map-ground-fill-${m}`}
          beforeId={names}
          layout={{ visibility }}
          paint={{ ...MEADOW, 'fill-opacity': fade, 'fill-opacity-transition': FADE }}
        />
      </GeoJSONSource>
      <PaintedLand before={names} suffix={String(m)} visibility={visibility} fade={fade} />
      {/* New ids on each mount and revision. MapLibre then asks again for tiles that were
          missing; a source mounted again under the same id keeps its failed tiles, or doesn't
          come back at all. Painted tiles come from MapLibre's cache. */}
      {tiles && (
        <RasterSource key={revision} id={`legend-map-${m}-${revision}`} tiles={[tiles]} tileSize={512} minzoom={15} maxzoom={16}>
          <Layer
            type="raster"
            id={`legend-map-raster-${m}-${revision}`}
            beforeId={names}
            layout={{ visibility }}
            minzoom={LEGEND_MAP_MIN_ZOOM}
            paint={{
              'raster-fade-duration': 200,
              'raster-resampling': 'linear',
              // Fades into the parchment as the map zooms out to where the painting ends.
              'raster-opacity': ['interpolate', ['linear'], ['zoom'], LEGEND_MAP_MIN_ZOOM, 0, 15, fade],
              'raster-opacity-transition': FADE,
            }}
          />
        </RasterSource>
      )}
    </>
  );
});
