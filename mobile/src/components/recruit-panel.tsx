// Recruiting a unit: how many are available this week, a count stepper, and Recruit. Shown
// under the unit's card, wherever the card is opened (its building or the Army tab).

import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { timeOf } from '@/lib/format';
import { affordableUnits, formatResources, shortfall, unitCost } from '@/lib/kingdom';
import type { KingdomState, RecruitableUnit } from '@/lib/kingdomApi';
import { rules, type Resources } from '@/lib/rules.generated';

import { UI } from './theme';

/** Why none can be recruited now, or null when at least one can. */
function recruitBlocker(unit: RecruitableUnit, available: number, missing: Partial<Resources> | null, nextRecruitsAt: string | null) {
  if (available < 1) return `No recruits left this week. New recruits arrive ${timeOf(nextRecruitsAt)}.`;
  if (missing) return `Missing ${formatResources(missing)} to recruit one ${rules.units[unit].name}.`;
  return null;
}

export function RecruitPanel({
  unit,
  state,
  busy,
  onRecruit,
}: {
  unit: RecruitableUnit;
  state: KingdomState;
  busy: boolean;
  onRecruit: (count: number) => void;
}) {
  const [recruitCount, setRecruitCount] = useState(1);
  const k = state.kingdom;
  const pool = k.recruits[unit] ?? { lastWeek: 0, thisWeek: 0, available: 0 };
  const canRecruit = affordableUnits(unit, k, state.resources);
  const count = Math.max(1, Math.min(recruitCount, Math.max(1, canRecruit)));
  const blocked = busy || canRecruit < 1;
  const cantRecruit = canRecruit < 1 ? recruitBlocker(unit, pool.available, shortfall(state.resources, unitCost(unit, 1)), k.nextRecruitsAt) : null;
  return (
    <View style={styles.panel}>
      <Text style={styles.muted}>
        {`${pool.available} recruits ready this week`}
        {pool.lastWeek > 0 ? ` (${pool.lastWeek} leave on Monday)` : ''}
        {` · more ${timeOf(k.nextRecruitsAt)}`}
      </Text>
      <View style={styles.stepper}>
        <Pressable accessibilityRole="button" accessibilityLabel="Fewer" onPress={() => setRecruitCount(Math.max(1, count - 1))} style={styles.stepButton}>
          <Text style={styles.stepText}>−</Text>
        </Pressable>
        <Text style={styles.count} accessibilityLabel={`${count} to recruit`}>
          {count}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="More"
          onPress={() => setRecruitCount(Math.min(Math.max(1, canRecruit), count + 1))}
          style={styles.stepButton}>
          <Text style={styles.stepText}>+</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setRecruitCount(Math.max(1, canRecruit))} style={styles.stepButton}>
          <Text style={styles.stepText}>Max</Text>
        </Pressable>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: blocked }}
        disabled={blocked}
        onPress={() => onRecruit(count)}
        style={({ pressed }) => [styles.button, blocked && styles.buttonOff, pressed && styles.buttonPressed]}>
        {!blocked && <View style={styles.buttonShine} pointerEvents="none" />}
        <Text style={[styles.buttonText, blocked && styles.buttonTextOff]}>{`Recruit ${count} · ${formatResources(unitCost(unit, count))}`}</Text>
      </Pressable>
      {cantRecruit && <Text style={styles.hint}>{cantRecruit}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 10 },
  muted: { color: UI.muted, fontSize: 13, textAlign: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  stepButton: {
    backgroundColor: '#2F3A50',
    borderRadius: 10,
    minWidth: 48,
    minHeight: 44,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(201,161,74,0.35)',
  },
  stepText: { color: UI.text, fontSize: 17, fontWeight: '700' },
  count: { color: UI.text, fontSize: 22, fontWeight: '800', minWidth: 40, textAlign: 'center', fontVariant: ['tabular-nums'] },
  button: {
    minHeight: 54,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#E8C46A',
    backgroundColor: '#2563C9',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  buttonShine: { position: 'absolute', top: 0, left: 0, right: 0, height: '48%', backgroundColor: 'rgba(255,255,255,0.14)' },
  buttonPressed: { backgroundColor: '#1D4FA3' },
  buttonOff: { backgroundColor: '#2F3550', borderColor: '#5B5F78' },
  buttonText: { color: UI.text, fontSize: 18, fontWeight: '800' },
  buttonTextOff: { color: '#9EA3B8' },
  hint: { color: UI.muted, fontSize: 13, textAlign: 'center' },
});
