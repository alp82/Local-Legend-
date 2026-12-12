// The Ruler screen, opened from the portrait in the top bar: the Ruler and their kingdom at a
// glance, and a record of their adventures. From the top:
// - the hero on the left over their landscape, and beside them the level shield in its laurels,
//   "<name> the <title>", Ruler and Keep levels, and XP to the next level;
// - the hero's gift (rename any time, change the hero once a season);
// - the way to the Deeds (app/deeds.tsx), with how many tiers wait to be claimed;
// - this week's walk against the next weekly goal, and the journey so far (km walked, land
//   discovered, chests found);
// - this Sunday's surge: the Mist's strength against your defense, how much is missing, and a way
//   to the Walls;
// - the kingdom (Keep, buildings, garrison, territory) over the castle view;
// - the treasury: each resource against its storage, and what arrives each day without walking;
// - the next three Ruler levels' unlocks.
// Everything comes from the server's kingdom state, get_ruler_stats, get_deeds and the rules;
// nothing here is spent.

import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  type ImageSourcePropType,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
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
import { FONT, RADIUS, UI } from '@/components/theme';
import { unitArt } from '@/components/unit-art';
import { useDeeds } from '@/hooks/use-deeds';
import { useKingdom } from '@/hooks/use-kingdom';
import { useRuler } from '@/hooks/use-ruler';
import { deedCounts, type DeedView, deedViews } from '@/lib/deeds';
import { hapticsOn, playSound, setHapticsOn, setSoundOn, soundOn, tap } from '@/lib/feedback';
import { acres } from '@/lib/format';
import { HEROES, type HeroId, rulerTitle } from '@/lib/heroes';
import { PLOTS } from '@/lib/kingdomApi';
import { nextUnlocks, type UnlockArt } from '@/lib/ruler';
import { fetchRulerStats, type RulerStats } from '@/lib/rulerApi';
import { rulerProgress } from '@/lib/rulerLevel';
import { rules, type UnitId } from '@/lib/rules.generated';
import { fetchTerritory } from '@/lib/territoryApi';
import { garrisonOf } from '@/lib/units';

const SCENE = require('@/assets/kingdom/scene.jpg');
const MIST = require('@/assets/overlays/mist-clouds.png');
const ICONS = {
  shield: require('@/assets/ui/level-shield.png'),
  laurel: require('@/assets/ui/laurel.png'),
  compass: require('@/assets/ui/icon-compass.png'),
  hammer: require('@/assets/ui/icon-hammer.png'),
  castle: require('@/assets/ui/icon-castle.png'),
  swords: require('@/assets/ui/icon-swords.png'),
  defense: require('@/assets/ui/icon-shield.png'),
  calendar: require('@/assets/ui/icon-calendar.png'),
  coins: require('@/assets/ui/icon-coins.png'),
  map: require('@/assets/ui/tab-map.png'),
  chest: require('@/assets/map/cache-chest.png'),
  mine: require('@/assets/map/gold-mine-1.png'),
  gold: require('@/assets/ui/loot-gold.png'),
};
/** The scene's shape: the kingdom card shows its top, the Keep on the hill. */
const SCENE_RATIO = 941 / 1672;
/** The gap above the kingdom figures where the Keep shows, and its middle's height in the card. */
const KINGDOM_WINDOW = 64;
const KINGDOM_WINDOW_MID = 12 + 22 + 8 + KINGDOM_WINDOW / 2;
/** The banner art's shape (scripts/cut-ui-assets.mjs). */
const BANNER_RATIO = 314 / 368;
/** The banner is drawn this many screens wide, so the hero (in its middle) stands on the left. */
const BANNER_SCALE = 1.5;
/** Where the hero's middle lands, as a share of the screen's width. */
const HERO_AT = 0.27;
/** The header's fade into the page: strips from top to bottom, each a little more opaque. */
const FADE = [0.06, 0.12, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.88, 0.95];
const CREAM = UI.cream;
const SERIF = FONT.title;
const fmt = new Intl.NumberFormat('en-US');
const km = (v: number) => `${v.toFixed(1)} km`;
const area = acres;
const dateText = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });

