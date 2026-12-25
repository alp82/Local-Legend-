// A unit's card in the Army tab. Every unit gets the same frame, drawn in code: its picture (cut
// by scripts/cut-unit-art.mjs) at the tier it recruits at, with how many you own in the corner and
// the tier on a pip, the name on a ribbon, the type, that tier's Attack and Defense, and a footer
// line saying whether you can recruit or upgrade it and, if not, what unlocks it. Tapping the card
// opens the unit's screen (components/unit-screen.tsx). When a tier opens, the card repaints.

import { Image, type ImageSourcePropType, StyleSheet, Text, View } from 'react-native';

import type { UnitId } from '@/lib/rules.generated';
import { type Tier, tierNumeral, troopId, troopName, troopStats } from '@/lib/troops';
import { UNIT_INFO } from '@/lib/units';

import { FONT, UI } from './theme';
import { unitArt } from './unit-art';

/** The card pictures' shape (180 × 133). */
const PICTURE_RATIO = 133 / 180;

const STAT_ICONS = {
  attack: require('@/assets/ui/icon-swords.png'),
  defense: require('@/assets/ui/icon-shield.png'),
};

/** A glyph for a unit with no picture yet. */
export const PLAIN_GLYPH: Record<UnitId, string> = { pikeman: '🛡️', archer: '🏹', knight: '🐎', battlemage: '🔥', angel: '🕊️' };

/**
 * The card's state. ready: recruits wait (gold frame, a green "N ready" badge). idle: unlocked,
 * none left this week. locked: its building isn't built yet (dimmed and grey, a lock badge).
 */
export type CardFooter = { text: string; tone: 'ready' | 'idle' | 'locked'; ready?: number };

const CREAM = UI.cream;
const GOLD = UI.goldText;

export function UnitCard({ unit, tier, owned, footer, width }: { unit: UnitId; tier: Tier; owned: number; footer: CardFooter; width: number }) {
  const u = { name: troopName(troopId(unit, tier)), ...troopStats(troopId(unit, tier)) };
  const info = UNIT_INFO[unit];
  const picture = unitArt(unit, tier).card;
  const inner = width - 2 * (BORDER + PAD);
  const locked = footer.tone === 'locked';
  const ready = footer.tone === 'ready';

  return (
    <View
      style={[styles.card, ready && styles.cardReady, locked && styles.cardLocked, { width }]}
      accessible
      accessibilityLabel={`${u.name}, ${info.type}, tier ${tierNumeral(tier)}. Attack ${u.attack}, defense ${u.defense}. You own ${owned}. ${footer.text}.`}>
      <View style={[styles.picture, { width: inner, height: inner * PICTURE_RATIO }]}>
        <Image source={picture} style={[styles.fill, locked && styles.dimmed]} resizeMode="cover" />
        <View style={[styles.tierPip, tier >= 2 && styles.tierPipHigh]}>
          <Text style={styles.tierText}>{tierNumeral(tier)}</Text>
        </View>
        {locked && (
          <View style={styles.lockVeil}>
            <View style={styles.lockBadge}>
              <Text style={styles.lockText}>🔒</Text>
            </View>
          </View>
        )}
        {ready && (
          <View style={styles.readyBadge}>
            <Text style={styles.readyBadgeText}>{`${footer.ready} ready`}</Text>
          </View>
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

      <Text style={[styles.footer, ready && styles.ready, locked && styles.footerLocked]} numberOfLines={1} adjustsFontSizeToFit>
        {locked ? `🔒 ${footer.text}` : footer.text}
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
    borderColor: UI.line,
    backgroundColor: UI.ink,
    padding: PAD,
    paddingBottom: 8,
    alignItems: 'center',
  },
  cardReady: { borderColor: UI.gold, backgroundColor: UI.raised },
  // Not yet: faded back and edged in grey, so the units you can recruit stand out.
  cardLocked: { opacity: 0.55, borderColor: 'rgba(163,172,192,0.35)', backgroundColor: UI.well },
  lockVeil: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(8,23,46,0.45)', alignItems: 'center', justifyContent: 'center' },
  lockBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: UI.panel,
    borderWidth: 1,
    borderColor: UI.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockText: { fontSize: 18 },
  readyBadge: {
    position: 'absolute',
    left: 5,
    top: 5,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 9,
    backgroundColor: 'rgba(20,70,40,0.9)',
    borderWidth: 1,
    borderColor: UI.good,
  },
  readyBadgeText: { color: UI.good, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  footerLocked: { color: UI.muted },
  picture: {
    borderRadius: 9,
    overflow: 'hidden',
    backgroundColor: UI.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fill: { width: '100%', height: '100%' },
  dimmed: { opacity: 0.9 },
  owned: {
    position: 'absolute',
    right: 5,
    bottom: 5,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 9,
    backgroundColor: UI.panel,
    borderWidth: 1,
    borderColor: UI.line,
  },
  ownedText: { color: CREAM, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  // The tier, like the shield on the unit screen's frame.
  tierPip: {
    position: 'absolute',
    right: 5,
    top: 5,
    minWidth: 26,
    height: 22,
    paddingHorizontal: 5,
    borderRadius: 11,
    backgroundColor: UI.panel,
    borderWidth: 1,
    borderColor: UI.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tierPipHigh: { borderColor: UI.gold, backgroundColor: UI.raised },
  tierText: { color: GOLD, fontSize: 12, fontWeight: '800', letterSpacing: 0.5 },
  ribbon: {
    alignSelf: 'stretch',
    marginTop: 8,
    marginHorizontal: 8,
    paddingVertical: 3,
    paddingHorizontal: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: UI.goldLine,
    backgroundColor: UI.raised,
    alignItems: 'center',
  },
  name: {
    color: CREAM,
    fontFamily: FONT.title,
    fontSize: 16,
    fontWeight: '800',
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
    borderColor: UI.line,
    backgroundColor: UI.well,
  },
  statHead: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  statIcon: { width: 13, height: 13 },
  statLabel: { color: GOLD, fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },
  statValue: { color: CREAM, fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'], marginTop: 1 },
  footer: { color: UI.muted, fontSize: 12, fontWeight: '700', marginTop: 7, alignSelf: 'stretch', textAlign: 'center' },
  ready: { color: UI.good },
});
