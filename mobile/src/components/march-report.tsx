// The battle report, HoMM-style, shown once after the server fights a march: victory or defeat
// against which camp and what it hid (a hoard, a war host, a trap...), Attack against Defense
// (and whether the player led the charge), the units that fell, the loot taken, and when the
// survivors are home.

import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { CAMP_NAMES, campPlace, LAIR_SCENARIOS, unitCount, unitsText } from '@/lib/army';
import type { Camp, March } from '@/lib/armyApi';
import { RESOURCE_IDS } from '@/lib/kingdom';

import { LOOT } from './cache-card';
import { CAMP_ART } from './camp-card';
import { UI } from './theme';

const CREAM = '#F6E7C1';
const GREEN = '#8CE08A';
const fmt = new Intl.NumberFormat('en-US');

export function MarchReport({ march, camp, onClose }: { march: March; camp: Camp | null; onClose: () => void }) {
  const r = march.result;
  if (!r) return null;
  const survivors = Object.fromEntries(
    Object.entries(march.units).map(([u, n]) => [u, (n ?? 0) - ((r.lost as Record<string, number>)[u] ?? 0)]),
  );
  const home = march.status === 'home';
  const back = new Date(march.returnAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const loot = r.loot ? RESOURCE_IDS.filter((id) => (r.loot?.[id] ?? 0) > 0) : [];
  const reclaim = march.kind === 'reclaim';
  const scenario = !reclaim && r.scenario ? LAIR_SCENARIOS[r.scenario] : null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
        <View style={styles.card} accessibilityViewIsModal>
          <View style={[styles.banner, { backgroundColor: r.won ? '#1F5C3A' : '#5C1F28' }]}>
            {camp && !reclaim && <Image source={CAMP_ART[camp.kind]} style={styles.art} />}
            {reclaim && <Text style={styles.flag}>⚑</Text>}
            <Text style={styles.title} accessibilityRole="header">
              {reclaim ? (r.won ? 'Land reclaimed!' : 'The Mist held') : r.trap ? 'A trap!' : r.won ? 'Victory!' : 'Defeat'}
            </Text>
            {camp && !reclaim && <Text style={styles.subtitle}>{`${CAMP_NAMES[camp.kind]} ${campPlace(camp)}`}</Text>}
            {scenario && <Text style={styles.scenario}>{r.trap ? scenario.line : `It was: ${scenario.name}. ${scenario.line}`}</Text>}
            {reclaim && <Text style={styles.subtitle}>{`${fmt.format(r.cells ?? 0)} cell${r.cells === 1 ? '' : 's'} of land are yours again`}</Text>}
          </View>

          <View style={styles.versus}>
            <Text style={[styles.value, { color: r.won ? GREEN : UI.ember }]}>{`⚔ ${fmt.format(r.attack)}`}</Text>
            <Text style={styles.vs}>{reclaim ? 'needed' : 'vs'}</Text>
            <Text style={styles.value}>{reclaim ? `⚔ ${fmt.format(r.defense ?? 0)}` : r.trap ? '⚠ trap' : `🛡 ${fmt.format(r.defense ?? 0)}`}</Text>
          </View>
          {r.led && <Text style={styles.led}>You led the charge: +25% Attack</Text>}

          <Text style={styles.line}>{`Sent: ${unitsText(march.units)}`}</Text>
          <Text style={[styles.line, unitCount(r.lost) > 0 && { color: '#FF8A75' }]}>
            {unitCount(r.lost) > 0 ? `Fallen: ${unitsText(r.lost)}` : 'No one fell'}
          </Text>
          <Text style={styles.line}>
            {home ? `Home again: ${unitsText(survivors)}` : `${unitsText(survivors)} march home, back at ${back}`}
          </Text>

          {r.won && (
            <>
              <Text style={styles.section}>SPOILS</Text>
              <View style={styles.loot}>
                {loot.map((id) => (
                  <View key={id} style={styles.tile} accessible accessibilityLabel={`${fmt.format(r.loot![id])} ${LOOT[id].label.toLowerCase()}`}>
                    <Image source={LOOT[id].icon} style={styles.lootIcon} />
                    <Text style={styles.amount}>{`+${fmt.format(r.loot![id])}`}</Text>
                  </View>
                ))}
                <View style={styles.tile} accessible accessibilityLabel={`${r.loot?.xp ?? 0} XP`}>
                  <Text style={styles.star}>★</Text>
                  <Text style={styles.amount}>{`+${fmt.format(r.loot?.xp ?? 0)}`}</Text>
                </View>
              </View>
            </>
          )}

          <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
            <Text style={styles.buttonText}>{r.won ? 'Glory to the realm' : 'Regroup'}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(6,8,18,0.62)' },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: UI.goldLine,
    backgroundColor: '#141A33',
    overflow: 'hidden',
    paddingBottom: 18,
  },
  banner: { alignItems: 'center', paddingTop: 10, paddingBottom: 12 },
  art: { width: 90, height: 90 },
  flag: { color: UI.gold, fontSize: 44, lineHeight: 52 },
  title: { color: CREAM, fontSize: 30, fontWeight: '900', letterSpacing: 1 },
  subtitle: { color: UI.text, fontSize: 14, fontWeight: '700', marginTop: 2, paddingHorizontal: 16, textAlign: 'center' },
  scenario: { color: CREAM, fontSize: 12, fontWeight: '600', marginTop: 4, paddingHorizontal: 18, textAlign: 'center', opacity: 0.85 },
  versus: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 14 },
  value: { color: CREAM, fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'] },
  vs: { color: UI.muted, fontSize: 13, fontWeight: '700' },
  led: { color: UI.gold, fontSize: 13, fontWeight: '800', textAlign: 'center', marginTop: 4 },
  line: { color: UI.text, fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 8, paddingHorizontal: 16 },
  section: { color: UI.gold, fontSize: 12, fontWeight: '800', letterSpacing: 2, textAlign: 'center', marginTop: 14 },
  loot: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 8, paddingHorizontal: 10 },
  tile: {
    width: 56,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(201,161,74,0.7)',
    backgroundColor: '#0F1530',
  },
  lootIcon: { width: 40, height: 40 },
  star: { color: UI.gold, fontSize: 30, lineHeight: 40 },
  amount: { color: CREAM, fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'] },
  button: {
    marginTop: 16,
    marginHorizontal: 16,
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#E8C46A',
    backgroundColor: '#2563C9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.8 },
  buttonText: { color: UI.text, fontSize: 17, fontWeight: '900' },
});
