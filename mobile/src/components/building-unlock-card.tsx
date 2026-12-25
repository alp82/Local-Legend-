// Said once, when a building's first level is built (docs/tutorial.md): the building in a burst
// of light, what it lets the player do now (lib/buildingUnlocks.ts), and a button that opens it
// to do that, like "Send a scout" for the Watchtower.

import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, type ImageSourcePropType, StyleSheet, Text, View } from 'react-native';

import { buildingUnlock } from '@/lib/buildingUnlocks';
import { type BuildingId, rules } from '@/lib/rules.generated';

import { SceneBehind } from './card-scene';
import { MainButton, NamePlate, PLATE, PopupCard, QuietButton, RuledLine, SectionTitle } from './lair-ui';
import { UI } from './theme';

const RAYS = require('@/assets/deeds/rays.png');
const GLOW = require('@/assets/deeds/glow.png');
const CASTLE = require('@/assets/ui/icon-castle.png');

export function BuildingUnlockCard({
  building,
  art,
  onAction,
  onClose,
}: {
  building: BuildingId;
  /** Its painting at level 1, if it has one. */
  art?: ImageSourcePropType;
  onAction: () => void;
  onClose: () => void;
}) {
  const unlock = buildingUnlock(building);
  const [spin] = useState(() => new Animated.Value(0));
  const [rise] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) {
          rise.setValue(1);
          return;
        }
        Animated.spring(rise, { toValue: 1, friction: 6, tension: 60, useNativeDriver: true }).start();
        loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 24000, easing: Easing.linear, useNativeDriver: true }));
        loop.start();
      });
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [rise, spin]);

  if (!unlock) return null;
  const name = rules.buildings[building].name;
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const scale = rise.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] });

  return (
    <PopupCard onClose={onClose}>
      <View style={styles.stage}>
        <SceneBehind scene="valley" />
        <Animated.Image source={RAYS} style={[styles.rays, { transform: [{ rotate }] }]} />
        <Image source={GLOW} style={styles.glow} />
        <Animated.View style={{ transform: [{ scale }] }}>
          <Image source={art ?? CASTLE} style={art ? styles.art : styles.icon} resizeMode="contain" />
        </Animated.View>
      </View>
      <NamePlate text={name} color={PLATE.info} />
      <RuledLine>Built!</RuledLine>
      <SectionTitle text="NOW YOU CAN" />
      <View style={styles.lines}>
        {unlock.lines.map((line) => (
          <View key={line} style={styles.line}>
            <Text style={styles.bullet}>◆</Text>
            <Text style={styles.lineText}>{line}</Text>
          </View>
        ))}
      </View>
      {unlock.action ? (
        <>
          <MainButton label={unlock.action} onPress={onAction} />
          <QuietButton label="Later" onPress={onClose} />
        </>
      ) : (
        <MainButton label="OK" onPress={onClose} />
      )}
    </PopupCard>
  );
}

const STAGE = 170;

const styles = StyleSheet.create({
  // Room under the painting for the name plate, which reaches up over it.
  stage: { height: STAGE + 48, paddingBottom: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  rays: { position: 'absolute', width: STAGE * 1.8, height: STAGE * 1.8, opacity: 0.55 },
  glow: { position: 'absolute', width: STAGE, height: STAGE, opacity: 0.8 },
  art: { width: STAGE * 0.9, height: STAGE * 0.9 },
  icon: { width: 88, height: 88 },
  lines: { gap: 8, marginTop: 10, paddingHorizontal: 22 },
  line: { flexDirection: 'row', gap: 8 },
  bullet: { color: UI.gold, fontSize: 12, lineHeight: 21 },
  lineText: { flex: 1, color: UI.text, fontSize: 15, lineHeight: 21 },
});
