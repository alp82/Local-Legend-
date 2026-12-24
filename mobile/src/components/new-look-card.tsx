// Said when an upgrade changes how a building or a mine looks (lib/kingdom.ts artTier): its old
// painting shakes, bursts into light, and the new one stands in its place. The castle's new look is
// on the map and the friends' maps too, so its card says so.

import { Animated, type ImageSourcePropType, StyleSheet, Text, View } from 'react-native';

import { celebrate } from '@/lib/feedback';

import { SceneBehind } from './card-scene';
import { Burst, Celebration, type Moment, Rays, Rise } from './celebration';
import { PLATE, RuledLine } from './lair-ui';
import { FONT, UI } from './theme';

export type NewLook = {
  /** The building's or the mine's name. */
  name: string;
  level: number;
  before: ImageSourcePropType;
  after: ImageSourcePropType;
  /** One more line: where else the new look shows. */
  note?: string;
};

export function NewLookCard({ look, onClose }: { look: NewLook; onClose: () => void }) {
  return (
    <Celebration
      id={`look:${look.name}:${look.level}`}
      title="New look!"
      plate={PLATE.proud}
      chargeMs={900}
      onBurst={() => celebrate('levelUp')}
      picture={(m) => <BeforeAfter m={m} look={look} />}
      button="Continue"
      onClose={onClose}>
      {(m) => (
        <Rise m={m}>
          <RuledLine>{`${look.name} · Level ${look.level}`}</RuledLine>
          {look.note && <Text style={styles.note}>{look.note}</Text>}
        </Rise>
      )}
    </Celebration>
  );
}

function BeforeAfter({ m, look }: { m: Moment; look: NewLook }) {
  const w = m.width;
  const art = [styles.art, { left: (w - ART_W) / 2 }];
  return (
    <View style={{ width: w, height: STAGE_H }} accessible accessibilityLabel={`${look.name} at level ${look.level}`}>
      <SceneBehind scene="valley" />
      <Rays m={m} x={w / 2} y={STAGE_H * 0.45} size={400} strength={0.8} />
      <Animated.Image
        source={look.before}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
        style={[
          art,
          {
            opacity: m.hero.interpolate({ inputRange: [0, 0.2], outputRange: [1, 0], extrapolate: 'clamp' }),
            transform: [
              { scale: m.charge.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) },
              { translateX: m.charge.interpolate({ inputRange: SHAKE.map((_, i) => i / (SHAKE.length - 1)), outputRange: SHAKE }) },
            ],
          },
        ]}
      />
      <Animated.Image
        source={look.after}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
        style={[
          art,
          {
            opacity: m.hero.interpolate({ inputRange: [0, 0.3], outputRange: [0, 1], extrapolate: 'clamp' }),
            transform: [{ scale: m.hero.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }) }],
          },
        ]}
      />
      <Burst m={m} x={w / 2} y={STAGE_H * 0.45} size={260} />
    </View>
  );
}

const STAGE_H = 262;
const ART_W = 270;
/** How far the old painting shakes sideways before it bursts, in dp. */
const SHAKE = [0, 0, -1, 1, -1, 1, 0, -2, 2, -2, 2, -3, 3, -4, 4, -4, 4, 0];

const styles = StyleSheet.create({
  art: { position: 'absolute', top: 14, width: ART_W, height: 212 },
  note: { color: UI.text, fontFamily: FONT.title, fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 8, paddingHorizontal: 22 },
});
