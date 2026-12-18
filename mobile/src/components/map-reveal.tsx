// What the map reveal shows over the map (docs/map-reveal.md; hooks/use-map-reveal.ts plays it):
// the words of each beat, Skip, and "Let's go" at the end; the ask for the player's location
// when it isn't allowed yet; and the card a "?" mark opens.
import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tap } from '@/lib/feedback';
import { aboutDistance, metersBetween, type RevealCaption } from '@/lib/mapReveal';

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
 * Before the reveal: where the player is isn't known, so ask for their location. `denied`: the
 * phone won't ask again, so send them to Settings. Not now ends the reveal for good.
 */
export function RevealAsk({ denied, onAllow, onNotNow }: { denied: boolean; onAllow: () => void; onNotNow: () => void }) {
  return (
    <MapPanel
      title="Where does your realm begin?"
      text={
        denied
          ? 'Location is off for this app. Turn it on in Settings, and see what your streets become.'
          : 'Right where you stand. Allow your location, and see what your streets become.'
      }
      actions={[
        { label: 'Not now', kind: 'secondary', onPress: onNotNow },
        { label: denied ? 'Open settings' : 'Show my realm', onPress: onAllow },
      ]}
    />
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
      title="Something glints here"
      line={meters === null ? 'A mine hides under the Mist' : `A mine, ${aboutDistance(meters)} away`}
      text="Walk there: the streets you walk become your land, and the mine with them. It pays you every day."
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
});
