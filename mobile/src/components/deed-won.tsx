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
// The laurels, ribbon and backdrop are cut from the mockup and the rays, glow, sparkles and leaves
// drawn by scripts/generate-deed-art.mjs, in assets/deeds/. The medal is placed by the mockup's own
// layout: every MEDAL_BOX position is in mockup pixels, divided by PX_PER_DP.

import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  type ImageSourcePropType,
  Modal,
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

import { LOOT } from './cache-card';
import { DEED_ART } from './deed-medal';
import { FONT, UI } from './theme';

type Claimed = Extract<ClaimDeedResult, { ok: true }>;

const ART = {
  laurel: {
    bronze: require('@/assets/deeds/laurel-bronze.png'),
    silver: require('@/assets/deeds/laurel-silver.png'),
    gold: require('@/assets/deeds/laurel-gold.png'),
  } as Record<DeedTierId, ImageSourcePropType>,
  ribbon: {
    bronze: require('@/assets/deeds/ribbon-bronze.png'),
    silver: require('@/assets/deeds/ribbon-silver.png'),
    gold: require('@/assets/deeds/ribbon-gold.png'),
  } as Record<DeedTierId, ImageSourcePropType>,
  backdrop: require('@/assets/deeds/backdrop.png'),
  rays: require('@/assets/deeds/rays.png'),
  glow: require('@/assets/deeds/glow.png'),
  sparkle: require('@/assets/deeds/sparkle.png'),
  flake: require('@/assets/deeds/flake.png'),
};

/** Each tier's metal: the medal's ring, its dark inside, and the ribbon's lettering. */
const METAL: Record<DeedTierId, { ring: string; rim: string; inside: string; letters: string }> = {
  bronze: { ring: '#C27A45', rim: '#F0B67C', inside: '#3B2416', letters: '#4A2812' },
  silver: { ring: '#B9C3D0', rim: '#F4F7FB', inside: '#273142', letters: '#2C3442' },
  gold: { ring: '#E3AE3A', rim: '#FFE7A0', inside: '#3E2C0A', letters: '#563805' },
};

const TAGLINE: Record<DeedTierId, string> = {
  bronze: 'Your journey has reached a new milestone.',
  silver: 'Your name is spreading across the realm.',
  gold: 'The whole realm will sing of this.',
};

