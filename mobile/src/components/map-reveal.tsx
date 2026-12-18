// What the map reveal shows over the map (docs/map-reveal.md; hooks/use-map-reveal.ts plays it):
// the words of each beat, Skip, and "Let's go" at the end; the ask for the player's location
// when it isn't allowed yet; and the card a "?" mark opens.
import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/lib/feedback';
import { aboutDistance, metersBetween, type RevealCaption } from '@/lib/mapReveal';

import { FONT, RADIUS, UI } from './theme';
import { Button } from './ui';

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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Skip"
          accessibilityHint="Ends the introduction to the map"
          onPress={() => {
            tap();
            onSkip();
          }}
          hitSlop={10}
          style={({ pressed }) => [styles.skip, { top: insets.top + 10 }, pressed && styles.pressed]}>
          <Text style={styles.skipText}>Skip ›</Text>
        </Pressable>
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
 * Before the reveal: where the player is isn't known, so ask for their location. `denied`: the
 * phone won't ask again, so send them to Settings. Not now ends the reveal for good.
 */
export function RevealAsk({ denied, onAllow, onNotNow }: { denied: boolean; onAllow: () => void; onNotNow: () => void }) {
  return (
    <View style={styles.ask}>
      <Text style={styles.askTitle} accessibilityRole="header">
        Where does your realm begin?
      </Text>
      <Text style={styles.askText}>
        {denied
          ? 'Location is off for this app. Turn it on in Settings, and see what your streets become.'
          : 'Right where you stand. Allow your location, and see what your streets become.'}
      </Text>
      <View style={styles.askActions}>
        <Button label="Not now" kind="secondary" onPress={onNotNow} style={styles.askButton} />
        <Button label={denied ? 'Open Settings' : 'Show my realm'} onPress={onAllow} style={styles.askButton} />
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
    <View style={styles.card}>
      <View style={styles.cardRow}>
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>Something glints here</Text>
          <Text style={styles.cardKicker}>{meters === null ? 'A mine hides under the Mist' : `A mine, ${aboutDistance(meters)} away`}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12}>
          <Text style={styles.close}>✕</Text>
        </Pressable>
      </View>
      <Text style={styles.cardText}>
        Walk there: the streets you walk become your land, and the mine with them. It pays you every day.
      </Text>
    </View>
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
    backgroundColor: 'rgba(11,27,49,0.78)',
    borderWidth: 1,
    borderColor: UI.lineSoft,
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
  skip: {
    position: 'absolute',
    right: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: UI.panel,
    borderWidth: 1,
    borderColor: UI.lineSoft,
  },
  skipText: { color: UI.cream, fontSize: 14, fontWeight: '700' },
  pressed: { opacity: 0.7 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 28, alignItems: 'center' },
  go: { minWidth: 220 },
  ask: { backgroundColor: UI.ink, borderRadius: RADIUS.card, borderWidth: 1.5, borderColor: UI.goldLine, padding: 18, gap: 10 },
  askTitle: { color: UI.cream, fontFamily: FONT.title, fontSize: 21, fontWeight: '700' },
  askText: { color: UI.text, fontSize: 15, lineHeight: 21 },
  askActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  askButton: { flex: 1 },
  card: { backgroundColor: UI.ink, borderRadius: RADIUS.card, borderWidth: 1, borderColor: UI.line, padding: 16, gap: 8 },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  flex: { flex: 1 },
  cardTitle: { color: UI.cream, fontFamily: FONT.title, fontSize: 18, fontWeight: '700' },
  cardKicker: { color: UI.goldText, fontSize: 14, fontWeight: '700', marginTop: 2 },
  cardText: { color: UI.text, fontSize: 15, lineHeight: 21 },
  close: { color: UI.muted, fontSize: 18 },
});
