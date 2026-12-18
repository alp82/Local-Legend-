// The card for a detour cache tapped on the map, after UI Assets/Example - chest card.png and in
// the lair cards' style (lair-ui.tsx): the hidden chest overgrown with ivy, glowing in the cache's
// color, its name on a plate, where it is and the detour it adds, a line of lore, what's inside as
// gold-rimmed reward tiles with the XP it gives, and how to open it: walk within 30 m before the
// day ends. Then the Mage Guild's Lure when it's there to cast. Once collected, the chest dims and
// the card says it's in your treasury. The server decides every offer and collection; this only
// shows them.
//
// It moves: the card springs in, the painting settles, light breathes over the chest's seam,
// sparkles twinkle round it and motes drift up, the rewards pop in one by one, and a gleam sweeps
// the Walk button. Reduce Motion shows it all still.

import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  type ImageSourcePropType,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { twinkleAt } from '@/lib/deeds';
import { REWARD_COLORS } from '@/lib/detours';
import type { DetourOffer, RewardKind } from '@/lib/detoursApi';
import { RESOURCE_IDS } from '@/lib/kingdom';
import type { Resources } from '@/lib/rules.generated';

import { CardFrame, CloseButton, LAIR_ART, LAIR_RADIUS, lairStyles, NamePlate, SectionTitle } from './lair-ui';
import { FONT, UI } from './theme';

/** The hidden chest on the map (UI Assets/Cache - Hidden chest.png). */
export const CACHE_ART: Record<'chest' | 'collected', ImageSourcePropType> = {
  chest: require('@/assets/map/cache-chest.png'),
  collected: require('@/assets/map/cache-chest-collected.png'),
};

export const LOOT: Record<keyof Resources, { label: string; icon: ImageSourcePropType }> = {
  gold: { label: 'Gold', icon: require('@/assets/ui/loot-gold.png') },
  wood: { label: 'Wood', icon: require('@/assets/ui/loot-wood.png') },
  stone: { label: 'Stone', icon: require('@/assets/ui/loot-stone.png') },
  crystal: { label: 'Crystal', icon: require('@/assets/ui/loot-crystal.png') },
  gems: { label: 'Gems', icon: require('@/assets/ui/loot-gems.png') },
};

/** The card's painting (scripts/cut-lair-art.mjs) and its shape. */
export const CHEST_HERO = require('@/assets/lair/chest-hero.jpg');
export const CHEST_HERO_RATIO = 790 / 344;
/** Where the chest's glowing seam sits in the painting, as shares of its width and height. */
const SEAM = { x: 0.56, y: 0.52 };
/** The deed card's light and sparkles (scripts/generate-deed-art.mjs). */
const SHINE = {
  glow: require('@/assets/deeds/glow.png'),
  sparkle: require('@/assets/deeds/sparkle.png'),
};
const ICON_STEPS = require('@/assets/ui/icon-steps.png');

/** The plate's name for each kind of cache, and its line of lore. */
export const CHEST_NAMES: Record<RewardKind, string> = {
  common: 'Hidden Chest',
  crystal: 'Crystal Chest',
  gem: 'Jeweled Chest',
};
const LORE: Record<RewardKind, string> = {
  common: 'A weathered chest, overgrown and long forgotten… who knows what waits inside?',
  crystal: 'Ivy has crept over the lid, yet something inside still hums with a cold blue light.',
  gem: 'Roots and moss hold it fast, but the lid can barely keep the glitter in.',
};

/** Sparkles round the chest: [dx, dy] from its seam in dp, size, delay in ms. */
const SPARKLES: [number, number, number, number][] = [
  [-112, -40, 18, 0],
  [104, -52, 22, 700],
  [-60, -70, 12, 1300],
  [128, 6, 14, 400],
  [-136, 24, 12, 1700],
  [40, -78, 16, 1000],
];
/** Motes of light drifting up from the chest: [dx from the seam in dp, size, start as a share of the loop]. Each rises for RISE of it. */
const MOTES: [number, number, number][] = [
  [-70, 5, 0],
  [80, 4, 0.08],
  [-20, 4, 0.16],
  [120, 5, 0.24],
  [30, 6, 0.32],
  [-110, 3, 0.4],
];
const RISE = 0.6;
/** The glow around the card: [how far out, in dp; opacity], outermost first. */
const HALO: [number, number][] = [
  [22, 0.05],
  [15, 0.08],
  [9, 0.11],
  [4, 0.16],
];

const CREAM = UI.cream;
const GOLD_RIM = '#E8C46A';
const NAVY_PLATE = '#16365A';
const fmt = new Intl.NumberFormat('en-US');

type Reward = { key: string; icon: ImageSourcePropType; amount: number; label: string; xp?: boolean };

function useValue(start = 0) {
  return useState(() => new Animated.Value(start))[0];
}

