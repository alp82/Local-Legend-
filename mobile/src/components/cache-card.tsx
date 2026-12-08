// The card for a detour cache tapped on the map: the hidden chest, overgrown with ivy, glowing in the cache's
// color, what kind of cache it is and where, and what's inside as large resource tiles (painted
// resources from UI Assets/Resources - *.png) with the XP it gives. Then whether it's collected,
// or how to collect it: walk within 30 m before the day ends. The server decides every offer
// and collection; this only shows them.

import { useEffect, useState } from 'react';
import { Animated, Easing, Image, type ImageSourcePropType, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { offerTitle, REWARD_COLORS } from '@/lib/detours';
import type { DetourOffer } from '@/lib/detoursApi';
import { RESOURCE_IDS } from '@/lib/kingdom';
import type { Resources } from '@/lib/rules.generated';

import { UI } from './theme';

/** The hidden chest (UI Assets/Cache - Hidden chest.png); the card draws the glow in the cache's color. */
export const CACHE_ART: Record<'chest' | 'collected', ImageSourcePropType> = {
  chest: require('@/assets/map/cache-chest.png'),
  collected: require('@/assets/map/cache-chest-collected.png'),
};

export const LOOT: Record<keyof Resources, { label: string; icon: ImageSourcePropType }> = {
  gold: { label: 'Gold', icon: require('@/assets/ui/loot-gold.png') },
  wood: { label: 'Wood', icon: require('@/assets/ui/loot-wood.png') },
  stone: { label: 'Stone', icon: require('@/assets/ui/loot-stone.png') },
  crystal: { label: 'Crystal', icon: require('@/assets/ui/loot-crystal.png') },
  gems: { label: 'Gems', icon: require('@/assets/ui/loot-gems.png') },
};

/** The glow's rings: [diameter, opacity], outermost first. */
const GLOW_RINGS: [number, number][] = [
  [210, 0.06],
  [170, 0.08],
  [130, 0.1],
  [90, 0.14],
];
const CREAM = '#F6E7C1';
const fmt = new Intl.NumberFormat('en-US');

export function CacheCard({
  offer,
  place,
  onClose,
  lure,
}: {
  offer: DetourOffer;
  place: string;
  onClose: () => void;
  /** The Mage Guild's Lure: pull this cache closer to the route. */
  lure?: { label: string; onPress: () => void } | null;
}) {
  const collected = offer.collectedAt !== null;
  const color = REWARD_COLORS[offer.rewardKind];
  const items = RESOURCE_IDS.filter((id) => (offer.reward[id] ?? 0) > 0);
  const until = new Date(offer.validUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // The chest bobs gently and its glow breathes, until it's collected.
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (collected) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [collected, pulse]);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.hero}>
            {!collected && (
              // A soft glow: rings of the cache's color, fainter outward, breathing with the chest.
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.glow,
                  { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) },
                  { transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.05] }) }] },
                ]}>
                {GLOW_RINGS.map(([size, opacity]) => (
                  <View key={size} style={[styles.ring, { width: size, height: size, borderRadius: size / 2, backgroundColor: color, opacity }]} />
                ))}
              </Animated.View>
            )}
            <Animated.Image
              source={collected ? CACHE_ART.collected : CACHE_ART.chest}
              style={[styles.chest, { transform: [{ translateY: pulse.interpolate({ inputRange: [0, 1], outputRange: [2, -4] }) }] }]}
              accessibilityIgnoresInvertColors
            />
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={8} style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          <View style={styles.plate} accessibilityRole="header">
            <Text style={styles.title}>{offerTitle(offer)}</Text>
          </View>
          <Text style={styles.place}>{place}</Text>
          <Text style={styles.detour}>{`A detour of +${offer.addedMin} min`}</Text>

          <View style={styles.divider} />
          <Text style={styles.section}>{collected ? 'YOU FOUND' : 'INSIDE'}</Text>
          <View style={styles.loot}>
            {items.map((id) => (
              <View key={id} style={styles.tile} accessible accessibilityLabel={`${fmt.format(offer.reward[id]!)} ${LOOT[id].label.toLowerCase()}`}>
                <Image source={LOOT[id].icon} style={[styles.lootIcon, collected && styles.faded]} />
                <Text style={styles.amount}>{`+${fmt.format(offer.reward[id]!)}`}</Text>
                <Text style={styles.lootLabel}>{LOOT[id].label}</Text>
              </View>
            ))}
            <View style={styles.tile} accessible accessibilityLabel={`${Math.round(offer.xp)} XP`}>
              <View style={styles.xpIcon}>
                <Text style={styles.star}>★</Text>
              </View>
              <Text style={styles.amount}>{`+${Math.round(offer.xp)}`}</Text>
              <Text style={styles.lootLabel}>XP</Text>
            </View>
          </View>

          <View style={[styles.status, collected && styles.statusDone]}>
            <Text style={[styles.statusText, collected && styles.statusTextDone]}>
              {collected ? '✓ Collected: it’s in your treasury' : `Walk within 30 m to open it, before ${until}`}
            </Text>
          </View>
          {lure && !collected && (
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Casts Lure: pulls this cache up to 300 m closer to your route"
              onPress={lure.onPress}
              style={({ pressed }) => [styles.status, styles.lure, pressed && styles.pressed]}>
              <Text style={styles.statusText}>{lure.label}</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(6,8,18,0.62)' },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: UI.goldLine,
    backgroundColor: '#141A33',
    paddingBottom: 18,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 16,
  },
  hero: { height: 196, alignItems: 'center', justifyContent: 'flex-end', backgroundColor: '#0E1430', paddingBottom: 22 },
  glow: { position: 'absolute', top: -16, width: 210, height: 210, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute' },
  chest: { width: 164, height: 164 },
  close: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(20,26,51,0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255,226,154,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { color: UI.text, fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.7 },
  plate: {
    alignSelf: 'center',
    marginTop: -16,
    paddingHorizontal: 24,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: UI.goldLine,
    backgroundColor: '#22398A',
  },
  title: {
    color: CREAM,
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: 0.5,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
  place: { color: UI.text, fontSize: 15, fontWeight: '700', textAlign: 'center', marginTop: 10, paddingHorizontal: 16 },
  detour: { color: UI.muted, fontSize: 13, textAlign: 'center', marginTop: 2 },
  divider: { alignSelf: 'center', width: '60%', height: 1, backgroundColor: 'rgba(232,178,58,0.45)', marginTop: 14 },
  section: { color: UI.gold, fontSize: 12, fontWeight: '800', letterSpacing: 2, textAlign: 'center', marginTop: 12 },
  loot: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 10, paddingHorizontal: 12 },
  tile: {
    width: 68,
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(201,161,74,0.7)',
    backgroundColor: '#0F1530',
  },
  lootIcon: { width: 56, height: 56 },
  faded: { opacity: 0.55 },
  xpIcon: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  star: { color: UI.gold, fontSize: 40, lineHeight: 48 },
  amount: { color: CREAM, fontSize: 17, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 2 },
  lootLabel: { color: UI.muted, fontSize: 12, fontWeight: '700' },
  status: {
    marginTop: 16,
    marginHorizontal: 16,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(232,178,58,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(232,178,58,0.45)',
  },
  lure: { marginTop: 8, backgroundColor: 'rgba(167,123,232,0.18)', borderColor: 'rgba(167,123,232,0.7)' },
  statusDone: { backgroundColor: 'rgba(140,224,138,0.12)', borderColor: 'rgba(140,224,138,0.5)' },
  statusText: { color: UI.text, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  statusTextDone: { color: '#8CE08A' },
});
