// The heroes' pictures, cut from UI Assets/Hero - *.png by scripts/cut-ui-assets.mjs: a round
// portrait for the top bar and a 3:4 card for the picker. Kept apart from lib/heroes.ts so the
// rules stay free of images (and testable).

import type { ImageSourcePropType } from 'react-native';

import type { HeroId } from '@/lib/heroes';

export const HERO_ART: Record<HeroId, { portrait: ImageSourcePropType; card: ImageSourcePropType }> = {
  wayfinder: { portrait: require('@/assets/heroes/wayfinder-portrait.jpg'), card: require('@/assets/heroes/wayfinder-card.jpg') },
  treasurer: { portrait: require('@/assets/heroes/treasurer-portrait.jpg'), card: require('@/assets/heroes/treasurer-card.jpg') },
  warden: { portrait: require('@/assets/heroes/warden-portrait.jpg'), card: require('@/assets/heroes/warden-card.jpg') },
  warlord: { portrait: require('@/assets/heroes/warlord-portrait.jpg'), card: require('@/assets/heroes/warlord-card.jpg') },
  pathfinder: { portrait: require('@/assets/heroes/pathfinder-portrait.jpg'), card: require('@/assets/heroes/pathfinder-card.jpg') },
  builder: { portrait: require('@/assets/heroes/builder-portrait.jpg'), card: require('@/assets/heroes/builder-card.jpg') },
  seer: { portrait: require('@/assets/heroes/seer-portrait.jpg'), card: require('@/assets/heroes/seer-card.jpg') },
  rider: { portrait: require('@/assets/heroes/rider-portrait.jpg'), card: require('@/assets/heroes/rider-card.jpg') },
};
