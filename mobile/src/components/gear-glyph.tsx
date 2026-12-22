// A gear, for the way to the Settings. Drawn from plain shapes, so it needs no picture and sits
// exactly in the middle of its button.

import { StyleSheet, View } from 'react-native';

import { UI } from './theme';

/** Each bar gives the gear two teeth. */
const BARS = ['0deg', '45deg', '90deg', '135deg'];

export function GearGlyph({ size = 22, hole = UI.panel }: { size?: number; hole?: string }) {
  const tooth = size * 0.22;
  const disc = size * 0.72;
  const eye = size * 0.3;
  return (
    <View style={[styles.box, { width: size, height: size }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {BARS.map((rotate) => (
        <View key={rotate} style={[styles.bar, { width: tooth, height: size, borderRadius: tooth * 0.3, transform: [{ rotate }] }]} />
      ))}
      <View style={[styles.disc, { width: disc, height: disc, borderRadius: disc / 2 }]}>
        <View style={{ width: eye, height: eye, borderRadius: eye / 2, backgroundColor: hole }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  bar: { position: 'absolute', backgroundColor: UI.cream },
  disc: { alignItems: 'center', justifyContent: 'center', backgroundColor: UI.cream },
});
