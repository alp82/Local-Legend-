// The top bar on the main screens: the Ruler's portrait (their hero) with level and XP (tap it for the Ruler
// screen, app/ruler.tsx), and the five resources. Shows what the server returns; the app never
// computes a reward.
// Art comes from assets/ui/ (see scripts/cut-ui-assets.mjs).

import { router } from 'expo-router';
import { Image, type ImageSourcePropType, Pressable, StyleSheet, Text, View } from 'react-native';

import { useRuler } from '@/hooks/use-ruler';
import type { Economy } from '@/lib/economyApi';
import { rulerTitle } from '@/lib/heroes';
import { rulerProgress } from '@/lib/rulerLevel';
import type { Resources } from '@/lib/rules.generated';

import { HERO_ART } from './hero-art';
import { UI } from './theme';

export const RESOURCES: { key: keyof Resources; label: string; icon: ImageSourcePropType }[] = [
  { key: 'gold', label: 'Gold', icon: require('@/assets/ui/resource-gold.png') },
  { key: 'wood', label: 'Wood', icon: require('@/assets/ui/resource-wood.png') },
  { key: 'stone', label: 'Stone', icon: require('@/assets/ui/resource-stone.png') },
  { key: 'crystal', label: 'Crystal', icon: require('@/assets/ui/resource-crystal.png') },
  { key: 'gems', label: 'Gems', icon: require('@/assets/ui/resource-gems.png') },
];

const PORTRAIT = require('@/assets/ui/ruler-portrait.png');

const full = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

/** Full numbers up to 9,999, then 24.9K, so five resources fit on a phone. */
export function formatAmount(value: number) {
  return Math.abs(value) < 10_000 ? full.format(value) : compact.format(value);
}

function km(value: number) {
  return value.toFixed(value < 10 ? 2 : 1);
}

/** Today's walking, for the map screen. */
export function todayText(economy: Economy) {
  const t = economy.today;
  return `Today: ${km(t.newGroundKm)} km new ground · ${km(t.usualPaidKm)}/${km(t.usualCapKm)} km own land`
    + (economy.pendingTerrainKm > 0 ? ' · reading terrain…' : '');
}

type HudEconomy = Pick<Economy, 'resources' | 'rulerLevel' | 'rulerXp'>;

export function GameHud({ economy, error }: { economy: HudEconomy | null; error?: string | null }) {
  const ruler = economy ? rulerProgress(economy.rulerXp) : null;
  const hero = useRuler().ruler;
  return (
    <View style={styles.row} pointerEvents="box-none">
      <Pressable
        style={({ pressed }) => [styles.crest, pressed && styles.pressed]}
        onPress={() => router.push('/ruler')}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityHint="Opens the Ruler screen"
        accessibilityLabel={
          economy && ruler
            ? `${hero ? `${rulerTitle(hero.name, hero.hero)}, ` : ''}Ruler level ${economy.rulerLevel}, ${ruler.levelSpan === null ? 'top level' : `${ruler.intoLevel} of ${ruler.levelSpan} XP`}`
            : 'Ruler'
        }>
        <View style={styles.portraitFrame}>
          <Image source={hero ? HERO_ART[hero.hero].portrait : PORTRAIT} style={styles.portrait} />
        </View>
        <View style={styles.levelBadge}>
          <Text style={styles.levelText}>{economy ? economy.rulerLevel : '–'}</Text>
        </View>
        <View style={styles.xpTrack}>
          <View style={[styles.xpFill, { width: `${Math.round((ruler?.fraction ?? 0) * 100)}%` }]} />
        </View>
      </Pressable>

      <View style={styles.resources}>
        {RESOURCES.map((r) => (
          <View
            key={r.key}
            style={styles.pill}
            accessible
            accessibilityLabel={`${r.label}: ${economy ? full.format(economy.resources[r.key]) : 'loading'}`}>
            <Image source={r.icon} style={styles.icon} />
            <Text style={styles.amount} numberOfLines={1}>
              {economy ? formatAmount(economy.resources[r.key]) : '…'}
            </Text>
          </View>
        ))}
        {error && !economy && (
          <Text style={styles.error} numberOfLines={2}>
            {error}
          </Text>
        )}
      </View>
    </View>
  );
}

const PORTRAIT_SIZE = 60;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 12, paddingTop: 6 },
  crest: { width: PORTRAIT_SIZE + 6, alignItems: 'center' },
  pressed: { opacity: 0.75 },
  portraitFrame: {
    width: PORTRAIT_SIZE + 6,
    height: PORTRAIT_SIZE + 6,
    borderRadius: (PORTRAIT_SIZE + 6) / 2,
    borderWidth: 3,
    borderColor: UI.gold,
    backgroundColor: UI.ink,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  portrait: { width: PORTRAIT_SIZE, height: PORTRAIT_SIZE, borderRadius: PORTRAIT_SIZE / 2 },
  levelBadge: {
    marginTop: -14,
    minWidth: 26,
    height: 26,
    paddingHorizontal: 4,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: UI.gold,
    backgroundColor: UI.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelText: { color: UI.text, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  // The XP bar: a visible track, so a little progress reads as a bar and not as a dot.
  xpTrack: {
    marginTop: 4,
    width: PORTRAIT_SIZE,
    height: 7,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(232,196,106,0.6)',
    backgroundColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
  },
  xpFill: { height: '100%', minWidth: 3, backgroundColor: UI.gold },
  resources: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: 4 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 30,
    paddingRight: 10,
    paddingLeft: 2,
    gap: 2,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(201,161,74,0.55)',
    backgroundColor: UI.panel,
  },
  icon: { width: 32, height: 32, marginVertical: -2 },
  amount: { color: UI.text, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  error: { color: '#ffb4a8', fontSize: 12, width: '100%' },
});
