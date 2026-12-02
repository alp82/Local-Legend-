// A unit's card in the Army tab. Every unit gets the same frame, drawn in code: its picture (cut
// by scripts/cut-ui-assets.mjs) with how many you own in the corner, the name on a ribbon, the
// type, Attack and Defense, and a footer line saying whether you can recruit it and, if not,
// what unlocks it. Tapping the card opens the unit's screen (components/unit-screen.tsx).

import { Image, type ImageSourcePropType, StyleSheet, Text, View } from 'react-native';

import { rules, type UnitId } from '@/lib/rules.generated';
import { UNIT_INFO } from '@/lib/units';

import { UI } from './theme';

/** The unit's picture for its card. */
const CARD_PICTURES: Partial<Record<UnitId, ImageSourcePropType>> = {
  pikeman: require('@/assets/units/pikeman-card.jpg'),
  archer: require('@/assets/units/archer-card.jpg'),
  knight: require('@/assets/units/knight-card.jpg'),
  battlemage: require('@/assets/units/battlemage-card.jpg'),
  angel: require('@/assets/units/angel-card.jpg'),
};
/** The card pictures' shape (180 × 133). */
const PICTURE_RATIO = 133 / 180;

const STAT_ICONS = {
  attack: require('@/assets/ui/icon-swords.png'),
  defense: require('@/assets/ui/icon-shield.png'),
};

/** A glyph for a unit with no picture yet. */
export const PLAIN_GLYPH: Record<UnitId, string> = { pikeman: '🛡️', archer: '🏹', knight: '🐎', battlemage: '🔥', angel: '🕊️' };

export type CardFooter = { text: string; tone: 'ready' | 'locked' };

const CREAM = '#F6E7C1';
const GOLD = '#E8C46A';

export function UnitCard({ unit, owned, footer, width }: { unit: UnitId; owned: number; footer: CardFooter; width: number }) {
  const u = rules.units[unit];
  const info = UNIT_INFO[unit];
  const picture = CARD_PICTURES[unit];
  const inner = width - 2 * (BORDER + PAD);
  const locked = footer.tone === 'locked';

  return (
    <View
      style={[styles.card, { width }]}
      accessible
      accessibilityLabel={`${u.name}, ${info.type}. Attack ${u.attack}, defense ${u.defense}. You own ${owned}. ${footer.text}.`}>
      <View style={[styles.picture, { width: inner, height: inner * PICTURE_RATIO }]}>
        {picture ? (
          <Image source={picture} style={[styles.fill, locked && styles.dimmed]} resizeMode="cover" />
        ) : (
          <Text style={{ fontSize: inner * 0.4 }}>{PLAIN_GLYPH[unit]}</Text>
        )}
        {owned > 0 && (
          <View style={styles.owned}>
            <Text style={styles.ownedText}>{`×${owned}`}</Text>
          </View>
        )}
      </View>

      <View style={styles.ribbon}>
        <Text style={styles.name} numberOfLines={1} adjustsFontSizeToFit>
          {u.name}
        </Text>
      </View>
      <Text style={styles.type}>{info.type.toUpperCase()}</Text>

      <View style={styles.stats}>
        <Stat icon={STAT_ICONS.attack} label="ATTACK" value={u.attack} />
        <Stat icon={STAT_ICONS.defense} label="DEFENSE" value={u.defense} />
      </View>

      <Text style={[styles.footer, footer.tone === 'ready' && styles.ready]} numberOfLines={1} adjustsFontSizeToFit>
        {footer.text}
      </Text>
    </View>
  );
}

function Stat({ icon, label, value }: { icon: ImageSourcePropType; label: string; value: number }) {
  return (
    <View style={styles.stat}>
      <View style={styles.statHead}>
        <Image source={icon} style={styles.statIcon} />
        <Text style={styles.statLabel} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const BORDER = 2;
const PAD = 6;

const styles = StyleSheet.create({
  card: {
    borderRadius: 14,
    borderWidth: BORDER,
    borderColor: '#C9A14A',
    backgroundColor: '#1A2348',
    padding: PAD,
    paddingBottom: 8,
    alignItems: 'center',
  },
  picture: {
    borderRadius: 9,
    overflow: 'hidden',
    backgroundColor: '#26305A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fill: { width: '100%', height: '100%' },
  dimmed: { opacity: 0.75 },
  owned: {
    position: 'absolute',
    right: 5,
    bottom: 5,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 9,
    backgroundColor: 'rgba(14,20,40,0.85)',
    borderWidth: 1,
    borderColor: 'rgba(232,196,106,0.7)',
  },
  ownedText: { color: CREAM, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  ribbon: {
    alignSelf: 'stretch',
    marginTop: 8,
    marginHorizontal: 8,
    paddingVertical: 3,
    paddingHorizontal: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#C9A14A',
    backgroundColor: '#22398A',
    alignItems: 'center',
  },
  name: {
    color: CREAM,
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.5,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 2,
    textShadowOffset: { width: 0, height: 1 },
  },
  type: { color: GOLD, fontSize: 10, fontWeight: '800', letterSpacing: 1.5, marginTop: 5 },
  stats: { flexDirection: 'row', alignSelf: 'stretch', gap: 6, marginTop: 6 },
  stat: {
    flex: 1,
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(201,161,74,0.8)',
    backgroundColor: '#0F1530',
  },
  statHead: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  statIcon: { width: 13, height: 13 },
  statLabel: { color: GOLD, fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },
  statValue: { color: CREAM, fontSize: 17, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 1 },
  footer: { color: UI.muted, fontSize: 12, fontWeight: '700', marginTop: 7, alignSelf: 'stretch', textAlign: 'center' },
  ready: { color: '#8CE08A' },
});
