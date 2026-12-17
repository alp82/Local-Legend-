// A small cream tag with an arrow that bobs toward what to tap, for the first steps
// (components/tutorial-bar.tsx). It never takes a touch, and stays still with Reduce Motion.

import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { UI } from './theme';

export function TapHint({ text = 'Tap here', arrow = 'down', style }: { text?: string; arrow?: 'down' | 'right'; style?: ViewStyle }) {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled || reduce) return;
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(t, { toValue: 1, duration: 500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            Animated.timing(t, { toValue: 0, duration: 500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          ]),
        );
        loop.start();
      });
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [t]);
  const move = t.interpolate({ inputRange: [0, 1], outputRange: [0, 6] });
  const transform = arrow === 'down' ? [{ translateY: move }] : [{ translateX: move }];
  return (
    <Animated.View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[arrow === 'down' ? styles.column : styles.row, { transform }, style]}>
      <View style={styles.tag}>
        <Text style={styles.text} numberOfLines={1}>
          {text}
        </Text>
      </View>
      <View style={arrow === 'down' ? styles.arrowDown : styles.arrowRight} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  column: { alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  tag: {
    backgroundColor: UI.cream,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: UI.gold,
    paddingHorizontal: 10,
    paddingVertical: 4,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  text: { color: UI.night, fontSize: 13, fontWeight: '800' },
  arrowDown: {
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderTopWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: UI.gold,
  },
  arrowRight: {
    width: 0,
    height: 0,
    borderTopWidth: 7,
    borderBottomWidth: 7,
    borderLeftWidth: 8,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: UI.gold,
  },
});
