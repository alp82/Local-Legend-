// The Army tab: your unit cards, and your garrison's power against this Sunday's surge. Each
// card's footer says whether you can recruit the unit and, if not, what unlocks it. Tapping a card
// opens the unit's screen with recruiting (components/unit-screen.tsx), the same view its
// building opens.

import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GameHud } from '@/components/game-hud';
import { UI } from '@/components/theme';
import { type CardFooter, UnitCard } from '@/components/unit-card';
import { UnitScreen } from '@/components/unit-screen';
import { useKingdom } from '@/hooks/use-kingdom';
import { unitCount, unitsText } from '@/lib/army';
import { type KingdomState, recruitUnits } from '@/lib/kingdomApi';
import { rules, type UnitId } from '@/lib/rules.generated';
import { garrisonOf, isRecruitable, recruitOutcome, unitStatus } from '@/lib/units';

const UNITS = (Object.keys(rules.units) as UnitId[]).sort((a, b) => rules.units[a].power - rules.units[b].power);

/** The card's footer: recruits ready this week, or what unlocks the unit. */
function footerFor(unit: UnitId, kingdom: KingdomState['kingdom']): CardFooter {
  const status = unitStatus(unit, kingdom);
  if (status.kind === 'locked') return { text: `🔒 Needs ${status.building}${status.level > 1 ? ` Lv ${status.level}` : ''}`, tone: 'locked' };
  if (status.kind === 'coming_soon') return { text: `🔒 ${status.building} Lv ${status.level} · soon`, tone: 'locked' };
  const available = isRecruitable(unit) ? (kingdom.recruits[unit]?.available ?? 0) : 0;
  return available > 0 ? { text: `${available} ready to recruit`, tone: 'ready' } : { text: 'None ready this week', tone: 'locked' };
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
          {state.army && unitCount(state.army.away) > 0 && (
            <Text style={styles.away}>{`⚔ ${unitsText(state.army.away)} ${unitCount(state.army.away) === 1 ? 'is' : 'are'} out on a march, and won’t defend until they’re home.`}</Text>
          )}
          {!next.notYet && (
            <Text style={styles.muted}>
              {`This Sunday the Mist surges with strength ${Math.round(next.strength)}; your Walls and garrison give ${Math.round(next.defense)}.`}
            </Text>
          )}
        </View>

        <View style={styles.grid}>
          {UNITS.map((id) => (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityHint="Opens the unit"
              onPress={() => setOpen(id)}
              style={({ pressed }) => [pressed && styles.pressed]}>
              <UnitCard unit={id} owned={garrisonOf(id, k)} footer={footerFor(id, k)} width={cardW} />
            </Pressable>
          ))}
        </View>
      </ScrollView>

      {open && (
        <UnitScreen
          unit={open}
          state={state}
          busy={busy}
          onRecruit={async (unit, count) => {
            const r = await run(() => recruitUnits(unit, count));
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
  away: { color: UI.gold, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  pressed: { opacity: 0.8 },
});
