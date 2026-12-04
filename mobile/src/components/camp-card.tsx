// The card for a Mist camp tapped on the map: the monster lair, where it is and how far, who
// lives there (the bigger the camp, the more monsters), what it could hide (an ordinary lair, a
// hoard, a trap...: four guesses without a Watchtower, the truth from level 5) with the Defense
// and spoils of each, and the army picker: how many of each unit to send, their Attack against
// each possibility, the expected outcome and losses (lib/army.ts, the server's own formulas), and
// how long the march takes. The server checks everything again and fights the real battle on
// arrival.

import { useState } from 'react';
import { Image, type ImageSourcePropType, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  attackOf,
  CAMP_BLURBS,
  CAMP_MONSTERS,
  CAMP_NAMES,
  campPlace,
  clearSightLevel,
  defenseText,
  LAIR_SCENARIOS,
  lairPossibilities,
  type LairPreview,
  marchMinutes,
  type MonsterId,
  MONSTERS,
  previewLair,
  unitCount,
  type Units,
  unitsText,
} from '@/lib/army';
import type { Army, Camp, CampKind, LairPossibility, Loot, SendResult } from '@/lib/armyApi';
import { RESOURCE_IDS } from '@/lib/kingdom';
import { rules, type UnitId } from '@/lib/rules.generated';

import { LOOT } from './cache-card';
import { UI } from './theme';
import { UNIT_THUMBS } from './unit-screen';

// Every camp is a monster lair (UI Assets/Camp - Monster lair.png); on the map its size tells
// the kinds apart.
const LAIR = require('@/assets/map/camp-lair.png');
const LAIR_DEFEATED = require('@/assets/map/camp-lair-defeated.png');
export const CAMP_ART: Record<CampKind, ImageSourcePropType> = { raiders: LAIR, warband: LAIR, stronghold: LAIR };
const DEFEATED_ART: Record<CampKind, ImageSourcePropType> = { raiders: LAIR_DEFEATED, warband: LAIR_DEFEATED, stronghold: LAIR_DEFEATED };

export const MONSTER_ART: Record<MonsterId, ImageSourcePropType> = {
  goblin: require('@/assets/monsters/goblin.jpg'),
  brute: require('@/assets/monsters/brute.jpg'),
  shaman: require('@/assets/monsters/shaman.jpg'),
  elder: require('@/assets/monsters/elder.jpg'),
};

const CREAM = '#F6E7C1';
const GREEN = '#8CE08A';
const fmt = new Intl.NumberFormat('en-US');

const FAILURES: Record<string, string> = {
  no_camp: 'This lair is gone: lairs change every day.',
  camp_defeated: 'This camp is already defeated.',
  army_away: 'Your army is out. Send it again when it’s home.',
  no_units: 'Choose some units to send.',
  not_enough_units: 'Some of those units aren’t in the garrison any more.',
};

