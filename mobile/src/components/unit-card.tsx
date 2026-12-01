// A unit's collectible card: the painted card from UI Assets/Unit card - *.png with its empty
// slots filled in: the name on the ribbon, the unit type on the gold plaque, power and garrison in
// the two boxes, and the passive and a joke on the parchment. Slot positions are in the painting's
// pixels (1086 × 1448), so the card scales to any width.

import { Image, type ImageSourcePropType, StyleSheet, Text, View } from 'react-native';

import { rules, type UnitId } from '@/lib/rules.generated';
import { UNIT_INFO } from '@/lib/units';

const CARD = { width: 1086, height: 1448 };

/** Units with a painted card. Others get a frame drawn in code (PlainFrame) until they have one. */
export const UNIT_CARD_ART: Partial<Record<UnitId, ImageSourcePropType>> = {
  pikeman: require('@/assets/units/pikeman-card.jpg'),
};

const SLOTS = {
  ribbon: { x: 215, y: 812, w: 656, h: 90 },
  plaque: { x: 385, y: 940, w: 316, h: 50 },
  left: { x: 100, y: 1028, w: 430, h: 116 },
  right: { x: 556, y: 1028, w: 430, h: 116 },
  parchment: { x: 110, y: 1172, w: 866, h: 210 },
};

const INK = '#3D2B1F';
const CREAM = '#F6E7C1';

/** The unit's picture for a card drawn in code (scripts/cut-ui-assets.mjs). */
const CARD_PICTURES: Partial<Record<UnitId, ImageSourcePropType>> = {
  pikeman: require('@/assets/units/pikeman-card.jpg'),
  archer: require('@/assets/units/archer-card.jpg'),
  knight: require('@/assets/units/knight-card.jpg'),
  battlemage: require('@/assets/units/battlemage-card.jpg'),
  angel: require('@/assets/units/angel-card.jpg'),
};

/** Whether a unit has a card to show: painted, or drawn in code around its picture. */
export function hasUnitCard(unit: UnitId): boolean {
  return !!UNIT_CARD_ART[unit] || !!CARD_PICTURES[unit];
}

/** A glyph for the portrait of a unit with no picture yet. */
export const PLAIN_GLYPH: Record<UnitId, string> = { pikeman: '🛡️', archer: '🏹', knight: '🐎', battlemage: '🔥', angel: '🕊️' };

/** The card's frame drawn in code, with the same slots, for a unit whose card isn't painted yet. */
function PlainFrame({ unit, width, s }: { unit: UnitId; width: number; s: number }) {
  const slot = (b: { x: number; y: number; w: number; h: number }) => ({ position: 'absolute' as const, left: b.x * s, top: b.y * s, width: b.w * s, height: b.h * s });
  return (
    <View style={[styles.plain, { width, height: CARD.height * s, borderRadius: 40 * s, borderWidth: Math.max(2, 10 * s) }]}>
      <View style={[styles.portrait, { left: 70 * s, top: 70 * s, right: 70 * s, height: 700 * s, borderRadius: 30 * s, overflow: 'hidden' }]}>
        {CARD_PICTURES[unit] ? (
          <Image source={CARD_PICTURES[unit]} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
        ) : (
          <>
            <Text style={{ fontSize: 260 * s }}>{PLAIN_GLYPH[unit]}</Text>
            <Text style={[styles.soon, { fontSize: Math.max(8, 30 * s) }]}>Card painting coming soon</Text>
          </>
        )}
      </View>
      <View style={[slot(SLOTS.ribbon), styles.plainRibbon, { borderRadius: 16 * s }]} />
      <View style={[slot(SLOTS.left), styles.plainBox, { borderRadius: 16 * s }]} />
      <View style={[slot(SLOTS.right), styles.plainBox, { borderRadius: 16 * s }]} />
      <View style={[slot(SLOTS.parchment), styles.plainParchment, { borderRadius: 24 * s }]} />
    </View>
  );
}

