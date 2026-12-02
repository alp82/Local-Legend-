// Reclaiming land with the army: a short panel over the map once the player picks a spot (the
// cells show in gold on the map), and the card to choose the army. Only land the player lost
// to the Mist, or fog fenced in by their own land, within 150 m of the spot; open Mist has to be
// walked (docs/camps.md). The server checks everything again and reclaims on arrival.

import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { marchMinutes, previewReclaimMarch, unitCount, type Units, unitsText } from '@/lib/army';
import type { Army, ReclaimPreview, SendResult } from '@/lib/armyApi';

import { UnitRows } from './camp-card';
import { UI } from './theme';

const CREAM = '#F6E7C1';
const GREEN = '#8CE08A';
const fmt = new Intl.NumberFormat('en-US');

const FAILURES: Record<string, string> = {
  no_home: 'Claim some land on foot first.',
  nothing_to_reclaim: 'There’s nothing to reclaim here any more.',
  army_away: 'Your army is out. Send it again when it’s home.',
  no_units: 'Choose some units to send.',
  not_enough_units: 'Some of those units aren’t in the garrison any more.',
  too_weak: 'Not enough Attack for this much land.',
};

/** What the land around the spot is: "9 fenced-in and 2 lost cells". */
function landText(p: ReclaimPreview): string {
  const parts = [];
  if (p.pocket > 0) parts.push(`${p.pocket} fenced-in`);
  if (p.lost > 0) parts.push(`${p.lost} lost`);
  return `${parts.join(' and ')} cell${p.pocket + p.lost === 1 ? '' : 's'}`;
}

/** The panel over the map: what can be reclaimed around the spot, or why nothing can. */
export function ReclaimPanel({ preview, onChoose, onClose }: { preview: ReclaimPreview; onChoose: () => void; onClose: () => void }) {
  const none = preview.cells.length === 0;
  return (
    <View style={styles.panel}>
      <View style={styles.panelRow}>
        <View style={styles.flex}>
          <Text style={styles.panelTitle}>{none ? 'Nothing to reclaim here' : `Reclaim ${landText(preview)}`}</Text>
          <Text style={styles.panelText}>
            {none
              ? `The army reclaims only land you lost to the Mist, or fog fenced in by your own land, within ${preview.radiusM} m. Open Mist has to be walked.`
              : `Needs ⚔ ${fmt.format(preview.required)}${preview.distanceM !== null ? ` · ${(preview.distanceM / 1000).toFixed(1)} km from home` : ''}`}
          </Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12}>
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
      </View>
      {!none && (
        <Pressable accessibilityRole="button" onPress={onChoose} style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}>
          <Text style={styles.buttonText}>Choose the army</Text>
        </Pressable>
      )}
    </View>
  );
}

