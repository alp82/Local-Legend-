// The announcement shown once when a walk captures a mine (it comes onto the player's land) or
// opens a chest (collects a detour offer): the painting, what happened, and what it gave or
// will give. Also the small one for deed tiers ready to claim, with the way to the Deeds screen.
// lib/newsApi.ts picks what to show; the server decides everything that happened.

import { router } from 'expo-router';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { deedTierName } from '@/lib/deeds';
import { RESOURCE_IDS } from '@/lib/kingdom';
import { mineCard, mineForSite } from '@/lib/mines';
import type { NewsDeeds, NewsItem } from '@/lib/newsApi';
import type { Resources } from '@/lib/rules.generated';

import { CACHE_ART, LOOT } from './cache-card';
import { DeedMedal } from './deed-medal';
import { MINE_ART } from './mine-card';
import { ScoutReportPopup } from './scouts';
import { UI } from './theme';
import { Button, Card, TEXT, Title } from './ui';

const CREAM = UI.cream;
const fmt = new Intl.NumberFormat('en-US');

export function NewsCard({ item, rulerLevel, onClose }: { item: NewsItem; rulerLevel: number; onClose: () => void }) {
  if (item.kind === 'scout') return <ScoutReportPopup mission={item} onClose={onClose} />;
  if (item.kind === 'deed') return <DeedReadyCard item={item} onClose={onClose} />;
  return <FindCard item={item} rulerLevel={rulerLevel} onClose={onClose} />;
}

/** Deed tiers ready to claim: which ones, and the way to the Deeds screen to claim them. */
function DeedReadyCard({ item, onClose }: { item: NewsDeeds; onClose: () => void }) {
  const n = item.ready.length;
  const names = item.ready.slice(0, 3).map((d) => deedTierName(d.deed, d.tier));
  const more = n - names.length;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
        <Card strong style={styles.deedCard}>
          <View style={styles.deedHead} accessibilityViewIsModal>
            <DeedMedal deed={item.deed} medal={item.tier} size={64} />
            <Title size={22} style={styles.deedTitle}>
              {n === 1 ? 'A Deed is ready to claim' : `${n} Deeds are ready to claim`}
            </Title>
            <Text style={[TEXT.body, styles.deedNames]}>{`${names.join(', ')}${more > 0 ? `, and ${more} more` : ''}`}</Text>
          </View>
          <Button
            label="See Deeds"
            onPress={() => {
              onClose();
              router.push('/deeds');
            }}
          />
          <Button label="Later" kind="secondary" onPress={onClose} />
        </Card>
      </View>
    </Modal>
  );
}

/** A mine captured or a chest opened. */
function FindCard({ item, rulerLevel, onClose }: { item: Exclude<NewsItem, { kind: 'scout' | 'deed' }>; rulerLevel: number; onClose: () => void }) {
  const mine = item.kind === 'mine' ? mineForSite(item.subtype) : null;
  const info = mine ? mineCard(mine, true, rulerLevel) : null;
  const art = item.kind === 'chest' ? CACHE_ART.chest : mine ? MINE_ART[mine] : null;
  // What it gave: a chest's contents, or what capturing the mine paid.
  const reward: Partial<Resources> & { xp: number } =
    item.kind === 'chest' ? { ...item.reward, xp: item.xp } : { ...(item.reward ?? {}), xp: item.reward?.xp ?? 0 };
  const loot = RESOURCE_IDS.filter((r) => (reward[r] ?? 0) > 0);
  const gave = loot.length > 0 || reward.xp > 0;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.banner}>
            {art && <Image source={art} style={styles.art} resizeMode="contain" />}
            <Text style={styles.title} accessibilityRole="header">
              {item.kind === 'chest' ? 'Chest opened!' : 'Mine captured!'}
            </Text>
            <Text style={styles.subtitle}>
              {item.kind === 'chest'
                ? item.name
                  ? `At ${item.name}`
                  : 'Off your route'
                : `${info?.name ?? 'A mine'}${item.name ? ` · ${item.name}` : ''} is on your land now`}
            </Text>
          </View>

          {gave && (
            <>
              <Text style={styles.section}>{item.kind === 'chest' ? 'YOU FOUND' : 'CAPTURING IT GAVE YOU'}</Text>
              <View style={styles.loot}>
                {loot.map((r) => (
                  <View key={r} style={styles.tile} accessible accessibilityLabel={`${fmt.format(reward[r] ?? 0)} ${LOOT[r].label.toLowerCase()}`}>
                    <Image source={LOOT[r].icon} style={styles.lootIcon} />
                    <Text style={styles.amount}>{`+${fmt.format(Math.round(reward[r] ?? 0))}`}</Text>
                  </View>
                ))}
                <View style={styles.tile} accessible accessibilityLabel={`${Math.round(reward.xp)} XP`}>
                  <Text style={styles.star}>★</Text>
                  <Text style={styles.amount}>{`+${fmt.format(Math.round(reward.xp))}`}</Text>
                </View>
              </View>
              <Text style={styles.line}>Already in your treasury.</Text>
            </>
          )}
          {item.kind === 'mine' &&
            info && (
              <>
                <Text style={styles.line}>{`From tomorrow: +${info.outputPerDay} ${info.produces} every day`}</Text>
                <Text style={styles.note}>{info.hint}</Text>
              </>
            )}

          <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
            <Text style={styles.buttonText}>{item.kind === 'chest' ? 'Onward' : 'Glory to the realm'}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: UI.scrim },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: UI.ink,
    overflow: 'hidden',
    paddingBottom: 18,
  },
  banner: { alignItems: 'center', paddingTop: 12, paddingBottom: 12, backgroundColor: '#3A2E14' },
  art: { width: 130, height: 110 },
  title: { color: CREAM, fontSize: 28, fontWeight: '800', letterSpacing: 1, marginTop: 4 },
  subtitle: { color: UI.text, fontSize: 14, fontWeight: '700', marginTop: 2, paddingHorizontal: 16, textAlign: 'center' },
  section: { color: UI.gold, fontSize: 12, fontWeight: '800', letterSpacing: 2, textAlign: 'center', marginTop: 14 },
  loot: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 8, paddingHorizontal: 10 },
  tile: {
    width: 56,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: UI.line,
    backgroundColor: UI.well,
  },
  lootIcon: { width: 40, height: 40 },
  star: { color: UI.gold, fontSize: 30, lineHeight: 40 },
  amount: { color: CREAM, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  line: { color: UI.text, fontSize: 15, fontWeight: '800', textAlign: 'center', marginTop: 14, paddingHorizontal: 16 },
  note: { color: UI.muted, fontSize: 13, textAlign: 'center', marginTop: 6, paddingHorizontal: 20 },
  button: {
    marginTop: 16,
    marginHorizontal: 16,
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: UI.action,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.8 },
  buttonText: { color: UI.text, fontSize: 17, fontWeight: '800' },
  deedCard: { width: '100%', maxWidth: 340, gap: 10 },
  deedHead: { alignItems: 'center', gap: 8, marginBottom: 4 },
  deedTitle: { textAlign: 'center' },
  deedNames: { textAlign: 'center' },
});