export function CampCard({
  camp,
  army,
  busy,
  onSend,
  onClose,
}: {
  camp: Camp;
  army: Army;
  busy: boolean;
  onSend: (units: Units) => Promise<SendResult | null>;
  onClose: () => void;
}) {
  const garrison = army.garrison ?? {};
  const available = (Object.keys(rules.units) as UnitId[]).filter((u) => (garrison[u] ?? 0) > 0);
  const [units, setUnits] = useState<Units>({});
  const [message, setMessage] = useState<string | null>(null);
  const out = army.march && army.march.status !== 'home' ? army.march : null;
  const possible = lairPossibilities(camp);
  const known = possible.length === 1 ? possible[0] : null;
  const trapped = camp.scenario === 'trap';

  const attack = attackOf(units);
  const outlook = previewLair(units, possible, army.rules);
  const ledOutlook = previewLair(units, possible, army.rules, true);
  const minutes = marchMinutes(units, camp.distanceM, army.rules);
  const sending = attack > 0;
  const canSend = !camp.defeated && !out && sending && !busy;
  const beaten = outlook.filter((o) => !o.trap);
  const safe = beaten.length > 0 && beaten.every((o) => o.won);
  const clear = clearSightLevel(army.rules);

  let status: string | null = null;
  if (camp.defeated) status = trapped ? 'The trap is sprung. A new lair appears tomorrow.' : '✓ Defeated. A new lair appears tomorrow.';
  else if (camp.targeted) status = 'Your army is on its way to this camp.';
  else if (out) status = 'Your army is out. Send it here when it’s home.';
  else if (available.length === 0) status = 'Your garrison is empty. Recruit units first.';

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
        <View style={styles.card} accessibilityViewIsModal>
          <ScrollView bounces={false} contentContainerStyle={styles.scroll}>
            <View style={styles.hero}>
              <View style={styles.haze} />
              <Image source={camp.defeated ? DEFEATED_ART[camp.kind] : CAMP_ART[camp.kind]} style={styles.art} />
              <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={8} style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
                <Text style={styles.closeText}>✕</Text>
              </Pressable>
            </View>
            <View style={styles.plate} accessibilityRole="header">
              <Text style={styles.title}>{CAMP_NAMES[camp.kind]}</Text>
            </View>
            <Text style={styles.place}>{`${campPlace(camp).replace(/^./, (c) => c.toUpperCase())} · ${(camp.distanceM / 1000).toFixed(1)} km from home`}</Text>
            <Text style={styles.blurb}>{CAMP_BLURBS[camp.kind]}</Text>

            <Text style={styles.section}>{camp.defeated && !trapped ? 'DRIVEN OUT' : 'WHO LIVES HERE'}</Text>
            <View style={styles.monsters}>
              {CAMP_MONSTERS[camp.kind].map((m) => (
                <View key={m} style={styles.monster} accessible accessibilityLabel={`${MONSTERS[m].name}: ${MONSTERS[m].line}`}>
                  <Image source={MONSTER_ART[m]} style={[styles.monsterFace, camp.defeated && !trapped && styles.monsterGone]} />
                  <Text style={styles.monsterName} numberOfLines={2}>
                    {MONSTERS[m].name}
                  </Text>
                </View>
              ))}
            </View>

            {known && (
              <View style={[styles.verdict, known.scenario === 'trap' && styles.verdictTrap]}>
                <Text style={styles.verdictLabel}>{camp.scenario ? 'IT WAS' : 'YOUR WATCHTOWER SEES'}</Text>
                <Text style={styles.verdictName}>{LAIR_SCENARIOS[known.scenario].name}</Text>
                <Text style={styles.verdictLine}>{LAIR_SCENARIOS[known.scenario].line}</Text>
              </View>
            )}

            <View style={styles.defense} accessible accessibilityLabel={`Defense ${defenseText(possible).replace('🛡 ', '').replace('–', ' to ')}`}>
              <Text style={styles.defenseLabel}>DEFENSE</Text>
              <Text style={styles.defenseValue}>{defenseText(possible)}</Text>
            </View>

            {known ? (
              <>
                <Text style={styles.section}>{camp.defeated && !trapped ? 'YOU TOOK' : 'SPOILS'}</Text>
                <LootTiles loot={known.loot} />
              </>
            ) : (
              <>
                <Text style={styles.section}>WHAT COULD BE HERE</Text>
                {possible.map((p, i) => (
                  <PossibilityRow key={p.scenario} p={p} outcome={sending ? outlook[i] : null} />
                ))}
                <Text style={styles.tip}>
                  {(army.rules.watchtower ?? 0) === 0
                    ? `Your scouts can only guess. Build a Watchtower to narrow it down${clear ? `: from level ${clear} it shows exactly what’s here.` : '.'}`
                    : `A higher Watchtower narrows it down${clear ? `: from level ${clear} it shows exactly what’s here.` : '.'}`}
                </Text>
              </>
            )}

            {status ? (
              <View style={[styles.status, camp.defeated && !trapped && styles.statusDone]}>
                <Text style={[styles.statusText, camp.defeated && !trapped && { color: GREEN }]}>{status}</Text>
              </View>
            ) : (
              <>
                <Text style={styles.section}>SEND YOUR ARMY</Text>
                <UnitRows garrison={garrison} units={units} onChange={setUnits} />

                <View style={styles.versus} accessible accessibilityLabel={`Attack ${attack} against Defense ${defenseText(possible).replace('🛡 ', '').replace('–', ' to ')}`}>
                  <Text style={[styles.versusValue, { color: sending && safe ? GREEN : sending ? UI.ember : UI.muted }]}>{`⚔ ${fmt.format(attack)}`}</Text>
                  <Text style={styles.versusVs}>vs</Text>
                  <Text style={styles.versusValue}>{defenseText(possible)}</Text>
                </View>
                {sending && (
                  <Text style={[styles.outcome, { color: known ? (outlook[0].won ? GREEN : UI.ember) : safe ? GREEN : UI.gold }]}>
                    {known ? outcomeText(outlook[0], ledOutlook[0]) : outlookText(outlook, ledOutlook)}
                  </Text>
                )}
                <Text style={styles.tip}>
                  {`Walk within ${army.rules.leadRadiusM} m of the camp while they march there to lead the charge: +${Math.round(army.rules.leadBonus * 100)}% Attack. Units out on a march don’t defend in Sunday’s surge.`}
                </Text>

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

/** What one battle would bring: "Victory. About 3 Pikemen would fall." */
function outcomeText(o: LairPreview, led: LairPreview): string {
  if (o.trap) return `It’s a trap: about ${unitsText(o.lost)} would fall, for nothing.`;
  if (o.won) return unitCount(o.lost) === 0 ? 'Victory, without losses.' : `Victory. About ${unitsText(o.lost)} would fall.`;
  if (led.won) return 'Not quite enough: lead the charge and it’s a victory.';
  return unitCount(o.lost) === 0 ? 'Defeat, for no loot. Archers come home safe.' : `Defeat. About ${unitsText(o.lost)} would fall, for no loot.`;
}

/** The odds while the lair could hide several things: "Wins against 3 of 4. If it's a trap, ..." */
function outlookText(outlook: LairPreview[], led: LairPreview[]): string {
  const wins = outlook.filter((o) => o.won).length;
  const ledWins = led.filter((o) => o.won).length;
  const trap = outlook.find((o) => o.trap);
  const parts = [`Wins against ${wins} of the ${outlook.length}.`];
  if (ledWins > wins) parts.push(`Lead the charge: ${ledWins} of ${outlook.length}.`);
  if (trap && unitCount(trap.lost) > 0) parts.push(`If it’s a trap, about ${unitsText(trap.lost)} would fall.`);
  return parts.join(' ');
}

/** The spoils as tiles, or a line when there are none. */
function LootTiles({ loot }: { loot: Loot }) {
  const ids = RESOURCE_IDS.filter((r) => (loot[r] ?? 0) > 0);
  if (ids.length === 0 && !loot.xp) return <Text style={styles.nothing}>Nothing to take.</Text>;
  return (
    <View style={styles.loot}>
      {ids.map((r) => (
        <View key={r} style={styles.tile} accessible accessibilityLabel={`${fmt.format(loot[r])} ${LOOT[r].label.toLowerCase()}`}>
          <Image source={LOOT[r].icon} style={styles.lootIcon} />
          <Text style={styles.amount}>{`+${fmt.format(loot[r])}`}</Text>
        </View>
      ))}
      <View style={styles.tile} accessible accessibilityLabel={`${loot.xp} XP`}>
        <Text style={styles.star}>★</Text>
        <Text style={styles.amount}>{`+${fmt.format(loot.xp)}`}</Text>
      </View>
    </View>
  );
}

/** One thing the lair could hide: its name and line, Defense, gold and XP, and how the chosen army would fare. */
function PossibilityRow({ p, outcome }: { p: LairPossibility; outcome: LairPreview | null }) {
  const s = LAIR_SCENARIOS[p.scenario];
  const mark = outcome ? (outcome.won ? '✓' : '✗') : null;
  const spoils = p.loot.gold > 0 || p.loot.xp > 0 ? `${fmt.format(p.loot.gold)} gold · ★ ${fmt.format(p.loot.xp)}` : 'no spoils';
  return (
    <View
      style={[styles.possibility, p.scenario === 'trap' && styles.possibilityTrap]}
      accessible
      accessibilityLabel={`${s.name}: ${s.line} Defense ${p.defense}, ${spoils}.${mark ? (outcome!.won ? ' Your army would win.' : ' Your army would not win.') : ''}`}>
      <View style={styles.flex}>
        <Text style={styles.possibilityName}>{s.name}</Text>
        <Text style={styles.possibilityLine}>{s.line}</Text>
      </View>
      <View style={styles.possibilityStats}>
        <Text style={styles.possibilityDefense}>{p.scenario === 'trap' ? '⚠ trap' : `🛡 ${fmt.format(p.defense)}`}</Text>
        <Text style={styles.possibilitySpoils}>{spoils}</Text>
      </View>
      {mark && <Text style={[styles.mark, { color: outcome!.won ? GREEN : UI.ember }]}>{mark}</Text>}
    </View>
  );
}

/** One row per unit in the garrison: its picture, Attack, how many are home, and −, count, +, All. */
export function UnitRows({ garrison, units, onChange }: { garrison: Units; units: Units; onChange: (next: (prev: Units) => Units) => void }) {
  const available = (Object.keys(rules.units) as UnitId[]).filter((u) => (garrison[u] ?? 0) > 0);
  const set = (u: UnitId, n: number) => onChange((s) => ({ ...s, [u]: Math.max(0, Math.min(garrison[u] ?? 0, n)) }));
  return (
    <>
      {available.map((u) => {
        const n = units[u] ?? 0;
        return (
          <View key={u} style={styles.unitRow}>
            {UNIT_THUMBS[u] ? <Image source={UNIT_THUMBS[u]} style={styles.thumb} /> : <View style={styles.thumb} />}
            <View style={styles.flex}>
              <Text style={styles.unitName}>{rules.units[u].name}</Text>
              <Text style={styles.unitNote}>{`⚔ ${rules.units[u].attack} each · ${garrison[u]} at home`}</Text>
            </View>
            <Step label="−" a11y={`Fewer ${rules.units[u].name}`} onPress={() => set(u, n - 1)} />
            <Text style={styles.count} accessibilityLabel={`${n} ${rules.units[u].name} to send`}>
              {n}
            </Text>
            <Step label="+" a11y={`More ${rules.units[u].name}`} onPress={() => set(u, n + 1)} />
            <Step label="All" a11y={`All ${rules.units[u].name}`} onPress={() => set(u, garrison[u] ?? 0)} wide />
          </View>
        );
      })}
    </>
  );
}

function Step({ label, a11y, onPress, wide }: { label: string; a11y: string; onPress: () => void; wide?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} hitSlop={4} style={({ pressed }) => [styles.step, wide && styles.stepWide, pressed && styles.pressed]}>
      <Text style={styles.stepText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  hero: { height: 150, alignItems: 'center', justifyContent: 'flex-end', backgroundColor: '#1E1A30', paddingBottom: 14 },
  haze: { position: 'absolute', bottom: -40, width: 260, height: 150, borderRadius: 130, backgroundColor: 'rgba(160,150,200,0.16)' },
  art: { width: 130, height: 130 },
  close: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(20,26,51,0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255,226,154,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { color: UI.text, fontSize: 16, fontWeight: '700' },
  plate: {
    alignSelf: 'center',
    marginTop: -16,
    paddingHorizontal: 24,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: UI.goldLine,
    backgroundColor: '#5A2230',
  },
  title: { color: CREAM, fontSize: 21, fontWeight: '900', letterSpacing: 0.5 },
  place: { color: UI.text, fontSize: 14, fontWeight: '700', textAlign: 'center', marginTop: 10, paddingHorizontal: 16 },
  blurb: { color: UI.muted, fontSize: 13, textAlign: 'center', marginTop: 4, paddingHorizontal: 20 },
  defense: { alignSelf: 'center', alignItems: 'center', marginTop: 12 },
  verdict: {
    marginTop: 14,
    marginHorizontal: 16,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(232,178,58,0.5)',
    backgroundColor: 'rgba(232,178,58,0.1)',
    alignItems: 'center',
  },
  verdictTrap: { borderColor: 'rgba(255,138,117,0.6)', backgroundColor: 'rgba(255,138,117,0.12)' },
  verdictLabel: { color: UI.gold, fontSize: 11, fontWeight: '800', letterSpacing: 2 },
  verdictName: { color: CREAM, fontSize: 18, fontWeight: '900', marginTop: 2 },
  verdictLine: { color: UI.muted, fontSize: 12, textAlign: 'center', marginTop: 2 },
  possibility: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
    marginHorizontal: 14,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(201,161,74,0.45)',
    backgroundColor: '#0F1530',
  },
  possibilityTrap: { borderColor: 'rgba(255,138,117,0.55)' },
  possibilityName: { color: CREAM, fontSize: 14, fontWeight: '800' },
  possibilityLine: { color: UI.muted, fontSize: 11, marginTop: 1 },
  possibilityStats: { alignItems: 'flex-end' },
  possibilityDefense: { color: CREAM, fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'] },
  possibilitySpoils: { color: UI.muted, fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
  mark: { fontSize: 18, fontWeight: '900', width: 18, textAlign: 'center' },
  nothing: { color: UI.muted, fontSize: 13, fontWeight: '700', textAlign: 'center', marginTop: 6 },
  defenseLabel: { color: UI.gold, fontSize: 11, fontWeight: '800', letterSpacing: 2 },
  defenseValue: { color: CREAM, fontSize: 24, fontWeight: '900', fontVariant: ['tabular-nums'] },
  monsters: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginTop: 8, paddingHorizontal: 12 },
  monster: { width: 70, alignItems: 'center' },
  monsterFace: { width: 56, height: 56, borderRadius: 28, borderWidth: 2, borderColor: UI.goldLine },
  monsterGone: { opacity: 0.45 },
  monsterName: { color: CREAM, fontSize: 11, fontWeight: '700', textAlign: 'center', marginTop: 4 },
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
  status: {
    marginTop: 16,
    marginHorizontal: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(232,178,58,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(232,178,58,0.45)',
  },
  statusDone: { backgroundColor: 'rgba(140,224,138,0.12)', borderColor: 'rgba(140,224,138,0.5)' },
  statusText: { color: UI.text, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  unitRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, marginHorizontal: 14 },
  thumb: { width: 40, height: 40, borderRadius: 8, borderWidth: 1, borderColor: UI.goldLine, backgroundColor: '#1A2A48' },
  unitName: { color: UI.text, fontSize: 15, fontWeight: '800' },
  unitNote: { color: UI.muted, fontSize: 11, fontWeight: '600' },
  count: { color: CREAM, fontSize: 17, fontWeight: '900', minWidth: 30, textAlign: 'center', fontVariant: ['tabular-nums'] },
  step: {
    minWidth: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: UI.goldLine,
    backgroundColor: '#22305A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepWide: { paddingHorizontal: 8 },
  stepText: { color: '#F0D58A', fontSize: 15, fontWeight: '900' },
  versus: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 14 },
  versusValue: { color: CREAM, fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'] },
  versusVs: { color: UI.muted, fontSize: 13, fontWeight: '700' },
  outcome: { fontSize: 13, fontWeight: '800', textAlign: 'center', marginTop: 4, paddingHorizontal: 16 },
  tip: { color: UI.muted, fontSize: 12, textAlign: 'center', marginTop: 8, paddingHorizontal: 18 },
  button: {
    marginTop: 14,
    marginHorizontal: 16,
    minHeight: 52,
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
