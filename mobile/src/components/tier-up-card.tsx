// "Your Pikemen are now Shieldwardens!": the card that tells the player a unit's Tier II has opened,
// once (hooks/use-tier-ups.ts). The Tier II portrait in a gold frame with light rays turning behind
// it, the old and new Attack and Defense, and how many of the unit were promoted, for free. It's
// the reward for building the level that opens it, so it springs in like the Deed card
// (components/deed-won.tsx) and borrows its rays and glow. With Reduce Motion on, it stands still.

import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, type ImageSourcePropType, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { celebrate } from '@/lib/feedback';
import type { Kingdom } from '@/lib/kingdomApi';
import { rules, type UnitId } from '@/lib/rules.generated';
import { TIER2_NAMES } from '@/lib/troops';
import { garrisonOf, unitPlural } from '@/lib/units';

import { FONT, UI } from './theme';
import { unitArt } from './unit-art';

const ART = {
  rays: require('@/assets/deeds/rays.png'),
  glow: require('@/assets/deeds/glow.png'),
  swords: require('@/assets/ui/icon-swords.png'),
  shield: require('@/assets/ui/icon-shield.png'),
};

const fmt = new Intl.NumberFormat('en-US');

function useValue(start = 0) {
  return useState(() => new Animated.Value(start))[0];
}

export function TierUpCard({ unit, kingdom, onClose }: { unit: UnitId; kingdom: Kingdom; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const cardW = Math.min(width - 28, 380);
  const portraitW = Math.min(cardW * 0.52, 190);
  const u = rules.units[unit];
  const building = rules.buildings[u.building].name;
  const name = TIER2_NAMES[unit];
  const owned = garrisonOf(unit, kingdom);

  const card = useValue();
  const portrait = useValue();
  const words = useValue();
  const spin = useValue();
  const breathe = useValue(0.5);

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
          for (const v of [card, portrait, words]) v.setValue(1);
          return;
        }
        Animated.sequence([
          Animated.spring(card, { toValue: 1, friction: 7, tension: 70, ...native }),
          Animated.parallel([
            Animated.spring(portrait, { toValue: 1, friction: 4, tension: 60, ...native }),
            Animated.sequence([
              Animated.delay(200),
              Animated.timing(words, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), ...native }),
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
        );
        for (const l of loops) l.start();
      });
    return () => {
      cancelled = true;
      for (const l of loops) l.stop();
    };
  }, [card, portrait, words, spin, breathe]);

  const rise = { opacity: words, transform: [{ translateY: words.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] };
  const raysSize = portraitW * 2.1;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.scrim} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.card,
            {
              width: cardW,
              maxHeight: height - 40,
              opacity: card,
              transform: [{ scale: card.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] }) }],
            },
          ]}>
          <Text style={styles.kicker}>{`${building.toUpperCase()} · TIER II`}</Text>

          <View style={[styles.stage, { height: portraitW * 1.3 + 12 }]}>
            <Animated.Image
              source={ART.rays}
              style={{
                position: 'absolute',
                width: raysSize,
                height: raysSize,
                opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0.8] }),
                transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
              }}
            />
            <Image source={ART.glow} style={{ position: 'absolute', width: raysSize * 0.8, height: raysSize * 0.8, opacity: 0.7 }} />
            <Animated.View
              style={[
                styles.frame,
                { width: portraitW, height: portraitW * 1.3 },
                { opacity: portrait, transform: [{ scale: portrait.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] },
              ]}>
              <Image source={unitArt(unit, 2).portrait} style={styles.portrait} resizeMode="cover" accessibilityIgnoresInvertColors />
              <View style={styles.shield}>
                <Text style={styles.shieldText}>II</Text>
              </View>
            </Animated.View>
          </View>

          <Animated.View style={[styles.words, rise]}>
            <Text style={styles.title} accessibilityRole="header">
              {`Your ${unitPlural(unit)} are now ${name.many}!`}
            </Text>
            <View style={styles.stats} accessible accessibilityLabel={`Attack ${u.attack} to ${u.tier2.attack}, Defense ${u.defense} to ${u.tier2.defense}`}>
              <StatJump icon={ART.swords} label="Attack" from={u.attack} to={u.tier2.attack} />
              <StatJump icon={ART.shield} label="Defense" from={u.defense} to={u.tier2.defense} />
            </View>
            <Text style={styles.body}>
              {owned > 0
                ? `All ${fmt.format(owned)} of them trained up for free, and new recruits arrive as ${name.many}.`
                : `New recruits arrive as ${name.many}, at ${fmt.format(u.tier2.cost.gold)} gold each.`}
            </Text>
          </Animated.View>

          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}>
            <Text style={styles.buttonText}>Splendid</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

function StatJump({ icon, label, from, to }: { icon: ImageSourcePropType; label: string; from: number; to: number }) {
  return (
    <View style={styles.stat}>
      <Image source={icon} style={styles.statIcon} />
      <View>
        <Text style={styles.statLabel}>{label.toUpperCase()}</Text>
        <Text style={styles.statValue}>
          <Text style={styles.statFrom}>{`${from}  →  `}</Text>
          {to}
          <Text style={styles.statGain}>{`  ▲${to - from}`}</Text>
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(2,7,16,0.8)' },
  card: {
    borderRadius: 22,
    borderWidth: 2,
    borderColor: UI.goldLine,
    backgroundColor: UI.night,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 20,
    alignItems: 'center',
    overflow: 'hidden',
  },
  kicker: { color: UI.goldText, fontSize: 13, fontWeight: '800', letterSpacing: 2 },
  stage: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  frame: {
    borderRadius: 14,
    borderWidth: 3,
    borderColor: UI.gold,
    overflow: 'hidden',
    backgroundColor: UI.ink,
  },
  portrait: { width: '100%', height: '100%' },
  shield: {
    position: 'absolute',
    bottom: 8,
    alignSelf: 'center',
    minWidth: 44,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: UI.gold,
    backgroundColor: UI.raised,
    alignItems: 'center',
  },
  shieldText: { color: UI.goldText, fontFamily: FONT.title, fontSize: 20, fontWeight: '700' },
  words: { alignSelf: 'stretch', alignItems: 'center' },
  title: { color: UI.cream, fontFamily: FONT.title, fontSize: 24, fontWeight: '800', textAlign: 'center', marginTop: 12 },
  stats: { flexDirection: 'row', gap: 22, marginTop: 14 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statIcon: { width: 30, height: 30 },
  statLabel: { color: UI.goldText, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  statValue: { color: UI.cream, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statFrom: { color: UI.muted, fontSize: 18, fontWeight: '700' },
  statGain: { color: UI.good, fontSize: 15, fontWeight: '800' },
  body: { color: UI.text, fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 14 },
  button: {
    alignSelf: 'stretch',
    marginTop: 18,
    height: 54,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: UI.goldText,
    backgroundColor: UI.action,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPressed: { backgroundColor: UI.actionPressed },
  buttonText: { color: UI.cream, fontFamily: FONT.title, fontSize: 22, fontWeight: '800' },
});
