// The card for a reward earned out in the world, with the battle report's fanfare
// (march-report.tsx): a chest opened, a mine captured and a deed ready to claim (news-card.tsx),
// and a Ruler level gained (level-up-card.tsx).
// - The card springs in, and a glow breathes around it in the reward's color.
// - Its picture builds up (a chest rattles), then bursts into light: a flash, rays turning,
//   sparkles twinkling, with the sound and the buzz on the same beat.
// - The words rise, the rewards pop in one by one, gold drifts down the card, and a gleam sweeps
//   across the button.
// With Reduce Motion on, it all stands still, finished.

import { type ReactNode, useEffect, useEffectEvent, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  type ImageSourcePropType,
  Pressable,
  ScrollView,
  type StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';

import { twinkleAt } from '@/lib/deeds';
import { RESOURCE_IDS } from '@/lib/kingdom';
import type { Resources } from '@/lib/rules.generated';

import { CardFrame, LAIR_ART, LAIR_RADIUS, lairStyles, MainButton, NamePlate, QuietButton } from './lair-ui';
import { LOOT } from './loot-art';
import { FONT, UI } from './theme';
import { AppWindow } from './window';

/** The deed card's light, sparkles and falling gold (scripts/generate-deed-art.mjs). */
export const SHINE = {
  rays: require('@/assets/deeds/rays.png'),
  glow: require('@/assets/deeds/glow.png'),
  sparkle: require('@/assets/deeds/sparkle.png'),
  flake: require('@/assets/deeds/flake.png'),
};

/** Sparkles around the light: [dx, dy] from it in dp, size, delay in ms. */
const SPARKLES: [number, number, number, number][] = [
  [-128, -30, 20, 0],
  [118, -44, 24, 700],
  [-74, -62, 14, 1300],
  [82, 4, 14, 400],
  [-150, 30, 12, 1700],
  [148, 24, 16, 1000],
  [6, -78, 18, 1500],
];
/** Gold drifting down the card: [left share, size, duration ms, delay ms]. */
const FLAKES: [number, number, number, number][] = [
  [0.06, 1, 6200, 0],
  [0.2, 0.8, 7400, 1800],
  [0.34, 1.1, 5600, 3200],
  [0.52, 0.9, 6800, 900],
  [0.68, 1, 5900, 2500],
  [0.84, 0.85, 7100, 400],
  [0.95, 1.1, 6400, 3900],
];
/** The glow around the card: [how far out, in dp; opacity], outermost first. */
const HALO: [number, number][] = [
  [26, 0.05],
  [19, 0.07],
  [13, 0.1],
  [8, 0.14],
  [3, 0.2],
];
const fmt = new Intl.NumberFormat('en-US');

/** What moves, each from 0 to 1. */
export type Moment = {
  /** The picture's width, in dp. */
  width: number;
  /** The wait before the burst, while a chest rattles. */
  charge: Animated.Value;
  /** The picture landing with the burst; it springs a little past 1. */
  hero: Animated.Value;
  flash: Animated.Value;
  words: Animated.Value;
  tiles: Animated.Value;
  /** Loops: the light turning, the glows breathing (0 to 1 and back), the sparkles. */
  spin: Animated.Value;
  breathe: Animated.Value;
  twinkle: Animated.Value;
};

function useValue(start = 0) {
  return useState(() => new Animated.Value(start))[0];
}

type Props = {
  /** Which moment this is: another one plays from the start, in the same window. */
  id: string;
  /** The glow around the card. */
  color?: string;
  title: string;
  /** The title plate's color. */
  plate: string;
  /** How long the picture builds up before it bursts. */
  chargeMs?: number;
  /** Its sound and buzz, at the burst. */
  onBurst: () => void;
  picture: (m: Moment) => ReactNode;
  children: (m: Moment) => ReactNode;
  button: string;
  /** What the button does besides closing the card. */
  onButton?: () => void;
  /** A quiet way out under a button that does more than close it: "Later". */
  later?: string;
  footer?: string;
  onClose: () => void;
};

export function Celebration(props: Props) {
  return (
    <AppWindow onClose={props.onClose}>
      <CelebrationCard key={props.id} {...props} />
    </AppWindow>
  );
}

function CelebrationCard({ color = UI.gold, title, plate, chargeMs = 220, onBurst, picture, children, button, onButton, later, footer, onClose }: Props) {
  const { width, height } = useWindowDimensions();
  const cardW = Math.min(width - 28, 400);
  const [cardH, setCardH] = useState(640);

  const card = useValue();
  const charge = useValue();
  const hero = useValue();
  const flash = useValue();
  const words = useValue();
  const tiles = useValue();
  const spin = useValue();
  const breathe = useValue();
  const twinkle = useValue();
  const fall = useValue();
  const gleam = useValue();
  const [still, setStill] = useState(false);
  const burst = useEffectEvent(onBurst);

  useEffect(() => {
    let cancelled = false;
    let sound: ReturnType<typeof setTimeout> | undefined;
    const native = { useNativeDriver: true };
    const loops: Animated.CompositeAnimation[] = [];
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        sound = setTimeout(() => burst(), reduce ? 0 : chargeMs);
        if (reduce) {
          setStill(true);
          for (const v of [card, charge, hero, words, tiles]) v.setValue(1);
          breathe.setValue(0.5);
          twinkle.setValue(0.5);
          return;
        }
        // On fixed delays, so nothing waits for a spring to settle.
        const after = (ms: number, then: Animated.CompositeAnimation) => Animated.sequence([Animated.delay(chargeMs + ms), then]);
        Animated.parallel([
          Animated.spring(card, { toValue: 1, friction: 7, tension: 70, ...native }),
          Animated.timing(charge, { toValue: 1, duration: chargeMs, easing: Easing.linear, ...native }),
          after(0, Animated.spring(hero, { toValue: 1, friction: 5, tension: 60, ...native })),
          after(0, Animated.timing(flash, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), ...native })),
          after(260, Animated.timing(words, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), ...native })),
          after(560, Animated.timing(tiles, { toValue: 1, duration: 900, easing: Easing.linear, ...native })),
        ]).start();
        loops.push(
          Animated.loop(
            Animated.sequence([
              Animated.timing(breathe, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), ...native }),
              Animated.timing(breathe, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.sin), ...native }),
            ]),
          ),
          Animated.loop(Animated.timing(spin, { toValue: 1, duration: 16000, easing: Easing.linear, ...native })),
          Animated.loop(Animated.timing(twinkle, { toValue: 1, duration: 2000, easing: Easing.linear, ...native })),
          Animated.loop(Animated.timing(fall, { toValue: 1, duration: 8000, easing: Easing.linear, ...native })),
          Animated.loop(
            Animated.sequence([
              Animated.delay(900),
              Animated.timing(gleam, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), ...native }),
              Animated.timing(gleam, { toValue: 0, duration: 0, ...native }),
            ]),
          ),
        );
        for (const l of loops) l.start();
      });
    return () => {
      cancelled = true;
      if (sound) clearTimeout(sound);
      for (const l of loops) l.stop();
    };
  }, [chargeMs, card, charge, hero, flash, words, tiles, spin, breathe, twinkle, fall, gleam]);

  const moment: Moment = { width: cardW - 4, charge, hero, flash, words, tiles, spin, breathe, twinkle };

  return (
    <View style={styles.root}>
      <Pressable style={styles.scrim} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
      <Animated.View
        accessibilityViewIsModal
        style={{
          width: cardW,
          maxHeight: height - 40,
          opacity: card,
          transform: [{ scale: card.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] }) }],
        }}>
        {/* The glow around the whole card, breathing. */}
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }]}>
          {HALO.map(([spread, opacity]) => (
            <View
              key={spread}
              style={[
                styles.abs,
                { left: -spread, right: -spread, top: -spread, bottom: -spread },
                { borderRadius: LAIR_RADIUS + spread, opacity, backgroundColor: color },
              ]}
            />
          ))}
        </Animated.View>

        <View style={[lairStyles.card, { maxHeight: height - 40 }]} onLayout={(e) => setCardH(e.nativeEvent.layout.height)}>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
            <View style={styles.picture}>{picture(moment)}</View>
            <NamePlate text={title} color={plate} />
            {children(moment)}
            <MainButton
              label={button}
              onPress={() => {
                onClose();
                onButton?.();
              }}>
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.gleam,
                  { transform: [{ translateX: gleam.interpolate({ inputRange: [0, 1], outputRange: [-80, cardW] }) }, { skewX: '-20deg' }] },
                ]}
              />
            </MainButton>
            {later && <QuietButton label={later} onPress={onClose} />}
            {footer && <Text style={styles.footer}>{`◆ ${footer} ◆`}</Text>}
          </ScrollView>

          {/* Gold drifting down the card, each piece on its own share of one 8 s loop. */}
          {!still && (
            <View style={styles.clip} pointerEvents="none">
              {FLAKES.map(([share, size, duration, delay], i) => {
                const t = (delay % 8000) / 8000;
                const input = [0, t, Math.min(1, t + duration / 8000), 1];
                return (
                  <Animated.Image
                    key={i}
                    source={SHINE.flake}
                    style={{
                      position: 'absolute',
                      left: share * cardW,
                      top: 0,
                      width: 14 * size,
                      height: 7 * size,
                      opacity: fall.interpolate({ inputRange: input, outputRange: [0, 0, 0.9, 0], extrapolate: 'clamp' }),
                      transform: [
                        { translateY: fall.interpolate({ inputRange: input, outputRange: [-10, -10, cardH, cardH], extrapolate: 'clamp' }) },
                        { translateX: fall.interpolate({ inputRange: input, outputRange: [0, 0, i % 2 ? 30 : -30, 0], extrapolate: 'clamp' }) },
                        { rotate: fall.interpolate({ inputRange: input, outputRange: ['0deg', '0deg', i % 2 ? '540deg' : '-540deg', '0deg'], extrapolate: 'clamp' }) },
                      ],
                    }}
                  />
                );
              })}
            </View>
          )}
          <CardFrame />
        </View>
      </Animated.View>
    </View>
  );
}

