// The painting at the top of a card: what the card is about, in the game's own landscapes. A trade
// shows what it gives, a spell the one who casts it, the Mist its fog over the valley.
// scripts/paint-card-art.mjs paints them, and docs/art.md ("Card scenes") lists which card has which.
// The painting settles into place as the card opens, light breathes over it, and when something
// worked (`done`) it flashes and its sparkles light up. With Reduce Motion on, it stands still.

import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, type ImageSourcePropType, StyleSheet, Text, View } from 'react-native';

import { twinkleAt } from '@/lib/deeds';
import type { ResourceId, SpellId } from '@/lib/rules.generated';

import { SHINE } from './celebration';
import { UI } from './theme';

export type SceneId =
  | ResourceId
  | SpellId
  | 'beacon'
  | 'boss'
  | 'castle'
  | 'friends'
  | 'guide'
  | 'kingdom'
  | 'lost'
  | 'mist'
  | 'night'
  | 'reclaimed'
  | 'scout'
  | 'trouble'
  | 'valley';

const SCENES: Record<SceneId, ImageSourcePropType> = {
  gold: require('@/assets/cards/gold.jpg'),
  wood: require('@/assets/cards/wood.jpg'),
  stone: require('@/assets/cards/stone.jpg'),
  crystal: require('@/assets/cards/crystal.jpg'),
  gems: require('@/assets/cards/gems.jpg'),
  lure: require('@/assets/cards/lure.jpg'),
  scry: require('@/assets/cards/scry.jpg'),
  ward: require('@/assets/cards/ward.jpg'),
  rally: require('@/assets/cards/rally.jpg'),
  farSight: require('@/assets/cards/farSight.jpg'),
  beacon: require('@/assets/cards/beacon.jpg'),
  boss: require('@/assets/cards/boss.jpg'),
  castle: require('@/assets/cards/castle.jpg'),
  friends: require('@/assets/cards/friends.jpg'),
  guide: require('@/assets/cards/guide.jpg'),
  kingdom: require('@/assets/cards/kingdom.jpg'),
  lost: require('@/assets/cards/lost.jpg'),
  mist: require('@/assets/cards/mist.jpg'),
  night: require('@/assets/cards/night.jpg'),
  reclaimed: require('@/assets/cards/reclaimed.jpg'),
  scout: require('@/assets/cards/scout.jpg'),
  trouble: require('@/assets/cards/trouble.jpg'),
  valley: require('@/assets/cards/valley.jpg'),
};
/** Width over height (scripts/paint-card-art.mjs). */
const RATIO = 1080 / 480;
/** Sparkles over the painting: [left and top share, size, delay in ms]. */
const SPARKLES: [number, number, number, number][] = [
  [0.16, 0.24, 20, 0],
  [0.8, 0.16, 24, 700],
  [0.3, 0.12, 14, 1300],
  [0.88, 0.46, 14, 400],
  [0.1, 0.54, 13, 1700],
  [0.68, 0.3, 14, 1000],
];

export function CardScene({
  scene,
  kicker,
  done,
  busy,
  bad,
  width,
}: {
  scene: SceneId;
  /** Where it belongs, in small capitals: "Mage Guild". */
  kicker?: string;
  /** It worked: the painting flashes and sparkles. */
  done?: boolean;
  /** Waiting for the server: the light breathes harder. */
  busy?: boolean;
  /** It didn't work: the painting darkens to red. */
  bad?: boolean;
  width: number;
}) {
  const height = Math.round(width / RATIO);
  const [land] = useState(() => new Animated.Value(0));
  const [flash] = useState(() => new Animated.Value(0));
  const [breathe] = useState(() => new Animated.Value(0.5));
  const [twinkle] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let cancelled = false;
    const native = { useNativeDriver: true };
    const loops: Animated.CompositeAnimation[] = [];
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) {
          land.setValue(1);
          return;
        }
        Animated.timing(land, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), ...native }).start();
        if (done) Animated.timing(flash, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), ...native }).start();
        loops.push(
          Animated.loop(
            Animated.sequence([
              Animated.timing(breathe, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.sin), ...native }),
              Animated.timing(breathe, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.sin), ...native }),
            ]),
          ),
          Animated.loop(Animated.timing(twinkle, { toValue: 1, duration: 2000, easing: Easing.linear, ...native })),
        );
        for (const l of loops) l.start();
      });
    return () => {
      cancelled = true;
      for (const l of loops) l.stop();
    };
  }, [done, land, flash, breathe, twinkle]);

  const at = (size: number) => ({ position: 'absolute' as const, width: size, height: size, left: width / 2 - size / 2, top: height * 0.46 - size / 2 });
  return (
    <View style={[styles.box, { width, height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.Image
        source={SCENES[scene]}
        accessibilityIgnoresInvertColors
        style={{ width, height, transform: [{ scale: land.interpolate({ inputRange: [0, 1], outputRange: [1.08, 1] }) }] }}
      />
      {bad && <View style={[styles.bad, { height: height * 0.8 }]} />}
      {!bad && (
        <Animated.Image
          source={SHINE.glow}
          style={[at(height * 1.5), { opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: busy ? [0.2, 0.6] : [0.04, 0.18] }) }]}
        />
      )}
      {done && (
        <>
          {SPARKLES.map(([x, y, size, delay], i) => {
            const { input, out } = twinkleAt(delay / 2000);
            return (
              <Animated.Image
                key={i}
                source={SHINE.sparkle}
                style={{
                  position: 'absolute',
                  left: x * width - size / 2,
                  top: y * height - size / 2,
                  width: size,
                  height: size,
                  opacity: twinkle.interpolate({ inputRange: input, outputRange: out }),
                }}
              />
            );
          })}
          <Animated.Image
            source={SHINE.glow}
            style={[
              at(200),
              {
                opacity: flash.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] }),
                transform: [{ scale: flash.interpolate({ inputRange: [0, 1], outputRange: [0.4, 2.6] }) }],
              },
            ]}
          />
        </>
      )}
      {kicker && (
        <View style={styles.kicker}>
          <Text style={styles.kickerText}>{kicker.toUpperCase()}</Text>
        </View>
      )}
    </View>
  );
}

/** A scene behind something of its own, like a new mine or a medal: it fills the stage it's put in. */
export function SceneBehind({ scene }: { scene: SceneId }) {
  return <Image source={SCENES[scene]} style={styles.behind} resizeMode="cover" accessibilityIgnoresInvertColors />;
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden' },
  behind: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  bad: { position: 'absolute', left: 0, right: 0, top: 0, backgroundColor: 'rgba(58,8,16,0.42)' },
  kicker: {
    position: 'absolute',
    left: 14,
    top: 14,
    maxWidth: '62%',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(6,18,34,0.72)',
  },
  kickerText: { color: UI.goldText, fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
});