export function UnitCard({ unit, garrison, width }: { unit: UnitId; garrison: number; width: number }) {
  const art = UNIT_CARD_ART[unit];
  const s = width / CARD.width;
  const u = rules.units[unit];
  const info = UNIT_INFO[unit];
  const box = (b: { x: number; y: number; w: number; h: number }) => ({
    position: 'absolute' as const,
    left: b.x * s,
    top: b.y * s,
    width: b.w * s,
    height: b.h * s,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  });
  // Small cards (the Army grid) keep the name, type and numbers, and leave the parchment's text
  // to the full-size card.
  const compact = width < 260;
  const f = (px: number) => Math.max(compact ? 6 : 8, px * s);

  return (
    <View
      style={{ width, height: CARD.height * s }}
      accessible
      accessibilityLabel={`${u.name}, ${info.type}. Power ${u.power}. ${garrison} in your garrison. ${info.passive ? `${info.passive.name}: ${info.passive.text} ` : ''}${info.joke}`}>
      {art ? <Image source={art} style={{ width, height: CARD.height * s }} /> : <PlainFrame unit={unit} width={width} s={s} />}

      <View style={box(SLOTS.ribbon)}>
        <Text style={[styles.name, { fontSize: f(58) }]} numberOfLines={1} adjustsFontSizeToFit>
          {u.name}
        </Text>
      </View>
      <View style={box(SLOTS.plaque)}>
        <Text style={[styles.plaque, !art && styles.plaqueOnNavy, { fontSize: f(30), letterSpacing: compact ? 0.5 : 2 }]} numberOfLines={1} adjustsFontSizeToFit>
          {info.type.toUpperCase()}
        </Text>
      </View>
      <View style={box(SLOTS.left)}>
        <Text style={[styles.label, { fontSize: f(26) }]}>⚔ POWER</Text>
        <Text style={[styles.value, { fontSize: f(56) }]}>{u.power}</Text>
      </View>
      <View style={box(SLOTS.right)}>
        <Text style={[styles.label, { fontSize: f(26) }]}>🛡 GARRISON</Text>
        <Text style={[styles.value, { fontSize: f(56) }]}>{garrison}</Text>
      </View>
      <View style={[box(SLOTS.parchment), { paddingHorizontal: 24 * s, gap: 10 * s }]}>
        {compact ? (
          <Text style={[styles.joke, { fontSize: f(40) }]}>Tap to open</Text>
        ) : info.passive && (
          <Text style={[styles.passive, { fontSize: f(32), lineHeight: f(40) }]}>
            <Text style={styles.passiveName}>{`${info.passive.name}. `}</Text>
            {info.passive.text}
          </Text>
        )}
        {!compact && <Text style={[styles.joke, { fontSize: f(28), lineHeight: f(36) }]}>{`“${info.joke}”`}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  name: {
    color: CREAM,
    fontWeight: '900',
    letterSpacing: 1,
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
  plaque: { color: INK, fontWeight: '900', letterSpacing: 2 },
  plaqueOnNavy: { color: '#E8C46A' },
  plain: { backgroundColor: '#1A2348', borderColor: '#C9A14A' },
  portrait: { position: 'absolute', backgroundColor: '#26305A', alignItems: 'center', justifyContent: 'center', gap: 6 },
  soon: { color: '#9EA3B8', fontWeight: '700' },
  plainRibbon: { backgroundColor: '#22398A', borderWidth: 1, borderColor: '#C9A14A' },
  plainBox: { backgroundColor: '#0F1530', borderWidth: 1, borderColor: '#C9A14A' },
  plainParchment: { backgroundColor: '#EADCB4' },
  label: { color: '#E8C46A', fontWeight: '800', letterSpacing: 1 },
  value: {
    color: CREAM,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 2,
    textShadowOffset: { width: 0, height: 1 },
  },
  passive: { color: INK, textAlign: 'center' },
  passiveName: { fontWeight: '900' },
  joke: { color: '#6B4E32', fontStyle: 'italic', textAlign: 'center' },
});