/** Mockup pixels per dp (scripts/generate-deed-art.mjs). */
const PX_PER_DP = 1.9;
const px = (v: number) => v / PX_PER_DP;
/** The medal's box in the mockup, and where its pieces sit in it. */
const MEDAL_BOX = { x: 300, y: 360, w: 340, h: 250 };
const RING = { cx: 470, cy: 470, r: 104 };
const LAUREL = { x: 312, y: 400, w: 100, h: 148 };
const RIBBON = { x: 334, y: 516, w: 274, h: 90 };
/** The ribbon's lettering, centered here. */
const LETTERS = { cx: 471, cy: 548, w: 190 };
const at = (x: number, y: number) => ({ left: px(x - MEDAL_BOX.x), top: px(y - MEDAL_BOX.y) });
const CENTER = at(RING.cx, RING.cy);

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
  const metal = METAL[tier];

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

  // The fanfare as the card opens: the Ruler level's when the deed brought one.
  useEffect(() => {
    celebrate(result.levelUp ? 'levelUp' : 'deed');
  }, [result.levelUp]);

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
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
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
                style={[styles.halo, { left: -spread, right: -spread, top: -spread, bottom: -spread, borderRadius: RADIUS + spread, opacity }]}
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
            <View style={styles.frame} pointerEvents="none" />
            {(['tl', 'tr', 'bl', 'br'] as const).map((c) => (
              <View key={c} style={[styles.corner, CORNERS[c]]} pointerEvents="none" />
            ))}

            {/* The medal, its light, and its wreath. */}
            <View style={styles.medalBox}>
              <Animated.Image
                source={ART.rays}
                style={[
                  styles.centered,
                  { width: 330, height: 330, left: CENTER.left - 165, top: CENTER.top - 165 },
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
                  { width: 220, height: 220, left: CENTER.left - 110, top: CENTER.top - 110 },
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
                  { width: 200, height: 200, left: CENTER.left - 100, top: CENTER.top - 100 },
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
                <Image source={ART.laurel[tier]} style={[styles.abs, at(LAUREL.x, LAUREL.y), { width: px(LAUREL.w), height: px(LAUREL.h) }]} />
                <Image
                  source={ART.laurel[tier]}
                  style={[
                    styles.abs,
                    at(2 * RING.cx - LAUREL.x - LAUREL.w, LAUREL.y),
                    { width: px(LAUREL.w), height: px(LAUREL.h), transform: [{ scaleX: -1 }] },
                  ]}
                />
                <View
                  style={[
                    styles.abs,
                    styles.ring,
                    at(RING.cx - RING.r, RING.cy - RING.r),
                    {
                      width: px(RING.r * 2),
                      height: px(RING.r * 2),
                      borderRadius: px(RING.r),
                      borderColor: metal.ring,
                      backgroundColor: metal.inside,
                    },
                  ]}>
                  <View style={[styles.rim, { borderColor: metal.rim, borderRadius: px(RING.r) - 7 }]} />
                  <Image source={DEED_ART[result.deed]} style={{ width: px(RING.r * 2) * 0.58, height: px(RING.r * 2) * 0.58 }} resizeMode="contain" />
                </View>
                <Image source={ART.ribbon[tier]} style={[styles.abs, at(RIBBON.x, RIBBON.y), { width: px(RIBBON.w), height: px(RIBBON.h) }]} />
                <Text
                  style={[
                    styles.abs,
                    styles.letters,
                    { color: metal.letters, left: px(LETTERS.cx - MEDAL_BOX.x - LETTERS.w / 2), top: px(LETTERS.cy - MEDAL_BOX.y) - 10, width: px(LETTERS.w) },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit>
                  {TIER_NAMES[tier].toUpperCase()}
                </Text>
              </Animated.View>

              {SPARKLES.map(([dx, dy, size, delay], i) => {
                const { input, out } = twinkleAt(delay / 2000);
                return (
                  <Animated.Image
                    key={i}
                    source={ART.sparkle}
                    style={[
                      styles.abs,
                      { left: CENTER.left + dx - size / 2, top: CENTER.top + dy - size / 2, width: size, height: size },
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
              <View style={styles.receiveLine} />
              <Text style={styles.receiveDot}>✦</Text>
              <View style={styles.receiveBadge}>
                <Text style={styles.receiveText}>YOU RECEIVE</Text>
              </View>
              <Text style={styles.receiveDot}>✦</Text>
              <View style={styles.receiveLine} />
            </Animated.View>

            <Animated.View
              style={[
                styles.tiles,
                { opacity: tiles, transform: [{ scale: tiles.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] },
              ]}>
              {loot.map((r) => (
                <Tile key={r} tier={tier} icon={LOOT[r].icon} amount={result.reward[r]} label={LOOT[r].label.toLowerCase()} />
              ))}
              {result.xp > 0 && <Tile tier={tier} icon={ART.sparkle} amount={result.xp} label="XP" small />}
            </Animated.View>

            {capped.length > 0 && <Text style={styles.note}>{`Your Treasury was full: some ${capped.join(' and ')} didn't fit.`}</Text>}
            {result.levelUp && <Text style={styles.levelUp}>{`Ruler level ${result.rulerLevel}!`}</Text>}

            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={({ pressed }) => [styles.collect, pressed && styles.collectPressed]}>
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.gleam,
                  { transform: [{ translateX: gleam.interpolate({ inputRange: [0, 1], outputRange: [-80, cardW] }) }, { skewX: '-20deg' }] },
                ]}
              />
              <Text style={styles.collectFlourish}>{'—✦'}</Text>
              <Text style={styles.collectText}>Collect</Text>
              <Text style={styles.collectFlourish}>{'✦—'}</Text>
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

function Tile({ tier, icon, amount, label, small }: { tier: DeedTierId; icon: ImageSourcePropType; amount: number; label: string; small?: boolean }) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${fmt.format(Math.round(amount))} ${label}`}>
      <Image source={ART.laurel[tier]} style={[styles.tileLaurel, styles.tileLaurelLeft]} />
      <Image source={ART.laurel[tier]} style={[styles.tileLaurel, styles.tileLaurelRight]} />
      <Image source={icon} style={small ? styles.tileStar : styles.tileIcon} />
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

/** The card's navy, as the mockup paints it. */
const NAVY = '#0F2236';
const RADIUS = 22;
const INSET = 6;

const CORNERS = {
  tl: { left: INSET - 4, top: INSET - 4 },
  tr: { right: INSET - 4, top: INSET - 4 },
  bl: { left: INSET - 4, bottom: INSET - 4 },
  br: { right: INSET - 4, bottom: INSET - 4 },
};

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(2,7,16,0.8)' },
  halo: { position: 'absolute', backgroundColor: UI.gold },
  card: {
    borderRadius: RADIUS,
    borderWidth: 2,
    borderColor: UI.goldLine,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 20,
    alignItems: 'center',
  },
  clip: { ...StyleSheet.absoluteFill, borderRadius: RADIUS - 2, overflow: 'hidden', backgroundColor: NAVY },
  backdropLeft: { position: 'absolute', left: 0, top: 0, width: px(220), height: px(300) },
  backdropRight: { position: 'absolute', right: 0, top: 0, width: px(220), height: px(300), transform: [{ scaleX: -1 }] },
  frame: {
    position: 'absolute',
    left: INSET,
    right: INSET,
    top: INSET,
    bottom: INSET,
    borderRadius: RADIUS - INSET,
    borderWidth: 1,
    borderColor: 'rgba(232,196,106,0.45)',
  },
  corner: { position: 'absolute', width: 9, height: 9, backgroundColor: UI.gold, transform: [{ rotate: '45deg' }] },

  medalBox: { width: px(MEDAL_BOX.w), height: px(MEDAL_BOX.h) },
  centered: { position: 'absolute' },
  abs: { position: 'absolute' },
  ring: { borderWidth: 7, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  rim: { ...StyleSheet.absoluteFill, borderWidth: 1.5, opacity: 0.7 },
  letters: { fontFamily: FONT.title, fontSize: 13, fontWeight: '800', letterSpacing: 1.5, textAlign: 'center' },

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

  receive: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: 6, marginTop: 16 },
  receiveLine: { flex: 1, height: 1, backgroundColor: UI.line },
  receiveDot: { color: UI.gold, fontSize: 10 },
  receiveBadge: {
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    borderRadius: 6,
    backgroundColor: 'rgba(40,30,12,0.6)',
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  receiveText: { color: UI.goldText, fontFamily: FONT.title, fontSize: 13, fontWeight: '800', letterSpacing: 3 },

  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginTop: 12 },
  tile: {
    width: 104,
    height: 92,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: 'rgba(10,24,40,0.85)',
    overflow: 'hidden',
  },
  tileLaurel: { position: 'absolute', top: 10, width: px(LAUREL.w) * 0.5, height: px(LAUREL.h) * 0.5, opacity: 0.22 },
  tileLaurelLeft: { left: 6 },
  tileLaurelRight: { right: 6, transform: [{ scaleX: -1 }] },
  tileIcon: { width: 50, height: 50 },
  tileStar: { width: 44, height: 44, marginVertical: 3 },
  tileAmount: { color: UI.cream, fontFamily: FONT.title, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },

  note: { color: UI.muted, fontSize: 13, textAlign: 'center', marginTop: 10 },
  levelUp: { color: UI.good, fontSize: 18, fontWeight: '800', textAlign: 'center', marginTop: 8 },

  collect: {
    alignSelf: 'stretch',
    marginTop: 18,
    height: 58,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#E8C46A',
    backgroundColor: UI.action,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    overflow: 'hidden',
    shadowColor: UI.gold,
    shadowOpacity: 0.55,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  collectPressed: { backgroundColor: UI.actionPressed },
  collectText: { color: UI.cream, fontFamily: FONT.title, fontSize: 26, fontWeight: '800' },
  collectFlourish: { color: UI.goldText, fontSize: 14 },
  gleam: { position: 'absolute', top: -10, bottom: -10, left: 0, width: 46, backgroundColor: 'rgba(255,255,255,0.22)' },
});
