// The hero who stands in for the player on the map, in place of the blue location dot: a man or a
// woman, as the Ruler they picked (heroLook in lib/heroes.ts), who stands (idle) or walks on a
// glowing compass circle whose center is the player's location. Running plays the walk faster.
// They face the way the player moves across the screen, mirrored to walk left.
//
// - Position: the shared live location (lib/liveLocation.ts, the follow camera's own fixes, so no
//   extra GPS), judged by lib/heroMotion.ts, which keeps drift from making them walk. Between
//   fixes they glide on the UI thread: the Marker's lngLat is a Reanimated prop.
// - Animation: one frame clock on the UI thread steps through the 8-frame strips
//   (assets/map/hero-*.png, heroine-*.png, cut by scripts/cut-hero-marker.mjs); React renders
//   only when the size or the look changes.
// - A Marker is a native view over the map: always on top, upright when the map turns, the same
//   size at every zoom. It takes no touches, so taps reach the map under it.
// - Paused while the map tab is hidden or the app is in the background, and still (a single frame,
//   no pulse) with Reduce Motion on.
//
// Only a picture: the land, the pay and everything else come from the walk tracking and the server.
import { Marker } from '@maplibre/maplibre-react-native';
import { useIsFocused } from 'expo-router';
import * as Location from 'expo-location';
import { memo, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, type ImageRequireSource, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { COMPASS_SIZE, HERO_SIZE } from '@/lib/debugSettings';
import type { HeroLook } from '@/lib/heroes';
import { type Fix, type Gait, HERO_FPS, type HeroMotion, type LngLat, type Move, onFix, onTick, STILL } from '@/lib/heroMotion';
import { HERO_COMPASS, HERO_FRAME, HERO_FRAMES } from '@/lib/heroSprites.generated';
import { watchLiveLocation } from '@/lib/liveLocation';

/** Each look's strips, cut to its HERO_FRAME. */
const STRIPS: Record<HeroLook, { idle: ImageRequireSource; walk: ImageRequireSource }> = {
  hero: { idle: require('@/assets/map/hero-idle.png'), walk: require('@/assets/map/hero-walk.png') },
  heroine: { idle: require('@/assets/map/heroine-idle.png'), walk: require('@/assets/map/heroine-walk.png') },
};
const COMPASS: ImageRequireSource = require('@/assets/map/hero-compass.png');

/** The circle lies on the ground: squashed to this share of its height, like the painted ring. */
const COMPASS_TILT = 0.5;
/** One pulse of the circle's glow, there and back. */
const PULSE_MS = 2600;
/** How often a still phone is checked for having stopped sending fixes. */
const TICK_MS = 1000;
/** A last known position older than this isn't shown. */
const LAST_KNOWN_MAX_AGE_MS = 2 * 60_000;

const GAIT: Record<Gait, number> = { idle: 0, walk: 1, run: 2 };

const AnimatedMarker = Animated.createAnimatedComponent(Marker);

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setReduce(v)).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

function useAppActive() {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}

function toFix(l: Location.LocationObject): Fix {
  const { longitude, latitude, accuracy, speed } = l.coords;
  return { t: l.timestamp, lng: longitude, lat: latitude, acc: accuracy ?? null, speed: speed ?? null };
}

