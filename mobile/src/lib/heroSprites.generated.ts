// Written by scripts/cut-hero-marker.mjs. Don't edit: change the script and run it again.

/** Frames in each strip (assets/map/hero-walk.png and the others), side by side. */
export const HERO_FRAMES = 8;
/**
 * One frame's size at 1x, in dp (a strip is HERO_FRAMES frames wide), and how far down the feet
 * stand in it, as a share of its height. Across, they're on the center line.
 */
export const HERO_FRAME = {
  hero: { width: 34, height: 64, feetY: 0.8956 },
  heroine: { width: 42, height: 64, feetY: 0.8741 },
} as const;
/** The compass circle's size at 1x (assets/map/hero-compass.png), in dp. */
export const HERO_COMPASS = { width: 48, height: 41 } as const;
