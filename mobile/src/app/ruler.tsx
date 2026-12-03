// The Ruler screen, opened from the portrait in the top bar: the Ruler and their kingdom at a
// glance. Their hero and name (rename any time, change the hero once a season), the Keep's painting over the kingdom scene, the portrait with level and XP to the next
// level, what the next Ruler levels unlock, the kingdom (Keep, buildings, garrison, Walls), this
// Sunday's surge, today's walk, and the treasury against its caps. Everything comes from the
// server's kingdom state and the rules; nothing here can be spent.

import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { RESOURCES } from '@/components/game-hud';
import { HERO_ART } from '@/components/hero-art';
import { HeroPicker } from '@/components/hero-picker';
import { BUILDING_ART } from '@/components/kingdom-scene';
import { UI } from '@/components/theme';
import { useKingdom } from '@/hooks/use-kingdom';
import { useRuler } from '@/hooks/use-ruler';
import { HEROES, type HeroId, rulerTitle } from '@/lib/heroes';
import { artTier } from '@/lib/kingdom';
import { PLOTS } from '@/lib/kingdomApi';
import { nextUnlocks } from '@/lib/ruler';
import { rulerProgress } from '@/lib/rulerLevel';
import { rules, type UnitId } from '@/lib/rules.generated';
import { garrisonOf } from '@/lib/units';

const SCENE = require('@/assets/kingdom/scene.jpg');
const PORTRAIT = require('@/assets/ui/ruler-portrait.png');
const CREAM = '#F6E7C1';
const GREEN = '#8CE08A';
const fmt = new Intl.NumberFormat('en-US');
const km = (v: number) => `${v.toFixed(v < 10 ? 2 : 1)} km`;

