// A unit's card full size, with recruiting under it. The one place units are recruited: the
// Barracks and the Army tab both open it. It's a plain overlay (not a Modal), so it can sit on
// top of the Barracks' own full-screen view without nesting modals.

import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { KingdomState, RecruitableUnit } from '@/lib/kingdomApi';
import type { UnitId } from '@/lib/rules.generated';
import { garrisonOf, isRecruitable, unitStatus } from '@/lib/units';

import { RecruitPanel } from './recruit-panel';
import { UI } from './theme';
import { UnitCard } from './unit-card';

export function UnitView({
  unit,
  state,
  busy,
  onRecruit,
  onClose,
}: {
  unit: UnitId;
  state: KingdomState;
  busy: boolean;
  /** Recruits and resolves with a line to show, or null on error. */
  onRecruit: (unit: RecruitableUnit, count: number) => Promise<string | null>;
  onClose: () => void;
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const cardW = Math.min(width - 32, 380);
  const status = unitStatus(unit, state.kingdom);

  return (
    <View style={styles.root} accessibilityViewIsModal>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
        <UnitCard unit={unit} garrison={garrisonOf(unit, state.kingdom)} width={cardW} />
        <View style={[styles.panel, { width: cardW }]}>
          {status.kind === 'ready' && isRecruitable(unit) ? (
            <RecruitPanel
              unit={unit}
              state={state}
              busy={busy}
              onRecruit={async (count) => {
                setMessage(await onRecruit(unit, count));
              }}
            />
          ) : status.kind === 'locked' ? (
            <Text style={styles.note}>{`Build the ${status.building} (level ${status.level}) to recruit them.`}</Text>
          ) : status.kind === 'coming_soon' ? (
            <Text style={styles.note}>{`Trained at the ${status.building} from level ${status.level}. Coming in a later update.`}</Text>
          ) : null}
          {message && (
            <Text style={styles.message} accessibilityLiveRegion="polite">
              {message}
            </Text>
          )}
          <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(6,8,18,0.88)' },
  content: { alignItems: 'center', gap: 12, flexGrow: 1, justifyContent: 'center' },
  panel: {
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: UI.ink,
  },
  note: { color: UI.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  message: { color: UI.text, fontSize: 14, textAlign: 'center', backgroundColor: 'rgba(37,99,201,0.3)', borderRadius: 8, padding: 8 },
  close: { alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  closeText: { color: UI.gold, fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.7 },
});
