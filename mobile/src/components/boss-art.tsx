// The weekend bosses' pictures and the artifacts' medallions (scripts/cut-boss-art.mjs).

import { Animated, Image, type ImageSourcePropType, StyleSheet, Text, View } from 'react-native';

import type { ArtifactId, BossId } from '@/lib/bossApi';
import { ARTIFACTS } from '@/lib/bosses';

import { UI } from './theme';

/** Each boss alone, fading into the cards' navy at the sides and below. */
export const BOSS_ART: Record<BossId, ImageSourcePropType> = {
  brute: require('@/assets/bosses/brute.jpg'),
  goblin: require('@/assets/bosses/goblin.jpg'),
  shaman: require('@/assets/bosses/shaman.jpg'),
  elder: require('@/assets/bosses/elder.jpg'),
};
/** The pictures' shape (width / height). */
export const BOSS_RATIO = 5 / 4;

/** Its face in the spiked ring, as on the map. */
export const BOSS_PIN: Record<BossId, ImageSourcePropType> = {
  brute: require('@/assets/map/boss-brute.png'),
  goblin: require('@/assets/map/boss-goblin.png'),
  shaman: require('@/assets/map/boss-shaman.png'),
  elder: require('@/assets/map/boss-elder.png'),
};

type Medallion = {
  /** The three pieces, each on a canvas of the whole medallion, so they line up. */
  pieces: [ImageSourcePropType, ImageSourcePropType, ImageSourcePropType];
  /** Nothing found yet. */
  dim: ImageSourcePropType;
  /** The three merged. */
  great: ImageSourcePropType;
};

export const ARTIFACT_ART: Record<ArtifactId, Medallion> = {
  rhinoHorn: {
    pieces: [require('@/assets/bosses/rhinoHorn-1.png'), require('@/assets/bosses/rhinoHorn-2.png'), require('@/assets/bosses/rhinoHorn-3.png')],
    dim: require('@/assets/bosses/rhinoHorn-dim.png'),
    great: require('@/assets/bosses/rhinoHorn-great.png'),
  },
  goblinKeys: {
    pieces: [require('@/assets/bosses/goblinKeys-1.png'), require('@/assets/bosses/goblinKeys-2.png'), require('@/assets/bosses/goblinKeys-3.png')],
    dim: require('@/assets/bosses/goblinKeys-dim.png'),
    great: require('@/assets/bosses/goblinKeys-great.png'),
  },
  stormAmulet: {
    pieces: [require('@/assets/bosses/stormAmulet-1.png'), require('@/assets/bosses/stormAmulet-2.png'), require('@/assets/bosses/stormAmulet-3.png')],
    dim: require('@/assets/bosses/stormAmulet-dim.png'),
    great: require('@/assets/bosses/stormAmulet-great.png'),
  },
  stoneCrown: {
    pieces: [require('@/assets/bosses/stoneCrown-1.png'), require('@/assets/bosses/stoneCrown-2.png'), require('@/assets/bosses/stoneCrown-3.png')],
    dim: require('@/assets/bosses/stoneCrown-dim.png'),
    great: require('@/assets/bosses/stoneCrown-great.png'),
  },
};

/** Which way each piece comes from, and leaves: up right, down, up left. */
export const PIECE_FROM: [number, number][] = [[0.8, -0.5], [0, 1], [-0.8, -0.5]];

/**
 * An artifact as the player has it: the merged medallion with its stars, or the pieces found so
 * far in their places on its shadow. `fly` brings the last `fresh` pieces in from outside (0 to 1).
 */
export function ArtifactMedal({
  id,
  pieces,
  stars,
  size,
  fly,
  fresh = 0,
}: {
  id: ArtifactId;
  pieces: number;
  stars: number;
  size: number;
  fly?: Animated.Value;
  fresh?: number;
}) {
  const art = ARTIFACT_ART[id];
  const box = { width: size, height: size };
  const found = Math.min(pieces, 3);
  const label = stars > 0 ? `${ARTIFACTS[id].name}, ${stars} star${stars === 1 ? '' : 's'}` : `${ARTIFACTS[id].name}, ${found} of 3 pieces`;
  if (stars > 0 && !fly) {
    return (
      <View style={box} accessible accessibilityRole="image" accessibilityLabel={label}>
        <Image source={art.great} style={box} accessibilityIgnoresInvertColors />
        <View style={styles.starsRow}>
          <Text style={[styles.stars, { fontSize: size * 0.17 }]}>{'★'.repeat(stars)}</Text>
        </View>
      </View>
    );
  }
  return (
    <View style={box} accessible accessibilityRole="image" accessibilityLabel={label}>
      <Image source={art.dim} style={box} accessibilityIgnoresInvertColors />
      {art.pieces.slice(0, found).map((source, i) => {
        const moving = fly && i >= found - fresh;
        const [dx, dy] = PIECE_FROM[i];
        return (
          <Animated.Image
            key={i}
            source={source}
            accessibilityIgnoresInvertColors
            style={[
              StyleSheet.absoluteFill,
              box,
              moving && {
                opacity: fly.interpolate({ inputRange: [0, 0.4], outputRange: [0, 1], extrapolate: 'clamp' }),
                transform: [
                  { translateX: fly.interpolate({ inputRange: [0, 1], outputRange: [dx * size, 0] }) },
                  { translateY: fly.interpolate({ inputRange: [0, 1], outputRange: [dy * size, 0] }) },
                  { rotate: fly.interpolate({ inputRange: [0, 1], outputRange: ['50deg', '0deg'] }) },
                ],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  starsRow: { position: 'absolute', left: 0, right: 0, bottom: '4%', alignItems: 'center' },
  stars: {
    color: UI.goldText,
    fontWeight: '900',
    letterSpacing: 1,
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowRadius: 5,
    textShadowOffset: { width: 0, height: 1 },
  },
});