export const HeroMapMarker = memo(function HeroMapMarker({
  getBearing,
  look,
  height = HERO_SIZE.initial,
  compassWidth = COMPASS_SIZE.initial,
}: {
  /** The map's bearing now, in degrees: which way is up on the screen, to face the hero right. */
  getBearing: () => number;
  look: HeroLook;
  /** The hero's frame height, in dp (the strips are sharp up to HERO_FRAME's height). */
  height?: number;
  /** The compass circle's width, in dp. */
  compassWidth?: number;
}) {
  const focused = useIsFocused();
  const appActive = useAppActive();
  const reduceMotion = useReduceMotion();
  const active = focused && appActive;
  const animate = active && !reduceMotion;

  // Where the Marker first appears; after that its lngLat comes from lng and lat.
  const [start, setStart] = useState<LngLat | null>(null);
  const lng = useSharedValue(0);
  const lat = useSharedValue(0);
  const gait = useSharedValue(0);
  const facing = useSharedValue(1);
  const frame = useSharedValue(0);
  const clock = useSharedValue(0);
  const pulse = useSharedValue(0.5);
  const motion = useRef<HeroMotion>(STILL);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    const show = (state: HeroMotion, move: Move) => {
      motion.current = state;
      gait.set(GAIT[state.gait]);
      facing.set(state.facing);
      if (!move) return;
      const [x, y] = move.to;
      if (move.ms === 0) {
        lng.set(x);
        lat.set(y);
      } else {
        lng.set(withTiming(x, { duration: move.ms, easing: Easing.linear }));
        lat.set(withTiming(y, { duration: move.ms, easing: Easing.linear }));
      }
      setStart((s) => s ?? move.to);
    };
    const take = (l: Location.LocationObject) => {
      if (!alive) return;
      const { state, move } = onFix(motion.current, toFix(l), getBearing());
      show(state, move);
    };
    Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS })
      .then((l) => l && take(l))
      .catch(() => {});
    const stop = watchLiveLocation(take);
    const tick = setInterval(() => {
      const next = onTick(motion.current, Date.now());
      if (next !== motion.current) show(next, null);
    }, TICK_MS);
    return () => {
      alive = false;
      stop();
      clearInterval(tick);
    };
  }, [active, getBearing, gait, facing, lng, lat]);

  // The frame clock: steps through the strips at the gait's pace, on the UI thread.
  const ticker = useFrameCallback(({ timeSincePreviousFrame }) => {
    const fps = gait.value === 2 ? HERO_FPS.run : gait.value === 1 ? HERO_FPS.walk : HERO_FPS.idle;
    clock.value = (clock.value + ((timeSincePreviousFrame ?? 0) * fps) / 1000) % HERO_FRAMES;
    const f = Math.floor(clock.value);
    if (f !== frame.value) frame.value = f;
  }, false);

  useEffect(() => {
    ticker.setActive(animate);
    if (animate) {
      pulse.set(withRepeat(withTiming(1, { duration: PULSE_MS / 2, easing: Easing.inOut(Easing.sin) }), -1, true));
    } else {
      cancelAnimation(pulse);
      if (reduceMotion) {
        pulse.set(0.5);
        frame.set(0);
      }
    }
    return () => ticker.setActive(false);
  }, [animate, reduceMotion, ticker, pulse, frame]);

  const sprite = HERO_FRAME[look];
  const fw = (height * sprite.width) / sprite.height;
  const fh = height;
  const feetY = sprite.feetY * fh;
  const cw = compassWidth;
  const ch = ((cw * HERO_COMPASS.height) / HERO_COMPASS.width) * COMPASS_TILT;
  // The Marker centers its view on the location, so the view is laid out around the feet.
  const boxW = Math.max(fw, cw);
  const boxH = 2 * Math.max(feetY, fh - feetY, ch / 2);

  const markerProps = useAnimatedProps(() => ({ lngLat: [lng.value, lat.value] as LngLat }));
  const flipStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: facing.value }] }));
  const idleStyle = useAnimatedStyle(() => ({
    opacity: gait.value === 0 ? 1 : 0,
    transform: [{ translateX: -frame.value * fw }],
  }));
  const walkStyle = useAnimatedStyle(() => ({
    opacity: gait.value === 0 ? 0 : 1,
    transform: [{ translateX: -frame.value * fw }],
  }));
  const compassStyle = useAnimatedStyle(() => {
    const moving = gait.value > 0;
    return {
      // Brighter while walking; a slow breath either way.
      opacity: Math.min(1, (moving ? 0.88 : 0.72) + 0.12 * pulse.value),
      transform: [{ scale: 1 + (moving ? 0.06 : 0.04) * pulse.value }],
    };
  });

  if (!start) return null;
  return (
    <AnimatedMarker id="hero" lngLat={start} animatedProps={markerProps}>
      <View pointerEvents="none" style={{ width: boxW, height: boxH }}>
        <Animated.Image
          source={COMPASS}
          resizeMode="stretch"
          style={[styles.abs, { width: cw, height: ch, left: (boxW - cw) / 2, top: boxH / 2 - ch / 2 }, compassStyle]}
        />
        <Animated.View
          style={[styles.abs, styles.clip, { width: fw, height: fh, left: (boxW - fw) / 2, top: boxH / 2 - feetY }, flipStyle]}>
          <Animated.Image source={STRIPS[look].idle} style={[styles.abs, { width: fw * HERO_FRAMES, height: fh }, idleStyle]} />
          <Animated.Image source={STRIPS[look].walk} style={[styles.abs, { width: fw * HERO_FRAMES, height: fh }, walkStyle]} />
        </Animated.View>
      </View>
    </AnimatedMarker>
  );
});

const styles = StyleSheet.create({
  abs: { position: 'absolute', left: 0, top: 0 },
  clip: { overflow: 'hidden' },
});
