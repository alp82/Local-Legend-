// "Your Pikemen are now Shieldwardens!": the card that tells the player a unit's next tier has opened,
// once (hooks/use-tier-ups.ts). The new tier's portrait in a gold frame with light rays turning behind
// it, the old and new Attack and Defense (Tier III keeps its Attack), and how many of the unit were promoted, for free. It's
// the reward for building the level that opens it, so it springs in like the Deed card
// (components/deed-won.tsx) and borrows its rays and glow. With Reduce Motion on, it stands still.

import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, type ImageSourcePropType, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { celebrate } from '@/lib/feedback';
import { formatResources } from '@/lib/kingdom';
import type { Kingdom } from '@/lib/kingdomApi';
import type { UnitId } from '@/lib/rules.generated';
import { type Tier, tierNumeral, TIER_NAMES, troopId, troopName, troopStats } from '@/lib/troops';
import { garrisonOf } from '@/lib/units';

import { SceneBehind } from './card-scene';
import { CardFrame, lairStyles, MainButton, NamePlate, PLATE, RuledLine } from './lair-ui';
import { FONT, UI } from './theme';
import { unitArt } from './unit-art';
import { AppWindow } from './window';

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

export function TierUpCard({ unit, tier, kingdom, onClose }: { unit: UnitId; tier: 2 | 3; kingdom: Kingdom; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const cardW = Math.min(width - 28, 400);
  const portraitW = Math.min(cardW * 0.52, 190);
  const before = troopId(unit, (tier - 1) as Tier);
  const [was, now] = [troopStats(before), troopStats(troopId(unit, tier))];
  const name = TIER_NAMES[tier][unit];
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
    <AppWindow onClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.scrim} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
        <Animated.View
          accessibilityViewIsModal
          style={[
            lairStyles.card,
            {
              width: cardW,
              paddingBottom: 18,
              maxHeight: height - 40,
              opacity: card,
              transform: [{ scale: card.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] }) }],
            },
          ]}>
          <View style={[styles.stage, { height: portraitW * 1.3 + 52 }]}>
            <SceneBehind scene="night" />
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
              <Image source={unitArt(unit, tier).portrait} style={styles.portrait} resizeMode="cover" accessibilityIgnoresInvertColors />
              <View style={styles.shield}>
                <Text style={styles.shieldText}>{tierNumeral(tier)}</Text>
              </View>
            </Animated.View>
          </View>

          <NamePlate text={`${name.many}!`} color={PLATE.proud} />
          <Animated.View style={rise}>
            <RuledLine>{`${troopName(before, 2)}, now at Tier ${tierNumeral(tier)}`}</RuledLine>
            <View style={styles.stats} accessible accessibilityLabel={`Attack ${was.attack} to ${now.attack}, Defense ${was.defense} to ${now.defense}`}>
              <StatJump icon={ART.swords} label="Attack" from={was.attack} to={now.attack} />
              <StatJump icon={ART.shield} label="Defense" from={was.defense} to={now.defense} />
            </View>
            <Text style={lairStyles.blurb}>
              {owned > 0
                ? `All ${fmt.format(owned)} of yours are upgraded for free, and you recruit ${name.many} from now on.`
                : `You recruit ${name.many} from now on, for ${formatResources(now.cost)} each.`}
            </Text>
          </Animated.View>

          <MainButton label="OK" onPress={onClose} />
          <CardFrame />
        </Animated.View>
      </View>
    </AppWindow>
  );
}

function StatJump({ icon, label, from, to }: { icon: ImageSourcePropType; label: string; from: number; to: number }) {
  return (
    <View style={styles.stat}>
      <Image source={icon} style={styles.statIcon} />
      <View style={styles.statWords}>
        <Text style={styles.statLabel} numberOfLines={1}>
          {label.toUpperCase()}
          {to !== from && <Text style={styles.statGain}>{`  ▲${to - from}`}</Text>}
        </Text>
        <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
          {to !== from && <Text style={styles.statFrom}>{`${from} → `}</Text>}
          {to}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: UI.scrim },
  // Room under the portrait for the name plate, which reaches up over it.
  stage: { alignItems: 'center', justifyContent: 'center', paddingBottom: 18, overflow: 'hidden' },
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
  stats: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginTop: 14, marginBottom: 4, paddingHorizontal: 14 },
  stat: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: 'rgba(6,18,34,0.7)',
  },
  statIcon: { width: 27, height: 27 },
  statWords: { flexShrink: 1 },
  statLabel: { color: UI.goldText, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  statValue: { color: UI.cream, fontFamily: FONT.title, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statFrom: { color: UI.muted, fontSize: 16, fontWeight: '700' },
  statGain: { color: UI.good, fontSize: 13, fontWeight: '800' },
});