export function CacheCard({
  offer,
  place,
  onClose,
  lure,
}: {
  offer: DetourOffer;
  place: string;
  onClose: () => void;
  /** The Mage Guild's Lure: pull this cache closer to the route. */
  lure?: { label: string; onPress: () => void } | null;
}) {
  const { width, height } = useWindowDimensions();
  const cardW = Math.min(width - 28, 400);
  const heroW = cardW - 4;
  const heroH = heroW / CHEST_HERO_RATIO;
  const seamX = heroW * SEAM.x;
  const seamY = heroH * SEAM.y;

  const collected = offer.collectedAt !== null;
  const color = REWARD_COLORS[offer.rewardKind];
  const until = new Date(offer.validUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const rewards: Reward[] = RESOURCE_IDS.filter((id) => (offer.reward[id] ?? 0) > 0).map((id) => ({
    key: id,
    icon: LOOT[id].icon,
    amount: offer.reward[id] ?? 0,
    label: LOOT[id].label,
  }));
  rewards.push({ key: 'xp', icon: LAIR_ART.xp, amount: Math.round(offer.xp), label: 'XP', xp: true });

  // Entrances: the card, the painting, the words, the rewards.
  const card = useValue();
  const hero = useValue();
  const words = useValue();
  const tiles = useValue();
  // Loops: the light breathing, the sparkles, the motes and the gleam.
  const breathe = useValue();
  const twinkle = useValue();
  const drift = useValue();
  const gleam = useValue();
  const [still, setStill] = useState(false);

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
          for (const v of [card, hero, words, tiles]) v.setValue(1);
          breathe.setValue(0.5);
          twinkle.setValue(0.5);
          return;
        }
        // On fixed delays, so nothing waits for a spring to settle.
        Animated.parallel([
          Animated.spring(card, { toValue: 1, friction: 7, tension: 70, ...native }),
          Animated.sequence([Animated.delay(160), Animated.spring(hero, { toValue: 1, friction: 6, tension: 50, ...native })]),
          Animated.sequence([
            Animated.delay(380),
            Animated.timing(words, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), ...native }),
          ]),
          Animated.sequence([Animated.delay(650), Animated.timing(tiles, { toValue: 1, duration: 800, easing: Easing.linear, ...native })]),
        ]).start();
        loops.push(
          Animated.loop(
            Animated.sequence([
              Animated.timing(breathe, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.sin), ...native }),
              Animated.timing(breathe, { toValue: 0, duration: 1500, easing: Easing.inOut(Easing.sin), ...native }),
            ]),
          ),
        );
        if (!collected) {
          loops.push(
            Animated.loop(Animated.timing(twinkle, { toValue: 1, duration: 2000, easing: Easing.linear, ...native })),
            Animated.loop(Animated.timing(drift, { toValue: 1, duration: 5200, easing: Easing.linear, ...native })),
            Animated.loop(
              Animated.sequence([
                Animated.delay(1400),
                Animated.timing(gleam, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), ...native }),
                Animated.timing(gleam, { toValue: 0, duration: 0, ...native }),
              ]),
            ),
          );
        }
        for (const l of loops) l.start();
      });
    return () => {
      cancelled = true;
      for (const l of loops) l.stop();
    };
  }, [collected, card, hero, words, tiles, breathe, twinkle, drift, gleam]);

  const rise = (v: Animated.Value, by = 12) => ({
    opacity: v,
    transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [by, 0] }) }],
  });
  /** The rewards pop in one after another as `tiles` runs from 0 to 1. */
  const pop = (i: number, n: number) => {
    const start = (i / Math.max(n, 1)) * 0.6;
    const input = [0, start, Math.min(1, start + 0.25), Math.min(1, start + 0.4), 1];
    return {
      opacity: tiles.interpolate({ inputRange: input, outputRange: [0, 0, 1, 1, 1] }),
      transform: [{ scale: tiles.interpolate({ inputRange: input, outputRange: [0.4, 0.4, 1.12, 1, 1] }) }],
    };
  };
  const live = !collected && !still;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
        <Animated.View
          accessibilityViewIsModal
          style={{
            width: cardW,
            maxHeight: height - 40,
            opacity: card,
            transform: [{ scale: card.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) }],
          }}>
          {/* The glow around the card in the cache's color, breathing; gone once it's collected. */}
          {!collected && (
            <Animated.View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) }]}>
              {HALO.map(([spread, opacity]) => (
                <View
                  key={spread}
                  style={[
                    styles.abs,
                    {
                      left: -spread,
                      right: -spread,
                      top: -spread,
                      bottom: -spread,
                      borderRadius: LAIR_RADIUS + spread,
                      opacity,
                      backgroundColor: color,
                    },
                  ]}
                />
              ))}
            </Animated.View>
          )}

          <View style={[lairStyles.card, { maxHeight: height - 40 }]}>
            <ScrollView bounces={false} contentContainerStyle={styles.scroll}>
              {/* The chest in its ivy: it settles in, light breathes over its seam, sparkles and motes round it. */}
              <View style={{ width: heroW, height: heroH, overflow: 'hidden' }}>
                <Animated.Image
                  source={CHEST_HERO}
                  style={[
                    { width: heroW, height: heroH },
                    collected && styles.heroCollected,
                    { transform: [{ scale: hero.interpolate({ inputRange: [0, 1], outputRange: [1.1, 1] }) }] },
                  ]}
                  accessibilityIgnoresInvertColors
                  accessibilityLabel={collected ? 'The opened chest' : 'A chest overgrown with ivy, glowing'}
                />
                {!collected && (
                  <>
                    <Animated.Image
                      source={SHINE.glow}
                      pointerEvents="none"
                      style={[
                        styles.abs,
                        { width: 190, height: 190, left: seamX - 95, top: seamY - 95, tintColor: offer.rewardKind === 'common' ? undefined : color },
                        {
                          opacity: Animated.multiply(hero, breathe.interpolate({ inputRange: [0, 1], outputRange: [0.2, 0.55] })),
                          transform: [{ scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.12] }) }],
                        },
                      ]}
                    />
                    {SPARKLES.map(([dx, dy, size, delay], i) => {
                      const { input, out } = twinkleAt(delay / 2000);
                      return (
                        <Animated.Image
                          key={i}
                          source={SHINE.sparkle}
                          pointerEvents="none"
                          style={[
                            styles.abs,
                            { left: seamX + dx - size / 2, top: seamY + dy - size / 2, width: size, height: size },
                            {
                              opacity: Animated.multiply(hero, twinkle.interpolate({ inputRange: input, outputRange: out })),
                              transform: [{ scale: twinkle.interpolate({ inputRange: input, outputRange: out.map((o) => 0.6 + o * 0.6) }) }],
                            },
                          ]}
                        />
                      );
                    })}
                    {live &&
                      MOTES.map(([dx, size, start], i) => {
                        // Each mote rises on its own share of one loop, fading in and out.
                        const end = start + RISE;
                        const path = [0, start, end, 1];
                        return (
                          <Animated.View
                            key={i}
                            pointerEvents="none"
                            style={[
                              styles.mote,
                              { left: seamX + dx, top: seamY + 10, width: size, height: size, borderRadius: size / 2, backgroundColor: color, shadowColor: color },
                              {
                                opacity: drift.interpolate({
                                  inputRange: [0, start, start + 0.1, end - 0.15, end, 1],
                                  outputRange: [0, 0, 0.9, 0.6, 0, 0],
                                }),
                                transform: [
                                  { translateY: drift.interpolate({ inputRange: path, outputRange: [0, 0, -seamY - 6, -seamY - 6] }) },
                                  { translateX: drift.interpolate({ inputRange: path, outputRange: [0, 0, i % 2 ? 14 : -14, 0] }) },
                                ],
                              },
                            ]}
                          />
                        );
                      })}
                  </>
                )}
                <CloseButton onPress={onClose} />
              </View>

              <NamePlate text={CHEST_NAMES[offer.rewardKind]} color={NAVY_PLATE} />

              <Animated.View style={rise(words)}>
                <Text style={styles.place}>
                  <Text style={{ color }}>{'⬥ '}</Text>
                  {place}
                </Text>
                <Text style={styles.detour}>{`A detour of +${offer.addedMin} min`}</Text>
                <View style={styles.divider}>
                  <View style={styles.dividerLine} />
                  <Text style={styles.dividerStar}>✦</Text>
                  <View style={styles.dividerLine} />
                </View>
                <Text style={styles.lore}>{collected ? 'Opened and emptied. Its treasure rides home with you.' : LORE[offer.rewardKind]}</Text>
              </Animated.View>

              <SectionTitle text={collected ? 'YOU FOUND' : 'REWARDS'} />
              <View style={styles.tiles}>
                {rewards.map((r, i) => (
                  <Animated.View
                    key={r.key}
                    style={[styles.tile, pop(i, rewards.length)]}
                    accessible
                    accessibilityLabel={`${fmt.format(r.amount)} ${r.label}`}>
                    {!collected && (
                      <Animated.Image
                        source={SHINE.glow}
                        pointerEvents="none"
                        style={[styles.tileGlow, { opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.12, 0.35] }) }]}
                      />
                    )}
                    <Image source={r.icon} style={[r.xp ? styles.tileXp : styles.tileIcon, collected && styles.faded]} />
                    <Text style={styles.tileAmount} numberOfLines={1} adjustsFontSizeToFit>{`+${fmt.format(r.amount)}`}</Text>
                    <Text style={styles.tileLabel} numberOfLines={1}>
                      {r.label}
                    </Text>
                  </Animated.View>
                ))}
              </View>

              {collected ? (
                <View style={styles.done}>
                  <Text style={styles.doneText}>✓ Collected: it’s in your treasury</Text>
                </View>
              ) : (
                <>
                  {/* How to open it. Tapping it closes the card, back to the map and the walk. */}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Walk within 30 meters to open, before ${until}`}
                    accessibilityHint="Closes the card so you can walk there"
                    onPress={onClose}
                    style={({ pressed }) => [lairStyles.button, styles.walk, pressed && lairStyles.buttonPressed]}>
                    <Animated.View
                      pointerEvents="none"
                      style={[
                        styles.gleam,
                        { transform: [{ translateX: gleam.interpolate({ inputRange: [0, 1], outputRange: [-80, cardW] }) }, { skewX: '-20deg' }] },
                      ]}
                    />
                    <View style={styles.walkRow}>
                      <Image source={ICON_STEPS} style={styles.walkIcon} />
                      <Text style={[lairStyles.buttonText, styles.walkText]} numberOfLines={1} adjustsFontSizeToFit>
                        Walk within 30 m to open
                      </Text>
                    </View>
                  </Pressable>
                  <View style={styles.until}>
                    <View style={styles.untilLine} />
                    <Text style={styles.untilText}>{`before ${until}`}</Text>
                    <View style={styles.untilLine} />
                  </View>
                  {lure && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityHint="Casts Lure: pulls this cache up to 300 m closer to your route"
                      onPress={lure.onPress}
                      style={({ pressed }) => [styles.lure, pressed && styles.lurePressed]}>
                      <Text style={styles.lureText} numberOfLines={1} adjustsFontSizeToFit>
                        {lure.label}
                      </Text>
                    </Pressable>
                  )}
                </>
              )}
            </ScrollView>
            <CardFrame />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(2,7,16,0.78)' },
  scroll: { paddingBottom: 18 },
  abs: { position: 'absolute' },
  heroCollected: { opacity: 0.45 },
  mote: { position: 'absolute', shadowOpacity: 0.9, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } },
  place: { color: CREAM, fontFamily: FONT.title, fontSize: 16, fontWeight: '700', textAlign: 'center', marginTop: 10, paddingHorizontal: 18 },
  detour: { color: UI.muted, fontFamily: FONT.title, fontSize: 14, fontStyle: 'italic', textAlign: 'center', marginTop: 2 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, paddingHorizontal: 40 },
  dividerLine: { flex: 1, height: 1, backgroundColor: UI.goldLine },
  dividerStar: { color: UI.goldText, fontSize: 12 },
  lore: {
    color: UI.goldText,
    fontFamily: FONT.title,
    fontSize: 15,
    fontStyle: 'italic',
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 8,
    paddingHorizontal: 24,
  },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 12, paddingHorizontal: 12 },
  tile: {
    width: 92,
    paddingTop: 10,
    paddingBottom: 8,
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: GOLD_RIM,
    backgroundColor: 'rgba(6,18,34,0.85)',
    overflow: 'hidden',
  },
  tileGlow: { position: 'absolute', top: -14, width: 110, height: 110 },
  tileIcon: { width: 52, height: 52 },
  tileXp: { width: 58, height: 52 },
  faded: { opacity: 0.6 },
  tileAmount: { color: CREAM, fontFamily: FONT.title, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'], marginTop: 2 },
  tileLabel: { color: UI.text, fontFamily: FONT.title, fontSize: 14, fontWeight: '700' },
  walk: { marginTop: 18 },
  walkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18 },
  walkIcon: { width: 26, height: 26, tintColor: UI.goldText },
  walkText: { fontSize: 20, flexShrink: 1 },
  gleam: { position: 'absolute', top: -10, bottom: -10, left: 0, width: 46, backgroundColor: 'rgba(255,255,255,0.2)' },
  until: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, paddingHorizontal: 40 },
  untilLine: { flex: 1, height: 1, backgroundColor: UI.goldLine },
  untilText: { color: CREAM, fontFamily: FONT.title, fontSize: 15, fontStyle: 'italic' },
  lure: {
    marginTop: 12,
    marginHorizontal: 22,
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: UI.magic,
    backgroundColor: 'rgba(76,52,128,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  lurePressed: { backgroundColor: 'rgba(76,52,128,0.75)' },
  lureText: { color: CREAM, fontFamily: FONT.title, fontSize: 17, fontWeight: '700' },
  done: {
    marginTop: 18,
    marginHorizontal: 16,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(140,224,138,0.55)',
    backgroundColor: 'rgba(30,84,52,0.5)',
  },
  doneText: { color: UI.good, fontFamily: FONT.title, fontSize: 16, fontWeight: '800', textAlign: 'center' },
});
