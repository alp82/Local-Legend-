// The painted kingdom (UI Assets/Inside castle view - clean.png) with a marker on every
// building spot: a glowing + where the player can build, the building with its level once
// built, and a lock where the Ruler isn't high enough yet. Positions and states come from
// lib/kingdomScene.ts.
//
// Motion follows a few rules so the scene invites a tap without nagging:
// - Only what the player can act on right now moves: a + that can be built and an upgrade
//   arrow that can be bought. Everything else is still. Locks are quiet and dimmed. The one
//   exception is the Order of the Dawn, which floats: once built, it drifts slowly up and down.
// - One shared loop drives every marker, on the native driver (transform and opacity only),
//   and it stops while the Kingdom tab is hidden. So does the drift.
// - With Reduce Motion on, markers stay still and keep their glow, and nothing drifts.
// - Every marker is a button of at least 48 × 48 dp with a spoken label.

import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  type ImageSourcePropType,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { artTier } from '@/lib/kingdom';
import { PLOT_ART, SCENE, SPOTS, type Spot, type SpotState } from '@/lib/kingdomScene';
import { type BuildingId, rules } from '@/lib/rules.generated';

import { TapHint } from './tap-hint';
import { UI } from './theme';

const SCENE_IMAGE = require('@/assets/kingdom/scene.jpg');

/** Building art by level tier. Buildings without art show only their marker. */
export const BUILDING_ART: Partial<Record<BuildingId, Record<1 | 2 | 3, ImageSourcePropType>>> = {
  treasury: {
    1: require('@/assets/kingdom/treasury-1.png'),
    2: require('@/assets/kingdom/treasury-2.png'),
    3: require('@/assets/kingdom/treasury-3.png'),
  },
  tradingPost: {
    1: require('@/assets/kingdom/trading-post-1.png'),
    2: require('@/assets/kingdom/trading-post-2.png'),
    3: require('@/assets/kingdom/trading-post-3.png'),
  },
  mageGuild: {
    1: require('@/assets/kingdom/mage-guild-1.png'),
    2: require('@/assets/kingdom/mage-guild-2.png'),
    3: require('@/assets/kingdom/mage-guild-3.png'),
  },
  cartographersGuild: {
    1: require('@/assets/kingdom/cartographers-guild-1.png'),
    2: require('@/assets/kingdom/cartographers-guild-2.png'),
    3: require('@/assets/kingdom/cartographers-guild-3.png'),
  },
  archeryRange: {
    1: require('@/assets/kingdom/archery-range-1.png'),
    2: require('@/assets/kingdom/archery-range-2.png'),
    3: require('@/assets/kingdom/archery-range-3.png'),
  },
  barracks: {
    1: require('@/assets/kingdom/barracks-1.png'),
    2: require('@/assets/kingdom/barracks-2.png'),
    3: require('@/assets/kingdom/barracks-3.png'),
  },
  keep: {
    1: require('@/assets/kingdom/keep-1.png'),
    2: require('@/assets/kingdom/keep-2.png'),
    3: require('@/assets/kingdom/keep-3.png'),
  },
  watchtower: {
    1: require('@/assets/kingdom/watchtower-1.png'),
    2: require('@/assets/kingdom/watchtower-2.png'),
    3: require('@/assets/kingdom/watchtower-3.png'),
  },
  tavern: {
    1: require('@/assets/kingdom/tavern-1.png'),
    2: require('@/assets/kingdom/tavern-2.png'),
    3: require('@/assets/kingdom/tavern-3.png'),
  },
  stable: {
    1: require('@/assets/kingdom/stable-1.png'),
    2: require('@/assets/kingdom/stable-2.png'),
    3: require('@/assets/kingdom/stable-3.png'),
  },
  // The Order of the Dawn.
  dawnGate: {
    1: require('@/assets/kingdom/order-of-the-dawn-1.png'),
    2: require('@/assets/kingdom/order-of-the-dawn-2.png'),
    3: require('@/assets/kingdom/order-of-the-dawn-3.png'),
  },
  // It has one level, so one look.
  grailWonder: {
    1: require('@/assets/kingdom/grail.png'),
    2: require('@/assets/kingdom/grail.png'),
    3: require('@/assets/kingdom/grail.png'),
  },
};

const MARKER = 36; // the diamond's side, before rotation
const HIT = 56;
/** One way of a pulse, and of the slower drift of a floating building, in ms. */
const PULSE_MS = 900;
const DRIFT_MS = 3200;
/** How far a floating building drifts, in dp. */
const DRIFT = 5;

/** 0 → 1 → 0 forever while `active`; 0 otherwise. */
function usePulse(active: boolean, duration: number) {
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!active) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, duration, pulse]);
  return pulse;
}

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