/** The army picker for a reclaim. */
export function ReclaimCard({
  preview,
  army,
  busy,
  onSend,
  onClose,
}: {
  preview: ReclaimPreview;
  army: Army;
  busy: boolean;
  onSend: (units: Units) => Promise<SendResult | null>;
  onClose: () => void;
}) {
  const garrison = army.garrison ?? {};
  const [units, setUnits] = useState<Units>({});
  const [message, setMessage] = useState<string | null>(null);
  const out = army.march && army.march.status !== 'home' ? army.march : null;
  const verdict = previewReclaimMarch(units, preview.required, army.rules);
  const minutes = marchMinutes(units, preview.distanceM ?? 0, army.rules);
  const canSend = !out && verdict.enough && !busy;
  const empty = unitCount(garrison) === 0;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
        <View style={styles.card} accessibilityViewIsModal>
          <ScrollView bounces={false} contentContainerStyle={styles.scroll}>
            <View style={styles.hero}>
              <Text style={styles.flag}>⚑</Text>
              <Text style={styles.title} accessibilityRole="header">
                Reclaim the land
              </Text>
              <Text style={styles.subtitle}>{`${landText(preview)} · needs ⚔ ${fmt.format(preview.required)}`}</Text>
            </View>
            <Text style={styles.blurb}>
              {`Your army drives the Mist out of the land you lost and the fog fenced in by your realm. It comes back as yours when they arrive; the Mist fights back, and ${Math.round(army.rules.reclaimLoss * 100)}% of each unit sent falls (never Archers).`}
            </Text>

            {out ? (
              <Text style={styles.status}>Your army is out. Reclaim this when it’s home.</Text>
            ) : empty ? (
              <Text style={styles.status}>Your garrison is empty. Recruit units first.</Text>
            ) : (
              <>
                <Text style={styles.section}>SEND YOUR ARMY</Text>
                <UnitRows garrison={garrison} units={units} onChange={setUnits} />
                <View style={styles.versus}>
                  <Text style={[styles.value, { color: verdict.enough ? GREEN : verdict.attack > 0 ? UI.ember : UI.muted }]}>{`⚔ ${fmt.format(verdict.attack)}`}</Text>
                  <Text style={styles.vs}>of</Text>
                  <Text style={styles.value}>{`⚔ ${fmt.format(preview.required)}`}</Text>
                </View>
                {verdict.attack > 0 && (
                  <Text style={[styles.outcome, { color: verdict.enough ? GREEN : UI.ember }]}>
                    {verdict.enough
                      ? unitCount(verdict.lost) === 0
                        ? 'Enough. No one would fall.'
                        : `Enough. About ${unitsText(verdict.lost)} would fall.`
                      : `Not enough: ⚔ ${fmt.format(preview.required - verdict.attack)} more.`}
                  </Text>
                )}
                <Text style={styles.tip}>Units out on a march don’t defend in Sunday’s surge.</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canSend }}
                  disabled={!canSend}
                  onPress={async () => {
                    const r = await onSend(units);
                    if (!r) return;
                    if (r.ok) onClose();
                    else setMessage(FAILURES[r.reason] ?? 'The army couldn’t march.');
                  }}
                  style={({ pressed }) => [styles.button, !canSend && styles.buttonOff, pressed && styles.buttonPressed]}>
                  <Text style={[styles.buttonText, !canSend && styles.buttonTextOff]}>
                    {minutes === null ? 'March out' : `March out · ${minutes} min each way`}
                  </Text>
                </Pressable>
                {message && <Text style={styles.message}>{message}</Text>}
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  panel: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: UI.goldLine,
    backgroundColor: UI.panel,
    padding: 14,
    gap: 10,
  },
  panelRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  panelTitle: { color: UI.text, fontSize: 16, fontWeight: '800' },
  panelText: { color: UI.muted, fontSize: 13, marginTop: 2 },
  closeText: { color: UI.text, fontSize: 18, fontWeight: '700' },
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(6,8,18,0.62)' },
  card: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '92%',
    borderRadius: 22,
    borderWidth: 2,
    borderColor: UI.goldLine,
    backgroundColor: '#141A33',
    overflow: 'hidden',
  },
  scroll: { paddingBottom: 18 },
  hero: { alignItems: 'center', paddingTop: 14, paddingBottom: 12, backgroundColor: '#3A2E10' },
  flag: { color: UI.gold, fontSize: 40, lineHeight: 46 },
  title: { color: CREAM, fontSize: 24, fontWeight: '900' },
  subtitle: { color: UI.text, fontSize: 14, fontWeight: '700', marginTop: 2 },
  blurb: { color: UI.muted, fontSize: 13, textAlign: 'center', marginTop: 10, paddingHorizontal: 18 },
  status: { color: UI.text, fontSize: 14, fontWeight: '700', textAlign: 'center', marginTop: 16, paddingHorizontal: 18 },
  section: { color: UI.gold, fontSize: 12, fontWeight: '800', letterSpacing: 2, textAlign: 'center', marginTop: 14 },
  versus: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 14 },
  value: { color: CREAM, fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'] },
  vs: { color: UI.muted, fontSize: 13, fontWeight: '700' },
  outcome: { fontSize: 13, fontWeight: '800', textAlign: 'center', marginTop: 4, paddingHorizontal: 16 },
  tip: { color: UI.muted, fontSize: 12, textAlign: 'center', marginTop: 8, paddingHorizontal: 18 },
  button: {
    marginTop: 12,
    marginHorizontal: 16,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#E8C46A',
    backgroundColor: '#2563C9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonOff: { backgroundColor: '#2F3550', borderColor: '#5B5F78' },
  buttonPressed: { backgroundColor: '#1D4FA3' },
  buttonText: { color: UI.text, fontSize: 17, fontWeight: '900' },
  buttonTextOff: { color: '#9EA3B8' },
  message: { color: '#FF8A75', fontSize: 13, fontWeight: '700', textAlign: 'center', marginTop: 8, paddingHorizontal: 16 },
});