export default function RulerScreen() {
  const { state, error } = useKingdom();
  const { ruler: me } = useRuler();
  const insets = useSafeAreaInsets();
  /** The hero picker: open on a hero's page (rename) or on the list (change hero). */
  const [editing, setEditing] = useState<{ startWith?: HeroId } | null>(null);
  const hero = me ? HEROES[me.hero] : null;

  const back = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      hitSlop={8}
      style={({ pressed }) => [styles.back, { top: insets.top + 8 }, pressed && styles.pressed]}>
      <Text style={styles.backText}>‹ Back</Text>
    </Pressable>
  );

  if (!state) {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.center}>{error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color="#fff" />}</View>
        {back}
      </SafeAreaView>
    );
  }

  const k = state.kingdom;
  const ruler = rulerProgress(state.rulerXp);
  const keep = k.buildings.keep;
  const keepArt = BUILDING_ART.keep?.[artTier(keep, rules.buildings.keep.maxLevel)];
  const built = PLOTS.filter((p) => k.buildings[p] > 0).length;
  const units = Object.keys(rules.units) as UnitId[];
  const owned = units.reduce((sum, id) => sum + garrisonOf(id, k), 0);
  const power = units.reduce((sum, id) => sum + garrisonOf(id, k) * rules.units[id].power, 0);
  const walls = k.buildings.walls > 0 ? rules.buildings.walls.levels[k.buildings.walls - 1].effects.defense : 0;
  const surge = state.surge.next;
  const today = state.today;
  const caps: Partial<Record<string, number>> = k.caps ? { gold: k.caps.goldCap, wood: k.caps.woodCap, stone: k.caps.stoneCap } : {};

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        {/* The Keep over the kingdom painting, fading into the page. */}
        <View style={[styles.hero, { paddingTop: insets.top }]}>
          <Image source={SCENE} style={StyleSheet.absoluteFill} resizeMode="cover" />
          <View style={[StyleSheet.absoluteFill, styles.heroShade]} />
          {keepArt && <Image source={keepArt} style={styles.keep} resizeMode="contain" />}
          {[0.15, 0.35, 0.6, 0.85].map((o, i) => (
            <View key={o} style={[styles.fade, { bottom: 0, height: 60 - i * 15, opacity: o }]} />
          ))}
        </View>

        <View style={styles.identity}>
          <View style={styles.portraitRing}>
            <Image source={me ? HERO_ART[me.hero].portrait : PORTRAIT} style={styles.portrait} />
          </View>
          <View style={styles.levelBadge}>
            <Text style={styles.levelText}>{state.rulerLevel}</Text>
          </View>
          <Text style={styles.name} accessibilityRole="header" numberOfLines={2}>
            {me ? rulerTitle(me.name, me.hero) : 'Your Ruler'}
          </Text>
          <Text style={styles.subtitle}>{`Ruler level ${state.rulerLevel} · Keep level ${keep}`}</Text>
          <View
            style={styles.xpTrack}
            accessible
            accessibilityLabel={ruler.levelSpan === null ? 'Top level' : `${ruler.intoLevel} of ${ruler.levelSpan} XP to level ${ruler.level + 1}`}>
            <View style={[styles.xpFill, { width: `${Math.round(ruler.fraction * 100)}%` }]} />
          </View>
          <Text style={styles.xpText}>
            {ruler.levelSpan === null
              ? `${fmt.format(state.rulerXp)} XP · top level`
              : `${fmt.format(ruler.intoLevel)} / ${fmt.format(ruler.levelSpan)} XP to level ${ruler.level + 1}`}
          </Text>
        </View>

        {me && hero && (
          <Section title={`The ${hero.title}'s gift`}>
            <View style={styles.gift}>
              <Image source={HERO_ART[me.hero].card} style={styles.giftArt} resizeMode="cover" />
              <View style={styles.giftText}>
                <Text style={styles.giftHead}>{hero.ability}</Text>
                <Text style={styles.body}>{hero.detail}</Text>
              </View>
            </View>
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setEditing({ startWith: me.hero })}
                style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
                <Text style={styles.actionText}>Rename</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: !me.canChangeHero }}
                disabled={!me.canChangeHero}
                onPress={() => setEditing({})}
                style={({ pressed }) => [styles.action, !me.canChangeHero && styles.actionOff, pressed && styles.pressed]}>
                <Text style={styles.actionText}>Change hero</Text>
              </Pressable>
            </View>
            <Text style={styles.tileNote}>
              {me.canChangeHero
                ? 'You can change your hero once a season.'
                : `Next hero change: ${new Date(`${me.nextHeroChangeOn}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`}
            </Text>
          </Section>
        )}

        <Section title="Next unlocks">
          {nextUnlocks(state.rulerLevel).map((u) => (
            <View key={u.level} style={styles.unlock}>
              <View style={styles.unlockLevel}>
                <Text style={styles.unlockLevelText}>{`Lv ${u.level}`}</Text>
              </View>
              <Text style={styles.unlockItems}>{u.items.join(' · ')}</Text>
            </View>
          ))}
        </Section>

        <Section title="Your kingdom">
          <View style={styles.grid}>
            <Tile label="Keep" value={`Lv ${keep}`} note={`of ${rules.buildings.keep.maxLevel}`} />
            <Tile label="Buildings" value={String(built)} note={`of ${PLOTS.length} built`} />
            <Tile label="Garrison" value={fmt.format(owned)} note={`power ${fmt.format(power)}`} />
            <Tile label="Walls" value={fmt.format(walls)} note="defense" />
            <Tile label="Builds today" value={`${k.buildsToday} / ${k.buildsPerDay}`} note={k.buildsToday < k.buildsPerDay ? 'one is ready' : 'done for today'} />
          </View>
        </Section>

        <Section title="This Sunday's surge">
          {surge.notYet ? (
            <Text style={styles.body}>Your first surge comes next week. Build Walls and train Pikemen before then.</Text>
          ) : (
            <View style={styles.surge}>
              <Text style={styles.body}>{`Mist strength ${fmt.format(Math.round(surge.strength))} · your defense ${fmt.format(Math.round(surge.defense))}`}</Text>
              <Text style={[styles.verdict, { color: surge.defense >= surge.strength ? GREEN : UI.ember }]}>
                {surge.defense >= surge.strength ? 'Holding' : 'At risk'}
              </Text>
            </View>
          )}
        </Section>

        <Section title="Today's walk">
          <View style={styles.grid}>
            <Tile label="New ground" value={km(today.newGroundKm)} note={`+${fmt.format(Math.round(today.newGroundXp))} XP`} />
            <Tile label="Own land" value={km(today.usualPaidKm)} note={`of ${km(today.usualCapKm)} paid`} />
          </View>
        </Section>

        <Section title="Treasury">
          {RESOURCES.map((r) => (
            <View key={r.key} style={styles.resource} accessible accessibilityLabel={`${r.label}: ${fmt.format(state.resources[r.key])}${caps[r.key] ? ` of ${fmt.format(caps[r.key]!)}` : ''}`}>
              <Image source={r.icon} style={styles.resourceIcon} />
              <Text style={styles.resourceLabel}>{r.label}</Text>
              <Text style={styles.resourceValue}>
                {fmt.format(state.resources[r.key])}
                {caps[r.key] ? <Text style={styles.cap}>{` / ${fmt.format(caps[r.key]!)}`}</Text> : null}
              </Text>
            </View>
          ))}
        </Section>
      </ScrollView>
      {back}
      <Modal visible={editing !== null} animationType="slide" onRequestClose={() => setEditing(null)}>
        {editing && me && (
          <HeroPicker current={me} startWith={editing.startWith} onDone={() => setEditing(null)} onCancel={() => setEditing(null)} />
        )}
      </Modal>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title.toUpperCase()}</Text>
      {children}
    </View>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${label}: ${value}, ${note}`}>
      <Text style={styles.tileLabel}>{label.toUpperCase()}</Text>
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.tileNote}>{note}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: UI.ink },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  error: { color: '#fff', backgroundColor: 'rgba(160,30,30,0.85)', borderRadius: 8, padding: 10 },
  pressed: { opacity: 0.7 },
  back: {
    position: 'absolute',
    left: 12,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: 'rgba(20,26,51,0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255,226,154,0.55)',
    justifyContent: 'center',
  },
  backText: { color: UI.text, fontSize: 15, fontWeight: '700' },
  hero: { height: 250, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' },
  heroShade: { backgroundColor: 'rgba(14,20,48,0.35)' },
  keep: { width: 190, height: 190, marginBottom: 26 },
  fade: { position: 'absolute', left: 0, right: 0, backgroundColor: UI.ink },
  identity: { alignItems: 'center', marginTop: -54, paddingHorizontal: 16 },
  portraitRing: {
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 3,
    borderColor: UI.gold,
    backgroundColor: UI.ink,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  portrait: { width: 94, height: 94, borderRadius: 47 },
  levelBadge: {
    marginTop: -16,
    minWidth: 32,
    height: 32,
    paddingHorizontal: 6,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: UI.gold,
    backgroundColor: UI.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelText: { color: UI.text, fontSize: 16, fontWeight: '900', fontVariant: ['tabular-nums'] },
  name: {
    color: CREAM,
    fontSize: 26,
    textAlign: 'center',
    fontWeight: '900',
    marginTop: 6,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
  subtitle: { color: UI.gold, fontSize: 14, fontWeight: '800', marginTop: 2 },
  xpTrack: {
    alignSelf: 'stretch',
    marginTop: 12,
    marginHorizontal: 24,
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(232,196,106,0.6)',
    backgroundColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
  },
  xpFill: { height: '100%', minWidth: 4, backgroundColor: UI.gold },
  xpText: { color: UI.muted, fontSize: 13, fontWeight: '600', marginTop: 5 },
  section: {
    marginTop: 16,
    marginHorizontal: 14,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(201,161,74,0.55)',
    backgroundColor: '#141A33',
    gap: 10,
  },
  sectionTitle: { color: UI.gold, fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  unlock: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  unlockLevel: {
    minWidth: 54,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: UI.goldLine,
    backgroundColor: '#22398A',
    alignItems: 'center',
  },
  unlockLevelText: { color: CREAM, fontSize: 13, fontWeight: '900' },
  unlockItems: { flex: 1, color: UI.text, fontSize: 14, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: {
    flexGrow: 1,
    flexBasis: '30%',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(201,161,74,0.4)',
    backgroundColor: '#0F1530',
    alignItems: 'center',
  },
  tileLabel: { color: UI.gold, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  tileValue: { color: CREAM, fontSize: 19, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 2 },
  tileNote: { color: UI.muted, fontSize: 11, fontWeight: '600' },
  body: { color: UI.text, fontSize: 14, fontWeight: '600' },
  gift: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  giftArt: { width: 66, height: 88, borderRadius: 10, borderWidth: 1, borderColor: UI.goldLine },
  giftText: { flex: 1, gap: 3 },
  giftHead: { color: UI.gold, fontSize: 16, fontWeight: '900' },
  actions: { flexDirection: 'row', gap: 10 },
  action: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: UI.goldLine,
    backgroundColor: '#22398A',
    alignItems: 'center',
  },
  actionOff: { opacity: 0.45 },
  actionText: { color: CREAM, fontSize: 14, fontWeight: '800' },
  surge: { gap: 4 },
  verdict: { fontSize: 18, fontWeight: '900' },
  resource: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  resourceIcon: { width: 32, height: 32 },
  resourceLabel: { flex: 1, color: UI.muted, fontSize: 14, fontWeight: '600' },
  resourceValue: { color: UI.text, fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  cap: { color: UI.muted, fontSize: 13, fontWeight: '600' },
});
