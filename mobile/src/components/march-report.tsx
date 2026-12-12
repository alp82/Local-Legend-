// The battle report, shown once after the server fights a march, after UI Assets/Example - lair
// victory.png: the lair under a "Victory!" ribbon (or the Mist's own colors when the raid failed),
// what it was, your Attack against its Defense, who was sent, who fell and who's coming home, the
// spoils, and Claim Spoils. Tap outside the card to close it too.
//
// A win is meant to feel like a deed earned (deed-won.tsx), so it moves the same way:
// - the card springs in, and a glow breathes around it;
// - the painting lands with a flash, light turns over the lair, and sparkles twinkle around it;
// - the words rise, the spoils pop in one by one, gold drifts down the card, and a gleam sweeps
//   across the button.
// A loss only springs in and breathes, in red. With Reduce Motion on, it all stands still.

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

import { CAMP_NAMES, campPlace, LAIR_SCENARIOS, unitCount, unitsText } from '@/lib/army';
import type { Camp, March } from '@/lib/armyApi';
import { twinkleAt } from '@/lib/deeds';
import { celebrate } from '@/lib/feedback';
import { RESOURCE_IDS } from '@/lib/kingdom';

import { LOOT } from './cache-card';
import { CARD_HERO_RATIO, CardFrame, LAIR_ART, LAIR_RADIUS, lairStyles, NamePlate, SectionTitle, Versus, VICTORY_HERO_RATIO } from './lair-ui';
import { FONT, UI } from './theme';

const CREAM = UI.cream;
const GREEN = UI.good;
const fmt = new Intl.NumberFormat('en-US');

/** The deed card's light, sparkles and falling gold (scripts/generate-deed-art.mjs). */
const SHINE = {
  rays: require('@/assets/deeds/rays.png'),
  glow: require('@/assets/deeds/glow.png'),
  sparkle: require('@/assets/deeds/sparkle.png'),
  flake: require('@/assets/deeds/flake.png'),
};

