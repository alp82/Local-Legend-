// A trail drawn outside the map, for the My look screen: the same line, dots and glow the map paints
// (TRAILS in lib/look.ts), from plain shapes along a curve.

import { StyleSheet, View } from 'react-native';

import { curve, dotsAlong, type Point } from '@/lib/curve';
import { type Trail, type TrailId, TRAILS } from '@/lib/look';

/** A blurred line as wider and wider ones, each fainter: how wide, and how opaque. */
const GLOW = [
  [1, 0.22],
  [0.72, 0.3],
  [0.45, 0.4],
] as const;

export function TrailLine({ trail, through }: { trail: TrailId; through: readonly Point[] }) {
  const { color, width, dash, under }: Trail = TRAILS[trail];
  const points = curve(through);
  return (
    <View style={styles.fill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {under &&
        (under.blur > 0 ? GLOW : ([[1, 1]] as const)).map(([k, opacity]) => (
          // The group fades as one, so its pieces don't show where they overlap.
          <View key={k} style={[styles.fill, { opacity: opacity * under.opacity }]} needsOffscreenAlphaCompositing>
            <Line points={points} color={under.color} width={under.width * k} />
          </View>
        ))}
      {dash
        ? dotsAlong(points, (dash[0] + dash[1]) * width).map(([x, y]) => (
            <View key={`${x},${y}`} style={[styles.piece, { left: x - width / 2, top: y - width / 2, width, height: width, borderRadius: width / 2, backgroundColor: color }]} />
          ))
        : <Line points={points} color={color} width={width} />}
    </View>
  );
}

/** Short straight pieces with round ends, one after the other. */
function Line({ points, color, width }: { points: readonly Point[]; color: string; width: number }) {
  return points.slice(1).map(([x, y], i) => {
    const [px, py] = points[i];
    const length = Math.hypot(x - px, y - py) + width;
    return (
      <View
        key={i}
        style={[
          styles.piece,
          {
            left: (x + px) / 2 - length / 2,
            top: (y + py) / 2 - width / 2,
            width: length,
            height: width,
            borderRadius: width / 2,
            backgroundColor: color,
            transform: [{ rotate: `${Math.atan2(y - py, x - px)}rad` }],
          },
        ]}
      />
    );
  });
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill, pointerEvents: 'none' },
  piece: { position: 'absolute' },
});
