// The Ruler screen, opened from the portrait in the top bar: the Ruler and their kingdom at a
// glance. The hero standing over the castle view, the level shield in its laurels, "<name> the
// <title>" with Ruler and Keep levels and XP to the next level, the hero's gift (rename any time,
// change the hero once a season), and the way to the Deeds (app/deeds.tsx) with how many wait to
// be claimed. Then what matters today, then what's built, then what's coming:
// today's walk (on parchment), this Sunday's surge (in the Mist), the kingdom (Keep, buildings,
// garrison, territory, over the castle view), the treasury against its caps (by the gold), and
// last the next three Ruler levels' unlocks. Everything comes from the server's kingdom state and
// the rules; nothing here is spent.

import { router } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  type ImageSourcePropType,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { DeedMedal } from '@/components/deed-medal';
import { RESOURCES } from '@/components/game-hud';
import { HERO_ART } from '@/components/hero-art';
import { HeroPicker } from '@/components/hero-picker';
import { BUILDING_ART } from '@/components/kingdom-scene';
import { FONT, UI } from '@/components/theme';
import { UNIT_THUMBS } from '@/components/unit-screen';
import { useDeeds } from '@/hooks/use-deeds';
import { useKingdom } from '@/hooks/use-kingdom';
import { useRuler } from '@/hooks/use-ruler';
import { deedCounts, type DeedView, deedViews } from '@/lib/deeds';
import { HEROES, type HeroId, rulerTitle } from '@/lib/heroes';
import { PLOTS } from '@/lib/kingdomApi';
import { nextUnlocks, type UnlockArt, weekGoalLine } from '@/lib/ruler';
import { rulerProgress } from '@/lib/rulerLevel';
import { rules, type UnitId } from '@/lib/rules.generated';
import { fetchTerritory } from '@/lib/territoryApi';
import { garrisonOf } from '@/lib/units';

const SCENE = require('@/assets/kingdom/scene.jpg');
const ICONS = {
  shield: require('@/assets/ui/level-shield.png'),
  laurel: require('@/assets/ui/laurel.png'),
  compass: require('@/assets/ui/icon-compass.png'),
  hammer: require('@/assets/ui/icon-hammer.png'),
  castle: require('@/assets/ui/icon-castle.png'),
  swords: require('@/assets/ui/icon-swords.png'),
  map: require('@/assets/ui/tab-map.png'),
  mine: require('@/assets/map/gold-mine-1.png'),
  gold: require('@/assets/ui/loot-gold.png'),
};
/** The scene's shape: the kingdom card shows its top, the Keep on the hill. */
const SCENE_RATIO = 941 / 1672;
/** The gap above the kingdom figures where the Keep shows, and its middle's height in the card. */
const KINGDOM_WINDOW = 84;
const KINGDOM_WINDOW_MID = 12 + 17 + 12 + KINGDOM_WINDOW / 2;
const CREAM = UI.cream;
const GREEN = UI.good;
const CARD = UI.ink;
const TILE = UI.well;
const SERIF = FONT.title;
/** The banner art's shape (scripts/cut-ui-assets.mjs). */
const BANNER_RATIO = 314 / 368;
const fmt = new Intl.NumberFormat('en-US');
const km = (v: number) => `${v.toFixed(v < 10 ? 2 : 1)} km`;
const dateText = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });

function unlockArt(art: UnlockArt): ImageSourcePropType {
  if (art.kind === 'unit') return UNIT_THUMBS[art.id] ?? ICONS.swords;
  if (art.kind === 'building') return BUILDING_ART[art.id]?.[1] ?? ICONS.castle;
  if (art.kind === 'mines') return ICONS.mine;
  return ICONS.hammer;
}

