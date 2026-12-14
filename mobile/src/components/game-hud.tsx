// The top bar on the main screens (UI Assets/Example - map screen.png): the Ruler's portrait (their
// hero) with its level, overlapping a panel with their title and XP toward the next level, and the
// five resources in one strip under it. Tap the portrait or the panel for the Ruler screen
// (app/ruler.tsx), and a resource for the Treasury (treasury-card.tsx). Shows what the server returns; the app never computes a reward.
// Art comes from assets/ui/ (see scripts/cut-ui-assets.mjs).

import { router } from 'expo-router';
import { useState } from 'react';
import { Image, type ImageSourcePropType, Pressable, StyleSheet, Text, View } from 'react-native';

import { useRuler } from '@/hooks/use-ruler';
import type { Economy } from '@/lib/economyApi';
import { rulerTitle } from '@/lib/heroes';
import { rulerProgress } from '@/lib/rulerLevel';
import type { Resources } from '@/lib/rules.generated';

import { HERO_ART } from './hero-art';
import { TreasuryCard } from './treasury-card';
import { FONT, UI } from './theme';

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
  const title = hero ? rulerTitle(hero.name, hero.hero) : 'Your realm';
  const [treasury, setTreasury] = useState<keyof Resources | null>(null);
  const xpText = !economy || !ruler ? '…' : ruler.levelSpan === null ? 'Top level' : `${full.format(ruler.intoLevel)} / ${full.format(ruler.levelSpan)} XP to level ${economy.rulerLevel + 1}`;
  return (
    <View style={styles.hud} pointerEvents="box-none">
      <Pressable
        style={({ pressed }) => [styles.header, pressed && styles.pressed]}
        onPress={() => router.push('/ruler')}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityHint="Opens the Ruler screen"
        accessibilityLabel={economy && ruler ? `${title}, Ruler level ${economy.rulerLevel}, ${xpText}` : 'Ruler'}>
        <View style={styles.titlePanel}>
          <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {title}
          </Text>
          <View style={styles.xpRow}>
            <View style={styles.xpTrack}>
              <View style={[styles.xpFill, { width: `${Math.round((ruler?.fraction ?? 0) * 100)}%` }]} />
            </View>
            <Text style={styles.xpText} numberOfLines={1}>
              {xpText}
            </Text>
          </View>
        </View>
        <View style={styles.crest}>
          <View style={styles.portraitFrame}>
            <Image source={hero ? HERO_ART[hero.hero].portrait : PORTRAIT} style={styles.portrait} />
          </View>
          <View style={styles.levelBadge}>
            <Text style={styles.levelText}>{economy ? economy.rulerLevel : '–'}</Text>
          </View>
        </View>
      </Pressable>

      <View style={styles.resources}>
        {RESOURCES.map((r, i) => (
          <Pressable
            key={r.key}
            style={({ pressed }) => [styles.resource, i > 0 && styles.divided, pressed && styles.pressed]}
            disabled={!economy}
            onPress={() => setTreasury(r.key)}
            accessibilityRole="button"
            accessibilityHint="Opens the Treasury"
            accessibilityLabel={`${r.label}: ${economy ? full.format(economy.resources[r.key]) : 'loading'}`}>
            <Image source={r.icon} style={styles.icon} />
            <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {economy ? formatAmount(economy.resources[r.key]) : '…'}
            </Text>
          </Pressable>
        ))}
      </View>
      {treasury && economy && <TreasuryCard resources={economy.resources} focus={treasury} onClose={() => setTreasury(null)} />}
      {error && !economy && (
        <Text style={styles.error} numberOfLines={2}>
          {error}
        </Text>
      )}
    </View>
  );
}

/** The portrait's size, inside its gold frame. */
const PORTRAIT_SIZE = 66;
const FRAME = 3;
const CREST = PORTRAIT_SIZE + FRAME * 2;
/** The title panel's height; the portrait hangs over its left end and below it. */
const PANEL_HEIGHT = 56;

const styles = StyleSheet.create({
  hud: { paddingHorizontal: 12, paddingTop: 4, gap: 6 },
  header: { minHeight: PANEL_HEIGHT },
  pressed: { opacity: 0.8 },
  titlePanel: {
    marginLeft: CREST / 2,
    minHeight: PANEL_HEIGHT,
    justifyContent: 'center',
    gap: 6,
    paddingLeft: CREST / 2 + 10,
    paddingRight: 14,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: UI.panel,
  },
  title: { color: UI.cream, fontFamily: FONT.title, fontSize: 19, fontWeight: '700' },
  xpRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // The XP bar: a visible track, so a little progress reads as a bar and not as a dot.
  xpTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: UI.line,
    backgroundColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
  },
  xpFill: { height: '100%', minWidth: 3, backgroundColor: UI.gold },
  xpText: { color: UI.muted, fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  crest: { position: 'absolute', left: 0, top: -4, width: CREST, alignItems: 'center' },
  portraitFrame: {
    width: CREST,
    height: CREST,
    borderRadius: CREST / 2,
    borderWidth: FRAME,
    borderColor: UI.gold,
    backgroundColor: UI.ink,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  portrait: { width: PORTRAIT_SIZE, height: PORTRAIT_SIZE, borderRadius: PORTRAIT_SIZE / 2 },
  levelBadge: {
    marginTop: -16,
    minWidth: 28,
    height: 28,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: UI.gold,
    backgroundColor: UI.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelText: { color: UI.text, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  // One strip for the five resources, right of the portrait, with thin gold dividers.
  resources: {
    marginLeft: CREST - 6,
    flexDirection: 'row',
    alignItems: 'center',
    height: 38,
    paddingHorizontal: 4,
    borderRadius: 19,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: UI.panel,
  },
  // Each as wide as its amount, the room left shared out.
  resource: { flexGrow: 1, flexShrink: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 22, paddingRight: 2 },
  divided: { borderLeftWidth: 1, borderLeftColor: UI.line },
  icon: { width: 24, height: 24 },
  amount: { flexShrink: 1, color: UI.text, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  error: { color: UI.bad, fontSize: 12, marginLeft: CREST - 6 },
});
