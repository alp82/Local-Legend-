// The art of "My look" (docs/my-look.md), all from scripts/generate-look-art.mjs: the banner in each
// kingdom color, the emblems that go on it, and a captured mine's flag in each color. The map and
// the screens share them.

import type { ImageRequireSource } from 'react-native';

import type { Emblem, LookColor } from '@/lib/look';

/** The banner's canvas in dp. An emblem is drawn on the same one. */
export const BANNER = { w: 48, h: 84 };
/** How much larger than the castle's painting the banner is drawn beside it, so its emblem can be made out. */
export const BANNER_SCALE = 1.4;

/**
 * Where the foot of the banner's pole stands beside each of the castle's looks, from the middle of
 * the painting's bottom edge, in the painting's dp: at the front left of its base.
 */
export const BANNER_FOOT: Record<1 | 2 | 3, [number, number]> = { 1: [-66, -9], 2: [-78, -11], 3: [-82, -13] };

export const BANNERS: Record<LookColor, ImageRequireSource> = {
  gold: require('@/assets/look/banner-gold.png'),
  teal: require('@/assets/look/banner-teal.png'),
  coral: require('@/assets/look/banner-coral.png'),
  sky: require('@/assets/look/banner-sky.png'),
  green: require('@/assets/look/banner-green.png'),
  rose: require('@/assets/look/banner-rose.png'),
  orange: require('@/assets/look/banner-orange.png'),
  lilac: require('@/assets/look/banner-lilac.png'),
  silver: require('@/assets/look/banner-silver.png'),
};

export const EMBLEM_ART: Record<Emblem, ImageRequireSource> = {
  crown: require('@/assets/look/emblem-crown.png'),
  lion: require('@/assets/look/emblem-lion.png'),
  sword: require('@/assets/look/emblem-sword.png'),
  tower: require('@/assets/look/emblem-tower.png'),
  helm: require('@/assets/look/emblem-helm.png'),
  stallion: require('@/assets/look/emblem-stallion.png'),
  halberd: require('@/assets/look/emblem-halberd.png'),
  lily: require('@/assets/look/emblem-lily.png'),
  wings: require('@/assets/look/emblem-wings.png'),
  flame: require('@/assets/look/emblem-flame.png'),
  star: require('@/assets/look/emblem-star.png'),
  sneaker: require('@/assets/look/emblem-sneaker.png'),
};

