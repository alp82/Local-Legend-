// The Deeds screen, opened from the Ruler screen: long goals in bronze, silver and gold, as a grid
// of medal cards. Each card shows the deed's medal (the best tier claimed), its three tiers, the
// progress toward the next target, and Claim when a tier is reached. Claiming pays the tier's
// reward once and shows what it gave (components/deed-won.tsx). The catalogue is in the rules; progress and claims come
// from the server (docs/deeds.md).

import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DeedMedal, TIER_COLOR, TierPips } from '@/components/deed-medal';
import { DeedWonCard } from '@/components/deed-won';
import { RADIUS, UI } from '@/components/theme';
import { Button, Card, Pill, TEXT, Title } from '@/components/ui';
import { useDeeds } from '@/hooks/use-deeds';
import { useMusic } from '@/hooks/use-music';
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
import { tap } from '@/lib/feedback';

type Claimed = Extract<ClaimDeedResult, { ok: true }>;

export default function DeedsScreen() {
  useMusic();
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
    tap();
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

      {won && <DeedWonCard key={`${won.deed}-${won.tier}`} result={won} onClose={() => setWon(null)} />}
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

});