function unlockArt(art: UnlockArt): ImageSourcePropType {
  if (art.kind === 'unit') return unitArt(art.id, art.tier ?? 1).thumb;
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
  /** Income and the all-time record, or null until they load. */
  const [stats, setStats] = useState<RulerStats | null>(null);

  useEffect(() => {
    let live = true;
    fetchTerritory().then(
      (t) => live && setAreaM2(t.areaM2),
      () => {},
    );
    fetchRulerStats().then(
      (s) => live && setStats(s),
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
      <Text style={styles.backText}>‹</Text>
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
  const built = PLOTS.filter((p) => (k.buildings[p] ?? 0) > 0).length;
  const units = Object.keys(rules.units) as UnitId[];
  const owned = units.reduce((sum, id) => sum + garrisonOf(id, k), 0);
  const surge = state.surge.next;
  const caps: Partial<Record<string, number>> = k.caps ? { gold: k.caps.goldCap, wood: k.caps.woodCap, stone: k.caps.stoneCap } : {};
  const unlocks = nextUnlocks(state.rulerLevel);

  // The header: the banner drawn wide so the hero stands on the left, cut to the hero's upper half.
  const headerH = Math.round(width * 0.7) + insets.top;
  const bannerW = width * BANNER_SCALE;
  const bannerH = bannerW / BANNER_RATIO;

  // This week's walk against the next weekly goal (or the last one, when all are reached).
  const week = state.week;
  const goal = week ? (week.goals.find((g) => !g.done) ?? week.goals[week.goals.length - 1]) : null;
  const weekShare = week && goal ? Math.min(1, week.km / goal.km) : 0;
  const allGoals = !!week && week.goals.every((g) => g.done);
  const walkedToday = state.today.newGroundKm + state.today.usualKm;

  const holding = surge.defense >= surge.strength;
  const missing = Math.max(0, Math.ceil(surge.strength - surge.defense));

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <View style={{ height: headerH, overflow: 'hidden' }}>
          <Image
            source={me ? HERO_ART[me.hero].banner : SCENE}
            style={me ? { position: 'absolute', width: bannerW, height: bannerH, left: width * HERO_AT - bannerW / 2, top: insets.top - bannerH * 0.06 } : [StyleSheet.absoluteFill, { width, height: headerH }]}
            resizeMode="cover"
          />
          {/* A fade into the page at the bottom. */}
          {FADE.map((o, i) => (
            <View key={o} style={[styles.fade, { bottom: (FADE.length - 1 - i) * 6, height: 6, opacity: o }]} />
          ))}
          <View style={[styles.identity, { left: width * 0.42, top: insets.top + 10 }]}>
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
            <Text style={styles.subtitle} numberOfLines={1} adjustsFontSizeToFit>{`Ruler Level ${state.rulerLevel}  •  Keep Level ${keep}`}</Text>
            <Bar share={ruler.fraction} style={styles.xpBar} label={ruler.levelSpan === null ? 'Top level' : `${ruler.intoLevel} of ${ruler.levelSpan} XP to level ${ruler.level + 1}`} />
            <Text style={styles.xpText}>
              {ruler.levelSpan === null
                ? `${fmt.format(state.rulerXp)} XP · top level`
                : `${fmt.format(ruler.intoLevel)} / ${fmt.format(ruler.levelSpan)} XP to level ${ruler.level + 1}`}
            </Text>
          </View>
        </View>

        {me && hero && (
          <View style={[styles.card, styles.giftCard]}>
            <View style={styles.giftRow}>
              <View style={styles.giftLeft}>
                <View style={styles.emblem}>
                  <Image source={ICONS.compass} style={styles.emblemIcon} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.giftTitle} numberOfLines={2} accessibilityRole="header">
                    {`The ${hero.title}’s Gift`}
                  </Text>
                  <View style={styles.pill}>
                    <Text style={styles.pillText} numberOfLines={1} adjustsFontSizeToFit>
                      {hero.ability}
                    </Text>
                  </View>
                </View>
              </View>

              <Text style={styles.giftDetail}>{hero.detail}</Text>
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
                <Text style={[styles.actionText, !me.canChangeHero && styles.actionOff]}>
                  {me.canChangeHero ? '⇄  Change hero' : `⇄  Change hero on ${dateText(me.nextHeroChangeOn)}`}
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        <DeedsLink />

        {/* This week's walk, and the journey so far. */}
        <View style={[styles.card, styles.split]}>
          <View style={styles.half}>
            <Title icon={ICONS.calendar} text="This Week’s Walk" />
            <View style={styles.spread}>
              {week && goal ? (
                <Text style={styles.big} accessibilityLabel={`${km(week.km)} of the ${goal.km} km goal`}>
                  {km(week.km)}
                  <Text style={styles.bigOf}>{` / ${goal.km.toFixed(1)} km`}</Text>
                </Text>
              ) : (
                <Text style={styles.big}>{km(walkedToday)}</Text>
              )}
              <Text style={styles.note}>{`Today ${km(walkedToday)}`}</Text>
            </View>
            {week && goal ? (
              <>
                <Bar share={weekShare} thin />
                <Text style={styles.note}>{allGoals ? 'Every weekly goal reached' : `+${fmt.format(goal.xp)} XP at ${goal.km} km`}</Text>
              </>
            ) : null}
          </View>
          <View style={styles.vDivider} />
          <View style={[styles.half, styles.journey]}>
            <Title icon={ICONS.map} text="Your Journey" />
            <View style={styles.journeyRow}>
              <Figure icon={ICONS.compass} value={stats ? km(stats.totalKm) : '–'} label="Walked" />
              <Figure icon={ICONS.map} value={stats ? area(stats.discoveredM2) : '–'} label="Discovered" />
              <Figure icon={ICONS.chest} value={stats ? fmt.format(stats.chestsFound) : '–'} label="Chests" />
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <Image source={MIST} style={styles.mist} resizeMode="cover" />
          <Title icon={ICONS.swords} text="This Sunday’s Surge" />
          {surge.notYet ? (
            <Text style={styles.body}>Your first surge comes next week. Build Walls and train Pikemen before then.</Text>
          ) : (
            <>
              <View style={styles.surgeRow}>
                <View style={styles.versus} accessible accessibilityLabel={`The Mist: strength ${Math.round(surge.strength)}`}>
                  <Image source={ICONS.swords} style={styles.versusIcon} />
                  <View>
                    <Text style={styles.versusLabel}>The Mist</Text>
                    <Text style={styles.versusValue}>{fmt.format(Math.round(surge.strength))}</Text>
                  </View>
                </View>
                <Text style={styles.vs}>vs</Text>
                <View style={styles.versus} accessible accessibilityLabel={`Your defense: ${Math.round(surge.defense)}`}>
                  <View>
                    <Text style={styles.versusLabel}>Your Walls</Text>
                    <Text style={styles.versusValue}>{fmt.format(Math.round(surge.defense))}</Text>
                  </View>
                  <Image source={ICONS.defense} style={styles.versusIcon} />
                </View>
              </View>
              <View style={styles.surgeFoot}>
                <View style={[styles.verdict, holding ? styles.verdictGood : styles.verdictBad]}>
                  <Text style={styles.verdictText}>{holding ? '✓ Holding' : '⚠ At risk'}</Text>
                </View>
                <Text style={styles.surgeNote} numberOfLines={2}>
                  {holding ? 'Your defense would hold this Sunday.' : `${fmt.format(missing)} more defense needed`}
                </Text>
                {!holding && (
                  <Pressable
                    accessibilityRole="link"
                    accessibilityHint="Opens the kingdom, where the Walls and Barracks raise your defense"
                    onPress={() => router.navigate('/kingdom')}
                    hitSlop={8}
                    style={({ pressed }) => pressed && styles.pressed}>
                    <Text style={styles.link}>Improve ›</Text>
                  </Pressable>
                )}
              </View>
            </>
          )}
        </View>

        <View style={[styles.card, styles.kingdomCard]}>
          <KingdomArt />
          <Title icon={ICONS.castle} text="Your Kingdom" overArt />
          <View style={{ height: KINGDOM_WINDOW }} />
          <View style={styles.statRow}>
            <Stat icon={ICONS.castle} label="Keep" value={`Lv ${keep}`} />
            <Stat icon={ICONS.hammer} label="Buildings" value={String(built)} />
            <Stat icon={ICONS.swords} label="Garrison" value={fmt.format(owned)} />
            <Stat icon={ICONS.map} label="Territory" value={areaM2 === null ? '–' : area(areaM2)} />
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.treasuryHead}>
            <View style={styles.flex}>
              <Title icon={ICONS.gold} text="Treasury" />
            </View>
            <Text style={[styles.colHead, styles.colAmount]}>Stored</Text>
            <Text style={[styles.colHead, styles.colIncome]}>A day</Text>
          </View>
          {RESOURCES.map((r, i) => {
            const have = state.resources[r.key];
            const cap = caps[r.key];
            const income = stats?.incomePerDay[r.key] ?? 0;
            return (
              <View
                key={r.key}
                style={[styles.resource, i > 0 && styles.resourceLine]}
                accessible
                accessibilityLabel={`${r.label}: ${fmt.format(have)}${cap ? ` of ${fmt.format(cap)}` : ''}${income > 0 ? `, plus ${fmt.format(income)} a day` : ''}`}>
                <Image source={r.icon} style={styles.resourceIcon} />
                <Text style={styles.resourceLabel}>{r.label}</Text>
                <View style={styles.resourceBar}>{cap ? <Bar share={have / cap} thin /> : null}</View>
                <Text style={[styles.resourceValue, styles.colAmount]} numberOfLines={1} adjustsFontSizeToFit>
                  {fmt.format(have)}
                  {cap ? <Text style={styles.cap}>{` / ${fmt.format(cap)}`}</Text> : null}
                </Text>
                <View style={styles.colIncome}>
                  {income > 0 ? (
                    <View style={styles.incomePill}>
                      <Text style={styles.incomeText} numberOfLines={1} adjustsFontSizeToFit>{`+${fmt.format(Math.round(income))}`}</Text>
                    </View>
                  ) : (
                    <Text style={styles.noIncome}>—</Text>
                  )}
                </View>
              </View>
            );
          })}
          <Text style={styles.treasuryNote}>A day: the Keep’s tax and your mines. Crystal and gems come from walking.</Text>
        </View>

        {unlocks.length > 0 && (
          <View style={styles.card}>
            <Title text="Next Unlocks" lock />
            <View style={styles.unlockRow}>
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
          </View>
        )}

        <FeelCard />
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

/** Sounds and vibration for the reward moments, each on or off (lib/feedback.ts). */
function FeelCard() {
  const [sound, setSound] = useState(soundOn);
  const [haptics, setHaptics] = useState(hapticsOn);
  return (
    <View style={styles.card}>
      <Title text="Sound & Feel" />
      <View style={styles.feelRow}>
        <Text style={styles.body}>Sounds for chests, battles and deeds</Text>
        <Switch
          accessibilityLabel="Sounds"
          value={sound}
          onValueChange={(on) => {
            setSoundOn(on);
            setSound(on);
            if (on) playSound('chestGold');
          }}
          trackColor={{ true: UI.gold, false: UI.raised }}
          thumbColor={UI.cream}
        />
      </View>
      <View style={styles.feelRow}>
        <Text style={styles.body}>Vibration</Text>
        <Switch
          accessibilityLabel="Vibration"
          value={haptics}
          onValueChange={(on) => {
            setHapticsOn(on);
            setHaptics(on);
            if (on) tap();
          }}
          trackColor={{ true: UI.gold, false: UI.raised }}
          thumbColor={UI.cream}
        />
      </View>
      <Text style={styles.note}>Sounds play alongside your own music and stay quiet when your phone is on silent.</Text>
    </View>
  );
}

/** A card's title: its icon and the words in the serif. */
function Title({ text, icon, overArt, lock }: { text: string; icon?: ImageSourcePropType; overArt?: boolean; lock?: boolean }) {
  return (
    <View style={styles.titleRow}>
      {icon ? <Image source={icon} style={styles.titleIcon} resizeMode="contain" /> : null}
      {lock ? <Text style={styles.titleGlyph}>🔒</Text> : null}
      <Text style={[styles.title, overArt && styles.titleOverArt]} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>
        {text}
      </Text>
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
        <DeedMedal deed={featured?.deed.id ?? 'longRoad'} medal={featured?.medal ?? null} size={40} />
        <View style={styles.deedsText}>
          <Title text="Deeds" />
          <Text style={[styles.body, ready > 0 && styles.deedsReadyText]}>{line}</Text>
        </View>
        <Text style={styles.deedsChevron}>›</Text>
      </View>
    </Pressable>
  );
}

/** A gold bar on a dark track. */
function Bar({ share, thin, style, label }: { share: number; thin?: boolean; style?: object; label?: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, share)) * 100);
  return (
    <View style={[styles.track, thin && styles.trackThin, style]} accessible={!!label} accessibilityLabel={label}>
      <View style={[styles.fill, { width: `${pct}%` }]} />
    </View>
  );
}

/** One of the journey's figures: its icon, the number, and what it counts. */
function Figure({ icon, value, label }: { icon: ImageSourcePropType; value: string; label: string }) {
  return (
    <View style={styles.figure} accessible accessibilityLabel={`${label}: ${value}`}>
      <Image source={icon} style={styles.figureIcon} resizeMode="contain" />
      <Text style={styles.figureValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.figureLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** The castle view behind the kingdom card, the Keep on its hill in the window above the figures. */
function KingdomArt() {
  const { width } = useWindowDimensions();
  // The card is the screen's width less its margins; the Keep stands about 290 px down the 941 px art.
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

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: UI.night },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  error: { color: '#fff', backgroundColor: UI.ember, borderRadius: 8, padding: 10 },
  pressed: { opacity: 0.7 },
  flex: { flex: 1 },
  back: {
    position: 'absolute',
    left: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: UI.panel,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: { color: UI.cream, fontSize: 28, fontWeight: '600', marginTop: -3, marginLeft: -2 },

  fade: { position: 'absolute', left: 0, right: 0, backgroundColor: UI.night },
  identity: {
    position: 'absolute',
    right: 12,
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 8,
    borderRadius: RADIUS.card,
    backgroundColor: 'rgba(8,23,46,0.62)',
  },
  badgeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  laurel: { width: 20, height: 30, marginBottom: 2 },
  mirrored: { transform: [{ scaleX: -1 }] },
  shield: { width: 42, height: 49, alignItems: 'center', paddingTop: 5 },
  shieldLv: { color: CREAM, fontSize: 12, fontWeight: '700', lineHeight: 14 },
  shieldLevel: { color: CREAM, fontSize: 18, fontWeight: '800', lineHeight: 21, fontVariant: ['tabular-nums'] },
  name: {
    color: CREAM,
    fontFamily: SERIF,
    fontSize: 21,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 4,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowRadius: 5,
    textShadowOffset: { width: 0, height: 1 },
  },
  subtitle: {
    color: UI.gold,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowRadius: 4,
  },
  xpBar: { alignSelf: 'stretch', marginTop: 8 },
  xpText: {
    color: UI.text,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowRadius: 4,
  },

  card: {
    marginTop: 10,
    marginHorizontal: 12,
    padding: 12,
    borderRadius: RADIUS.card,
    borderWidth: 1.5,
    borderColor: UI.line,
    backgroundColor: UI.ink,
    gap: 8,
    overflow: 'hidden',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  titleIcon: { width: 22, height: 22 },
  titleGlyph: { fontSize: 15 },
  title: { flexShrink: 1, color: CREAM, fontFamily: SERIF, fontSize: 17, fontWeight: '700' },
  titleOverArt: { textShadowColor: 'rgba(0,0,0,0.9)', textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
  body: { color: UI.text, fontSize: 13, fontWeight: '600', lineHeight: 18 },
  note: { color: UI.muted, fontSize: 12, fontWeight: '600' },
  feelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44 },

  track: { height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: UI.line, backgroundColor: UI.well, overflow: 'hidden' },
  trackThin: { height: 8, borderWidth: 1 },
  fill: { height: '100%', minWidth: 3, borderRadius: 6, backgroundColor: UI.gold },

  giftCard: { marginTop: 0, borderColor: UI.goldLine },
  giftRow: { gap: 8 },
  giftLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  emblem: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: UI.well,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emblemIcon: { width: 24, height: 24 },
  giftTitle: { color: CREAM, fontFamily: SERIF, fontSize: 17, fontWeight: '700' },
  pill: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
    borderWidth: 1.5,
    borderColor: UI.gold,
    backgroundColor: 'rgba(232,178,58,0.16)',
  },
  pillText: { color: UI.cream, fontSize: 12, fontWeight: '800' },

  giftDetail: { color: UI.text, fontSize: 12, lineHeight: 17 },
  actions: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: UI.lineSoft, paddingTop: 6 },
  action: { flex: 1, alignItems: 'center', paddingVertical: 2 },
  actionDivider: { width: 1, height: 18, backgroundColor: UI.line },
  actionText: { color: CREAM, fontSize: 13, fontWeight: '700' },
  actionOff: { opacity: 0.45 },

  deedsReady: { borderColor: UI.goldLine },
  deedsRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  deedsText: { flex: 1, gap: 4 },
  deedsReadyText: { color: UI.goldText },
  deedsChevron: { color: UI.gold, fontSize: 24, fontWeight: '700', lineHeight: 26 },

  split: { gap: 8 },
  half: { gap: 6 },
  journey: {},
  vDivider: { height: 1, backgroundColor: UI.lineSoft },
  big: { color: CREAM, fontSize: 19, fontWeight: '800', fontVariant: ['tabular-nums'] },
  spread: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  bigOf: { color: UI.muted, fontSize: 13, fontWeight: '700' },
  journeyRow: { flexDirection: 'row', gap: 4 },
  figure: { flex: 1, alignItems: 'center', gap: 2 },
  figureIcon: { width: 24, height: 24 },
  figureValue: { color: CREAM, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  figureLabel: { color: UI.muted, fontSize: 11, fontWeight: '600' },

  mist: { ...StyleSheet.absoluteFill, width: '100%', height: '100%', opacity: 0.22 },
  surgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  versus: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 6,
    borderRadius: RADIUS.box,
    borderWidth: 1,
    borderColor: UI.line,
    backgroundColor: UI.well,
  },
  versusIcon: { width: 24, height: 24 },
  versusLabel: { color: UI.goldText, fontSize: 11, fontWeight: '800', textAlign: 'center' },
  versusValue: { color: CREAM, fontSize: 19, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'] },
  vs: { color: UI.muted, fontFamily: SERIF, fontSize: 14, fontWeight: '700', fontStyle: 'italic' },
  surgeFoot: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  verdict: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: RADIUS.pill, borderWidth: 1.5 },
  verdictGood: { backgroundColor: 'rgba(140,224,138,0.16)', borderColor: UI.good },
  verdictBad: { backgroundColor: 'rgba(217,87,59,0.85)', borderColor: UI.bad },
  verdictText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  surgeNote: { flex: 1, color: UI.text, fontSize: 12, fontWeight: '600' },
  link: { color: UI.goldText, fontSize: 13, fontWeight: '800' },

  kingdomCard: { borderColor: UI.goldLine },
  backdrop: { ...StyleSheet.absoluteFill, pointerEvents: 'none' },
  kingdomArt: { position: 'absolute', left: 0 },
  kingdomShade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(12,16,36,0.15)' },
  kingdomTitleShade: { position: 'absolute', top: 0, left: 0, right: 0, height: 42, backgroundColor: 'rgba(12,16,36,0.4)' },
  statRow: { flexDirection: 'row', gap: 8 },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 1,
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: RADIUS.box,
    borderWidth: 1,
    borderColor: UI.line,
    backgroundColor: UI.panel,
  },
  statIcon: { width: 20, height: 20, marginBottom: 2 },
  statLabel: { color: UI.muted, fontSize: 11, fontWeight: '600' },
  statValue: { color: CREAM, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },

  treasuryHead: { flexDirection: 'row', alignItems: 'center' },
  colHead: { color: UI.muted, fontSize: 11, fontWeight: '700' },
  colAmount: { width: 96, textAlign: 'right' },
  colIncome: { width: 56, alignItems: 'center', textAlign: 'center', marginLeft: 8 },
  resource: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  resourceLine: { borderTopWidth: 1, borderTopColor: UI.lineSoft },
  resourceIcon: { width: 24, height: 24 },
  resourceLabel: { width: 52, color: UI.text, fontSize: 13, fontWeight: '600' },
  resourceBar: { flex: 1 },
  resourceValue: { color: CREAM, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  cap: { color: UI.muted, fontSize: 11, fontWeight: '600' },
  incomePill: {
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: UI.gold,
    backgroundColor: 'rgba(232,178,58,0.12)',
  },
  incomeText: { color: UI.goldText, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  noIncome: { color: UI.faint, fontSize: 13, fontWeight: '700' },
  treasuryNote: { color: UI.muted, fontSize: 11, textAlign: 'center' },

  unlockRow: { flexDirection: 'row', alignItems: 'stretch' },
  unlockWrap: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  chevron: { color: UI.gold, fontSize: 15, fontWeight: '800', marginHorizontal: 2 },
  unlock: {
    flex: 1,
    alignSelf: 'stretch',
    borderRadius: RADIUS.box,
    borderWidth: 1,
    borderColor: UI.line,
    backgroundColor: UI.well,
    paddingHorizontal: 4,
    paddingTop: 6,
    paddingBottom: 8,
    alignItems: 'center',
    gap: 5,
  },
  lvPill: { paddingHorizontal: 10, paddingVertical: 1, borderRadius: 10, borderWidth: 1, borderColor: UI.goldLine, backgroundColor: UI.action },
  lvPillText: { color: CREAM, fontSize: 12, fontWeight: '800' },
  unlockArt: { width: 36, height: 36 },
  unlockArtRound: { borderRadius: 8, borderWidth: 1, borderColor: UI.goldLine },
  unlockName: { color: CREAM, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  unlockNote: { color: UI.muted, fontSize: 11, textAlign: 'center', marginTop: -4 },
});
