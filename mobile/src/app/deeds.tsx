// The Deeds screen, opened from the Ruler screen: long goals in bronze, silver and gold, as a grid
// of medal cards. Each card shows the deed's medal (the best tier claimed), its three tiers, the
// progress toward the next target, and Claim when a tier is reached. Claiming pays the tier's
// reward once and shows what it gave. The catalogue is in the rules; progress and claims come
// from the server (docs/deeds.md).

import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LOOT } from '@/components/cache-card';
import { DeedMedal, TIER_COLOR, TierPips } from '@/components/deed-medal';
import { RADIUS, UI } from '@/components/theme';
import { Button, Card, Pill, SectionLabel, TEXT, Title } from '@/components/ui';
import { useDeeds } from '@/hooks/use-deeds';
import {
  categoryName,
  deedCounts,
  type DeedView,
  deedViews,
  progressText,
  rewardText,
  TIER_NAMES,
  totalText,
} from '@/lib/deeds';
import type { ClaimDeedResult } from '@/lib/deedsApi';
import { RESOURCE_IDS } from '@/lib/kingdom';
import { rules } from '@/lib/rules.generated';

const fmt = new Intl.NumberFormat('en-US');
type Claimed = Extract<ClaimDeedResult, { ok: true }>;

export default function DeedsScreen() {
  const { deeds, error, claiming, claim } = useDeeds();
  const insets = useSafeAreaInsets();
  /** The claim just made, shown until dismissed. */
  const [won, setWon] = useState<Claimed | null>(null);
  /** Why a claim didn't go through, if the server disagreed. */
  const [notice, setNotice] = useState<string | null>(null);

  const views = deeds ? deedViews(deeds) : null;
  const counts = deeds ? deedCounts(deeds) : null;

  async function onClaim(v: DeedView) {
    if (!v.claimable) return;
    setNotice(null);
    const r = await claim(v.deed.id, v.claimable.tier);
    if (r?.ok) setWon(r);
    else if (r) setNotice(`${v.deed.name}: not yet. ${progressText(v.deed.counts, r.progress, r.target)}.`);
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 60, paddingBottom: insets.bottom + 24 }]}>
        <Title size={30} style={styles.center}>
          Deeds
        </Title>
        <Text style={[TEXT.muted, styles.center, styles.intro]}>
          Long goals in bronze, silver and gold. Your past walks and battles count. Each tier pays once, when you claim it.
        </Text>
        {counts && (
          <View style={styles.summary}>
            <Pill>{`${counts.claimed} of ${counts.total} earned`}</Pill>
            {counts.ready > 0 && <Pill tone="gold">{`${counts.ready} ready to claim`}</Pill>}
          </View>
        )}
        {(notice ?? error) && <Text style={styles.error}>{notice ?? error}</Text>}

        {views ? (
          <View style={styles.grid}>
            {views.map((v) => (
              <DeedCard
                key={v.deed.id}
                view={v}
                busy={claiming === v.deed.id}
                disabled={claiming !== null}
                onClaim={() => void onClaim(v)}
              />
            ))}
          </View>
        ) : (
          !error && <ActivityIndicator color={UI.cream} style={styles.loading} />
        )}
      </ScrollView>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/ruler'))}
        hitSlop={8}
        style={({ pressed }) => [styles.back, { top: insets.top + 8 }, pressed && styles.pressed]}>
        <Text style={styles.backText}>‹ Back</Text>
      </Pressable>

      {won && <ClaimedCard result={won} onClose={() => setWon(null)} />}
    </View>
  );
}

