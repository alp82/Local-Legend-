// The Army tab: your unit cards, and your garrison's power against this Sunday's surge. Each
// card shows the tier the unit recruits at, and its footer says whether you can recruit or upgrade
// the unit and, if not, what unlocks it. Tapping a card opens the unit's screen with recruiting and
// upgrading (components/unit-screen.tsx), the same view its building opens. During the first
// steps (docs/tutorial.md), the Pikeman card is pointed at until the first recruits.

import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GameHud } from '@/components/game-hud';
import { TapHint } from '@/components/tap-hint';
import { FONT, UI } from '@/components/theme';
import { type CardFooter, UnitCard } from '@/components/unit-card';
import { UnitScreen } from '@/components/unit-screen';
import { useKingdom } from '@/hooks/use-kingdom';
import { useReportTutorial, useTutorialStep } from '@/hooks/use-tutorial';
import { unitCount, unitsText } from '@/lib/army';
import { type KingdomState, recruitUnits, upgradeUnits } from '@/lib/kingdomApi';
import type { UnitId } from '@/lib/rules.generated';
import { openTier, type Tier, troopsTotal } from '@/lib/troops';
import { garrisonAt, garrisonOf, isRecruitable, recruitOutcome, unitStatus, upgradeOutcome } from '@/lib/units';

// Weakest to strongest, the order they unlock in: Pikeman, Archer, Knight, Battlemage, Angel.
const UNITS: UnitId[] = ['pikeman', 'archer', 'knight', 'battlemage', 'angel'];

/** The card's footer: recruits ready this week and Tier I units to upgrade, or what unlocks the unit. */
function footerFor(unit: UnitId, tier: Tier, kingdom: KingdomState['kingdom']): CardFooter {
  const status = unitStatus(unit, kingdom);
  if (status.kind === 'locked') return { text: `Needs ${status.building}${status.level > 1 ? ` Lv ${status.level}` : ''}`, tone: 'locked' };
  const available = isRecruitable(unit) ? (kingdom.recruits[unit]?.available ?? 0) : 0;
  const upgradable = tier === 2 ? garrisonAt(unit, 1, kingdom) : 0;
  if (available > 0) {
    return { text: upgradable > 0 ? `Recruit ${available} · upgrade ${upgradable}` : `Recruit ${available} now`, tone: 'ready', ready: available };
  }
  return upgradable > 0 ? { text: `Upgrade ${upgradable} to Tier II`, tone: 'ready' } : { text: 'None left this week', tone: 'idle' };
}

export default function ArmyScreen() {
  const { state, error, busy, run } = useKingdom();
  const [open, setOpen] = useState<UnitId | null>(null);
  const { width } = useWindowDimensions();
  const cardW = (width - 12 * 2 - 12) / 2;
  const step = useTutorialStep();
  const soldiers = state ? unitCount(state.kingdom.garrison) + unitCount(state.army?.away ?? {}) : 0;
  useReportTutorial(state ? { buildings: state.kingdom.buildings, soldiers } : null, state ? `${state.kingdom.buildings.barracks}-${state.kingdom.buildings.walls}-${soldiers}` : '');

  if (!state) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
        <GameHud economy={null} />
        <View style={styles.center}>{error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color="#fff" />}</View>
      </SafeAreaView>
    );
  }

  const k = state.kingdom;
  const power = troopsTotal(k.garrison, (s) => s.power);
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
          {UNITS.map((id) => {
            const tier = openTier(id, k.buildings, state.rulerLevel);
            return (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityHint="Opens the unit"
                onPress={() => setOpen(id)}
                style={({ pressed }) => [pressed && styles.pressed]}>
                <UnitCard unit={id} tier={tier} owned={garrisonOf(id, k)} footer={footerFor(id, tier, k)} width={cardW} />
                {step?.id === 'recruit' && id === 'pikeman' && <TapHint text="Recruit here" style={styles.pointer} />}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      {open && (
        <UnitScreen
          unit={open}
          state={state}
          busy={busy}
          onRecruit={async (unit, count, tier) => {
            const r = await run(() => recruitUnits(unit, count, tier));
            return r ? recruitOutcome(r) : null;
          }}
          onUpgrade={async (unit, count) => {
            const r = await run(() => upgradeUnits(unit, count));
            return r ? upgradeOutcome(r) : null;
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
  error: { color: '#fff', backgroundColor: UI.ember, borderRadius: 8, padding: 10 },
  content: { padding: 12, gap: 14 },
  summary: { gap: 4, alignItems: 'center' },
  title: { color: UI.cream, fontFamily: FONT.title, fontSize: 26, fontWeight: '700' },
  power: { color: UI.gold, fontSize: 17, fontWeight: '800' },
  muted: { color: UI.muted, fontSize: 13, textAlign: 'center' },
  away: { color: UI.gold, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  pressed: { opacity: 0.8 },
  // Over the top of the card, where the art is, so it never covers the footer.
  pointer: { position: 'absolute', top: 10, left: 0, right: 0 },
});
