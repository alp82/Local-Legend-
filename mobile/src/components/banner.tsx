// The player's banner, or a friend's: the cloth in their kingdom's color with their emblem on it.

import { Image, View } from 'react-native';

import type { Emblem, LookColor } from '@/lib/look';

import { BANNER, BANNERS, EMBLEM_ART } from './banner-art';

export function Banner({ color, emblem, height = BANNER.h }: { color: LookColor; emblem: Emblem; height?: number }) {
  const size = { width: (height * BANNER.w) / BANNER.h, height };
  return (
    <View style={size} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={BANNERS[color]} style={[size, { position: 'absolute' }]} resizeMode="contain" />
      <Image source={EMBLEM_ART[emblem]} style={[size, { position: 'absolute' }]} resizeMode="contain" />
    </View>
  );
}