/** Light rays turning around a point and a glow breathing over it, once the picture has burst. */
export function Rays({ m, x, y, size = 300, strength = 0.45 }: { m: Moment; x: number; y: number; size?: number; strength?: number }) {
  const glow = size * 0.55;
  return (
    <>
      <Animated.Image
        source={SHINE.rays}
        style={[
          styles.abs,
          { width: size, height: size, left: x - size / 2, top: y - size / 2 },
          {
            opacity: m.hero.interpolate({ inputRange: [0, 1], outputRange: [0, strength], extrapolate: 'clamp' }),
            transform: [{ rotate: m.spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
          },
        ]}
      />
      <Animated.Image
        source={SHINE.glow}
        style={[
          styles.abs,
          { width: glow, height: glow, left: x - glow / 2, top: y - glow / 2 },
          {
            opacity: Animated.multiply(m.hero, m.breathe.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.6] })),
            transform: [{ scale: m.breathe.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.15] }) }],
          },
        ]}
      />
    </>
  );
}

/** The burst itself, a flash of light gone in under a second, and sparkles twinkling around it after. */
export function Burst({ m, x, y, size = 220 }: { m: Moment; x: number; y: number; size?: number }) {
  return (
    <>
      <Animated.Image
        source={SHINE.glow}
        style={[
          styles.abs,
          { width: size, height: size, left: x - size / 2, top: y - size / 2 },
          {
            opacity: m.flash.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] }),
            transform: [{ scale: m.flash.interpolate({ inputRange: [0, 1], outputRange: [0.4, 2.8] }) }],
          },
        ]}
      />
      {SPARKLES.map(([dx, dy, s, delay], i) => {
        const { input, out } = twinkleAt(delay / 2000);
        return (
          <Animated.Image
            key={i}
            source={SHINE.sparkle}
            style={[
              styles.abs,
              { left: x + dx - s / 2, top: y + dy - s / 2, width: s, height: s },
              {
                opacity: Animated.multiply(m.hero, m.twinkle.interpolate({ inputRange: input, outputRange: out })),
                transform: [{ scale: m.twinkle.interpolate({ inputRange: input, outputRange: out.map((o) => 0.6 + o * 0.6) }) }],
              },
            ]}
          />
        );
      })}
    </>
  );
}