function label(spot: Spot, state: SpotState) {
  const name = rules.buildings[spot.building].name;
  switch (state.kind) {
    case 'build':
      return `${name}: not built yet. ${state.ready ? 'Ready to build.' : 'Tap to see what it needs.'}`;
    case 'built':
      return `${name}, level ${state.level} of ${state.maxLevel}.${state.upgradeReady ? ' Upgrade ready.' : ''}`;
    case 'locked':
      return `${name}: locked until Ruler level ${state.required}.`;
  }
}

/** A gold diamond with a +, glowing; it breathes and bobs while it can be built right now. */
function PlusMarker({ pulse, animate, ready }: { pulse: Animated.Value; animate: boolean; ready: boolean }) {
  const moving = animate && ready;
  const glowOpacity = moving ? pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.85] }) : ready ? 0.6 : 0.25;
  const glowScale = moving ? pulse.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.25] }) : 1;
  const bob = moving ? pulse.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }) : 0;
  return (
    <Animated.View style={[styles.marker, { transform: [{ translateY: bob }] }]}>
      <Animated.View style={[styles.glow, { opacity: glowOpacity, transform: [{ scale: glowScale }] }]} />
      <Animated.View style={[styles.glowCore, { opacity: glowOpacity }]} />
      <View style={[styles.diamond, styles.plusDiamond, !ready && styles.calm]}>
        <View style={styles.unrotate}>
          <View style={styles.plusH} />
          <View style={styles.plusV} />
        </View>
      </View>
      <View style={[styles.stem, !ready && styles.calm]} />
    </Animated.View>
  );
}

/** A grey diamond with a padlock. Still, so it never competes with what can be done now. */
function LockMarker() {
  return (
    <View style={[styles.marker, styles.locked]}>
      <View style={[styles.diamond, styles.lockDiamond]}>
        <View style={styles.unrotate}>
          <View style={styles.shackle} />
          <View style={styles.lockBody}>
            <View style={styles.keyhole} />
          </View>
        </View>
      </View>
    </View>
  );
}

function LevelBadge({ level, upgradeReady, pulse, animate }: { level: number; upgradeReady: boolean; pulse: Animated.Value; animate: boolean }) {
  const scale = upgradeReady && animate ? pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] }) : 1;
  return (
    <View style={styles.badgeRow} pointerEvents="none">
      <View style={styles.levelBadge}>
        <Text style={styles.levelText}>{level}</Text>
      </View>
      {upgradeReady && (
        <Animated.View style={[styles.upgradeBadge, { transform: [{ scale }] }]}>
          <Text style={styles.upgradeText}>▲</Text>
        </Animated.View>
      )}
    </View>
  );
}

function SpotView({
  spot,
  state,
  scale,
  pulse,
  animate,
  pointed,
  onPress,
}: {
  spot: Spot;
  state: SpotState;
  scale: number;
  pulse: Animated.Value;
  animate: boolean;
  /** The first steps point here (components/tap-hint.tsx). */
  pointed: boolean;
  onPress: (building: BuildingId) => void;
}) {
  const x = spot.x * scale;
  const y = spot.y * scale;
  const def = rules.buildings[spot.building];
  const art = state.kind === 'built' && !spot.painted ? BUILDING_ART[spot.building]?.[artTier(state.level, def.maxLevel)] : undefined;
  // A marker alone in the sky would mean nothing, so what will float there shows faintly behind it.
  const ghost = spot.floats && state.kind !== 'built' ? BUILDING_ART[spot.building]?.[1] : undefined;
  const drift = usePulse(animate && !!spot.floats && !!art, DRIFT_MS);
  const width = (spot.size ?? PLOT_ART) * scale;
  // Art stands on its plot; a painted building is tapped anywhere on it; a marker is a 56 dp target.
  const box = art || ghost
    ? { left: x - width / 2, top: y - width * 0.75, width, height: width }
    : spot.painted && state.kind === 'built'
      ? { left: x - width * 0.7, top: y - width * 0.5, width: width * 1.4, height: width }
      : { left: x - HIT / 2, top: y - HIT / 2, width: HIT, height: HIT };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label(spot, state)}
      onPress={() => onPress(spot.building)}
      hitSlop={8}
      style={({ pressed }) => [box, styles.spot, pressed && styles.pressed]}>
      {ghost && <Image source={ghost} style={styles.ghost} resizeMode="contain" />}
      {state.kind === 'build' && <PlusMarker pulse={pulse} animate={animate} ready={state.ready} />}
      {state.kind === 'locked' && (
        <View>
          <LockMarker />
          <View style={styles.lockTag} pointerEvents="none">
            <Text style={styles.lockTagText}>{`Lv ${state.required}`}</Text>
          </View>
        </View>
      )}
      {state.kind === 'built' && (
        <Animated.View
          style={[styles.standing, { transform: [{ translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [0, -DRIFT] }) }] }]}>
          {art && <Image source={art} style={styles.art} resizeMode="contain" />}
          <LevelBadge level={state.level} upgradeReady={state.upgradeReady} pulse={pulse} animate={animate} />
        </Animated.View>
      )}
      {pointed && <TapHint text={def.name} style={styles.pointer} />}
    </Pressable>
  );
}

