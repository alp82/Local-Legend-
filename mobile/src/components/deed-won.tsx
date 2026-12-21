// The "Deed earned" card, after UI Assets/Example - deed earned.png: shown when a deed's tier is
// claimed on the Deeds screen. The deed's medal in a laurel wreath with a ribbon naming the tier,
// "Bronze earned!", the deed's name, what the claim paid, and Collect.
//
// It's meant to feel like a big deal, so it moves:
// - the card springs in, and a gold glow breathes around it;
// - the medal lands with a flash, light rays turn slowly behind it, and sparkles twinkle around it;
// - gold leaves drift down the card, and a gleam sweeps across Collect.
// With Reduce Motion on, it shows all of that standing still.
//
// The backdrop is cut from the mockup and the rays, glow, sparkles and leaves drawn by
// scripts/generate-deed-art.mjs, in assets/deeds/. The medal is medal-wreath.tsx's.

import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  type ImageSourcePropType,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import type { ClaimDeedResult } from '@/lib/deedsApi';
import { TIER_NAMES, twinkleAt } from '@/lib/deeds';
import { celebrate } from '@/lib/feedback';
import { RESOURCE_IDS } from '@/lib/kingdom';
import { type DeedTierId, rules } from '@/lib/rules.generated';

import { CardFrame, LAIR_ART, LAIR_NAVY, LAIR_RADIUS, MainButton, SectionTitle } from './lair-ui';
import { LOOT } from './loot-art';
import { LAUREL_ART, LAUREL_SIZE, MedalWreath, px, WREATH } from './medal-wreath';
import { FONT, UI } from './theme';
import { AppWindow } from './window';

type Claimed = Extract<ClaimDeedResult, { ok: true }>;

const ART = {
  backdrop: require('@/assets/deeds/backdrop.png'),
  rays: require('@/assets/deeds/rays.png'),
  glow: require('@/assets/deeds/glow.png'),
  sparkle: require('@/assets/deeds/sparkle.png'),
  flake: require('@/assets/deeds/flake.png'),
};

const TAGLINE: Record<DeedTierId, string> = {
  bronze: 'Your journey has reached a new milestone.',
  silver: 'Your name is spreading across the realm.',
  gold: 'The whole realm will sing of this.',
};

/** Sparkles around the medal: [dx, dy] from its center in dp, size, delay in ms. */
const SPARKLES: [number, number, number, number][] = [
  [0, -80, 30, 0],
  [-76, -46, 18, 500],
  [80, -40, 22, 1100],
  [-96, 18, 14, 1600],
  [96, 30, 16, 300],
  [-52, 58, 12, 900],
  [60, 62, 12, 1400],
];
/** Leaves drifting down the card: [left share, size, duration ms, delay ms]. */
const FLAKES: [number, number, number, number][] = [
  [0.08, 1, 6200, 0],
  [0.22, 0.8, 7400, 1800],
  [0.36, 1.1, 5600, 3200],
  [0.55, 0.9, 6800, 900],
  [0.7, 1, 5900, 2500],
  [0.86, 0.85, 7100, 400],
  [0.94, 1.1, 6400, 3900],
];

const fmt = new Intl.NumberFormat('en-US');

function useValue(start = 0) {
  return useState(() => new Animated.Value(start))[0];
}

