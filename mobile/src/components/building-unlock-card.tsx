// Said once, when a building's first level is built (docs/tutorial.md): the building in a burst
// of light, what it lets the player do now (lib/buildingUnlocks.ts), and a button that opens it
// to do that, like "Send a scout" for the Watchtower.

import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, type ImageSourcePropType, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { buildingUnlock } from '@/lib/buildingUnlocks';
import { type BuildingId, rules } from '@/lib/rules.generated';

import { FONT, RADIUS, UI } from './theme';
import { Button } from './ui';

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
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
        <View style={styles.card} accessibilityViewIsModal>
          <Text style={styles.kicker}>NEW BUILDING</Text>
          <View style={styles.stage}>
            <Animated.Image source={RAYS} style={[styles.rays, { transform: [{ rotate }] }]} />
            <Image source={GLOW} style={styles.glow} />
            <Animated.View style={{ transform: [{ scale }] }}>
              <Image source={art ?? CASTLE} style={art ? styles.art : styles.icon} resizeMode="contain" />
            </Animated.View>
          </View>
          <Text style={styles.title} accessibilityRole="header">{`${name} built!`}</Text>
          <Text style={styles.now}>NOW YOU CAN</Text>
          <View style={styles.lines}>
            {unlock.lines.map((line) => (
              <View key={line} style={styles.line}>
                <Text style={styles.bullet}>◆</Text>
                <Text style={styles.lineText}>{line}</Text>
              </View>
            ))}
          </View>
          {unlock.action ? (
            <View style={styles.buttons}>
              <Button label={unlock.action} onPress={onAction} />
              <Button label="Later" kind="secondary" onPress={onClose} />
            </View>
          ) : (
            <Button label="Splendid" onPress={onClose} style={styles.single} />
          )}
        </View>
      </View>
    </Modal>
  );
}

const STAGE = 170;

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: UI.scrim },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: UI.ink,
    borderRadius: RADIUS.card,
    borderWidth: 2,
    borderColor: UI.goldLine,
    padding: 18,
    alignItems: 'center',
    overflow: 'hidden',
  },
  kicker: { color: UI.goldText, fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  stage: { width: STAGE, height: STAGE, alignItems: 'center', justifyContent: 'center', marginVertical: 4 },
  rays: { position: 'absolute', width: STAGE * 1.6, height: STAGE * 1.6, opacity: 0.55 },
  glow: { position: 'absolute', width: STAGE, height: STAGE, opacity: 0.8 },
  art: { width: STAGE * 0.85, height: STAGE * 0.85 },
  icon: { width: 88, height: 88 },
  title: { color: UI.cream, fontFamily: FONT.title, fontSize: 26, fontWeight: '700', textAlign: 'center' },
  now: { color: UI.goldText, fontSize: 11, fontWeight: '800', letterSpacing: 1.5, marginTop: 12 },
  lines: { alignSelf: 'stretch', gap: 8, marginTop: 8 },
  line: { flexDirection: 'row', gap: 8 },
  bullet: { color: UI.gold, fontSize: 12, lineHeight: 20 },
  lineText: { flex: 1, color: UI.text, fontSize: 15, lineHeight: 20 },
  buttons: { alignSelf: 'stretch', gap: 8, marginTop: 16 },
  single: { alignSelf: 'stretch', marginTop: 16 },
});