/** Where the lair's mouth sits in victory-hero, as shares of its width and height. */
const LAIR = { x: 0.5, y: 0.36 };
/** Sparkles around the lair: [dx, dy] from it in dp, size, delay in ms. */
const SPARKLES: [number, number, number, number][] = [
  [-118, -34, 20, 0],
  [112, -46, 24, 700],
  [-70, -62, 14, 1300],
  [76, -6, 14, 400],
  [-150, 26, 12, 1700],
  [146, 20, 16, 1000],
  [0, -74, 18, 1500],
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
/** The chest picture's shape (scripts/cut-lair-art.mjs). */
const CHEST_RATIO = 178 / 842;

type Spoil = { key: string; icon: ImageSourcePropType; amount: number; label: string };

function useValue(start = 0) {
  return useState(() => new Animated.Value(start))[0];
}

export function MarchReport({ march, camp, onClose }: { march: March; camp: Camp | null; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const cardW = Math.min(width - 28, 400);
  const heroW = cardW - 4;
  const [cardH, setCardH] = useState(700);

  // Entrances: the card, the painting (with a flash), the words, the spoils.
  const card = useValue();
  const hero = useValue();
  const flash = useValue();
  const words = useValue();
  const tiles = useValue();
  // Loops: the light turning, the glows breathing, the sparkles, the gold and the gleam.
  const spin = useValue();
  const breathe = useValue();
  const twinkle = useValue();
  const fall = useValue();
  const gleam = useValue();
  const [still, setStill] = useState(false);
  const r = march.result;
  const won = !!r?.won;

  // A fanfare for a win, a low horn for a loss or a trap, as the report opens.
  useEffect(() => {
    if (r) celebrate(won ? 'victory' : 'defeat');
  }, [march.id, won]); // eslint-disable-line react-hooks/exhaustive-deps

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
          Animated.sequence([
            Animated.delay(220),
            Animated.parallel([
              Animated.spring(hero, { toValue: 1, friction: 5, tension: 60, ...native }),
              Animated.timing(flash, { toValue: won ? 1 : 0, duration: 900, easing: Easing.out(Easing.cubic), ...native }),
            ]),
          ]),
          Animated.sequence([
            Animated.delay(480),
            Animated.timing(words, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), ...native }),
          ]),
          Animated.sequence([
            Animated.delay(850),
            Animated.timing(tiles, { toValue: 1, duration: 900, easing: Easing.linear, ...native }),
          ]),
        ]).start();
        loops.push(
          Animated.loop(
            Animated.sequence([
              Animated.timing(breathe, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), ...native }),
              Animated.timing(breathe, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.sin), ...native }),
            ]),
          ),
        );
        if (won) {
          loops.push(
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
        }
        for (const l of loops) l.start();
      });
    return () => {
      cancelled = true;
      for (const l of loops) l.stop();
    };
  }, [won, card, hero, flash, words, tiles, spin, breathe, twinkle, fall, gleam]);

  if (!r) return null;
  const survivors = Object.fromEntries(
    Object.entries(march.units).map(([u, n]) => [u, (n ?? 0) - ((r.lost as Record<string, number>)[u] ?? 0)]),
  );
  const home = march.status === 'home';
  const back = new Date(march.returnAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const loot = r.loot ? RESOURCE_IDS.filter((id) => (r.loot?.[id] ?? 0) > 0) : [];
  const reclaim = march.kind === 'reclaim';
  const scenario = !reclaim && r.scenario ? LAIR_SCENARIOS[r.scenario] : null;
  const lost = unitCount(r.lost);
  const victory = won && !reclaim;
  const title = reclaim ? (won ? 'Land reclaimed!' : 'The Mist held') : r.trap ? 'A trap!' : won ? 'Victory!' : 'Defeat';
  const line = reclaim
    ? won
      ? `${fmt.format(r.cells ?? 0)} cell${r.cells === 1 ? '' : 's'} of land are yours again.`
      : 'Not enough Attack to push the Mist back.'
    : r.trap
      ? (scenario?.line ?? 'It was a trap.')
      : won
        ? `${scenario ? scenario.name : 'The lair'} cleared. The road is safe again.`
        : `The monsters held their lair.${scenario ? ` It was: ${scenario.name}.` : ''}`;
  const badge = !won ? null : r.led ? 'Led the charge · +25%' : lost === 0 ? 'Clean Victory' : 'Hard-won Victory';
  const spoils: Spoil[] = loot.map((id) => ({ key: id, icon: LOOT[id].icon, amount: r.loot?.[id] ?? 0, label: LOOT[id].label.toLowerCase() }));
  spoils.push({ key: 'xp', icon: LAIR_ART.xp, amount: r.loot?.xp ?? 0, label: 'XP' });

  const heroH = heroW / (victory ? VICTORY_HERO_RATIO : CARD_HERO_RATIO);
  const lairX = heroW * LAIR.x;
  const lairY = heroH * LAIR.y;
  const chestH = heroW * CHEST_RATIO;

  const rise = (v: Animated.Value, by = 14) => ({
    opacity: v,
    transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [by, 0] }) }],
  });
  /** The spoils pop in one after another as `tiles` runs from 0 to 1. */
  const pop = (i: number, n: number) => {
    const start = (i / Math.max(n, 1)) * 0.6;
    const input = [0, start, Math.min(1, start + 0.25), Math.min(1, start + 0.4), 1];
    return {
      opacity: tiles.interpolate({ inputRange: input, outputRange: [0, 0, 1, 1, 1] }),
      transform: [{ scale: tiles.interpolate({ inputRange: input, outputRange: [0.4, 0.4, 1.15, 1, 1] }) }],
    };
  };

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
          {/* The glow around the whole card, breathing: gold for a win, ember for a loss. */}
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }]}>
            {HALO.map(([spread, opacity]) => (
              <View
                key={spread}
                style={[
                  styles.halo,
                  {
                    left: -spread,
                    right: -spread,
                    top: -spread,
                    bottom: -spread,
                    borderRadius: LAIR_RADIUS + spread,
                    opacity,
                    backgroundColor: won ? UI.gold : UI.ember,
                  },
                ]}
              />
            ))}
          </Animated.View>

          <View style={[lairStyles.card, { maxHeight: height - 40 }]} onLayout={(e) => setCardH(e.nativeEvent.layout.height)}>
            <ScrollView bounces={false} contentContainerStyle={styles.scroll}>
              {reclaim ? (
                // Reclaimed land has no lair to show: the plate opens the card.
                <View style={styles.noHero} />
              ) : (
                // The painting lands, with a flash on a win, light turning over the lair and sparkles.
                <View style={{ width: heroW, height: heroH, overflow: 'hidden' }}>
                  <Animated.Image
                    source={victory ? LAIR_ART.victoryHero : LAIR_ART.cardHero}
                    style={[
                      { width: heroW, height: heroH },
                      !won && styles.heroLost,
                      { transform: [{ scale: hero.interpolate({ inputRange: [0, 1], outputRange: [1.12, 1] }) }] },
                    ]}
                    accessibilityIgnoresInvertColors
                    accessibilityLabel={camp ? `${CAMP_NAMES[camp.kind]} ${campPlace(camp)}` : undefined}
                  />
                  {won && (
                    <>
                      <Animated.Image
                        source={SHINE.rays}
                        pointerEvents="none"
                        style={[
                          styles.abs,
                          { width: 300, height: 300, left: lairX - 150, top: lairY - 150 },
                          {
                            opacity: hero.interpolate({ inputRange: [0, 1], outputRange: [0, 0.45], extrapolate: 'clamp' }),
                            transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
                          },
                        ]}
                      />
                      <Animated.Image
                        source={SHINE.glow}
                        pointerEvents="none"
                        style={[
                          styles.abs,
                          { width: 160, height: 160, left: lairX - 80, top: lairY - 80 },
                          {
                            opacity: Animated.multiply(hero, breathe.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.6] })),
                            transform: [{ scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.15] }) }],
                          },
                        ]}
                      />
                      {/* The flash as the painting lands, over the ribbon: a burst of light, gone in under a second. */}
                      <Animated.Image
                        source={SHINE.glow}
                        pointerEvents="none"
                        style={[
                          styles.abs,
                          { width: 220, height: 220, left: heroW / 2 - 110, top: heroH * 0.72 - 110 },
                          {
                            opacity: flash.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] }),
                            transform: [{ scale: flash.interpolate({ inputRange: [0, 1], outputRange: [0.4, 2.8] }) }],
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
                              { left: lairX + dx - size / 2, top: lairY + dy - size / 2, width: size, height: size },
                              {
                                opacity: Animated.multiply(hero, twinkle.interpolate({ inputRange: input, outputRange: out })),
                                transform: [{ scale: twinkle.interpolate({ inputRange: input, outputRange: out.map((o) => 0.6 + o * 0.6) }) }],
                              },
                            ]}
                          />
                        );
                      })}
                    </>
                  )}
                </View>
              )}
              {victory ? (
                // The ribbon in the painting says it; this says it to screen readers.
                <Text style={styles.srOnly} accessibilityRole="header">
                  {title}
                </Text>
              ) : (
                <NamePlate text={title} color={won ? '#1F6A3A' : '#6A1E28'} />
              )}

              <Animated.View style={rise(words)}>
                <Text style={[lairStyles.blurb, styles.line]}>{line}</Text>
                {badge && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{badge}</Text>
                  </View>
                )}

                <Versus
                  attack={fmt.format(r.attack)}
                  defense={r.trap ? 'Trap' : fmt.format(r.defense ?? 0)}
                  attackColor={won ? GREEN : UI.bad}
                  defenseLabel={reclaim ? 'Needed' : undefined}
                  tone={won ? 'plain' : 'bad'}
                />

                <View style={styles.lines}>
                  <Text style={styles.armyLine}>{`Sent: ${unitsText(march.units)}`}</Text>
                  <Text style={[styles.armyLine, lost > 0 && styles.fallen]}>{lost > 0 ? `Fallen: ${unitsText(r.lost)}` : 'No one fell'}</Text>
                  <Text style={styles.armyLine}>
                    {home ? `Returned home: ${unitsText(survivors)}` : `${unitsText(survivors)} march home, back at ${back}`}
                  </Text>
                </View>
              </Animated.View>

              {won && (
                <>
                  <SectionTitle text="SPOILS" />
                  <View style={styles.tiles}>
                    {spoils.map((s, i) => (
                      <Animated.View
                        key={s.key}
                        style={[styles.tile, pop(i, spoils.length)]}
                        accessible
                        accessibilityLabel={`${fmt.format(s.amount)} ${s.label}`}>
                        <Image source={s.icon} style={s.key === 'xp' ? styles.tileXp : styles.tileIcon} />
                        <Text style={styles.tileAmount} numberOfLines={1} adjustsFontSizeToFit>{`+${fmt.format(s.amount)}`}</Text>
                      </Animated.View>
                    ))}
                  </View>
                  {!reclaim && (
                    <Animated.View style={[styles.chestBox, { opacity: tiles }]}>
                      <Image source={LAIR_ART.chest} style={{ width: heroW, height: chestH }} />
                      <Animated.Image
                        source={SHINE.glow}
                        pointerEvents="none"
                        style={[
                          styles.abs,
                          { width: 140, height: 140, left: heroW / 2 - 70, top: chestH / 2 - 80 },
                          { opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.5] }) },
                        ]}
                      />
                    </Animated.View>
                  )}
                </>
              )}

              <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [lairStyles.button, pressed && lairStyles.buttonPressed]}>
                {won && (
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.gleam,
                      { transform: [{ translateX: gleam.interpolate({ inputRange: [0, 1], outputRange: [-80, cardW] }) }, { skewX: '-20deg' }] },
                    ]}
                  />
                )}
                <Text style={lairStyles.buttonText}>{won ? (reclaim ? 'Glory to the realm' : 'Claim Spoils') : 'Regroup'}</Text>
              </Pressable>
              {victory && <Text style={styles.footer}>◆ Glory to the realm ◆</Text>}
            </ScrollView>

            {/* Gold drifting down the card on a win, each piece on its own share of one 8 s loop. */}
            {won && !still && (
              <View style={styles.clip} pointerEvents="none">
                {FLAKES.map(([share, size, duration, delay], i) => {
                  const t = (delay % 8000) / 8000;
                  const span = duration / 8000;
                  const input = [0, t, Math.min(1, t + span), 1];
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
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(2,7,16,0.8)' },
  halo: { position: 'absolute' },
  scroll: { paddingBottom: 16 },
  clip: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  abs: { position: 'absolute' },
  heroLost: { opacity: 0.55 },
  noHero: { height: 48 },
  srOnly: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  line: { marginTop: 10 },
  badge: {
    alignSelf: 'center',
    marginTop: 8,
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#E8C46A',
    backgroundColor: '#1F5C3A',
  },
  badgeText: { color: CREAM, fontFamily: FONT.title, fontSize: 15, fontWeight: '800' },
  lines: { marginTop: 10, gap: 4, paddingHorizontal: 18 },
  armyLine: { color: UI.text, fontFamily: FONT.title, fontSize: 15, fontWeight: '600', textAlign: 'center' },
  fallen: { color: UI.bad },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 10, paddingHorizontal: 10 },
  tile: {
    width: 72,
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: 'rgba(6,18,34,0.85)',
  },
  tileIcon: { width: 46, height: 46 },
  tileXp: { width: 52, height: 46 },
  tileAmount: { color: CREAM, fontFamily: FONT.title, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'], marginTop: 2 },
  chestBox: { marginTop: 10 },
  gleam: { position: 'absolute', top: -10, bottom: -10, left: 0, width: 46, backgroundColor: 'rgba(255,255,255,0.22)' },
  footer: { color: UI.goldText, fontFamily: FONT.title, fontSize: 14, fontWeight: '700', textAlign: 'center', marginTop: 12, letterSpacing: 1 },
});