export function DeedWonCard({ result, onClose }: { result: Claimed; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const cardW = Math.min(width - 28, 390);
  const [cardH, setCardH] = useState(560);
  const deed = rules.deeds.list.find((d) => d.id === result.deed);
  const loot = RESOURCE_IDS.filter((r) => (result.reward[r] ?? 0) > 0);
  const capped = result.capped ? RESOURCE_IDS.filter((r) => (result.capped?.[r] ?? 0) > 0) : [];
  const tier = result.tier;

  // Entrances: the card, the medal (with a flash), the words, the rewards.
  const card = useValue();
  const medal = useValue();
  const flash = useValue();
  const words = useValue();
  const tiles = useValue();
  // Loops: the rays turning, the glows breathing, the sparkles, the leaves and the gleam.
  const spin = useValue();
  const breathe = useValue();
  const twinkle = useValue();
  const fall = useValue();
  const gleam = useValue();
  const [still, setStill] = useState(false);

  // The fanfare as the card opens. A Ruler level it brought has its own card after (level-up-card.tsx).
  useEffect(() => {
    celebrate('deed');
  }, []);

  useEffect(() => {
    let cancelled = false;
    const native = { useNativeDriver: true };
    const loops: Animated.CompositeAnimation[] = [];
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) {
          setStill(true);
          for (const v of [card, medal, words, tiles]) v.setValue(1);
          breathe.setValue(0.5);
          twinkle.setValue(0.5);
          return;
        }
        Animated.sequence([
          Animated.spring(card, { toValue: 1, friction: 7, tension: 70, ...native }),
          Animated.parallel([
            Animated.spring(medal, { toValue: 1, friction: 4, tension: 60, ...native }),
            Animated.timing(flash, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), ...native }),
            Animated.sequence([
              Animated.delay(250),
              Animated.timing(words, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), ...native }),
              Animated.spring(tiles, { toValue: 1, friction: 6, tension: 80, ...native }),
            ]),
          ]),
        ]).start();
        loops.push(
          Animated.loop(Animated.timing(spin, { toValue: 1, duration: 16000, easing: Easing.linear, ...native })),
          Animated.loop(
            Animated.sequence([
              Animated.timing(breathe, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), ...native }),
              Animated.timing(breathe, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.sin), ...native }),
            ]),
          ),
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
      for (const l of loops) l.stop();
    };
  }, [card, medal, flash, words, tiles, spin, breathe, twinkle, fall, gleam]);

  const rise = (v: Animated.Value, by = 14) => ({
    opacity: v,
    transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [by, 0] }) }],
  });

  return (
    <AppWindow onClose={onClose}>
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
          {/* The glow around the whole card, breathing: soft gold rings, wider and fainter outward. */}
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) }]}>
            {HALO.map(([spread, opacity]) => (
              <View
                key={spread}
                style={[styles.halo, { left: -spread, right: -spread, top: -spread, bottom: -spread, borderRadius: LAIR_RADIUS + spread, opacity }]}
              />
            ))}
          </Animated.View>

          <View style={styles.card} onLayout={(e) => setCardH(e.nativeEvent.layout.height)}>
            {/* The card's own painting, clipped to its rounded frame: banners, mountains, falling leaves. */}
            <View style={styles.clip} pointerEvents="none">
              <Image source={ART.backdrop} style={styles.backdropLeft} />
              <Image source={ART.backdrop} style={styles.backdropRight} />
              {!still &&
                FLAKES.map(([share, size, duration, delay], i) => {
                  // Each leaf runs its own share of the one 8 s loop, offset by its delay.
                  const t = (delay % 8000) / 8000;
                  const span = duration / 8000;
                  const input = [0, t, Math.min(1, t + span), 1];
                  return (
                    <Animated.Image
                      key={i}
                      source={ART.flake}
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
            <CardFrame />

            {/* The medal, its light, and its wreath. */}
            <View style={styles.medalBox}>
              <Animated.Image
                source={ART.rays}
                style={[
                  styles.centered,
                  { width: 330, height: 330, left: WREATH.cx - 165, top: WREATH.cy - 165 },
                  {
                    opacity: medal.interpolate({ inputRange: [0, 1], outputRange: [0, 0.95], extrapolate: 'clamp' }),
                    transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
                  },
                ]}
              />
              <Animated.Image
                source={ART.glow}
                style={[
                  styles.centered,
                  { width: 220, height: 220, left: WREATH.cx - 110, top: WREATH.cy - 110 },
                  {
                    opacity: Animated.multiply(medal, breathe.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0.95] })),
                    transform: [{ scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.12] }) }],
                  },
                ]}
              />
              {/* The flash as the medal lands: a burst of light, gone in under a second. */}
              <Animated.Image
                source={ART.glow}
                style={[
                  styles.centered,
                  { width: 200, height: 200, left: WREATH.cx - 100, top: WREATH.cy - 100 },
                  {
                    opacity: flash.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] }),
                    transform: [{ scale: flash.interpolate({ inputRange: [0, 1], outputRange: [0.4, 2.6] }) }],
                  },
                ]}
              />

              <Animated.View
                style={[
                  StyleSheet.absoluteFill,
                  {
                    opacity: medal.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
                    transform: [{ scale: medal.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) }],
                  },
                ]}>
                <MedalWreath deed={result.deed} tier={tier} />
              </Animated.View>

              {SPARKLES.map(([dx, dy, size, delay], i) => {
                const { input, out } = twinkleAt(delay / 2000);
                return (
                  <Animated.Image
                    key={i}
                    source={ART.sparkle}
                    style={[
                      styles.abs,
                      { left: WREATH.cx + dx - size / 2, top: WREATH.cy + dy - size / 2, width: size, height: size },
                      {
                        opacity: Animated.multiply(medal, twinkle.interpolate({ inputRange: input, outputRange: out })),
                        transform: [{ scale: twinkle.interpolate({ inputRange: input, outputRange: out.map((o) => 0.6 + o * 0.6) }) }],
                      },
                    ]}
                  />
                );
              })}
            </View>

            <Animated.View style={[styles.words, rise(words)]}>
              <Text style={styles.title} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>
                {`${TIER_NAMES[tier]} earned!`}
              </Text>
              <View style={styles.nameRow}>
                <View style={styles.nameLine} />
                <Text style={styles.name} numberOfLines={1} adjustsFontSizeToFit>
                  {deed?.name ?? ''}
                </Text>
                <View style={styles.nameLine} />
              </View>
              <Text style={styles.tagline}>{TAGLINE[tier]}</Text>
            </Animated.View>

            <Animated.View style={[styles.receive, rise(words, 8)]}>
              <SectionTitle text="YOU RECEIVE" />
            </Animated.View>

            <Animated.View
              style={[
                styles.tiles,
                { opacity: tiles, transform: [{ scale: tiles.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] },
              ]}>
              {loot.map((r) => (
                <Tile key={r} tier={tier} icon={LOOT[r].icon} amount={result.reward[r]} label={LOOT[r].label.toLowerCase()} />
              ))}
              {result.xp > 0 && <Tile tier={tier} icon={LAIR_ART.xp} amount={result.xp} label="XP" />}
            </Animated.View>

            {capped.length > 0 && <Text style={styles.note}>{`Your Treasury was full: some ${capped.join(' and ')} didn't fit.`}</Text>}
            {result.levelUp && <Text style={styles.levelUp}>{`Ruler level ${result.rulerLevel}!`}</Text>}

            <View style={styles.collect}>
              <MainButton label="Collect" onPress={onClose}>
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.gleam,
                  { transform: [{ translateX: gleam.interpolate({ inputRange: [0, 1], outputRange: [-80, cardW] }) }, { skewX: '-20deg' }] },
                ]}
              />
              </MainButton>
            </View>
          </View>
        </Animated.View>
      </View>
    </AppWindow>
  );
}