/** Words that rise into place after the burst. */
export function Rise({ m, children, style }: { m: Moment; children: ReactNode; style?: ViewStyle }) {
  return (
    <Animated.View
      style={[style, { opacity: m.words, transform: [{ translateY: m.words.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** One of `n` things popping in one after another, once the words are up. */
export function Pop({ m, i, n, children, style, label }: { m: Pick<Moment, 'tiles'>; i: number; n: number; children: ReactNode; style?: StyleProp<ViewStyle>; label: string }) {
  const start = (i / Math.max(n, 1)) * 0.6;
  const input = [0, start, start + 0.25, start + 0.4, 1.01];
  return (
    <Animated.View
      accessible
      accessibilityLabel={label}
      style={[
        style,
        {
          opacity: m.tiles.interpolate({ inputRange: input, outputRange: [0, 0, 1, 1, 1] }),
          transform: [{ scale: m.tiles.interpolate({ inputRange: input, outputRange: [0.4, 0.4, 1.15, 1, 1] }) }],
        },
      ]}>
      {children}
    </Animated.View>
  );
}

/** What was gained, each resource and the XP in a gold-rimmed tile; they pop in one by one with a moment. */
export function LootTiles({ m, loot }: { m?: Pick<Moment, 'tiles'>; loot: Partial<Resources> & { xp: number } }) {
  const tiles: { key: string; icon: ImageSourcePropType; amount: number; label: string }[] = RESOURCE_IDS.filter((r) => (loot[r] ?? 0) > 0).map((r) => ({
    key: r,
    icon: LOOT[r].icon,
    amount: Math.round(loot[r] ?? 0),
    label: LOOT[r].label.toLowerCase(),
  }));
  if (loot.xp > 0) tiles.push({ key: 'xp', icon: LAIR_ART.xp, amount: Math.round(loot.xp), label: 'XP' });
  // Up to five in one row; six go three and three.
  const tile = [styles.tile, tiles.length > 5 ? styles.tileOfSix : styles.tileOfFive];
  const amount = [styles.tileAmount, tiles.length === 5 && styles.amountOfFive];
  return (
    <View style={styles.tiles}>
      {tiles.map((t, i) => {
        const label = `${fmt.format(t.amount)} ${t.label}`;
        const inside = (
          <>
            <Image source={t.icon} style={t.key === 'xp' ? styles.tileXp : styles.tileIcon} />
            <Text style={amount} numberOfLines={1} adjustsFontSizeToFit>{`+${fmt.format(t.amount)}`}</Text>
          </>
        );
        return m ? (
          <Pop key={t.key} m={m} i={i} n={tiles.length} style={tile} label={label}>
            {inside}
          </Pop>
        ) : (
          <View key={t.key} style={tile} accessible accessibilityLabel={label}>
            {inside}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: UI.scrim },
  abs: { position: 'absolute' },
  scroll: { paddingBottom: 16 },
  picture: { overflow: 'hidden' },
  clip: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  gleam: { position: 'absolute', top: -10, bottom: -10, left: 0, width: 46, backgroundColor: 'rgba(255,255,255,0.22)' },
  footer: { color: UI.goldText, fontFamily: FONT.title, fontSize: 14, fontWeight: '700', textAlign: 'center', marginTop: 12, letterSpacing: 1 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 10, paddingHorizontal: 10 },
  tile: {
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: 'rgba(6,18,34,0.85)',
  },
  tileOfFive: { flex: 1, minWidth: 54, maxWidth: 72 },
  tileOfSix: { width: 96 },
  tileIcon: { width: 46, height: 46 },
  tileXp: { width: 52, height: 46 },
  tileAmount: { color: UI.cream, fontFamily: FONT.title, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'], marginTop: 2 },
  amountOfFive: { fontSize: 16 },
});
