// The card for a Mist camp tapped on the map, after UI Assets/Example - lair card.png: the lair in
// its mountains with its name on a plate, where it is and how far, who
// lives there (the bigger the camp, the more monsters), what it could hide (an ordinary lair, a
// hoard, a trap...: four guesses without a Watchtower, the truth from level 5) with the Defense
// and spoils of each, and the army picker: how many of each unit to send, their Attack against
// each possibility, the expected outcome and losses (lib/army.ts, the server's own formulas), and
// how long the march takes. The server checks everything again and fights the real battle on
// arrival. Tap outside the card to close it.

import { useState } from 'react';
import { Image, type ImageSourcePropType, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import {
  attackOf,
  CAMP_BLURBS,
  CAMP_MONSTERS,
  CAMP_NAMES,
  campPlace,
  clearSightLevel,
  defenseRange,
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
import { CARD_HERO_RATIO, CardFrame, LAIR_ART, lairStyles, NamePlate, RuledLine, SectionTitle, Versus } from './lair-ui';
import { FONT, UI } from './theme';
import { UNIT_THUMBS } from './unit-screen';

// A cleared lair's ruin, over the card's painting (UI Assets/Camp - Monster lair.png).
const LAIR_DEFEATED = require('@/assets/map/camp-lair-defeated.png');
const DEFEATED_ART: Record<CampKind, ImageSourcePropType> = { raiders: LAIR_DEFEATED, warband: LAIR_DEFEATED, stronghold: LAIR_DEFEATED };

export const MONSTER_ART: Record<MonsterId, ImageSourcePropType> = {
  goblin: require('@/assets/monsters/goblin.jpg'),
  brute: require('@/assets/monsters/brute.jpg'),
  shaman: require('@/assets/monsters/shaman.jpg'),
  elder: require('@/assets/monsters/elder.jpg'),
};

const CREAM = UI.cream;
const GREEN = UI.good;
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
  const { width } = useWindowDimensions();
  const cardW = Math.min(width - 28, 400);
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
  const [lo, hi] = defenseRange(possible);
  const defense = lo === hi ? fmt.format(lo) : `${fmt.format(lo)}–${fmt.format(hi)}`;
  const outcome = sending ? (known ? outcomeText(outlook[0], ledOutlook[0]) : outlookText(outlook, ledOutlook)) : null;
  const good = sending && (known ? outlook[0].won : safe);

  let status: string | null = null;
  if (camp.defeated) status = trapped ? 'The trap is sprung. A new lair appears tomorrow.' : '✓ Defeated. A new lair appears tomorrow.';
  else if (camp.targeted) status = 'Your army is on its way to this camp.';
  else if (out) status = 'Your army is out. Send it here when it’s home.';
  else if (available.length === 0) status = 'Your garrison is empty. Recruit units first.';

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
        <View style={[lairStyles.card, styles.card]} accessibilityViewIsModal>
          <ScrollView bounces={false} contentContainerStyle={styles.scroll}>
            <View>
              <Image
                source={LAIR_ART.cardHero}
                style={[{ width: cardW - 4, height: (cardW - 4) / CARD_HERO_RATIO }, camp.defeated && styles.heroDefeated]}
                accessibilityIgnoresInvertColors
              />
              {camp.defeated && <Image source={DEFEATED_ART[camp.kind]} style={styles.defeatedLair} />}
            </View>
            <NamePlate text={CAMP_NAMES[camp.kind]} />
            <RuledLine>{`${campPlace(camp).replace(/^./, (c) => c.toUpperCase())} · ${(camp.distanceM / 1000).toFixed(1)} km from home`}</RuledLine>
            <Text style={lairStyles.blurb}>{CAMP_BLURBS[camp.kind]}</Text>

            <SectionTitle text={camp.defeated && !trapped ? 'DRIVEN OUT' : 'WHO LIVES HERE'} />
            <View style={styles.monsters}>
              {CAMP_MONSTERS[camp.kind].map((m) => (
                <View key={m} style={styles.monster} accessible accessibilityLabel={`${MONSTERS[m].name}: ${MONSTERS[m].line}`}>
                  <View style={styles.monsterRing}>
                    <Image source={MONSTER_ART[m]} style={[styles.monsterFace, camp.defeated && !trapped && styles.monsterGone]} />
                  </View>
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

            <SectionTitle text="DEFENSE" />
            <View style={styles.defense} accessible accessibilityLabel={`Defense ${defense.replace('–', ' to ')}`}>
              <Image source={LAIR_ART.defense} style={styles.defenseIcon} />
              <Text style={styles.defenseValue}>{defense}</Text>
            </View>

            {known ? (
              <>
                <SectionTitle text={camp.defeated && !trapped ? 'YOU TOOK' : 'SPOILS'} />
                <LootTiles loot={known.loot} />
              </>
            ) : (
              <>
                <SectionTitle text="WHAT COULD BE HERE" />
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
                <SectionTitle text="SEND YOUR ARMY" />
                <UnitRows garrison={garrison} units={units} onChange={setUnits} />

                <Versus
                  attack={fmt.format(attack)}
                  defense={defense}
                  attackColor={sending ? (good ? GREEN : UI.bad) : UI.muted}
                  attackLabel="Your Attack"
                  defenseLabel="Enemy Defense"
                  tone={!sending ? 'plain' : good ? 'good' : 'bad'}>
                  {outcome && (
                    <Text style={[styles.outcome, { color: good ? GREEN : known ? UI.bad : UI.goldText }]} accessibilityLiveRegion="polite">
                      {good ? `✓ ${outcome}` : outcome}
                    </Text>
                  )}
                </Versus>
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
                  style={({ pressed }) => [lairStyles.button, !canSend && lairStyles.buttonOff, pressed && lairStyles.buttonPressed]}>
                  <Text style={[lairStyles.buttonText, !canSend && lairStyles.buttonTextOff]} numberOfLines={1} adjustsFontSizeToFit>
                    {minutes === null ? 'March out' : `March out · ${minutes} min each way`}
                  </Text>
                </Pressable>
                {message && <Text style={styles.message}>{message}</Text>}
              </>
            )}
          </ScrollView>
          <CardFrame />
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
              <Text style={styles.unitName} numberOfLines={1}>
                {rules.units[u].name}
              </Text>
              <Text style={styles.unitNote} numberOfLines={1}>{`⚔ ${rules.units[u].attack} each  |  ${garrison[u]} at home`}</Text>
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
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 14 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: UI.scrim },
  card: { maxHeight: '94%' },
  scroll: { paddingBottom: 20 },
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  heroDefeated: { opacity: 0.45 },
  defeatedLair: { position: 'absolute', alignSelf: 'center', bottom: 20, width: 120, height: 120 },
  defense: { flexDirection: 'row', alignSelf: 'center', alignItems: 'center', gap: 10, marginTop: 6 },
  defenseIcon: { width: 44, height: 44 },
  defenseValue: { color: CREAM, fontFamily: FONT.title, fontSize: 40, fontWeight: '800', fontVariant: ['tabular-nums'] },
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
  verdictName: { color: CREAM, fontFamily: FONT.title, fontSize: 20, fontWeight: '800', marginTop: 2 },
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
    borderColor: UI.line,
    backgroundColor: UI.well,
  },
  possibilityTrap: { borderColor: 'rgba(255,138,117,0.55)' },
  possibilityName: { color: CREAM, fontFamily: FONT.title, fontSize: 15, fontWeight: '800' },
  possibilityLine: { color: UI.muted, fontSize: 11, marginTop: 1 },
  possibilityStats: { alignItems: 'flex-end' },
  possibilityDefense: { color: CREAM, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  possibilitySpoils: { color: UI.muted, fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
  mark: { fontSize: 18, fontWeight: '800', width: 18, textAlign: 'center' },
  nothing: { color: UI.muted, fontSize: 13, fontWeight: '700', textAlign: 'center', marginTop: 6 },
  monsters: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 16, marginTop: 10, paddingHorizontal: 12 },
  monster: { width: 92, alignItems: 'center' },
  monsterRing: {
    padding: 3,
    borderRadius: 46,
    borderWidth: 2,
    borderColor: '#E8C46A',
    backgroundColor: '#5A3A12',
    shadowColor: UI.gold,
    shadowOpacity: 0.4,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  monsterFace: { width: 78, height: 78, borderRadius: 39 },
  monsterGone: { opacity: 0.45 },
  monsterName: { color: CREAM, fontFamily: FONT.title, fontSize: 15, fontWeight: '800', lineHeight: 18, textAlign: 'center', marginTop: 6 },
  loot: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 8, paddingHorizontal: 10 },
  tile: {
    width: 56,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: UI.line,
    backgroundColor: UI.well,
  },
  lootIcon: { width: 40, height: 40 },
  star: { color: UI.gold, fontSize: 30, lineHeight: 40 },
  amount: { color: CREAM, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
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
  unitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    marginHorizontal: 14,
    padding: 7,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: UI.line,
    backgroundColor: 'rgba(6,18,34,0.6)',
  },
  thumb: { width: 46, height: 46, borderRadius: 9, borderWidth: 1.5, borderColor: '#E8C46A', backgroundColor: UI.raised },
  unitName: { color: CREAM, fontFamily: FONT.title, fontSize: 18, fontWeight: '800' },
  unitNote: { color: UI.muted, fontSize: 11, fontWeight: '600', marginTop: 1 },
  count: { color: CREAM, fontFamily: FONT.title, fontSize: 20, fontWeight: '800', minWidth: 28, textAlign: 'center', fontVariant: ['tabular-nums'] },
  step: {
    minWidth: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#E8C46A',
    backgroundColor: 'rgba(10,26,46,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepWide: { paddingHorizontal: 8 },
  stepText: { color: UI.cream, fontFamily: FONT.title, fontSize: 16, fontWeight: '800' },
  outcome: { fontFamily: FONT.title, fontSize: 15, fontStyle: 'italic', fontWeight: '700', textAlign: 'center', marginTop: 8, paddingHorizontal: 8 },
  tip: { color: UI.muted, fontSize: 12, textAlign: 'center', marginTop: 8, paddingHorizontal: 18 },
  message: { color: UI.bad, fontSize: 13, fontWeight: '700', textAlign: 'center', marginTop: 8, paddingHorizontal: 16 },
});
