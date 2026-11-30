// The Army tab: your unit cards, and your garrison's power against this Sunday's surge. Units
// with a painted card show it; the others are locked cards until they're painted and the game
// can recruit them. Tapping a card opens it full size with recruiting (components/unit-view.tsx),
// the same view the Barracks opens.

import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GameHud } from '@/components/game-hud';
import { UI } from '@/components/theme';
import { UNIT_CARD_ART, UnitCard } from '@/components/unit-card';
import { UnitView } from '@/components/unit-view';
import { useKingdom } from '@/hooks/use-kingdom';
import { formatResources } from '@/lib/kingdom';
import { recruitPikemen, type RecruitResult } from '@/lib/kingdomApi';
import { rules, type UnitId } from '@/lib/rules.generated';
import { garrisonOf, UNIT_INFO, unitStatus } from '@/lib/units';

const UNITS = (Object.keys(rules.units) as UnitId[]).sort((a, b) => rules.units[a].power - rules.units[b].power);
const CARD_RATIO = 1448 / 1086;

function recruitOutcome(r: RecruitResult) {
  if (r.ok) return `${r.count} Pikemen recruited. Garrison: ${r.garrison}.`;
  switch (r.reason) {
    case 'needs_building':
      return 'Build a Barracks to recruit Pikemen.';
    case 'not_enough_recruits':
      return `Only ${r.available} recruits are available this week.`;
    case 'not_enough':
      return `Missing ${formatResources(r.missing)}.`;
  }
}

function LockedCard({ unit, width, note }: { unit: UnitId; width: number; note: string }) {
  return (
    <View style={[styles.locked, { width, height: width * CARD_RATIO }]}>
      <Text style={styles.lockIcon}>🔒</Text>
      <Text style={styles.lockedName}>{rules.units[unit].name}</Text>
      <Text style={styles.lockedType}>{UNIT_INFO[unit].type}</Text>
      <Text style={styles.lockedNote}>{note}</Text>
    </View>
  );
}

export default function ArmyScreen() {
  const { state, error, busy, run } = useKingdom();
  const [open, setOpen] = useState<UnitId | null>(null);
  const { width } = useWindowDimensions();
  const cardW = (width - 12 * 2 - 12) / 2;

  if (!state) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
        <GameHud economy={null} />
        <View style={styles.center}>{error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color="#fff" />}</View>
      </SafeAreaView>
    );
  }

  const k = state.kingdom;
  const power = UNITS.reduce((sum, id) => sum + garrisonOf(id, k) * rules.units[id].power, 0);
  const next = state.surge.next;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <GameHud economy={state} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.summary} accessible accessibilityLabel={`Garrison power ${power}.`}>
          <Text style={styles.title}>Army</Text>
          <Text style={styles.power}>{`Garrison power ${power}`}</Text>
          {!next.notYet && (
            <Text style={styles.muted}>
              {`This Sunday the Mist surges with strength ${Math.round(next.strength)}; your Walls and garrison give ${Math.round(next.defense)}.`}
            </Text>
          )}
        </View>

        <View style={styles.grid}>
          {UNITS.map((id) => {
            const status = unitStatus(id, k);
            const hasCard = !!UNIT_CARD_ART[id];
            return (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityLabel={`${rules.units[id].name} card`}
                onPress={() => setOpen(id)}
                style={({ pressed }) => [pressed && styles.pressed]}>
                {hasCard ? (
                  <UnitCard unit={id} garrison={garrisonOf(id, k)} width={cardW} />
                ) : (
                  <LockedCard
                    unit={id}
                    width={cardW}
                    note={status.kind === 'locked' || status.kind === 'coming_soon' ? `${status.building} level ${status.level}\nComing soon` : ''}
                  />
                )}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      {open && (
        <UnitView
          unit={open}
          state={state}
          busy={busy}
          onRecruit={async (count) => {
            const r = await run(() => recruitPikemen(count));
            return r ? recruitOutcome(r) : null;
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: UI.ink },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  error: { color: '#fff', backgroundColor: 'rgba(160,30,30,0.85)', borderRadius: 8, padding: 10 },
  content: { padding: 12, gap: 14 },
  summary: { gap: 4, alignItems: 'center' },
  title: { color: '#F6E7C1', fontSize: 26, fontWeight: '800' },
  power: { color: UI.gold, fontSize: 17, fontWeight: '800' },
  muted: { color: UI.muted, fontSize: 13, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  pressed: { opacity: 0.8 },
  locked: {
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#5B5F78',
    backgroundColor: '#1A2040',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: 10,
  },
  lockIcon: { fontSize: 30, opacity: 0.7 },
  lockedName: { color: UI.text, fontSize: 17, fontWeight: '800' },
  lockedType: { color: UI.gold, fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  lockedNote: { color: UI.muted, fontSize: 12, textAlign: 'center', marginTop: 4 },
});
