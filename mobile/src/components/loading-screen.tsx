// The first thing a player sees: three heroes on the castle's terrace, the game's name, a bar that
// fills as the game loads, and a tip (docs/art.md, "Loading"). It lies over the app from the start,
// follows the phone's own splash without a gap (the splash stays until the painting is ready to
// show), and fades out once the Ruler is known and the map has drawn, or after a few seconds
// without a connection.

import { usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useEffectEvent, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { markLoaded, useLoading } from '@/hooks/use-loading';
import { useRuler } from '@/hooks/use-ruler';

import { FONT, UI } from './theme';

const PAINTING = require('@/assets/loading/loading.jpg');
const FADE = require('@/assets/loading/fade.png');
/** The painting's own navy at its top and bottom (scripts/paint-loading-art.mjs). */
const NAVY = '#0B1B31';

/** At least this long, so it never only flickers past; at most this long, so nobody's stuck on it. */
const MIN_MS = 1400;
const MAX_MS = 7000;
/** The phone's splash goes by then, even if the painting still hasn't loaded. */
const SPLASH_MAX_MS = 1500;
const FADE_MS = 420;

const TIPS = [
  'Streets you’ve never walked pay the most.',
  'Your Keep pays gold every day, even when you don’t walk.',
  'Units you send out can’t defend until they’re back.',
  'Walls and units at home hold back the Sunday surge.',
  'On Thursday you see which boss is coming. It’s here on Saturday and Sunday.',
  'Perfect strikes against a boss cost you no units.',
  'Mines pay you every day once their land is yours.',
];

export function LoadingScreen() {
  const [gone, setGone] = useState(false);
  return gone ? null : <Screen onGone={() => setGone(true)} />;
}

function Screen({ onGone }: { onGone: () => void }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { ruler, error } = useRuler();
  const { up, mapReady } = useLoading();
  const onMap = usePathname() === '/';
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  const [longEnough, setLongEnough] = useState(false);
  const [tooLong, setTooLong] = useState(false);
  const [bar] = useState(() => new Animated.Value(0.06));
  const [fade] = useState(() => new Animated.Value(1));

  // A new player goes on to the welcome pages, which don't need the map.
  const rulerKnown = ruler !== undefined || error !== null;
  const ready = rulerKnown && (mapReady || ruler === null || !onMap);
  const done = tooLong || (ready && longEnough);

  useEffect(() => {
    const timers = [
      setTimeout(() => SplashScreen.hide(), SPLASH_MAX_MS),
      setTimeout(() => setLongEnough(true), MIN_MS),
      setTimeout(() => setTooLong(true), MAX_MS),
    ];
    return () => timers.forEach(clearTimeout);
  }, []);

  // The bar creeps on while it waits, and jumps ahead with each thing that has loaded.
  useEffect(() => {
    const [to, duration] = ready ? [1, 500] : rulerKnown ? [0.85, 3500] : [0.5, 3000];
    const move = Animated.timing(bar, { toValue: to, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    move.start();
    return () => move.stop();
  }, [bar, ready, rulerKnown]);

  const finish = useEffectEvent(onGone);
  useEffect(() => {
    if (!done) return;
    markLoaded();
    const out = Animated.timing(fade, { toValue: 0, duration: FADE_MS, easing: Easing.in(Easing.quad), useNativeDriver: true });
    out.start(({ finished }) => {
      if (finished) finish();
    });
    return () => out.stop();
  }, [done, fade]);

  const barW = Math.min(width - 96, 300);
  const footPad = Math.max(insets.bottom + 22, height * 0.055);
  const [footH, setFootH] = useState(0);
  const titleSize = Math.min(width * 0.128, 58);
  return (
    <Animated.View style={[styles.screen, { opacity: fade }]} pointerEvents={up ? 'auto' : 'none'} accessibilityViewIsModal={up}>
      <Image
        source={PAINTING}
        style={{ position: 'absolute', width, height }}
        resizeMode="cover"
        onLoad={() => SplashScreen.hide()}
        onError={() => SplashScreen.hide()}
        accessibilityIgnoresInvertColors
      />
      <View style={[styles.head, { top: Math.max(insets.top + 18, height * 0.075) }]} accessible accessibilityRole="header" accessibilityLabel="Sneakers & Swords">
        <Text style={[styles.title, { fontSize: titleSize, lineHeight: titleSize * 1.12 }]} allowFontScaling={false}>
          Sneakers
        </Text>
        <Text style={[styles.title, { fontSize: titleSize, lineHeight: titleSize * 1.12 }]} allowFontScaling={false}>
          & Swords
        </Text>
        <View style={styles.rule}>
          <View style={styles.ruleLine} />
          <Text style={styles.ruleStar} allowFontScaling={false}>
            ✦
          </Text>
          <View style={styles.ruleLine} />
        </View>
      </View>
      <View style={[styles.foot, { paddingBottom: footPad }]} onLayout={(e) => setFootH(e.nativeEvent.layout.height)}>
        <Image source={FADE} style={[styles.fade, { width, height: footH }]} resizeMode="stretch" accessibilityIgnoresInvertColors />
        <Text style={styles.tip}>{tip}</Text>
        <View style={[styles.track, { width: barW }]} accessible accessibilityRole="progressbar" accessibilityLabel="Loading">
          <Animated.View
            style={[
              styles.fill,
              { width: barW, transform: [{ translateX: bar.interpolate({ inputRange: [0, 1], outputRange: [-barW, 0] }) }] },
            ]}
          />
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, backgroundColor: NAVY, overflow: 'hidden' },
  head: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  title: {
    color: UI.goldText,
    fontFamily: FONT.title,
    fontWeight: '800',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.65)',
    textShadowRadius: 8,
    textShadowOffset: { width: 0, height: 3 },
  },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  ruleLine: { width: 64, height: 1.5, backgroundColor: UI.goldLine },
  ruleStar: { color: UI.goldText, fontSize: 13 },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', gap: 16, paddingHorizontal: 32, paddingTop: 56 },
  fade: { position: 'absolute', left: 0, bottom: 0 },
  tip: { color: UI.cream, fontFamily: FONT.title, fontSize: 16, lineHeight: 22, fontStyle: 'italic', textAlign: 'center' },
  track: { height: 12, borderRadius: 6, borderWidth: 1.5, borderColor: UI.goldLine, backgroundColor: 'rgba(6,18,34,0.85)', overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 6, backgroundColor: UI.gold },
});