function Tile({ tier, icon, amount, label }: { tier: DeedTierId; icon: ImageSourcePropType; amount: number; label: string }) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${fmt.format(Math.round(amount))} ${label}`}>
      <Image source={LAUREL_ART[tier]} style={[styles.tileLaurel, styles.tileLaurelLeft]} />
      <Image source={LAUREL_ART[tier]} style={[styles.tileLaurel, styles.tileLaurelRight]} />
      <Image source={icon} style={styles.tileIcon} resizeMode="contain" />
      <Text style={styles.tileAmount}>{`+${fmt.format(Math.round(amount))}`}</Text>
    </View>
  );
}

/** The glow around the card: [how far out, in dp; opacity], outermost first. */
const HALO: [number, number][] = [
  [30, 0.05],
  [22, 0.07],
  [15, 0.1],
  [9, 0.14],
  [4, 0.2],
];

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: UI.scrim },
  halo: { position: 'absolute', backgroundColor: UI.gold },
  card: {
    borderRadius: LAIR_RADIUS,
    borderWidth: 2,
    borderColor: UI.goldLine,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 20,
    alignItems: 'center',
  },
  clip: { ...StyleSheet.absoluteFill, borderRadius: LAIR_RADIUS - 2, overflow: 'hidden', backgroundColor: LAIR_NAVY },
  backdropLeft: { position: 'absolute', left: 0, top: 0, width: px(220), height: px(300) },
  backdropRight: { position: 'absolute', right: 0, top: 0, width: px(220), height: px(300), transform: [{ scaleX: -1 }] },

  medalBox: { width: WREATH.width, height: WREATH.height },
  centered: { position: 'absolute' },
  abs: { position: 'absolute' },

  words: { alignItems: 'center', gap: 4, marginTop: 4, alignSelf: 'stretch' },
  title: {
    color: UI.cream,
    fontFamily: FONT.title,
    fontSize: 36,
    fontWeight: '800',
    textAlign: 'center',
    textShadowColor: 'rgba(232,178,58,0.7)',
    textShadowRadius: 14,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch', justifyContent: 'center' },
  nameLine: { flex: 1, maxWidth: 56, height: 1.5, backgroundColor: UI.goldLine },
  name: { color: UI.cream, fontFamily: FONT.title, fontSize: 22, fontStyle: 'italic', fontWeight: '600', flexShrink: 1 },
  tagline: { color: UI.muted, fontFamily: FONT.title, fontSize: 14, fontStyle: 'italic', textAlign: 'center', marginTop: 2 },

  receive: { alignSelf: 'stretch' },

  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 12 },
  // Three in a row on a 390 pt phone.
  tile: {
    width: 96,
    height: 92,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: 'rgba(10,24,40,0.85)',
    overflow: 'hidden',
  },
  tileLaurel: { position: 'absolute', top: 10, width: LAUREL_SIZE.width * 0.5, height: LAUREL_SIZE.height * 0.5, opacity: 0.22 },
  tileLaurelLeft: { left: 6 },
  tileLaurelRight: { right: 6, transform: [{ scaleX: -1 }] },
  tileIcon: { width: 50, height: 50 },
  tileAmount: { color: UI.cream, fontFamily: FONT.title, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },

  note: { color: UI.muted, fontSize: 13, textAlign: 'center', marginTop: 10 },
  levelUp: { color: UI.goldText, fontFamily: FONT.title, fontSize: 18, fontWeight: '800', textAlign: 'center', marginTop: 8 },

  // The button brings its own margins; the card's padding is already there.
  collect: { alignSelf: 'stretch', marginHorizontal: -16 },
  gleam: { position: 'absolute', top: -10, bottom: -10, left: 0, width: 46, backgroundColor: 'rgba(255,255,255,0.22)' },
});