/** Mines' flags by their map icon's name: `mine-<site subtype>-<look>-flag-<color>`. */
export const MINE_FLAGS = {
  gold: {
    'mine-sawmill-1-flag-gold': require('@/assets/map/sawmill-1-flag.png'),
    'mine-sawmill-2-flag-gold': require('@/assets/map/sawmill-2-flag.png'),
    'mine-sawmill-3-flag-gold': require('@/assets/map/sawmill-3-flag.png'),
    'mine-quarry-1-flag-gold': require('@/assets/map/quarry-1-flag.png'),
    'mine-quarry-2-flag-gold': require('@/assets/map/quarry-2-flag.png'),
    'mine-quarry-3-flag-gold': require('@/assets/map/quarry-3-flag.png'),
    'mine-gold_mine-1-flag-gold': require('@/assets/map/gold-mine-1-flag.png'),
    'mine-gold_mine-2-flag-gold': require('@/assets/map/gold-mine-2-flag.png'),
    'mine-gold_mine-3-flag-gold': require('@/assets/map/gold-mine-3-flag.png'),
  },
  teal: {
    'mine-sawmill-1-flag-teal': require('@/assets/map/flags/sawmill-1-teal.png'),
    'mine-sawmill-2-flag-teal': require('@/assets/map/flags/sawmill-2-teal.png'),
    'mine-sawmill-3-flag-teal': require('@/assets/map/flags/sawmill-3-teal.png'),
    'mine-quarry-1-flag-teal': require('@/assets/map/flags/quarry-1-teal.png'),
    'mine-quarry-2-flag-teal': require('@/assets/map/flags/quarry-2-teal.png'),
    'mine-quarry-3-flag-teal': require('@/assets/map/flags/quarry-3-teal.png'),
    'mine-gold_mine-1-flag-teal': require('@/assets/map/flags/gold-mine-1-teal.png'),
    'mine-gold_mine-2-flag-teal': require('@/assets/map/flags/gold-mine-2-teal.png'),
    'mine-gold_mine-3-flag-teal': require('@/assets/map/flags/gold-mine-3-teal.png'),
  },
  coral: {
    'mine-sawmill-1-flag-coral': require('@/assets/map/flags/sawmill-1-coral.png'),
    'mine-sawmill-2-flag-coral': require('@/assets/map/flags/sawmill-2-coral.png'),
    'mine-sawmill-3-flag-coral': require('@/assets/map/flags/sawmill-3-coral.png'),
    'mine-quarry-1-flag-coral': require('@/assets/map/flags/quarry-1-coral.png'),
    'mine-quarry-2-flag-coral': require('@/assets/map/flags/quarry-2-coral.png'),
    'mine-quarry-3-flag-coral': require('@/assets/map/flags/quarry-3-coral.png'),
    'mine-gold_mine-1-flag-coral': require('@/assets/map/flags/gold-mine-1-coral.png'),
    'mine-gold_mine-2-flag-coral': require('@/assets/map/flags/gold-mine-2-coral.png'),
    'mine-gold_mine-3-flag-coral': require('@/assets/map/flags/gold-mine-3-coral.png'),
  },
  sky: {
    'mine-sawmill-1-flag-sky': require('@/assets/map/flags/sawmill-1-sky.png'),
    'mine-sawmill-2-flag-sky': require('@/assets/map/flags/sawmill-2-sky.png'),
    'mine-sawmill-3-flag-sky': require('@/assets/map/flags/sawmill-3-sky.png'),
    'mine-quarry-1-flag-sky': require('@/assets/map/flags/quarry-1-sky.png'),
    'mine-quarry-2-flag-sky': require('@/assets/map/flags/quarry-2-sky.png'),
    'mine-quarry-3-flag-sky': require('@/assets/map/flags/quarry-3-sky.png'),
    'mine-gold_mine-1-flag-sky': require('@/assets/map/flags/gold-mine-1-sky.png'),
    'mine-gold_mine-2-flag-sky': require('@/assets/map/flags/gold-mine-2-sky.png'),
    'mine-gold_mine-3-flag-sky': require('@/assets/map/flags/gold-mine-3-sky.png'),
  },
  green: {
    'mine-sawmill-1-flag-green': require('@/assets/map/flags/sawmill-1-green.png'),
    'mine-sawmill-2-flag-green': require('@/assets/map/flags/sawmill-2-green.png'),
    'mine-sawmill-3-flag-green': require('@/assets/map/flags/sawmill-3-green.png'),
    'mine-quarry-1-flag-green': require('@/assets/map/flags/quarry-1-green.png'),
    'mine-quarry-2-flag-green': require('@/assets/map/flags/quarry-2-green.png'),
    'mine-quarry-3-flag-green': require('@/assets/map/flags/quarry-3-green.png'),
    'mine-gold_mine-1-flag-green': require('@/assets/map/flags/gold-mine-1-green.png'),
    'mine-gold_mine-2-flag-green': require('@/assets/map/flags/gold-mine-2-green.png'),
    'mine-gold_mine-3-flag-green': require('@/assets/map/flags/gold-mine-3-green.png'),
  },
  rose: {
    'mine-sawmill-1-flag-rose': require('@/assets/map/flags/sawmill-1-rose.png'),
    'mine-sawmill-2-flag-rose': require('@/assets/map/flags/sawmill-2-rose.png'),
    'mine-sawmill-3-flag-rose': require('@/assets/map/flags/sawmill-3-rose.png'),
    'mine-quarry-1-flag-rose': require('@/assets/map/flags/quarry-1-rose.png'),
    'mine-quarry-2-flag-rose': require('@/assets/map/flags/quarry-2-rose.png'),
    'mine-quarry-3-flag-rose': require('@/assets/map/flags/quarry-3-rose.png'),
    'mine-gold_mine-1-flag-rose': require('@/assets/map/flags/gold-mine-1-rose.png'),
    'mine-gold_mine-2-flag-rose': require('@/assets/map/flags/gold-mine-2-rose.png'),
    'mine-gold_mine-3-flag-rose': require('@/assets/map/flags/gold-mine-3-rose.png'),
  },
  orange: {
    'mine-sawmill-1-flag-orange': require('@/assets/map/flags/sawmill-1-orange.png'),
    'mine-sawmill-2-flag-orange': require('@/assets/map/flags/sawmill-2-orange.png'),
    'mine-sawmill-3-flag-orange': require('@/assets/map/flags/sawmill-3-orange.png'),
    'mine-quarry-1-flag-orange': require('@/assets/map/flags/quarry-1-orange.png'),
    'mine-quarry-2-flag-orange': require('@/assets/map/flags/quarry-2-orange.png'),
    'mine-quarry-3-flag-orange': require('@/assets/map/flags/quarry-3-orange.png'),
    'mine-gold_mine-1-flag-orange': require('@/assets/map/flags/gold-mine-1-orange.png'),
    'mine-gold_mine-2-flag-orange': require('@/assets/map/flags/gold-mine-2-orange.png'),
    'mine-gold_mine-3-flag-orange': require('@/assets/map/flags/gold-mine-3-orange.png'),
  },
  lilac: {
    'mine-sawmill-1-flag-lilac': require('@/assets/map/flags/sawmill-1-lilac.png'),
    'mine-sawmill-2-flag-lilac': require('@/assets/map/flags/sawmill-2-lilac.png'),
    'mine-sawmill-3-flag-lilac': require('@/assets/map/flags/sawmill-3-lilac.png'),
    'mine-quarry-1-flag-lilac': require('@/assets/map/flags/quarry-1-lilac.png'),
    'mine-quarry-2-flag-lilac': require('@/assets/map/flags/quarry-2-lilac.png'),
    'mine-quarry-3-flag-lilac': require('@/assets/map/flags/quarry-3-lilac.png'),
    'mine-gold_mine-1-flag-lilac': require('@/assets/map/flags/gold-mine-1-lilac.png'),
    'mine-gold_mine-2-flag-lilac': require('@/assets/map/flags/gold-mine-2-lilac.png'),
    'mine-gold_mine-3-flag-lilac': require('@/assets/map/flags/gold-mine-3-lilac.png'),
  },
  silver: {
    'mine-sawmill-1-flag-silver': require('@/assets/map/flags/sawmill-1-silver.png'),
    'mine-sawmill-2-flag-silver': require('@/assets/map/flags/sawmill-2-silver.png'),
    'mine-sawmill-3-flag-silver': require('@/assets/map/flags/sawmill-3-silver.png'),
    'mine-quarry-1-flag-silver': require('@/assets/map/flags/quarry-1-silver.png'),
    'mine-quarry-2-flag-silver': require('@/assets/map/flags/quarry-2-silver.png'),
    'mine-quarry-3-flag-silver': require('@/assets/map/flags/quarry-3-silver.png'),
    'mine-gold_mine-1-flag-silver': require('@/assets/map/flags/gold-mine-1-silver.png'),
    'mine-gold_mine-2-flag-silver': require('@/assets/map/flags/gold-mine-2-silver.png'),
    'mine-gold_mine-3-flag-silver': require('@/assets/map/flags/gold-mine-3-silver.png'),
  },
} satisfies Record<LookColor, Record<string, ImageRequireSource>>;
