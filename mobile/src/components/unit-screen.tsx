// A unit's screen, on the painted template (UI Assets/Template - unit screen.png, 941 × 1672):
// the portrait filling its gold frame with the tier it recruits at (I, or II once its building and
// the Ruler are high enough) on the frame's shield, the name with the unit's crest beside it, the
// type, that tier's Attack and Defense, your garrison power from both tiers, its passive (or a joke)
// on the parchment, this week's recruits, a count stepper and Recruit. Once Tier II is open and Tier I
// units are home, the row beside the recruits switches the stepper and button to upgrading them.
// Every slot is placed in the template's pixels. The template scales to the phone's width, or its
// height on short screens; on a tall phone the extra height is shared out between its sections, by
// stretching thin strips of the plain bands between them (scripts/cut-ui-assets.mjs), so the frame
// always reaches the bottom.
// It's a plain overlay (not a Modal), so it can open on top of a building's screen.
// The one place units are recruited and upgraded: their building's screen and the Army tab open it.

import { useState } from 'react';
import { Image, type ImageSourcePropType, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { timeOf } from '@/lib/format';
import { affordableUnits, affordableUpgrades, formatResources, shortfall, unitCost, upgradeCost } from '@/lib/kingdom';
import type { KingdomState, RecruitableUnit } from '@/lib/kingdomApi';
import { rules, type UnitId } from '@/lib/rules.generated';
import { openTier, type Tier, tier2NeedsText, tierNumeral, troopId, troopName, troopStats } from '@/lib/troops';
import { garrisonAt, isRecruitable, UNIT_INFO, unitStatus } from '@/lib/units';

import { FONT, UI } from './theme';
import { unitArt } from './unit-art';

const TEMPLATE = {
  /** Down to the closing ornament. */
  screen: require('@/assets/kingdom/screens/unit-screen.jpg'),
  /** The portrait's frame with its laurels and shield, clear inside, drawn over the portrait. */
  frame: require('@/assets/kingdom/screens/unit-frame.png'),
};
const W = 941;
const H = 1536;
/**
 * Where extra height goes, in template rows: under the parchment, under the recruit rows and
 * between the stepper and Recruit (each a share of it, up to GAP_MAX), and the rest above the
 * closing ornament, so the sections never drift far apart.
 */
const GAPS: { y: number; share: number; strip: ImageSourcePropType }[] = [
  { y: 866, share: 0.2, strip: require('@/assets/kingdom/screens/unit-screen-gap-866.jpg') },
  { y: 1012, share: 0.25, strip: require('@/assets/kingdom/screens/unit-screen-gap-1012.jpg') },
  { y: 1158, share: 0.15, strip: require('@/assets/kingdom/screens/unit-screen-gap-1158.jpg') },
  { y: 1404, share: 0.4, strip: require('@/assets/kingdom/screens/unit-screen-gap-1404.jpg') },
];
const GAP_MAX = 24;
/** The painted scenery above the frame, which may sit under the Back bar. */
const SCENERY_H = 160;
/** The template's navy, behind everything. */
const NAVY = UI.night;
const INK = '#3D2B1F';
const CREAM = UI.cream;
const SERIF = FONT.title;

const ICONS = {
  swords: require('@/assets/ui/icon-swords.png'),
  shield: require('@/assets/ui/icon-shield.png'),
  castle: require('@/assets/ui/icon-castle.png'),
  calendar: require('@/assets/ui/icon-calendar.png'),
  hourglass: require('@/assets/ui/icon-hourglass.png'),
  coins: require('@/assets/ui/icon-coins.png'),
};

type Box = { x: number; y: number; w: number; h: number };
const SLOTS = {
  // The frame's whole opening, and the frame over it.
  portrait: { x: 71, y: 236, w: 320, h: 416 },
  frame: { x: 56, y: 222, w: 351, h: 474 },
  // The shield on the frame's laurels, and the crest over the template's plain one by the name.
  portraitShield: { x: 198, y: 620, w: 68, h: 58 },
  crest: { x: 769, y: 197, w: 108, h: 129.6 },
  name: { x: 430, y: 228, w: 330, h: 74 },
  ribbon: { x: 446, y: 355, w: 238, h: 48 },
  // Exactly the template's boxes; Stat keeps its own margins inside them.
  left: { x: 427, y: 433, w: 221, h: 98 },
  right: { x: 659, y: 433, w: 227, h: 98 },
  wide: { x: 427, y: 559, w: 459, h: 92 },
  parchment: { x: 82, y: 712, w: 780, h: 126 },
  rowL: { x: 64, y: 890, w: 450, h: 106 },
  rowR: { x: 548, y: 906, w: 314, h: 76 },
  stepper: { x: 100, y: 1030, w: 750, h: 116 },
  minus: { x: 116, y: 1042, w: 114, h: 92 },
  count: { x: 256, y: 1034, w: 208, h: 108 },
  plus: { x: 488, y: 1042, w: 114, h: 92 },
  max: { x: 654, y: 1042, w: 182, h: 92 },
  button: { x: 74, y: 1188, w: 796, h: 134 },
  below: { x: 90, y: 1330, w: 760, h: 74 },
} satisfies Record<string, Box>;

const fmt = new Intl.NumberFormat('en-US');

export function UnitScreen({
  unit,
  state,
  busy,
  onRecruit,
  onUpgrade,
  onClose,
}: {
  unit: UnitId;
  state: KingdomState;
  busy: boolean;
  /** Recruits at a tier and resolves with a line to show, or null on error. */
  onRecruit: (unit: RecruitableUnit, count: number, tier: Tier) => Promise<string | null>;
  /** Upgrades Tier I units to Tier II and resolves with a line to show, or null on error. */
  onUpgrade: (unit: RecruitableUnit, count: number) => Promise<string | null>;
  onClose: () => void;
}) {
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState({ width: win.width, height: win.height });
  const [count, setCount] = useState(1);
  const [message, setMessage] = useState<string | null>(null);
  const [wantUpgrade, setWantUpgrade] = useState(false);

  // Scale to the width, or to the height on short screens; the frame starts below the Back bar.
  const barH = insets.top + 52;
  const { width, height } = size;
  const s = Math.min(width / W, (height - barH) / (H - SCENERY_H), height / H);
  const left0 = (width - W * s) / 2;
  const top0 = Math.max(0, barH - SCENERY_H * s);
  const extra = Math.max(0, height - top0 - H * s);
  const gapH = GAPS.slice(0, -1).map((g) => Math.min(g.share * extra, GAP_MAX));
  gapH.push(extra - gapH.reduce((a, b) => a + b, 0));
  /** Screen y of template row y: rows below a gap move down by that gap's height. */
  const yOf = (y: number) => top0 + y * s + GAPS.reduce((sum, g, i) => sum + (y >= g.y ? gapH[i] : 0), 0);
  const at = (b: Box) => ({ position: 'absolute' as const, left: left0 + b.x * s, top: yOf(b.y), width: b.w * s, height: b.h * s });
  // The template in sections between the gaps, each a window onto the one image.
  const cuts = [0, ...GAPS.map((g) => g.y), H];
  const f = (px: number) => Math.max(8.5, px * s);

  const u = rules.units[unit];
  const info = UNIT_INFO[unit];
  const k = state.kingdom;
  // The tier new recruits arrive at, and its numbers and art.
  const tier = openTier(unit, k.buildings, state.rulerLevel);
  const stats = troopStats(troopId(unit, tier));
  const art = unitArt(unit, tier);
  const owned1 = garrisonAt(unit, 1, k);
  const owned2 = garrisonAt(unit, 2, k);
  const status = unitStatus(unit, k);
  const ready = status.kind === 'ready' && isRecruitable(unit);
  const pool = isRecruitable(unit) ? (k.recruits[unit] ?? { lastWeek: 0, thisWeek: 0, available: 0 }) : null;
  // Tier I units at home once Tier II is open: the row beside the recruits switches to upgrading them.
  const upgradable = tier === 2 ? owned1 : 0;
  const upgrading = wantUpgrade && upgradable > 0 && ready;
  const canRecruit = ready && isRecruitable(unit) ? affordableUnits(unit, k, state.resources, tier) : 0;
  const canUpgrade = ready ? affordableUpgrades(unit, k, state.resources, tier) : 0;
  const most = upgrading ? canUpgrade : canRecruit;
  const n = Math.max(1, Math.min(count, Math.max(1, most)));
  const blocked = busy || most < 1;
  const name = troopName(troopId(unit, tier));

  let why: string | null = null;
  if (status.kind === 'locked') why = `Build the ${status.building} (level ${status.level}) to recruit them.`;
  else if (upgrading) {
    const missing = canUpgrade < 1 ? shortfall(state.resources, upgradeCost(unit, 1)) : null;
    if (missing) why = `Missing ${formatResources(missing)} to upgrade one ${u.name}.`;
  } else if (pool && pool.available < 1) why = `No recruits left this week. More arrive ${timeOf(k.nextRecruitsAt)}.`;
  else if (canRecruit < 1) {
    const missing = shortfall(state.resources, unitCost(unit, 1, tier));
    if (missing) why = `Missing ${formatResources(missing)} to recruit one ${name}.`;
  }
  // While Tier I recruits, what Tier II needs.
  const next = ready ? tier2NeedsText(unit, k.buildings, state.rulerLevel) : null;

  const cost = upgrading ? upgradeCost(unit, n) : unitCost(unit, n, tier);
  const power = owned1 * u.power + owned2 * u.tier2.power;
  const powerSub =
    owned1 > 0 && owned2 > 0
      ? `${fmt.format(owned2)} II × ${u.tier2.power} + ${fmt.format(owned1)} I × ${u.power}`
      : `${fmt.format(owned1 + owned2)} ${troopName(troopId(unit, owned2 > 0 ? 2 : 1), owned1 + owned2)} × ${owned2 > 0 ? u.tier2.power : u.power}`;
  const switchMode = (up: boolean) => {
    setWantUpgrade(up);
    setCount(1);
    setMessage(null);
  };

  return (
    <View
      style={styles.root}
      accessibilityViewIsModal
      onLayout={(e) => {
        const l = e.nativeEvent.layout;
        if (l.width !== size.width || l.height !== size.height) setSize({ width: l.width, height: l.height });
      }}>
      {/* Background: the template's sections, with its plain strips stretched between them. Bundled images need explicit sizes. */}
      {cuts.slice(0, -1).map((y0, i) => (
        <View key={y0} style={{ position: 'absolute', left: left0, top: yOf(y0), width: W * s, height: (cuts[i + 1] - y0) * s, overflow: 'hidden' }}>
          <Image source={TEMPLATE.screen} style={{ position: 'absolute', left: 0, top: -y0 * s, width: W * s, height: H * s }} />
        </View>
      ))}
      {extra > 0 &&
        GAPS.map((g, i) => (
          <Image
            key={g.y}
            source={g.strip}
            resizeMode="stretch"
            style={{ position: 'absolute', left: left0, top: yOf(g.y) - gapH[i] - 0.5, width: W * s, height: gapH[i] + 1 }}
          />
        ))}

      <Image source={art.portrait} style={at(SLOTS.portrait)} resizeMode="cover" />
      <Image source={TEMPLATE.frame} style={at(SLOTS.frame)} />

      {/* The tier on the portrait's shield, like a rank; the unit's crest beside its name. */}
      <View style={[at(SLOTS.portraitShield), styles.center, { paddingBottom: 6 * s }]} accessible accessibilityLabel={`Tier ${tierNumeral(tier)}`}>
        <Text style={[styles.tier, { fontSize: f(tier === 2 ? 34 : 40) }]}>{tierNumeral(tier)}</Text>
      </View>
      <Image source={art.crest} style={at(SLOTS.crest)} accessible accessibilityLabel={`${info.type} crest`} />

      <View style={[at(SLOTS.name), styles.left]} accessibilityRole="header">
        <Text style={[styles.name, { fontSize: f(Math.min(58, (58 * 8) / Math.max(8, name.length))) }]} numberOfLines={1} adjustsFontSizeToFit>
          {name}
        </Text>
      </View>
      <View style={[at(SLOTS.ribbon), styles.center]}>
        <Text style={[styles.ribbon, { fontSize: f(30) }]}>{info.type.toUpperCase()}</Text>
      </View>

      <Stat box={at(SLOTS.left)} icon={ICONS.swords} label="Attack" value={String(stats.attack)} s={s} />
      <Stat box={at(SLOTS.right)} icon={ICONS.shield} label="Defense" value={String(stats.defense)} s={s} />
      <Stat box={at(SLOTS.wide)} icon={ICONS.castle} label="Garrison power" value={fmt.format(power)} sub={powerSub} s={s} />

      {/* One line on the parchment: the passive if the unit has one, its joke otherwise. */}
      <View style={[at(SLOTS.parchment), styles.center, { paddingHorizontal: 34 * s }]}>
        {info.passive ? (
          <Text style={[styles.passive, { fontSize: f(28), lineHeight: f(36) }]} numberOfLines={2}>
            <Text style={styles.bold}>{`${info.passive.name}. `}</Text>
            {info.passive.text}
          </Text>
        ) : (
          <Text style={[styles.joke, { fontSize: f(28), lineHeight: f(36) }]} numberOfLines={2}>{`“${info.joke}”`}</Text>
        )}
      </View>

      <View style={[at(SLOTS.rowL), styles.row, { paddingLeft: 86 * s, paddingRight: 16 * s }]}>
        <Image source={ICONS.calendar} style={[styles.rowIcon, { left: 18 * s, width: 56 * s, height: 56 * s }]} />
        <Text style={[styles.rowText, { fontSize: f(28) }]} numberOfLines={2}>
          {upgrading
            ? `${owned1} ${troopName(unit, owned1)} at home · ${formatResources(upgradeCost(unit, 1))} each to upgrade`
            : pool
              ? `${pool.available} ready to recruit this week${upgradable > 0 ? `, more ${timeOf(k.nextRecruitsAt)}` : ''}`
              : `${u.recruitsPerWeek} a week, once it can be recruited`}
        </Text>
      </View>
      {upgradable > 0 && ready ? (
        // Switches between recruiting and upgrading the Tier I units at home.
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={upgrading ? 'Recruit instead' : `Upgrade ${upgradable} ${troopName(unit, upgradable)} to Tier II`}
          onPress={() => switchMode(!upgrading)}
          style={({ pressed }) => [at(SLOTS.rowR), styles.row, styles.toggle, { paddingLeft: 70 * s, paddingRight: 12 * s, borderRadius: 16 * s }, pressed && styles.pressed]}>
          <Text style={[styles.toggleIcon, { left: 22 * s, fontSize: f(40) }]}>{upgrading ? '‹' : '⬆'}</Text>
          <Text style={[styles.toggleText, { fontSize: f(26) }]} numberOfLines={2}>
            {upgrading ? 'Recruit instead' : `Upgrade ${upgradable} to Tier II`}
          </Text>
        </Pressable>
      ) : (
        <View style={[at(SLOTS.rowR), styles.row, { paddingLeft: 70 * s, paddingRight: 12 * s }]}>
          <Image source={ICONS.hourglass} style={[styles.rowIcon, { left: 18 * s, width: 44 * s, height: 50 * s }]} />
          <Text style={[styles.rowText, { fontSize: f(26) }]} numberOfLines={2}>{`More ${timeOf(k.nextRecruitsAt)}`}</Text>
        </View>
      )}

      {ready ? (
        <>
          <StepButton box={at(SLOTS.minus)} label="−" a11y="Fewer" s={s} onPress={() => setCount(Math.max(1, n - 1))} />
          <View style={[at(SLOTS.count), styles.center]}>
            <Text style={[styles.count, { fontSize: f(52) }]} accessibilityLabel={`${n} to ${upgrading ? 'upgrade' : 'recruit'}`}>
              {n}
            </Text>
          </View>
          <StepButton box={at(SLOTS.plus)} label="+" a11y="More" s={s} onPress={() => setCount(Math.min(Math.max(1, most), n + 1))} />
          <StepButton box={at(SLOTS.max)} label="MAX" a11y="As many as you can" s={s} onPress={() => setCount(Math.max(1, most))} />
        </>
      ) : (
        <View style={[at(SLOTS.stepper), styles.center, styles.cover]}>
          <Text style={[styles.rowText, { fontSize: f(28), textAlign: 'center' }]}>{why}</Text>
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !ready || blocked }}
        disabled={!ready || blocked}
        onPress={async () => {
          if (!isRecruitable(unit)) return;
          setMessage(upgrading ? await onUpgrade(unit, n) : await onRecruit(unit, n, tier));
          setCount(1);
        }}
        style={({ pressed }) => [at(SLOTS.button), styles.center, styles.buttonRow, { gap: 14 * s }, pressed && styles.pressed]}>
        {(!ready || blocked) && <View style={[StyleSheet.absoluteFill, styles.buttonOff, { borderRadius: 18 * s }]} />}
        <Image source={ICONS.coins} style={{ width: 64 * s, height: 64 * s, opacity: ready && !blocked ? 1 : 0.5 }} />
        <Text style={[styles.buttonText, { fontSize: f(44) }, (!ready || blocked) && styles.buttonTextOff]}>
          {ready ? `${upgrading ? 'Upgrade' : 'Recruit'} ${n} · ${formatResources(cost)}` : 'Recruit'}
        </Text>
      </Pressable>

      <View style={[at(SLOTS.below), styles.center]}>
        {(message ?? (ready ? (why ?? next) : null)) && (
          <Text style={[styles.message, { fontSize: f(26) }]} accessibilityLiveRegion="polite" numberOfLines={2}>
            {message ?? why ?? next}
          </Text>
        )}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close"
        onPress={onClose}
        hitSlop={8}
        style={({ pressed }) => [styles.back, { top: insets.top + 6 }, pressed && styles.pressed]}>
        <Text style={styles.backText}>‹ Back</Text>
      </Pressable>
    </View>
  );
}

/**
 * A stat box: icon, label, and the value with an optional breakdown after it, centered in the
 * painted box. The box can't grow, so its text doesn't follow the phone's text size.
 */
function Stat({ box, icon, label, value, sub, s }: { box: object; icon: ImageSourcePropType; label: string; value: string; sub?: string; s: number }) {
  return (
    <View style={[box, styles.row, { paddingLeft: 86 * s, paddingRight: 18 * s }]} accessible accessibilityLabel={`${label}: ${value}${sub ? `, ${sub}` : ''}`}>
      <Image source={icon} style={[styles.rowIcon, { left: 22 * s, width: 52 * s, height: 52 * s }]} />
      <View style={styles.flex}>
        <Text allowFontScaling={false} style={[styles.statLabel, { fontSize: 21 * s, lineHeight: 27 * s }]} numberOfLines={1}>
          {label.toUpperCase()}
        </Text>
        <Text allowFontScaling={false} style={[styles.statValue, { fontSize: 36 * s, lineHeight: 42 * s }]} numberOfLines={1}>
          {value}
          {sub ? <Text style={[styles.statNote, { fontSize: 23 * s }]}>{`   ${sub}`}</Text> : null}
        </Text>
      </View>
    </View>
  );
}

function StepButton({ box, label, a11y, s, onPress }: { box: object; label: string; a11y: string; s: number; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} hitSlop={4} style={({ pressed }) => [box, styles.center, pressed && styles.pressed]}>
      <Text style={[styles.step, { fontSize: Math.max(12, (label.length > 1 ? 34 : 60) * s) }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, backgroundColor: NAVY },
  center: { alignItems: 'center', justifyContent: 'center' },
  left: { justifyContent: 'center' },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowIcon: { position: 'absolute' },
  pressed: { opacity: 0.7 },
  name: {
    color: CREAM,
    fontWeight: '800',
    letterSpacing: 0.5,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
  tier: {
    color: UI.goldText,
    fontFamily: SERIF,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
  ribbon: { color: INK, fontWeight: '800', letterSpacing: 2 },
  statLabel: { color: UI.goldText, fontWeight: '800', letterSpacing: 0.6, includeFontPadding: false },
  statValue: { color: CREAM, fontWeight: '800', includeFontPadding: false, fontVariant: ['tabular-nums'] },
  statNote: { color: UI.muted, fontWeight: '600' },
  passive: { color: INK, textAlign: 'center' },
  bold: { fontWeight: '800' },
  joke: { color: '#6B4E32', fontStyle: 'italic', textAlign: 'center' },
  rowText: { color: UI.text, fontWeight: '600', flexShrink: 1 },
  toggle: { backgroundColor: 'rgba(232,178,58,0.16)', borderWidth: 1, borderColor: UI.goldLine },
  toggleIcon: { position: 'absolute', color: UI.goldText, fontWeight: '800' },
  toggleText: { color: UI.goldText, fontWeight: '800', flexShrink: 1 },
  count: { color: CREAM, fontWeight: '800', fontVariant: ['tabular-nums'] },
  step: { color: UI.cream, fontWeight: '800' },
  cover: { backgroundColor: UI.night, paddingHorizontal: 16 },
  buttonRow: { flexDirection: 'row' },
  buttonOff: { backgroundColor: UI.panel },
  buttonText: {
    color: UI.text,
    fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowRadius: 2,
    textShadowOffset: { width: 0, height: 1 },
  },
  buttonTextOff: { color: UI.muted, textShadowRadius: 0 },
  message: { color: UI.text, textAlign: 'center', fontWeight: '600' },
  back: {
    position: 'absolute',
    left: 12,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: UI.panel,
    borderWidth: 1,
    borderColor: UI.line,
    justifyContent: 'center',
  },
  backText: { color: UI.text, fontSize: 15, fontWeight: '700' },
});
