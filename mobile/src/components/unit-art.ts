// Unit art cut from the paintings by scripts/cut-unit-art.mjs (docs/art.md, "Unit art"): tier 1 as
// units/<unit>-*, tier 2 as units/<unit>-2-*, tier 3 as units/<unit>-3-*. Each tier has its portrait (the unit screen), thumb (rows
// on building screens and the army picker), card (the Army tab) and crest (the shield by the name).

import type { ImageSourcePropType } from 'react-native';

import type { UnitId } from '@/lib/rules.generated';
import { type Tier, tierOf, type TroopId, unitOf } from '@/lib/troops';

export type UnitArt = { portrait: ImageSourcePropType; thumb: ImageSourcePropType; card: ImageSourcePropType; crest: ImageSourcePropType };

const ART: Record<Tier, Record<UnitId, UnitArt>> = {
  1: {
    pikeman: {
      portrait: require('@/assets/units/pikeman-portrait.jpg'),
      thumb: require('@/assets/units/pikeman-thumb.jpg'),
      card: require('@/assets/units/pikeman-card.jpg'),
      crest: require('@/assets/units/pikeman-crest.png'),
    },
    archer: {
      portrait: require('@/assets/units/archer-portrait.jpg'),
      thumb: require('@/assets/units/archer-thumb.jpg'),
      card: require('@/assets/units/archer-card.jpg'),
      crest: require('@/assets/units/archer-crest.png'),
    },
    knight: {
      portrait: require('@/assets/units/knight-portrait.jpg'),
      thumb: require('@/assets/units/knight-thumb.jpg'),
      card: require('@/assets/units/knight-card.jpg'),
      crest: require('@/assets/units/knight-crest.png'),
    },
    battlemage: {
      portrait: require('@/assets/units/battlemage-portrait.jpg'),
      thumb: require('@/assets/units/battlemage-thumb.jpg'),
      card: require('@/assets/units/battlemage-card.jpg'),
      crest: require('@/assets/units/battlemage-crest.png'),
    },
    angel: {
      portrait: require('@/assets/units/angel-portrait.jpg'),
      thumb: require('@/assets/units/angel-thumb.jpg'),
      card: require('@/assets/units/angel-card.jpg'),
      crest: require('@/assets/units/angel-crest.png'),
    },
  },
  2: {
    pikeman: {
      portrait: require('@/assets/units/pikeman-2-portrait.jpg'),
      thumb: require('@/assets/units/pikeman-2-thumb.jpg'),
      card: require('@/assets/units/pikeman-2-card.jpg'),
      crest: require('@/assets/units/pikeman-2-crest.png'),
    },
    archer: {
      portrait: require('@/assets/units/archer-2-portrait.jpg'),
      thumb: require('@/assets/units/archer-2-thumb.jpg'),
      card: require('@/assets/units/archer-2-card.jpg'),
      crest: require('@/assets/units/archer-2-crest.png'),
    },
    knight: {
      portrait: require('@/assets/units/knight-2-portrait.jpg'),
      thumb: require('@/assets/units/knight-2-thumb.jpg'),
      card: require('@/assets/units/knight-2-card.jpg'),
      crest: require('@/assets/units/knight-2-crest.png'),
    },
    battlemage: {
      portrait: require('@/assets/units/battlemage-2-portrait.jpg'),
      thumb: require('@/assets/units/battlemage-2-thumb.jpg'),
      card: require('@/assets/units/battlemage-2-card.jpg'),
      crest: require('@/assets/units/battlemage-2-crest.png'),
    },
    angel: {
      portrait: require('@/assets/units/angel-2-portrait.jpg'),
      thumb: require('@/assets/units/angel-2-thumb.jpg'),
      card: require('@/assets/units/angel-2-card.jpg'),
      crest: require('@/assets/units/angel-2-crest.png'),
    },
  },
  3: {
    pikeman: {
      portrait: require('@/assets/units/pikeman-3-portrait.jpg'),
      thumb: require('@/assets/units/pikeman-3-thumb.jpg'),
      card: require('@/assets/units/pikeman-3-card.jpg'),
      crest: require('@/assets/units/pikeman-3-crest.png'),
    },
    archer: {
      portrait: require('@/assets/units/archer-3-portrait.jpg'),
      thumb: require('@/assets/units/archer-3-thumb.jpg'),
      card: require('@/assets/units/archer-3-card.jpg'),
      crest: require('@/assets/units/archer-3-crest.png'),
    },
    knight: {
      portrait: require('@/assets/units/knight-3-portrait.jpg'),
      thumb: require('@/assets/units/knight-3-thumb.jpg'),
      card: require('@/assets/units/knight-3-card.jpg'),
      crest: require('@/assets/units/knight-3-crest.png'),
    },
    battlemage: {
      portrait: require('@/assets/units/battlemage-3-portrait.jpg'),
      thumb: require('@/assets/units/battlemage-3-thumb.jpg'),
      card: require('@/assets/units/battlemage-3-card.jpg'),
      crest: require('@/assets/units/battlemage-3-crest.png'),
    },
    angel: {
      portrait: require('@/assets/units/angel-3-portrait.jpg'),
      thumb: require('@/assets/units/angel-3-thumb.jpg'),
      card: require('@/assets/units/angel-3-card.jpg'),
      crest: require('@/assets/units/angel-3-crest.png'),
    },
  },
};

export function unitArt(unit: UnitId, tier: Tier = 1): UnitArt {
  return ART[tier][unit];
}

/** A troop's art: its unit's, at its tier. */
export function troopArt(troop: TroopId): UnitArt {
  return ART[tierOf(troop)][unitOf(troop)];
}
