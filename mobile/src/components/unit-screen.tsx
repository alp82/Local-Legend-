// A unit's screen, on the painted template (UI Assets/Template - unit screen.png, 941 × 1672):
// the portrait in its gold frame with the unit's tier (I) on the frame's shield, the name with the
// unit's emblem on the crest beside it, the type, Attack and Defense, your garrison power from this
// unit, its passive (or a joke) on the parchment, this week's recruits, a count stepper and Recruit.
// Every slot is placed in the template's pixels. The template scales to the phone's width, or its
// height on short screens; on a tall phone the extra height is shared out between its sections, by
// stretching thin strips of the plain bands between them (scripts/cut-ui-assets.mjs), so the frame
// always reaches the bottom.
// It's a plain overlay (not a Modal), so it can open on top of a building's screen.
// The one place units are recruited: their building's screen and the Army tab open it.

import { useState } from 'react';
import { Image, type ImageSourcePropType, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { timeOf } from '@/lib/format';
import { affordableUnits, formatResources, shortfall, unitCost } from '@/lib/kingdom';
import type { KingdomState, RecruitableUnit } from '@/lib/kingdomApi';
import { rules, type UnitId } from '@/lib/rules.generated';
import { garrisonOf, isRecruitable, UNIT_INFO, unitPlural, unitStatus } from '@/lib/units';

import { UI } from './theme';
import { PLAIN_GLYPH } from './unit-card';

const TEMPLATE = {
  /** Down to the closing ornament. */
  screen: require('@/assets/kingdom/screens/unit-screen.jpg'),
  cornerL: require('@/assets/kingdom/screens/unit-frame-tl.png'),
  cornerR: require('@/assets/kingdom/screens/unit-frame-tr.png'),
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
const NAVY = '#01162F';
const INK = '#3D2B1F';
const CREAM = '#F6E7C1';
const SERIF = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' });
const TIER = 'I';

/** Unit art cut from UI Assets/Unit - *.png by scripts/cut-ui-assets.mjs (portrait, thumb, card). */
export const UNIT_PORTRAITS: Partial<Record<UnitId, ImageSourcePropType>> = {
  pikeman: require('@/assets/units/pikeman-portrait.jpg'),
  archer: require('@/assets/units/archer-portrait.jpg'),
  knight: require('@/assets/units/knight-portrait.jpg'),
  battlemage: require('@/assets/units/battlemage-portrait.jpg'),
  angel: require('@/assets/units/angel-portrait.jpg'),
};
/** Gold heraldry for the crest beside the name, drawn by scripts/cut-ui-assets.mjs. */
const UNIT_EMBLEMS: Record<UnitId, ImageSourcePropType> = {
  pikeman: require('@/assets/units/pikeman-emblem.png'),
  archer: require('@/assets/units/archer-emblem.png'),
  knight: require('@/assets/units/knight-emblem.png'),
  battlemage: require('@/assets/units/battlemage-emblem.png'),
  angel: require('@/assets/units/angel-emblem.png'),
};
export const UNIT_THUMBS: Partial<Record<UnitId, ImageSourcePropType>> = {
  pikeman: require('@/assets/units/pikeman-thumb.jpg'),
  archer: require('@/assets/units/archer-thumb.jpg'),
  knight: require('@/assets/units/knight-thumb.jpg'),
  battlemage: require('@/assets/units/battlemage-thumb.jpg'),
  angel: require('@/assets/units/angel-thumb.jpg'),
};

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
  // The frame's opening above its laurels; its cut top corners are drawn over the portrait.
  portrait: { x: 71, y: 236, w: 320, h: 364 },
  cornerL: { x: 56, y: 222, w: 51, h: 51 },
  cornerR: { x: 355, y: 222, w: 51, h: 51 },
  // The shield on the frame's laurels, and the one beside the name.
  portraitShield: { x: 198, y: 620, w: 68, h: 58 },
  crest: { x: 786, y: 214, w: 74, h: 90 },
  name: { x: 430, y: 228, w: 340, h: 74 },
  ribbon: { x: 446, y: 355, w: 238, h: 48 },
  left: { x: 432, y: 437, w: 212, h: 90 },
  right: { x: 662, y: 437, w: 220, h: 90 },
  wide: { x: 432, y: 562, w: 450, h: 86 },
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
  onClose,
}: {
  unit: UnitId;
  state: KingdomState;
  busy: boolean;
  /** Recruits and resolves with a line to show, or null on error. */
  onRecruit: (unit: RecruitableUnit, count: number) => Promise<string | null>;
  onClose: () => void;
}) {
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState({ width: win.width, height: win.height });
  const [count, setCount] = useState(1);
  const [message, setMessage] = useState<string | null>(null);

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
  const owned = garrisonOf(unit, k);
  const status = unitStatus(unit, k);
  const ready = status.kind === 'ready' && isRecruitable(unit);
  const pool = isRecruitable(unit) ? (k.recruits[unit] ?? { lastWeek: 0, thisWeek: 0, available: 0 }) : null;
  const canRecruit = ready && isRecruitable(unit) ? affordableUnits(unit, k, state.resources) : 0;
  const n = Math.max(1, Math.min(count, Math.max(1, canRecruit)));
  const blocked = busy || canRecruit < 1;

  let why: string | null = null;
  if (status.kind === 'locked') why = `Build the ${status.building} (level ${status.level}) to recruit them.`;
  else if (status.kind === 'coming_soon') why = `Trained at the ${status.building} from level ${status.level}. Coming in a later update.`;
  else if (pool && pool.available < 1) why = `No recruits left this week. More arrive ${timeOf(k.nextRecruitsAt)}.`;
  else if (canRecruit < 1) {
    const missing = shortfall(state.resources, unitCost(unit, 1));
    if (missing) why = `Missing ${formatResources(missing)} to recruit one ${u.name}.`;
  }

  const portrait = UNIT_PORTRAITS[unit];
  const cost = unitCost(unit, n);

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

      {portrait ? (
        <Image source={portrait} style={at(SLOTS.portrait)} resizeMode="cover" />
      ) : (
        <View style={[at(SLOTS.portrait), styles.center]}>
          <Text style={{ fontSize: f(150) }}>{PLAIN_GLYPH[unit]}</Text>
          <Text style={[styles.soon, { fontSize: f(26) }]}>Portrait coming soon</Text>
        </View>
      )}
      <Image source={TEMPLATE.cornerL} style={at(SLOTS.cornerL)} />
      <Image source={TEMPLATE.cornerR} style={at(SLOTS.cornerR)} />

      {/* The tier on the portrait's shield, like a rank; the unit's emblem on the crest beside its name. */}
      <View style={[at(SLOTS.portraitShield), styles.center, { paddingBottom: 6 * s }]} accessible accessibilityLabel={`Tier ${TIER}`}>
        <Text style={[styles.tier, { fontSize: f(40) }]}>{TIER}</Text>
      </View>
      <View style={[at(SLOTS.crest), styles.center, { paddingBottom: 10 * s }]} accessible accessibilityLabel={`${info.type} emblem`}>
        <Image source={UNIT_EMBLEMS[unit]} style={{ width: 56 * s, height: 70 * s }} />
      </View>

      <View style={[at(SLOTS.name), styles.left]} accessibilityRole="header">
        <Text style={[styles.name, { fontSize: f(Math.min(58, (58 * 8) / Math.max(8, u.name.length))) }]} numberOfLines={1} adjustsFontSizeToFit>
          {u.name}
        </Text>
      </View>
      <View style={[at(SLOTS.ribbon), styles.center]}>
        <Text style={[styles.ribbon, { fontSize: f(30) }]}>{info.type.toUpperCase()}</Text>
      </View>

      <Stat box={at(SLOTS.left)} icon={ICONS.swords} label="Attack" value={String(u.attack)} s={s} />
      <Stat box={at(SLOTS.right)} icon={ICONS.shield} label="Defense" value={String(u.defense)} s={s} />
      <Stat
        box={at(SLOTS.wide)}
        icon={ICONS.castle}
        label="Garrison power"
        value={fmt.format(owned * u.power)}
        sub={`${fmt.format(owned)} ${owned === 1 ? u.name : unitPlural(unit)} × ${u.power}`}
        s={s}
      />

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
          {pool ? `${pool.available} ready to recruit this week` : `${u.recruitsPerWeek} a week, once it can be recruited`}
        </Text>
      </View>
      <View style={[at(SLOTS.rowR), styles.row, { paddingLeft: 70 * s, paddingRight: 12 * s }]}>
        <Image source={ICONS.hourglass} style={[styles.rowIcon, { left: 18 * s, width: 44 * s, height: 50 * s }]} />
        <Text style={[styles.rowText, { fontSize: f(26) }]} numberOfLines={2}>{`More ${timeOf(k.nextRecruitsAt)}`}</Text>
      </View>

      {ready ? (
        <>
          <StepButton box={at(SLOTS.minus)} label="−" a11y="Fewer" s={s} onPress={() => setCount(Math.max(1, n - 1))} />
          <View style={[at(SLOTS.count), styles.center]}>
            <Text style={[styles.count, { fontSize: f(52) }]} accessibilityLabel={`${n} to recruit`}>
              {n}
            </Text>
          </View>
          <StepButton box={at(SLOTS.plus)} label="+" a11y="More" s={s} onPress={() => setCount(Math.min(Math.max(1, canRecruit), n + 1))} />
          <StepButton box={at(SLOTS.max)} label="MAX" a11y="As many as you can" s={s} onPress={() => setCount(Math.max(1, canRecruit))} />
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
        onPress={async () => setMessage(isRecruitable(unit) ? await onRecruit(unit, n) : null)}
        style={({ pressed }) => [at(SLOTS.button), styles.center, styles.buttonRow, { gap: 14 * s }, pressed && styles.pressed]}>
        {(!ready || blocked) && <View style={[StyleSheet.absoluteFill, styles.buttonOff, { borderRadius: 18 * s }]} />}
        <Image source={ICONS.coins} style={{ width: 64 * s, height: 64 * s, opacity: ready && !blocked ? 1 : 0.5 }} />
        <Text style={[styles.buttonText, { fontSize: f(44) }, (!ready || blocked) && styles.buttonTextOff]}>
          {ready ? `Recruit ${n} · ${formatResources(cost)}` : 'Recruit'}
        </Text>
      </Pressable>

      <View style={[at(SLOTS.below), styles.center]}>
        {(message ?? (ready ? why : null)) && (
          <Text style={[styles.message, { fontSize: f(26) }]} accessibilityLiveRegion="polite" numberOfLines={2}>
            {message ?? why}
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

/** A stat box: icon, label, and the value with an optional breakdown after it. */
function Stat({ box, icon, label, value, sub, s }: { box: object; icon: ImageSourcePropType; label: string; value: string; sub?: string; s: number }) {
  return (
    <View style={[box, styles.row, { paddingLeft: 78 * s, paddingRight: 12 * s }]} accessible accessibilityLabel={`${label}: ${value}${sub ? `, ${sub}` : ''}`}>
      <Image source={icon} style={[styles.rowIcon, { left: 14 * s, width: 54 * s, height: 54 * s }]} />
      <View style={styles.flex}>
        <Text style={[styles.statLabel, { fontSize: Math.max(8, 22 * s) }]} numberOfLines={1}>
          {label.toUpperCase()}
        </Text>
        <Text style={[styles.statValue, { fontSize: Math.max(10, 36 * s) }]} numberOfLines={1}>
          {value}
          {sub ? <Text style={[styles.statNote, { fontSize: Math.max(8, 22 * s) }]}>{`   ${sub}`}</Text> : null}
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
  soon: { color: '#9EA3B8', fontWeight: '700', marginTop: 6 },
  name: {
    color: CREAM,
    fontWeight: '900',
    letterSpacing: 0.5,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
  tier: {
    color: '#E8C46A',
    fontFamily: SERIF,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
  ribbon: { color: INK, fontWeight: '900', letterSpacing: 2 },
  statLabel: { color: '#E8C46A', fontWeight: '800', letterSpacing: 1 },
  statValue: { color: CREAM, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statNote: { color: UI.muted, fontWeight: '600' },
  passive: { color: INK, textAlign: 'center' },
  bold: { fontWeight: '900' },
  joke: { color: '#6B4E32', fontStyle: 'italic', textAlign: 'center' },
  rowText: { color: '#D6D9E4', fontWeight: '600', flexShrink: 1 },
  count: { color: CREAM, fontWeight: '900', fontVariant: ['tabular-nums'] },
  step: { color: '#F0D58A', fontWeight: '900' },
  cover: { backgroundColor: '#061D3A', paddingHorizontal: 16 },
  buttonRow: { flexDirection: 'row' },
  buttonOff: { backgroundColor: 'rgba(30,34,52,0.72)' },
  buttonText: {
    color: UI.text,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowRadius: 2,
    textShadowOffset: { width: 0, height: 1 },
  },
  buttonTextOff: { color: '#9EA3B8', textShadowRadius: 0 },
  message: { color: UI.text, textAlign: 'center', fontWeight: '600' },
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
});