export function KingdomScene({
  states,
  onSpotPress,
  pointAt,
}: {
  states: Partial<Record<BuildingId, SpotState>>;
  onSpotPress: (building: BuildingId) => void;
  /** A spot the first steps point at. */
  pointAt?: BuildingId | null;
}) {
  const { width } = useWindowDimensions();
  const scale = width / SCENE.width;
  const focused = useIsFocused();
  const reduceMotion = useReduceMotion();
  const animate = focused && !reduceMotion;
  const anyMoving = Object.values(states).some((s) => (s?.kind === 'build' && s.ready) || (s?.kind === 'built' && s.upgradeReady));
  const pulse = usePulse(animate && anyMoving, PULSE_MS);

  const height = SCENE.height * scale;
  return (
    <View style={{ width, height }}>
      {/* A bundled image defaults to its pixel size, so it needs an explicit width and height. */}
      <Image source={SCENE_IMAGE} style={[styles.scene, { width, height }]} resizeMode="cover" accessibilityIgnoresInvertColors />
      {SPOTS.map((spot) => {
        const state = states[spot.building];
        if (!state) return null;
        return (
          <SpotView
            key={spot.building}
            spot={spot}
            state={state}
            scale={scale}
            pulse={pulse}
            animate={animate}
            pointed={pointAt === spot.building}
            onPress={onSpotPress}
          />
        );
      })}
    </View>
  );
}

const GOLD_LIGHT = UI.cream;

const styles = StyleSheet.create({
  scene: { position: 'absolute', left: 0, top: 0 },
  spot: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  // Above the marker, centered on it; wider than the spot, so it may hang over either side.
  pointer: { position: 'absolute', bottom: '100%', marginBottom: -2, width: 160 },
  pressed: { opacity: 0.75 },
  standing: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  art: { width: '100%', height: '100%' },
  ghost: { position: 'absolute', width: '100%', height: '100%', opacity: 0.4 },
  marker: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
  glow: {
    position: 'absolute',
    width: HIT,
    height: HIT,
    borderRadius: HIT / 2,
    backgroundColor: 'rgba(255,214,102,0.35)',
  },
  glowCore: {
    position: 'absolute',
    width: HIT - 14,
    height: HIT - 14,
    borderRadius: (HIT - 14) / 2,
    backgroundColor: UI.line,
  },
  diamond: {
    width: MARKER,
    height: MARKER,
    borderRadius: 7,
    borderWidth: 2.5,
    transform: [{ rotate: '45deg' }],
    alignItems: 'center',
    justifyContent: 'center',
  },
  unrotate: { transform: [{ rotate: '-45deg' }], alignItems: 'center', justifyContent: 'center', width: MARKER, height: MARKER },
  plusDiamond: { backgroundColor: 'rgba(92,62,20,0.88)', borderColor: GOLD_LIGHT },
  calm: { opacity: 0.75 },
  plusH: { position: 'absolute', width: 18, height: 5, borderRadius: 2, backgroundColor: UI.cream },
  plusV: { position: 'absolute', width: 5, height: 18, borderRadius: 2, backgroundColor: UI.cream },
  stem: { position: 'absolute', bottom: -6, width: 2, height: 10, borderRadius: 1, backgroundColor: GOLD_LIGHT },
  locked: { opacity: 0.85 },
  lockDiamond: { backgroundColor: UI.panel, borderColor: UI.line },
  shackle: {
    width: 12,
    height: 9,
    borderWidth: 2.5,
    borderBottomWidth: 0,
    borderColor: UI.cream,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    marginBottom: -1,
  },
  lockBody: { width: 17, height: 12, borderRadius: 2.5, backgroundColor: UI.cream, alignItems: 'center', justifyContent: 'center' },
  keyhole: { width: 3, height: 5, borderRadius: 1.5, backgroundColor: UI.ink },
  lockTag: {
    position: 'absolute',
    bottom: -10,
    alignSelf: 'center',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 8,
    backgroundColor: UI.panel,
  },
  lockTagText: { color: UI.muted, fontSize: 10, fontWeight: '700' },
  badgeRow: { position: 'absolute', bottom: -6, flexDirection: 'row', alignItems: 'center', gap: 4 },
  levelBadge: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 4,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: UI.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelText: { color: UI.text, fontSize: 12, fontWeight: '800' },
  upgradeBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: UI.gold,
    borderWidth: 2,
    borderColor: GOLD_LIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upgradeText: { color: UI.ink, fontSize: 11, fontWeight: '800', marginTop: -1 },
});
