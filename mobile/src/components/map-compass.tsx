// The map's compass, drawn by scripts/generate-hud-art.mjs: a gold ring that stays put, and in it
// a dial whose star has a red point to the north. The dial turns as the map turns (the map's bearing, set straight on an Animated value so turning never
// re-renders the map screen), and a tap turns the map back to north.

import { forwardRef, useImperativeHandle, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet } from 'react-native';

/** Its size, in dp. */
export const COMPASS_SIZE = 60;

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
      <Animated.Image source={require('@/assets/hud/compass-rose.png')} style={[styles.layer, { transform: [{ rotate }] }]} />
      <Image source={require('@/assets/hud/compass-ring.png')} style={styles.layer} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  ring: {
    width: COMPASS_SIZE,
    height: COMPASS_SIZE,
    borderRadius: COMPASS_SIZE / 2,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  pressed: { opacity: 0.8, transform: [{ scale: 0.95 }] },
  layer: { position: 'absolute', left: 0, top: 0, width: COMPASS_SIZE, height: COMPASS_SIZE },
});
