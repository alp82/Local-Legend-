// A deed's medal: its emblem in a round navy well, framed in the colour of the best tier
// claimed (bronze, silver or gold), faint before the first claim. The Deeds screen, the Ruler
// screen and the "Deed ready" announcement use it.

import { Image, type ImageSourcePropType, StyleSheet, View } from 'react-native';

import type { DeedId, DeedTierId } from '@/lib/rules.generated';

import { UI } from './theme';

export const DEED_ART: Record<DeedId, ImageSourcePropType> = {
  longRoad: require('@/assets/ui/icon-compass.png'),
  trailblazer: require('@/assets/ui/tab-map.png'),
  steadfast: require('@/assets/ui/icon-calendar.png'),
  chestHunter: require('@/assets/map/cache-chest.png'),
  treasureSeeker: require('@/assets/map/cache-gem.png'),
  lairBreaker: require('@/assets/map/camp-raiders.png'),
  stormbreaker: require('@/assets/map/camp-stronghold.png'),
  masterBuilder: require('@/assets/ui/icon-hammer.png'),
  keepLord: require('@/assets/ui/icon-castle.png'),
  warlord: require('@/assets/ui/tab-army.png'),
  prospector: require('@/assets/map/gold-mine-1.png'),
  mistwarden: require('@/assets/ui/icon-shield.png'),
};

export const TIER_COLOR: Record<DeedTierId, string> = { bronze: UI.bronze, silver: UI.silver, gold: UI.gold };

/** `medal` is the best tier claimed, or null. */
export function DeedMedal({ deed, medal, size = 60 }: { deed: DeedId; medal: DeedTierId | null; size?: number }) {
  return (
    <View
      style={[
        styles.medal,
        { width: size, height: size, borderRadius: size / 2 },
        medal ? { borderColor: TIER_COLOR[medal], borderWidth: Math.max(2, Math.round(size / 22)) } : styles.unearned,
      ]}>
      <Image source={DEED_ART[deed]} style={[{ width: size * 0.64, height: size * 0.64 }, !medal && styles.faint]} resizeMode="contain" />
    </View>
  );
}

/** Three pips, bronze to gold: filled when claimed, ringed when ready to claim, dim when ahead. */
export function TierPips({ tiers }: { tiers: { tier: { tier: DeedTierId }; status: 'claimed' | 'ready' | 'ahead' }[] }) {
  return (
    <View style={styles.pips}>
      {tiers.map(({ tier, status }) => (
        <View
          key={tier.tier}
          style={[
            styles.pip,
            status === 'claimed' && { backgroundColor: TIER_COLOR[tier.tier], borderColor: TIER_COLOR[tier.tier] },
            status === 'ready' && { borderColor: TIER_COLOR[tier.tier], borderWidth: 2 },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  medal: { alignItems: 'center', justifyContent: 'center', backgroundColor: UI.well },
  unearned: { borderWidth: 1.5, borderColor: UI.lineSoft },
  faint: { opacity: 0.55 },
  pips: { flexDirection: 'row', gap: 5 },
  pip: { width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: UI.lineSoft, backgroundColor: UI.raised },
});
