// The heroes' pictures, cut from UI Assets/Hero - *.png by scripts/cut-ui-assets.mjs: a round
// portrait for the top bar, a 3:4 card for the picker, and the Ruler screen's banner (the whole
// figure over the castle view). Kept apart from lib/heroes.ts so the
// rules stay free of images (and testable).

import type { ImageSourcePropType } from 'react-native';

import type { HeroId } from '@/lib/heroes';

export const HERO_ART: Record<HeroId, { portrait: ImageSourcePropType; card: ImageSourcePropType; banner: ImageSourcePropType }> = {
  wayfinder: {
    portrait: require('@/assets/heroes/wayfinder-portrait.jpg'),
    card: require('@/assets/heroes/wayfinder-card.jpg'),
    banner: require('@/assets/heroes/wayfinder-banner.jpg'),
  },
  treasurer: {
    portrait: require('@/assets/heroes/treasurer-portrait.jpg'),
    card: require('@/assets/heroes/treasurer-card.jpg'),
    banner: require('@/assets/heroes/treasurer-banner.jpg'),
  },
  warden: {
    portrait: require('@/assets/heroes/warden-portrait.jpg'),
    card: require('@/assets/heroes/warden-card.jpg'),
    banner: require('@/assets/heroes/warden-banner.jpg'),
  },
  warlord: {
    portrait: require('@/assets/heroes/warlord-portrait.jpg'),
    card: require('@/assets/heroes/warlord-card.jpg'),
    banner: require('@/assets/heroes/warlord-banner.jpg'),
  },
  pathfinder: {
    portrait: require('@/assets/heroes/pathfinder-portrait.jpg'),
    card: require('@/assets/heroes/pathfinder-card.jpg'),
    banner: require('@/assets/heroes/pathfinder-banner.jpg'),
  },
  builder: {
    portrait: require('@/assets/heroes/builder-portrait.jpg'),
    card: require('@/assets/heroes/builder-card.jpg'),
    banner: require('@/assets/heroes/builder-banner.jpg'),
  },
  seer: {
    portrait: require('@/assets/heroes/seer-portrait.jpg'),
    card: require('@/assets/heroes/seer-card.jpg'),
    banner: require('@/assets/heroes/seer-banner.jpg'),
  },
  rider: {
    portrait: require('@/assets/heroes/rider-portrait.jpg'),
    card: require('@/assets/heroes/rider-card.jpg'),
    banner: require('@/assets/heroes/rider-banner.jpg'),
  },
};
