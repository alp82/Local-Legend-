// The Treasury, opened by tapping the resource strip in the top bar (game-hud.tsx) on any tab:
// each resource stored against what the Treasury holds, and what arrives each day without
// walking (the Keep's tax and the mines). In the lair cards' style (lair-ui.tsx). The amounts come
// from the top bar; the caps and the daily income are loaded when it opens. The server decides
// all of it; this only shows it.

import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { fetchKingdom } from '@/lib/kingdomApi';
import { fetchRulerStats } from '@/lib/rulerApi';
import type { Resources } from '@/lib/rules.generated';

import { RESOURCES } from './game-hud';
import { CardFrame, CloseButton, lairStyles, NamePlate, SectionTitle } from './lair-ui';
import { FONT, UI } from './theme';

const fmt = new Intl.NumberFormat('en-US');
const NAVY_PLATE = '#16365A';

/** Where each resource comes from, in a few words. */
const SOURCES: Record<keyof Resources, string> = {
  gold: 'Keep tax, gold mines, loot',
  wood: 'Sawmills and loot',
  stone: 'Quarries and loot',
  crystal: 'Crystal chests on walks',
  gems: 'Jeweled chests on walks',
};

type Loaded = { caps: Partial<Record<keyof Resources, number>>; income: Resources | null };

export function TreasuryCard({ resources, focus, onClose }: { resources: Resources; focus?: keyof Resources | null; onClose: () => void }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.allSettled([fetchKingdom(), fetchRulerStats()]).then(([k, s]) => {
      if (!live) return;
      const caps = k.status === 'fulfilled' && k.value.kingdom.caps ? { gold: k.value.kingdom.caps.goldCap, wood: k.value.kingdom.caps.woodCap, stone: k.value.kingdom.caps.stoneCap } : {};
      const income = s.status === 'fulfilled' ? s.value.incomePerDay : null;
      setFailed(k.status === 'rejected' && s.status === 'rejected');
      setLoaded({ caps, income });
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
        <View style={[lairStyles.card, styles.card]} accessibilityViewIsModal>
          <View style={styles.top} />
          <NamePlate text="Treasury" color={NAVY_PLATE} />
          <CloseButton onPress={onClose} />

          <View style={styles.head}>
            <View style={styles.flex} />
            <Text style={[styles.colHead, styles.colAmount]}>Stored</Text>
            <Text style={[styles.colHead, styles.colIncome]}>A day</Text>
          </View>
          {RESOURCES.map((r) => {
            const have = resources[r.key];
            const cap = loaded?.caps[r.key];
            const income = loaded?.income?.[r.key] ?? 0;
            const full = cap !== undefined && have >= cap;
            return (
              <View
                key={r.key}
                style={[styles.row, focus === r.key && styles.rowFocus]}
                accessible
                accessibilityLabel={`${r.label}: ${fmt.format(have)}${cap ? ` of ${fmt.format(cap)}` : ''}${income > 0 ? `, plus ${fmt.format(Math.round(income))} a day` : ''}. ${SOURCES[r.key]}.`}>
                <Image source={r.icon} style={styles.icon} />
                <View style={styles.flex}>
                  <View style={styles.nameRow}>
                    <Text style={styles.name}>{r.label}</Text>
                    {full && <Text style={styles.full}>FULL</Text>}
                  </View>
                  {cap ? (
                    <View style={styles.track}>
                      <View style={[styles.fill, full && styles.fillFull, { width: `${Math.round(Math.min(1, have / cap) * 100)}%` }]} />
                    </View>
                  ) : (
                    <Text style={styles.source} numberOfLines={2}>
                      {SOURCES[r.key]}
                    </Text>
                  )}
                </View>
                <Text style={[styles.amount, styles.colAmount]} numberOfLines={1} adjustsFontSizeToFit>
                  {fmt.format(have)}
                  {cap ? <Text style={styles.cap}>{` / ${fmt.format(cap)}`}</Text> : null}
                </Text>
                <View style={styles.colIncome}>
                  {!loaded ? (
                    <ActivityIndicator size="small" color={UI.goldText} />
                  ) : income > 0 ? (
                    <View style={styles.incomePill}>
                      <Text style={styles.incomeText} numberOfLines={1} adjustsFontSizeToFit>{`+${fmt.format(Math.round(income))}`}</Text>
                    </View>
                  ) : (
                    <Text style={styles.noIncome}>—</Text>
                  )}
                </View>
              </View>
            );
          })}

          <SectionTitle text="HOW IT FILLS" />
          <Text style={styles.note}>
            A day: the Keep’s tax and your mines. Gold, wood and stone stop at what the Treasury holds; build it higher to hold more. Crystal and gems
            come from walking and are never capped.
          </Text>
          {failed && <Text style={styles.error}>Couldn’t load the Treasury’s limits right now.</Text>}
          <CardFrame />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 14 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(2,7,16,0.72)' },
  card: { paddingBottom: 20 },
  // Room above the plate, where the lair cards have their painting.
  top: { height: 46 },
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', marginTop: 14, paddingHorizontal: 18 },
  colHead: { color: UI.muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  colAmount: { width: 92, textAlign: 'right' },
  colIncome: { width: 54, alignItems: 'center', textAlign: 'center', marginLeft: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 6,
    marginHorizontal: 12,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: UI.lineSoft,
    backgroundColor: 'rgba(6,18,34,0.6)',
  },
  rowFocus: { borderColor: '#E8C46A', backgroundColor: 'rgba(232,178,58,0.12)' },
  icon: { width: 30, height: 30 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { color: UI.cream, fontFamily: FONT.title, fontSize: 15, fontWeight: '700' },
  full: { color: UI.ink, backgroundColor: UI.gold, fontSize: 9, fontWeight: '900', letterSpacing: 0.8, paddingHorizontal: 5, borderRadius: 4, overflow: 'hidden' },
  source: { color: UI.muted, fontSize: 11, marginTop: 2 },
  track: { height: 7, marginTop: 5, borderRadius: 4, borderWidth: 1, borderColor: UI.line, backgroundColor: UI.well, overflow: 'hidden' },
  fill: { height: '100%', minWidth: 3, backgroundColor: UI.gold },
  fillFull: { backgroundColor: UI.ember },
  amount: { color: UI.cream, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  cap: { color: UI.muted, fontSize: 12, fontWeight: '600' },
  incomePill: { minWidth: 46, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 10, backgroundColor: 'rgba(140,224,138,0.16)', borderWidth: 1, borderColor: 'rgba(140,224,138,0.5)' },
  incomeText: { color: UI.good, fontSize: 12, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'] },
  noIncome: { color: UI.faint, fontSize: 14, fontWeight: '700' },
  note: { color: UI.text, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 8, paddingHorizontal: 22 },
  error: { color: UI.bad, fontSize: 12, textAlign: 'center', marginTop: 8 },
});
