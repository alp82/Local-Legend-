// What the map reveal shows over the map (docs/map-reveal.md; hooks/use-map-reveal.ts plays it):
// the words of each beat, Skip, and "Let's go" at the end; the ask for where to start, and the pin
// to pick the place with (lib/startPlace.ts); and the card a "?" mark opens.
import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/lib/feedback';
import { aboutDistance, metersBetween, type RevealCaption } from '@/lib/mapReveal';
import { startStep } from '@/lib/startPlace';

import { MapPanel } from './map-panel';
import { FONT, RADIUS, UI } from './theme';
import { Button, SkipButton } from './ui';

/** The words of one beat, rising into place. */
function Caption({ caption }: { caption: RevealCaption }) {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (!cancelled) Animated.timing(t, { toValue: 1, duration: reduce ? 0 : 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
      });
    return () => {
      cancelled = true;
    };
  }, [t]);
  const rise = t.interpolate({ inputRange: [0, 1], outputRange: [14, 0] });
  return (
    <Animated.View style={[styles.caption, { opacity: t, transform: [{ translateY: rise }] }]} accessibilityLiveRegion="polite">
      <Text style={styles.title} accessibilityRole="header">
        {caption.title}
      </Text>
      {caption.sub && <Text style={styles.sub}>{caption.sub}</Text>}
    </Animated.View>
  );
}

const PIN = require('@/assets/ui/icon-flag.png');
/** The flag's size on the map, in dp. */
const PIN_SIZE = 56;

/** "Let's go" waits this long into the last beat, so the marks are seen first. */
const GO_DELAY_MS = 1400;

/**
 * Over the map while the reveal plays: it takes every touch, so the camera stays the reveal's.
 * `last` is the last beat, which waits for "Let's go".
 */
export function RevealOverlay({ caption, last, onSkip, onDone }: { caption: RevealCaption | null; last: boolean; onSkip: () => void; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const [go, setGo] = useState(false);
  useEffect(() => {
    if (!last) return;
    const timer = setTimeout(() => setGo(true), GO_DELAY_MS);
    return () => clearTimeout(timer);
  }, [last]);
  return (
    <View style={StyleSheet.absoluteFill} onStartShouldSetResponder={() => true}>
      <View style={[styles.top, { paddingTop: insets.top + 54 }]} pointerEvents="none">
        {caption && <Caption key={caption.title} caption={caption} />}
      </View>
      {!last && (
        <SkipButton
          accessibilityHint="Ends the introduction to the map"
          onPress={() => {
            tap();
            onSkip();
          }}
        />
      )}
      {last && go && (
        <View style={styles.bottom}>
          <Button
            label="Let’s go"
            onPress={() => {
              tap();
              onDone();
            }}
            style={styles.go}
          />
        </View>
      )}
    </View>
  );
}

/**
 * Before the reveal, when the app doesn't know where the player is. It never asks for their
 * location: only a walk does that (the shoe). Not now goes on with the game.
 */
export function StartAsk({ onPick, onLater }: { onPick: () => void; onLater: () => void }) {
  return (
    <MapPanel
      title="Where do you want to start?"
      text="Pick your neighborhood on the map and see it as a kingdom."
      actions={[
        { label: 'Not now', kind: 'secondary', onPress: onLater },
        { label: 'Pick a place', onPress: onPick },
      ]}
    />
  );
}

/** Picking the place to start: the map moves under a pin that stays in the middle of the screen. */
export function StartPicker({ zoom, onStart, onZoom, onBack }: { zoom: number; onStart: () => void; onZoom: (zoom: number) => void; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const step = startStep(zoom);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <View style={styles.pinSpot} pointerEvents="none">
        <Image source={PIN} style={styles.pin} accessibilityIgnoresInvertColors />
      </View>
      <View style={[styles.top, { paddingTop: insets.top + 12 }]} pointerEvents="none">
        <Caption caption={{ title: 'Find your neighborhood', sub: 'Move the map until the flag is where you want to start.' }} />
      </View>
      <View style={styles.pickActions} pointerEvents="box-none">
        <Button label="Back" kind="secondary" onPress={onBack} style={styles.pickBack} />
        <Button
          label={step.label}
          onPress={() => {
            tap();
            if (step.zoomTo === null) onStart();
            else onZoom(step.zoomTo);
          }}
          style={styles.pickGo}
        />
      </View>
    </View>
  );
}

/** A tapped "?" mark: what hides there, and how far it is from where the player is now. */
export function MysteryCard({ at, onClose }: { at: [number, number]; onClose: () => void }) {
  const [meters, setMeters] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    Location.getLastKnownPositionAsync()
      .then((p) => {
        if (!cancelled && p) setMeters(metersBetween([p.coords.longitude, p.coords.latitude], at));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [at]);
  return (
    <MapPanel
      title="A mine is hidden here"
      line={meters === null ? undefined : `${aboutDistance(meters).replace(/^a/, 'A')} away`}
      text="Walk there to make it yours. It pays you every day."
      onClose={onClose}
    />
  );
}

const styles = StyleSheet.create({
  top: { alignItems: 'center', paddingHorizontal: 20 },
  caption: {
    maxWidth: 380,
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: RADIUS.card,
    backgroundColor: UI.panel,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
  },
  title: {
    color: UI.cream,
    fontFamily: FONT.title,
    fontSize: 26,
    fontWeight: '700',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 6,
  },
  sub: { color: UI.text, fontSize: 15, lineHeight: 21, textAlign: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 28, alignItems: 'center' },
  go: { minWidth: 220 },
  pinSpot: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  // The foot of the pole stands on the middle of the map.
  pin: { width: PIN_SIZE, height: PIN_SIZE, transform: [{ translateX: PIN_SIZE * 0.375 }, { translateY: PIN_SIZE * -0.46 }] },
  pickActions: { position: 'absolute', left: 16, right: 16, bottom: 20, flexDirection: 'row', gap: 10 },
  pickBack: { flex: 1, backgroundColor: UI.panel },
  pickGo: { flex: 1.5 },
});
