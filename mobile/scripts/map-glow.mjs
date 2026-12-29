// Where the light around the castle and the mines falls, for the scripts that draw it and the mines'
// flags on the same canvas (generate-map-paint.mjs, generate-look-art.mjs).

/**
 * The art each glow goes with: its base as an ellipse (center and radii, in the art's pixels)
 * and the margin the glow canvas adds around the art. `front` lights only the near half, as
 * for a mine; the castle gets the whole ring. `anchor` is the art's icon-anchor on the map.
 */
export const ART = {
  'home-castle-1': { cx: 95, cy: 164, rx: 92, ry: 26, pad: [16, 24], front: false, anchor: 'bottom' },
  'home-castle-2': { cx: 113, cy: 190, rx: 109, ry: 31, pad: [16, 24], front: false, anchor: 'bottom' },
  'home-castle-3': { cx: 118, cy: 215, rx: 114, ry: 32, pad: [16, 24], front: false, anchor: 'bottom' },
  'gold-mine-1': { cx: 100, cy: 122, rx: 96, ry: 24, pad: [16, 40], front: true, anchor: 'center', resource: 'gold' },
  'gold-mine-2': { cx: 118, cy: 171, rx: 114, ry: 29, pad: [16, 40], front: true, anchor: 'center', resource: 'gold' },
  'gold-mine-3': { cx: 134, cy: 181, rx: 130, ry: 33, pad: [16, 40], front: true, anchor: 'center', resource: 'gold' },
  'quarry-1': { cx: 80, cy: 118, rx: 78, ry: 22, pad: [16, 40], front: true, anchor: 'center', resource: 'stone' },
  'quarry-2': { cx: 90, cy: 134, rx: 87, ry: 25, pad: [16, 40], front: true, anchor: 'center', resource: 'stone' },
  'quarry-3': { cx: 104, cy: 182, rx: 101, ry: 28, pad: [16, 40], front: true, anchor: 'center', resource: 'stone' },
  'sawmill-1': { cx: 97, cy: 142, rx: 94, ry: 24, pad: [16, 40], front: true, anchor: 'center', resource: 'wood' },
  'sawmill-2': { cx: 118, cy: 147, rx: 115, ry: 29, pad: [16, 40], front: true, anchor: 'center', resource: 'wood' },
  'sawmill-3': { cx: 126, cy: 192, rx: 123, ry: 31, pad: [16, 40], front: true, anchor: 'center', resource: 'wood' },
};

/** The glow canvas: the art's, grown by the margin (only below, for a bottom anchor). */
export function canvasOf(art, a) {
  const [px, py] = a.pad;
  return {
    width: art.width + 2 * px,
    height: art.height + (a.anchor === 'bottom' ? py : 2 * py),
    ox: px,
    oy: a.anchor === 'bottom' ? 0 : py,
  };
}