/** One deed: medal, tiers, what it asks, progress, and Claim when a tier is reached. */
function DeedCard({ view: v, busy, disabled, onClaim }: { view: DeedView; busy: boolean; disabled: boolean; onClaim: () => void }) {
  const d = v.deed;
  const tiersLabel = v.tiers.map((t) => `${TIER_NAMES[t.tier.tier]} ${t.status === 'ahead' ? 'not reached' : t.status}`).join(', ');
  return (
    <Card strong={!!v.claimable} style={styles.card}>
      <View style={styles.cardTop}>
        <DeedMedal deed={d.id} medal={v.medal} size={58} />
        <View style={styles.cardTopText} accessible accessibilityLabel={tiersLabel}>
          <Text style={styles.category}>{categoryName(d).toUpperCase()}</Text>
          <TierPips tiers={v.tiers} />
        </View>
      </View>
      <Title size={17} style={styles.name}>
        {d.name}
      </Title>
      <Text style={styles.description}>{d.description}</Text>

      <View style={styles.cardBottom}>
        {v.next ? (
          <View accessible accessibilityLabel={`${TIER_NAMES[v.next.tier]}: ${progressText(d.counts, v.progress, v.next.target)}`}>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.round(v.fraction * 100)}%`, backgroundColor: TIER_COLOR[v.next.tier] }]} />
            </View>
            <Text style={styles.progress}>{progressText(d.counts, v.progress, v.next.target)}</Text>
          </View>
        ) : (
          <Text style={styles.progress}>{totalText(d.counts, v.progress)}</Text>
        )}

        {v.claimable ? (
          <>
            <Text style={styles.reward}>{rewardText(v.claimable)}</Text>
            <Button
              label={busy ? 'Claiming…' : `Claim ${TIER_NAMES[v.claimable.tier]}`}
              onPress={onClaim}
              disabled={disabled}
              accessibilityHint={`${d.name}: ${rewardText(v.claimable)}`}
            />
          </>
        ) : v.next ? (
          <Text style={styles.reward}>{`${TIER_NAMES[v.next.tier]}: ${rewardText(v.next)}`}</Text>
        ) : (
          <Pill tone="gold">All three earned</Pill>
        )}
      </View>
    </Card>
  );
}

/** What a claim gave: the medal, the resources and XP, and a level up. */
function ClaimedCard({ result, onClose }: { result: Claimed; onClose: () => void }) {
  const deed = rules.deeds.list.find((d) => d.id === result.deed);
  const loot = RESOURCE_IDS.filter((r) => (result.reward[r] ?? 0) > 0);
  const capped = result.capped ? RESOURCE_IDS.filter((r) => (result.capped?.[r] ?? 0) > 0) : [];
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.modalRoot}>
        <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
        <Card strong style={styles.modalCard}>
          <View style={styles.modalHead} accessibilityViewIsModal>
            <DeedMedal deed={result.deed} medal={result.tier} size={88} />
            <Title size={26} style={styles.center}>{`${TIER_NAMES[result.tier]} earned!`}</Title>
            <Text style={[TEXT.body, styles.center]}>{deed?.name ?? ''}</Text>
          </View>
          <SectionLabel style={styles.center}>You receive</SectionLabel>
          <View style={styles.loot}>
            {loot.map((r) => (
              <View key={r} style={styles.tile} accessible accessibilityLabel={`${fmt.format(result.reward[r])} ${LOOT[r].label.toLowerCase()}`}>
                <Image source={LOOT[r].icon} style={styles.lootIcon} />
                <Text style={[TEXT.number, styles.amount]}>{`+${fmt.format(Math.round(result.reward[r]))}`}</Text>
              </View>
            ))}
            {result.xp > 0 && (
              <View style={styles.tile} accessible accessibilityLabel={`${fmt.format(result.xp)} XP`}>
                <Text style={styles.star}>★</Text>
                <Text style={[TEXT.number, styles.amount]}>{`+${fmt.format(Math.round(result.xp))}`}</Text>
              </View>
            )}
          </View>
          {capped.length > 0 && (
            <Text style={[TEXT.muted, styles.center]}>{`Your Treasury was full: some ${capped.join(' and ')} didn't fit.`}</Text>
          )}
          {result.levelUp && <Text style={[styles.levelUp, styles.center]}>{`Ruler level ${result.rulerLevel}!`}</Text>}
          <Button label="Onward" onPress={onClose} />
        </Card>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: UI.night },
  content: { paddingHorizontal: 12, gap: 12 },
  center: { textAlign: 'center', alignSelf: 'center' },
  intro: { paddingHorizontal: 12 },
  summary: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  error: { color: UI.text, backgroundColor: UI.ember, borderRadius: RADIUS.box, padding: 10 },
  loading: { marginTop: 40 },
  pressed: { opacity: 0.7 },
  back: {
    position: 'absolute',
    left: 12,
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: UI.panel,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    justifyContent: 'center',
  },
  backText: { color: UI.text, fontSize: 16, fontWeight: '700' },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: { flexBasis: '46%', flexGrow: 1, padding: 12, gap: 6 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTopText: { flex: 1, gap: 6 },
  category: { color: UI.goldText, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  name: { marginTop: 2 },
  description: { color: UI.muted, fontSize: 12, lineHeight: 16 },
  cardBottom: { flex: 1, justifyContent: 'flex-end', gap: 8, marginTop: 2 },
  track: { height: 8, borderRadius: 4, borderWidth: 1, borderColor: UI.lineSoft, backgroundColor: UI.well, overflow: 'hidden' },
  fill: { height: '100%', minWidth: 3, borderRadius: 4 },
  progress: { color: UI.cream, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'], marginTop: 4 },
  reward: { color: UI.text, fontSize: 12, fontWeight: '600' },

  modalRoot: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: UI.scrim },
  modalCard: { width: '100%', maxWidth: 380, gap: 12 },
  modalHead: { alignItems: 'center', gap: 6 },
  loot: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  tile: {
    width: 60,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: RADIUS.box,
    borderWidth: 1,
    borderColor: UI.line,
    backgroundColor: UI.well,
  },
  lootIcon: { width: 40, height: 40 },
  star: { color: UI.gold, fontSize: 30, lineHeight: 40 },
  amount: { fontSize: 14 },
  levelUp: { color: UI.good, fontSize: 17, fontWeight: '800' },
});