export default function RulerScreen() {
  const { state, error } = useKingdom();
  const { ruler: me } = useRuler();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  /** The hero picker: open on a hero's page (rename) or on the list (change hero). */
  const [editing, setEditing] = useState<{ startWith?: HeroId } | null>(null);
  /** Claimed land in m², or null until it loads. */
  const [areaM2, setAreaM2] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    fetchTerritory().then(
      (t) => live && setAreaM2(t.areaM2),
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);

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
  const hero = me ? HEROES[me.hero] : null;
  const ruler = rulerProgress(state.rulerXp);
  const keep = k.buildings.keep;
  const built = PLOTS.filter((p) => k.buildings[p] > 0).length;
  const units = Object.keys(rules.units) as UnitId[];
  const owned = units.reduce((sum, id) => sum + garrisonOf(id, k), 0);
  const surge = state.surge.next;
  const today = state.today;
  const caps: Partial<Record<string, number>> = k.caps ? { gold: k.caps.goldCap, wood: k.caps.woodCap, stone: k.caps.stoneCap } : {};
  const bannerHeight = Math.round(width / BANNER_RATIO);
  const unlocks = nextUnlocks(state.rulerLevel);

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        {/* The hero on the castle terrace (the profile background); its feet fade into the page under a gentle arc. */}
        <View style={{ height: bannerHeight, overflow: 'hidden' }}>
          <Image source={me ? HERO_ART[me.hero].banner : SCENE} style={[styles.banner, { width, height: bannerHeight }]} resizeMode="cover" />
          <View style={[styles.arc, { width, height: width, top: bannerHeight - 34, borderRadius: width / 2 }]} />
        </View>

        <View style={styles.identity}>
          <View style={styles.badgeRow} accessible accessibilityLabel={`Ruler level ${state.rulerLevel}`}>
            <Image source={ICONS.laurel} style={[styles.laurel, styles.mirrored]} />
            <View style={styles.shield}>
              <Image source={ICONS.shield} style={StyleSheet.absoluteFill} />
              <Text style={styles.shieldLv}>Lv</Text>
              <Text style={styles.shieldLevel}>{state.rulerLevel}</Text>
            </View>
            <Image source={ICONS.laurel} style={styles.laurel} />
          </View>
          <Text style={styles.name} accessibilityRole="header" numberOfLines={2} adjustsFontSizeToFit>
            {me ? rulerTitle(me.name, me.hero) : 'Your Ruler'}
          </Text>
          <Text style={styles.subtitle}>{`Ruler Level ${state.rulerLevel}  •  Keep Level ${keep}`}</Text>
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
          <View style={styles.card}>
            <View style={styles.gift}>
              <Image source={HERO_ART[me.hero].card} style={styles.giftArt} resizeMode="cover" />
              <View style={styles.giftText}>
                <View style={styles.giftTitleRow}>
                  <Image source={ICONS.compass} style={styles.compass} />
                  <Text style={styles.giftTitle} numberOfLines={2} accessibilityRole="header">
                    {`The ${hero.title}’s Gift`}
                  </Text>
                </View>
                <View style={styles.pill}>
                  <Text style={styles.pillText} numberOfLines={1} adjustsFontSizeToFit>
                    {hero.ability}
                  </Text>
                </View>
                <Text style={styles.giftDetail}>{hero.detail}</Text>
              </View>
            </View>
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setEditing({ startWith: me.hero })}
                hitSlop={6}
                style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
                <Text style={styles.actionText}>✎  Rename</Text>
              </Pressable>
              <View style={styles.actionDivider} />
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: !me.canChangeHero }}
                accessibilityHint={me.canChangeHero ? 'You can change your hero once a season' : `Next change on ${dateText(me.nextHeroChangeOn)}`}
                disabled={!me.canChangeHero}
                onPress={() => setEditing({})}
                hitSlop={6}
                style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
                <Text style={[styles.actionText, !me.canChangeHero && styles.actionOff]}>⇄  Change hero</Text>
              </Pressable>
            </View>
            {!me.canChangeHero && <Text style={styles.actionNote}>{`Next hero change: ${dateText(me.nextHeroChangeOn)}`}</Text>}
          </View>
        )}

        <DeedsLink />

        <Section title="Today's walk" theme="walk">
          <View style={[styles.row, styles.gap]}>
            <Tile label="New ground" value={km(today.newGroundKm)} note={`+${fmt.format(Math.round(today.newGroundXp))} XP`} />
            <Tile label="Own land" value={km(today.usualPaidKm)} note={`of ${km(today.usualCapKm)} paid`} />
          </View>
          {state.week && <Text style={[styles.body, styles.weekGoal]}>{weekGoalLine(state.week)}</Text>}
        </Section>

        <Section title="This Sunday's surge" theme="surge">
          {surge.notYet ? (
            <Text style={styles.body}>Your first surge comes next week. Build Walls and train Pikemen before then.</Text>
          ) : (
            <View style={styles.surge}>
              <View style={[styles.row, styles.vsRow]}>
                <Tile label="The Mist" value={fmt.format(Math.round(surge.strength))} note="strength" />
                <Text style={styles.vs}>vs</Text>
                <Tile label="Your walls" value={fmt.format(Math.round(surge.defense))} note="defense" />
              </View>
              <Text style={[styles.verdict, { color: surge.defense >= surge.strength ? GREEN : UI.ember }]}>
                {surge.defense >= surge.strength ? 'Holding' : 'At risk'}
              </Text>
            </View>
          )}
        </Section>

        <Section title="Your kingdom" theme="kingdom">
          <View style={styles.kingdomWindow} />
          <View style={[styles.row, styles.gap]}>
            <Stat icon={ICONS.castle} label="Keep" value={`Lv ${keep}`} />
            <Stat icon={ICONS.hammer} label="Buildings" value={String(built)} />
            <Stat icon={ICONS.swords} label="Garrison" value={fmt.format(owned)} />
            <Stat icon={ICONS.map} label="Territory" value={areaM2 === null ? '–' : `${(areaM2 / 1e6).toFixed(areaM2 < 1e7 ? 1 : 0)} km²`} />
          </View>
        </Section>

        <Section title="Treasury" theme="treasury">
          {RESOURCES.map((r) => (
            <View
              key={r.key}
              style={styles.resource}
              accessible
              accessibilityLabel={`${r.label}: ${fmt.format(state.resources[r.key])}${caps[r.key] ? ` of ${fmt.format(caps[r.key]!)}` : ''}`}>
              <Image source={r.icon} style={styles.resourceIcon} />
              <Text style={styles.resourceLabel}>{r.label}</Text>
              <Text style={styles.resourceValue}>
                {fmt.format(state.resources[r.key])}
                {caps[r.key] ? <Text style={styles.cap}>{` / ${fmt.format(caps[r.key]!)}`}</Text> : null}
              </Text>
            </View>
          ))}
        </Section>

        {unlocks.length > 0 && (
          <Section title="Next unlocks">
            <View style={styles.row}>
              {unlocks.map((u, i) => {
                const first = u.entries[0];
                const more = u.entries.length - 1;
                const note = [first.note, more > 0 ? `+${more} more` : null].filter(Boolean).join(' · ');
                return (
                  <View key={u.level} style={styles.unlockWrap}>
                    {i > 0 && <Text style={styles.chevron}>›</Text>}
                    <View style={styles.unlock} accessible accessibilityLabel={`Ruler level ${u.level}: ${u.items.join(', ')}`}>
                      <View style={styles.lvPill}>
                        <Text style={styles.lvPillText}>{`Lv ${u.level}`}</Text>
                      </View>
                      <Image
                        source={unlockArt(first.art)}
                        style={[styles.unlockArt, first.art.kind === 'unit' && styles.unlockArtRound]}
                        resizeMode={first.art.kind === 'unit' ? 'cover' : 'contain'}
                      />
                      <Text style={styles.unlockName} numberOfLines={2}>
                        {first.name}
                      </Text>
                      {note ? (
                        <Text style={styles.unlockNote} numberOfLines={2}>
                          {note}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          </Section>
        )}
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

/** A section's look: plain, or painted with its own art behind it. */
type Theme = 'walk' | 'surge' | 'kingdom' | 'treasury';

function Section({ title, theme, children }: { title: string; theme?: Theme; children: ReactNode }) {
  return (
    <View style={[styles.card, theme && THEMES[theme]]}>
      {theme && <Backdrop theme={theme} />}
      <View style={styles.titleRow}>
        <Text
          style={[
            styles.sectionTitle,
            theme === 'kingdom' && styles.titleOverArt,
          ]}>
          {title.toUpperCase()}
        </Text>
        {/* The section's emblem by its name, overhanging so the card stays its height. */}
        {theme === 'walk' && <Image source={ICONS.compass} style={styles.compassEmblem} resizeMode="contain" />}
        {theme === 'treasury' && <Image source={ICONS.gold} style={styles.goldHeap} resizeMode="contain" />}
      </View>
      {children}
    </View>
  );
}

const MEDAL_RANK = { bronze: 1, silver: 2, gold: 3 } as const;

/**
 * The way to the Deeds screen: a medal (a deed ready to claim, else the best medal won), how many
 * tiers wait to be claimed, and how many are earned.
 */
function DeedsLink() {
  const { deeds } = useDeeds();
  const views = deeds ? deedViews(deeds) : [];
  const counts = deeds ? deedCounts(deeds) : null;
  const rank = (v: DeedView) => (v.medal ? MEDAL_RANK[v.medal] : 0);
  const featured = views.find((v) => v.claimable) ?? views.reduce<DeedView | null>((best, v) => (!best || rank(v) > rank(best) ? v : best), null);
  const ready = counts?.ready ?? 0;
  const line = !counts
    ? 'Long goals in bronze, silver and gold'
    : ready > 0
      ? `${ready} ready to claim · ${counts.claimed} of ${counts.total} earned`
      : `${counts.claimed} of ${counts.total} earned`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Deeds: ${line}`}
      onPress={() => router.push('/deeds')}
      style={({ pressed }) => [styles.card, ready > 0 && styles.deedsReady, pressed && styles.pressed]}>
      <View style={styles.deedsRow}>
        <DeedMedal deed={featured?.deed.id ?? 'longRoad'} medal={featured?.medal ?? null} size={48} />
        <View style={styles.deedsText}>
          <Text style={styles.sectionTitle}>DEEDS</Text>
          <Text style={[styles.body, ready > 0 && styles.deedsReadyText]}>{line}</Text>
        </View>
        <Text style={styles.deedsChevron}>›</Text>
      </View>
    </Pressable>
  );
}

/** The art behind a themed section; it never takes a tap. */
function Backdrop({ theme }: { theme: Theme }) {
  const { width } = useWindowDimensions();
  if (theme === 'kingdom') {
    // The castle view with the Keep on its hill in the window above the figures (the card is
    // the screen's width less its margins; the Keep stands about 290 px down the 941 px art).
    const artWidth = width - 24;
    const scale = artWidth / 941;
    return (
      <View style={styles.backdrop}>
        <Image
          source={SCENE}
          style={[styles.kingdomArt, { width: artWidth, height: Math.round(artWidth / SCENE_RATIO), top: Math.round(KINGDOM_WINDOW_MID - 290 * scale) }]}
          resizeMode="cover"
        />
        <View style={styles.kingdomShade} />
        <View style={styles.kingdomTitleShade} />
      </View>
    );
  }
  return null;
}

/** A kingdom figure: its icon, label and value, stacked so four fit across a phone. */
function Stat({ icon, label, value }: { icon: ImageSourcePropType; label: string; value: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Image source={icon} style={styles.statIcon} resizeMode="contain" />
      <Text style={styles.statLabel} numberOfLines={1} adjustsFontSizeToFit>
        {label}
      </Text>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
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

const THEMES = StyleSheet.create({
  walk: {},
  surge: {},
  kingdom: { borderColor: UI.goldLine },
  treasury: {},
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: UI.night },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  error: { color: '#fff', backgroundColor: UI.ember, borderRadius: 8, padding: 10 },
  pressed: { opacity: 0.7 },
  back: {
    position: 'absolute',
    left: 12,
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: UI.panel,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    justifyContent: 'center',
  },
  backText: { color: UI.text, fontSize: 16, fontWeight: '700' },
  banner: { position: 'absolute', top: 0, left: 0 },
  // A circle stretched wide: its top edge is the arc where the banner meets the page.
  arc: {
    position: 'absolute',
    left: 0,
    backgroundColor: UI.ink,
    borderWidth: 1.5,
    borderColor: UI.line,
    transform: [{ scaleX: 2.6 }],
  },

  identity: { alignItems: 'center', marginTop: -56, paddingHorizontal: 16 },
  badgeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  laurel: { width: 26, height: 40, marginBottom: 2 },
  mirrored: { transform: [{ scaleX: -1 }] },
  shield: { width: 52, height: 60, alignItems: 'center', paddingTop: 7 },
  shieldLv: { color: CREAM, fontSize: 13, fontWeight: '700', lineHeight: 15 },
  shieldLevel: { color: CREAM, fontSize: 22, fontWeight: '800', lineHeight: 26, fontVariant: ['tabular-nums'] },
  name: {
    color: CREAM,
    fontFamily: SERIF,
    fontSize: 30,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 6,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 4,
    textShadowOffset: { width: 0, height: 1 },
  },
  subtitle: { color: UI.gold, fontSize: 16, fontWeight: '700', marginTop: 4 },
  xpTrack: {
    alignSelf: 'stretch',
    marginTop: 14,
    marginHorizontal: 28,
    height: 12,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: UI.line,
    backgroundColor: UI.well,
    overflow: 'hidden',
  },
  xpFill: { height: '100%', minWidth: 4, borderRadius: 6, backgroundColor: UI.gold },
  xpText: { color: UI.muted, fontSize: 14, fontWeight: '600', marginTop: 8 },

  card: {
    marginTop: 14,
    marginHorizontal: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: UI.line,
    backgroundColor: CARD,
    gap: 12,
    overflow: 'hidden',
  },
  sectionTitle: { color: UI.goldText, fontSize: 13, fontWeight: '800', letterSpacing: 1.5 },
  titleOverArt: { color: UI.cream, textShadowColor: 'rgba(0,0,0,0.85)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  backdrop: { ...StyleSheet.absoluteFill, pointerEvents: 'none' },
  compassEmblem: { width: 30, height: 30, marginVertical: -8 },
  kingdomArt: { position: 'absolute', left: 0 },
  kingdomShade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(12,16,36,0.18)' },
  kingdomTitleShade: { position: 'absolute', top: 0, left: 0, right: 0, height: 40, backgroundColor: 'rgba(12,16,36,0.4)' },
  kingdomWindow: { height: KINGDOM_WINDOW },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  goldHeap: { width: 56, height: 56, marginVertical: -20 },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  gap: { gap: 8 },

  gift: { flexDirection: 'row', gap: 12 },
  giftArt: { width: 84, height: 112, borderRadius: 8, borderWidth: 1.5, borderColor: UI.goldLine },
  giftText: { flex: 1, gap: 8 },
  giftTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  compass: { width: 26, height: 26 },
  giftTitle: { flex: 1, color: CREAM, fontFamily: SERIF, fontSize: 19, fontWeight: '700' },
  pill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: UI.gold,
    backgroundColor: 'rgba(232,178,58,0.16)',
  },
  pillText: { color: UI.cream, fontSize: 16, fontWeight: '800' },
  giftDetail: { color: UI.text, fontSize: 14, lineHeight: 19 },
  actions: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: UI.lineSoft, paddingTop: 10 },
  action: { flex: 1, alignItems: 'center', paddingVertical: 4 },
  actionDivider: { width: 1, height: 22, backgroundColor: UI.line },
  actionText: { color: CREAM, fontSize: 15, fontWeight: '700' },
  actionOff: { opacity: 0.4 },
  actionNote: { color: UI.muted, fontSize: 12, textAlign: 'center', marginTop: -4 },

  deedsReady: { borderColor: UI.goldLine },
  deedsRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  deedsText: { flex: 1, gap: 4 },
  deedsReadyText: { color: UI.gold },
  deedsChevron: { color: UI.gold, fontSize: 28, fontWeight: '700', lineHeight: 30 },

  unlockWrap: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  chevron: { color: UI.gold, fontSize: 18, fontWeight: '800', marginHorizontal: 1 },
  unlock: {
    flex: 1,
    alignSelf: 'stretch',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: UI.line,
    backgroundColor: TILE,
    paddingHorizontal: 4,
    paddingTop: 6,
    paddingBottom: 8,
    alignItems: 'center',
    gap: 5,
  },
  lvPill: { paddingHorizontal: 10, paddingVertical: 1, borderRadius: 10, borderWidth: 1, borderColor: UI.goldLine, backgroundColor: UI.action },
  lvPillText: { color: CREAM, fontSize: 13, fontWeight: '800' },
  unlockArt: { width: 40, height: 40 },
  unlockArtRound: { borderRadius: 8, borderWidth: 1, borderColor: UI.goldLine },
  unlockName: { color: CREAM, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  unlockNote: { color: UI.muted, fontSize: 11, textAlign: 'center', marginTop: -4 },

  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: UI.line,
    backgroundColor: UI.panel,
  },
  statIcon: { width: 26, height: 26, marginBottom: 2 },
  statLabel: { color: UI.muted, fontSize: 12, fontWeight: '600' },
  statValue: { color: CREAM, fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'] },

  tile: {
    flexGrow: 1,
    flexBasis: '30%',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: UI.lineSoft,
    backgroundColor: UI.well,
    alignItems: 'center',
  },
  tileLabel: { color: UI.goldText, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  tileValue: { color: CREAM, fontSize: 19, fontWeight: '800', fontVariant: ['tabular-nums'], marginTop: 2 },
  tileNote: { color: UI.muted, fontSize: 11, fontWeight: '600' },
  body: { color: UI.text, fontSize: 14, fontWeight: '600' },
  weekGoal: { marginTop: 10, textAlign: 'center' },
  surge: { gap: 8, alignItems: 'stretch' },
  vsRow: { alignItems: 'center', gap: 8 },
  vs: { color: UI.muted, fontFamily: SERIF, fontSize: 16, fontWeight: '700', fontStyle: 'italic' },
  verdict: { fontSize: 18, fontWeight: '800', textAlign: 'center' },
  resource: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  resourceIcon: { width: 32, height: 32 },
  resourceLabel: { flex: 1, color: UI.muted, fontSize: 14, fontWeight: '600' },
  resourceValue: { color: UI.text, fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  cap: { color: UI.muted, fontSize: 13, fontWeight: '600' },
});
