// A deed's medal for its big moments: the emblem in a thick metal ring, a laurel wreath around it,
// and a ribbon naming the tier, all in the tier's metal. The "Deed ready" announcement
// (news-card.tsx) and the "Deed earned" card (deed-won.tsx) show it.
//
// The laurels and ribbon are cut from UI Assets/Example - deed earned.png by
// scripts/generate-deed-art.mjs, in assets/deeds/, and placed by the mockup's own layout: every
// position is in mockup pixels, divided by PX_PER_DP.

import { Image, type ImageSourcePropType, StyleSheet, Text, View } from 'react-native';

import { TIER_NAMES } from '@/lib/deeds';
import type { DeedId, DeedTierId } from '@/lib/rules.generated';

import { DEED_ART } from './deed-medal';
import { FONT } from './theme';

export const LAUREL_ART: Record<DeedTierId, ImageSourcePropType> = {
  bronze: require('@/assets/deeds/laurel-bronze.png'),
  silver: require('@/assets/deeds/laurel-silver.png'),
  gold: require('@/assets/deeds/laurel-gold.png'),
};
const RIBBON_ART: Record<DeedTierId, ImageSourcePropType> = {
  bronze: require('@/assets/deeds/ribbon-bronze.png'),
  silver: require('@/assets/deeds/ribbon-silver.png'),
  gold: require('@/assets/deeds/ribbon-gold.png'),
};

/** Each tier's metal: the medal's ring, its dark inside, and the ribbon's lettering. */
const METAL: Record<DeedTierId, { ring: string; rim: string; inside: string; letters: string }> = {
  bronze: { ring: '#C27A45', rim: '#F0B67C', inside: '#3B2416', letters: '#4A2812' },
  silver: { ring: '#B9C3D0', rim: '#F4F7FB', inside: '#273142', letters: '#2C3442' },
  gold: { ring: '#E3AE3A', rim: '#FFE7A0', inside: '#3E2C0A', letters: '#563805' },
};

/** Mockup pixels per dp (scripts/generate-deed-art.mjs). */
const PX_PER_DP = 1.9;
export const px = (v: number) => v / PX_PER_DP;
/** The medal's box in the mockup, and where its pieces sit in it. */
const BOX = { x: 300, y: 360, w: 340, h: 250 };
const RING = { cx: 470, cy: 470, r: 104 };
const LAUREL = { x: 312, y: 400, w: 100, h: 148 };
const RIBBON = { x: 334, y: 516, w: 274, h: 90 };
/** The ribbon's lettering, centered here. */
const LETTERS = { cx: 471, cy: 548, w: 190 };
const at = (x: number, y: number) => ({ left: px(x - BOX.x), top: px(y - BOX.y) });

/** The whole medal's size, in dp, and the middle of its ring, where the light behind it goes. */
export const WREATH = { width: px(BOX.w), height: px(BOX.h), cx: px(RING.cx - BOX.x), cy: px(RING.cy - BOX.y) };
/** One side of the laurel, in dp. */
export const LAUREL_SIZE = { width: px(LAUREL.w), height: px(LAUREL.h) };

export function MedalWreath({ deed, tier }: { deed: DeedId; tier: DeedTierId }) {
  const metal = METAL[tier];
  const d = px(RING.r * 2);
  return (
    <View style={styles.box}>
      <Image source={LAUREL_ART[tier]} style={[styles.abs, at(LAUREL.x, LAUREL.y), LAUREL_SIZE]} />
      <Image source={LAUREL_ART[tier]} style={[styles.abs, at(2 * RING.cx - LAUREL.x - LAUREL.w, LAUREL.y), LAUREL_SIZE, styles.mirrored]} />
      <View
        style={[
          styles.abs,
          styles.ring,
          at(RING.cx - RING.r, RING.cy - RING.r),
          { width: d, height: d, borderRadius: d / 2, borderColor: metal.ring, backgroundColor: metal.inside },
        ]}>
        <View style={[styles.rim, { borderColor: metal.rim, borderRadius: d / 2 - 7 }]} />
        <Image source={DEED_ART[deed]} style={{ width: d * 0.58, height: d * 0.58 }} resizeMode="contain" />
      </View>
      <Image source={RIBBON_ART[tier]} style={[styles.abs, at(RIBBON.x, RIBBON.y), { width: px(RIBBON.w), height: px(RIBBON.h) }]} />
      <Text style={[styles.abs, styles.letters, { color: metal.letters }]} numberOfLines={1} adjustsFontSizeToFit>
        {TIER_NAMES[tier].toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: WREATH.width, height: WREATH.height },
  abs: { position: 'absolute' },
  mirrored: { transform: [{ scaleX: -1 }] },
  ring: { borderWidth: 7, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  rim: { ...StyleSheet.absoluteFill, borderWidth: 1.5, opacity: 0.7 },
  letters: {
    left: px(LETTERS.cx - BOX.x - LETTERS.w / 2),
    top: px(LETTERS.cy - BOX.y) - 10,
    width: px(LETTERS.w),
    fontFamily: FONT.title,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.5,
    textAlign: 'center',
  },
});
