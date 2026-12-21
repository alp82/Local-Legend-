// Two people side by side, for everything about friends: the map's button and the Ruler screen's
// row. Drawn from plain shapes, so it needs no picture.

import { StyleSheet, View } from 'react-native';

import { UI } from './theme';

function Person({ size, color, edge, style }: { size: number; color: string; edge: string; style: object }) {
  const head = size * 0.36;
  const shoulders = size * 0.62;
  return (
    <View style={[styles.person, style]}>
      <View style={{ width: head + 2, height: head + 2, borderRadius: head, backgroundColor: color, borderWidth: 1, borderColor: edge }} />
      <View
        style={{
          width: shoulders,
          height: size * 0.34,
          marginTop: 1,
          borderTopLeftRadius: shoulders / 2,
          borderTopRightRadius: shoulders / 2,
          backgroundColor: color,
          borderWidth: 1,
          borderColor: edge,
        }}
      />
    </View>
  );
}

export function FriendsGlyph({ size = 24, edge = UI.ink }: { size?: number; edge?: string }) {
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Person size={size * 0.9} color={UI.goldLine} edge={edge} style={{ right: 0, bottom: size * 0.2 }} />
      <Person size={size} color={UI.cream} edge={edge} style={{ left: 0, bottom: size * 0.06 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  person: { position: 'absolute', alignItems: 'center' },
});
