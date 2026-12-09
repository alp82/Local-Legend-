// The land painted from the street map's own data, for where the painted Legend map isn't:
// zoomed out past it (below LEGEND_MAP_MIN_ZOOM), and ground the painter hasn't reached. Meadow
// everywhere, then woods, fields, homes, water, roads and buildings over it, in the painting's
// colors and soft textures (scripts/generate-map-paint.mjs), so the kingdom keeps its look at
// every zoom instead of turning to plain parchment.
//
// The layers read the street map's vector tiles (the style's `openmaptiles` source, OpenMapTiles
// schema), so they cost no extra downloads. legend-map-layer.tsx mounts them over its ground
// and under the painted tiles, which cover them where they're painted.
import { Images, Layer } from '@maplibre/maplibre-react-native';

const SOURCE = 'openmaptiles';

const LAND_TEXTURES = {
  'land-meadow': require('@/assets/overlays/land-meadow.png'),
  'land-forest': require('@/assets/overlays/land-forest.png'),
  'land-field': require('@/assets/overlays/land-field.png'),
  'land-water': require('@/assets/overlays/land-water.png'),
};

/** A width that follows the zoom: [zoom, width] stops, growing exponentially like the streets. */
function width(stops: [number, number][]): never {
  return ['interpolate', ['exponential', 1.6], ['zoom'], ...stops.flat()] as never;
}

const MAJOR = ['motorway', 'trunk', 'primary', 'secondary'];
const MINOR = ['tertiary', 'minor', 'service'];
const TRAILS = ['track', 'path'];

/**
 * The painted land's layers, each placed under `before` in this order, so the last is on top.
 * `suffix` keeps the ids apart when the Legend map mounts again. The meadow under them all is
 * MEADOW, which the caller paints on its world-wide ground.
 */
export function PaintedLand({ before, suffix, visibility }: { before: string; suffix: string; visibility: 'visible' | 'none' }) {
  const id = (name: string) => `painted-${name}-${suffix}`;
  const layout = { visibility };
  return (
    <>
      <Images images={LAND_TEXTURES} />
      <Layer
        type="fill"
        id={id('fields')}
        source={SOURCE}
        source-layer="landcover"
        beforeId={before}
        filter={['in', ['get', 'class'], ['literal', ['farmland']]]}
        layout={layout}
        paint={{ 'fill-pattern': 'land-field', 'fill-opacity': 0.85 }}
      />
      <Layer
        type="fill"
        id={id('woods')}
        source={SOURCE}
        source-layer="landcover"
        beforeId={before}
        filter={['in', ['get', 'class'], ['literal', ['wood', 'forest']]]}
        layout={layout}
        paint={{ 'fill-pattern': 'land-forest' }}
      />
      {/* Towns and villages: warm, so the homes read apart from the fields. */}
      <Layer
        type="fill"
        id={id('homes')}
        source={SOURCE}
        source-layer="landuse"
        beforeId={before}
        filter={['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood', 'village', 'commercial', 'retail']]]}
        layout={layout}
        paint={{ 'fill-color': '#C9B27A', 'fill-opacity': 0.55 }}
      />
      <Layer type="fill" id={id('water')} source={SOURCE} source-layer="water" beforeId={before} layout={layout} paint={{ 'fill-pattern': 'land-water' }} />
      <Layer
        type="line"
        id={id('streams')}
        source={SOURCE}
        source-layer="waterway"
        beforeId={before}
        layout={{ ...layout, 'line-cap': 'round', 'line-join': 'round' }}
        paint={{ 'line-color': '#3F8CC4', 'line-width': width([[10, 0.6], [14, 2.2], [17, 6]]) }}
      />
      {/* Roads as dirt and cobble: a dark edge under a light top, paths as dashes. */}
      <Layer
        type="line"
        id={id('roads-edge')}
        source={SOURCE}
        source-layer="transportation"
        beforeId={before}
        filter={['in', ['get', 'class'], ['literal', [...MAJOR, ...MINOR]]]}
        layout={{ ...layout, 'line-cap': 'round', 'line-join': 'round' }}
        paint={{
          'line-color': '#7A5A32',
          'line-width': ['match', ['get', 'class'], MAJOR, width([[10, 1.6], [14, 5], [17, 14]]), width([[12, 0.8], [14, 3], [17, 9]])] as never,
        }}
      />
      <Layer
        type="line"
        id={id('roads')}
        source={SOURCE}
        source-layer="transportation"
        beforeId={before}
        filter={['in', ['get', 'class'], ['literal', [...MAJOR, ...MINOR]]]}
        layout={{ ...layout, 'line-cap': 'round', 'line-join': 'round' }}
        paint={{
          'line-color': ['match', ['get', 'class'], MAJOR, '#E9D29A', '#DCC48C'] as never,
          'line-width': ['match', ['get', 'class'], MAJOR, width([[10, 0.8], [14, 3.4], [17, 11]]), width([[12, 0.3], [14, 1.8], [17, 6.5]])] as never,
        }}
      />
      <Layer
        type="line"
        id={id('trails')}
        source={SOURCE}
        source-layer="transportation"
        beforeId={before}
        minzoom={13}
        filter={['in', ['get', 'class'], ['literal', TRAILS]]}
        layout={{ ...layout, 'line-cap': 'round' }}
        paint={{ 'line-color': '#8A6A3E', 'line-opacity': 0.8, 'line-width': width([[13, 0.8], [17, 2.4]]), 'line-dasharray': [2, 1.5] }}
      />
      {/* Roofs, once they're large enough to see. */}
      <Layer
        type="fill"
        id={id('roofs')}
        source={SOURCE}
        source-layer="building"
        beforeId={before}
        minzoom={14}
        layout={layout}
        paint={{ 'fill-color': '#B0614A', 'fill-outline-color': '#6E3A2C', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.6, 0.85] }}
      />
    </>
  );
}

/** The meadow: the ground under the rest, everywhere. Needs PaintedLand mounted for its texture. */
export const MEADOW = { 'fill-pattern': 'land-meadow' } as const;
