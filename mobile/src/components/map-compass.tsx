// The map's compass, in the game's navy and gold: a rose whose red-gold needle always points north.
// It turns as the map turns (the map's bearing, set straight on an Animated value so turning never
// re-renders the map screen), and a tap turns the map back to north.

import { forwardRef, useImperativeHandle, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { UI } from './theme';

const SIZE = 48;
const NEEDLE = 15;

export type MapCompassRef = { setBearing: (bearing: number) => void };

export const MapCompass = forwardRef<MapCompassRef, { onPress: () => void }>(function MapCompass({ onPress }, ref) {
  const [bearing] = useState(() => new Animated.Value(0));
  useImperativeHandle(ref, () => ({ setBearing: (b: number) => bearing.setValue(-b) }), [bearing]);
  const rotate = bearing.interpolate({ inputRange: [-360, 360], outputRange: ['-360deg', '360deg'] });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Compass"
      accessibilityHint="Turns the map back to north"
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.ring, pressed && styles.pressed]}>
      <Animated.View style={[styles.rose, { transform: [{ rotate }] }]}>
        {/* The four points: N, E, S, W as small gold ticks, N lettered. */}
        <Text style={styles.north}>N</Text>
        <View style={[styles.tick, styles.tickE]} />
        <View style={[styles.tick, styles.tickS]} />
        <View style={[styles.tick, styles.tickW]} />
        {/* The needle: red-gold to the north, cream to the south. */}
        <View style={styles.needleN} />
        <View style={styles.needleS} />
        <View style={styles.hub} />
      </Animated.View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  ring: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: UI.panel,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.75 },
  rose: { width: SIZE - 6, height: SIZE - 6, alignItems: 'center', justifyContent: 'center' },
  north: { position: 'absolute', top: -1, color: UI.goldText, fontSize: 10, fontWeight: '800' },
  tick: { position: 'absolute', backgroundColor: UI.line, borderRadius: 1 },
  tickE: { right: 2, width: 5, height: 2 },
  tickW: { left: 2, width: 5, height: 2 },
  tickS: { bottom: 2, width: 2, height: 5 },
  needleN: {
    position: 'absolute',
    top: (SIZE - 6) / 2 - NEEDLE,
    width: 0,
    height: 0,
    borderLeftWidth: 5,
    borderRightWidth: 5,
    borderBottomWidth: NEEDLE,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: UI.ember,
  },
  needleS: {
    position: 'absolute',
    top: (SIZE - 6) / 2,
    width: 0,
    height: 0,
    borderLeftWidth: 5,
    borderRightWidth: 5,
    borderTopWidth: NEEDLE - 3,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: UI.cream,
  },
  hub: { position: 'absolute', width: 6, height: 6, borderRadius: 3, backgroundColor: UI.gold },
});
