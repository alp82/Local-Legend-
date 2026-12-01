// A unit's screen, on the painted template (UI Assets/Template - unit screen.png, 941 × 1672):
// the portrait in its gold frame, the name and type, power and garrison, where it trains, its
// passive and a joke on the parchment, this week's recruits, a count stepper and Recruit.
// Every slot is placed in the template's pixels, so the screen scales with the phone's width.
// It's a plain overlay (not a Modal), so it can open on top of a building's screen.
// The one place units are recruited: the Barracks, the Archery Range and the Army tab open it.

import { useState } from 'react';
import { Image, type ImageSourcePropType, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { timeOf } from '@/lib/format';
import { affordableUnits, formatResources, shortfall, unitCost } from '@/lib/kingdom';
import type { KingdomState, RecruitableUnit } from '@/lib/kingdomApi';
import { rules, type UnitId } from '@/lib/rules.generated';
import { garrisonOf, isRecruitable, UNIT_INFO, unitStatus } from '@/lib/units';

import { UI } from './theme';
import { PLAIN_GLYPH } from './unit-card';

const TEMPLATE = require('@/assets/kingdom/screens/unit-screen.jpg');
const W = 941;
const H = 1672;
/** The template's navy below its frame, behind the screen on tall phones. */
const NAVY = '#01162F';
const INK = '#3D2B1F';
const CREAM = '#F6E7C1';

/** Unit art cut from UI Assets/Unit - *.png by scripts/cut-ui-assets.mjs (portrait, thumb, card). */
export const UNIT_PORTRAITS: Partial<Record<UnitId, ImageSourcePropType>> = {
  pikeman: require('@/assets/units/pikeman-portrait.jpg'),
  archer: require('@/assets/units/archer-portrait.jpg'),
  knight: require('@/assets/units/knight-portrait.jpg'),
  battlemage: require('@/assets/units/battlemage-portrait.jpg'),
  angel: require('@/assets/units/angel-portrait.jpg'),
};
export const UNIT_THUMBS: Partial<Record<UnitId, ImageSourcePropType>> = {
  pikeman: require('@/assets/units/pikeman-thumb.jpg'),
  archer: require('@/assets/units/archer-thumb.jpg'),
  knight: require('@/assets/units/knight-thumb.jpg'),
  battlemage: require('@/assets/units/battlemage-thumb.jpg'),
  angel: require('@/assets/units/angel-thumb.jpg'),
};
const UNIT_EMBLEMS: Partial<Record<UnitId, ImageSourcePropType>> = {
  pikeman: require('@/assets/units/pikeman-emblem.png'),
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
  // The frame's art area above its laurels and shield, which stay painted below the portrait.
  portrait: { x: 72, y: 236, w: 322, h: 364 },
  emblem: { x: 782, y: 212, w: 82, h: 104 },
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
  below: { x: 90, y: 1330, w: 760, h: 80 },
} satisfies Record<string, Box>;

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
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [count, setCount] = useState(1);
  const [message, setMessage] = useState<string | null>(null);
  const s = width / W;
  const at = (b: Box) => ({ position: 'absolute' as const, left: b.x * s, top: b.y * s, width: b.w * s, height: b.h * s });
  const f = (px: number) => Math.max(8.5, px * s);

  const u = rules.units[unit];
  const info = UNIT_INFO[unit];
  const k = state.kingdom;
  const status = unitStatus(unit, k);
  const ready = status.kind === 'ready' && isRecruitable(unit);
  const pool = isRecruitable(unit) ? (k.recruits[unit] ?? { lastWeek: 0, thisWeek: 0, available: 0 }) : null;
  const canRecruit = ready && isRecruitable(unit) ? affordableUnits(unit, k, state.resources) : 0;
  const n = Math.max(1, Math.min(count, Math.max(1, canRecruit)));
  const blocked = busy || canRecruit < 1;
  const building = rules.buildings[u.building].name;
  const level = (k.buildings as Partial<Record<string, number>>)[u.building] ?? 0;

  let why: string | null = null;
  if (status.kind === 'locked') why = `Build the ${status.building} (level ${status.level}) to recruit them.`;
  else if (status.kind === 'coming_soon') why = `Trained at the ${status.building} from level ${status.level}. Coming in a later update.`;
  else if (pool && pool.available < 1) why = `No recruits left this week. More arrive ${timeOf(k.nextRecruitsAt)}.`;
  else if (canRecruit < 1) {
    const missing = shortfall(state.resources, unitCost(unit, 1));
    if (missing) why = `Missing ${formatResources(missing)} to recruit one ${u.name}.`;
  }

  const portrait = UNIT_PORTRAITS[unit];
  const emblem = UNIT_EMBLEMS[unit];
  const cost = unitCost(unit, n);

  return (
    <View style={styles.root} accessibilityViewIsModal>
      <ScrollView bounces={false} contentContainerStyle={{ minHeight: H * s }}>
        <View style={{ width, height: H * s }}>
          <Image source={TEMPLATE} style={{ position: 'absolute', left: 0, top: 0, width, height: H * s }} />

          {portrait ? (
            <Image source={portrait} style={at(SLOTS.portrait)} resizeMode="cover" />
          ) : (
            <View style={[at(SLOTS.portrait), styles.center]}>
              <Text style={{ fontSize: f(150) }}>{PLAIN_GLYPH[unit]}</Text>
              <Text style={[styles.soon, { fontSize: f(26) }]}>Portrait coming soon</Text>
            </View>
          )}
          <View style={[at(SLOTS.emblem), styles.center]}>
            {emblem ? <Image source={emblem} style={{ width: 82 * s, height: 104 * s }} /> : <Text style={{ fontSize: f(44) }}>{PLAIN_GLYPH[unit]}</Text>}
          </View>

          <View style={[at(SLOTS.name), styles.left]} accessibilityRole="header">
            <Text style={[styles.name, { fontSize: f(Math.min(58, (58 * 8) / Math.max(8, u.name.length))) }]} numberOfLines={1} adjustsFontSizeToFit>
              {u.name}
            </Text>
          </View>
          <View style={[at(SLOTS.ribbon), styles.center]}>
            <Text style={[styles.ribbon, { fontSize: f(30) }]}>{info.type.toUpperCase()}</Text>
          </View>

          <Stat box={at(SLOTS.left)} icon={ICONS.swords} label="Power" value={String(u.power)} s={s} />
          <Stat box={at(SLOTS.right)} icon={ICONS.shield} label="Owned" value={String(garrisonOf(unit, k))} s={s} />
          <Stat
            box={at(SLOTS.wide)}
            icon={ICONS.castle}
            label="Trained at"
            value={building}
            note={`Lv ${u.buildingLevel}+ · ${level > 0 ? `yours Lv ${level}` : 'not built'}`}
            s={s}
          />

          <View style={[at(SLOTS.parchment), styles.center, { paddingHorizontal: 30 * s, gap: 6 * s }]}>
            {info.passive && (
              <Text style={[styles.passive, { fontSize: f(26), lineHeight: f(32) }]} numberOfLines={2}>
                <Text style={styles.bold}>{`${info.passive.name}. `}</Text>
                {info.passive.text}
              </Text>
            )}
            <Text style={[styles.joke, { fontSize: f(24), lineHeight: f(29) }]} numberOfLines={info.passive ? 2 : 3}>{`“${info.joke}”`}</Text>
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
        </View>
      </ScrollView>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close"
        onPress={onClose}
        hitSlop={8}
        style={({ pressed }) => [styles.back, { top: insets.top + 8 }, pressed && styles.pressed]}>
        <Text style={styles.backText}>‹ Back</Text>
      </Pressable>
    </View>
  );
}

function Stat({ box, icon, label, value, note, s }: { box: object; icon: ImageSourcePropType; label: string; value: string; note?: string; s: number }) {
  return (
    <View style={[box, styles.row, { paddingLeft: 78 * s, paddingRight: 12 * s }]} accessible accessibilityLabel={`${label}: ${value}${note ? `. ${note}` : ''}`}>
      <Image source={icon} style={[styles.rowIcon, { left: 14 * s, width: 54 * s, height: 54 * s }]} />
      <View style={styles.flex}>
        {/* The note sits on the label's line, so the value keeps the whole width. */}
        <View style={styles.row}>
          <Text style={[styles.statLabel, styles.flex, { fontSize: Math.max(8, 22 * s) }]} numberOfLines={1}>
            {label.toUpperCase()}
          </Text>
          {note && <Text style={[styles.statNote, { fontSize: Math.max(8, 22 * s) }]}>{note}</Text>}
        </View>
        <Text style={[styles.statValue, { fontSize: Math.max(10, 36 * s) }]} numberOfLines={1} adjustsFontSizeToFit>
          {value}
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
