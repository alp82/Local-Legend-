// Written by scripts/cut-hero-marker.mjs. Don't edit: change the script and run it again.

/** Frames in each strip (assets/map/hero-walk.png, hero-idle.png), side by side. */
export const HERO_FRAMES = 8;
/** One frame's size at 1x, in dp: the strips are HERO_FRAMES frames wide. */
export const HERO_FRAME = { width: 34, height: 64 } as const;
/** Where the feet stand in a frame, as shares of its size: on the vertical center line. */
export const HERO_FEET = { x: 0.5, y: 0.8956 } as const;
/** The compass circle's size at 1x (assets/map/hero-compass.png), in dp. */
export const HERO_COMPASS = { width: 48, height: 41 } as const;
