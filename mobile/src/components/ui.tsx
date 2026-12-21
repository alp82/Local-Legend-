// The shared pieces every screen and panel is built from, in the look of components/theme.ts: a
// card, a button, a pill, the chips under the top bar, the Back, Skip and Settings buttons, an error line, a
// section label and a title. Use these before styling anew. The cards that open over a screen have
// their own set on top of it, in components/lair-ui.tsx.

import type { ReactNode } from 'react';
import { ActivityIndicator, Image, type ImageSourcePropType, Pressable, StyleSheet, Text, type TextStyle, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FONT, RADIUS, UI } from './theme';

/** A navy card with a thin gold frame. */
export function Card({ children, style, strong }: { children: ReactNode; style?: ViewStyle | ViewStyle[]; strong?: boolean }) {
  return <View style={[styles.card, strong && styles.cardStrong, style]}>{children}</View>;
}

type ButtonKind = 'primary' | 'secondary' | 'danger';

/**
 * The game's button. primary: the one thing to do (blue, gold rim). secondary: the other
 * choices (outlined). danger: something you can't undo.
 */
export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled,
  style,
  accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
  style?: ViewStyle;
  accessibilityHint?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      accessibilityHint={accessibilityHint}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        kind === 'primary' && styles.primary,
        kind === 'primary' && pressed && styles.primaryPressed,
        kind === 'secondary' && styles.secondary,
        kind === 'danger' && styles.danger,
        disabled && styles.buttonOff,
        pressed && kind !== 'primary' && styles.pressed,
        style,
      ]}>
      <Text style={[styles.buttonText, disabled && styles.buttonTextOff]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A small rounded label: a count, a status, a stat. */
export function Pill({ children, tone, style }: { children: ReactNode; tone?: 'good' | 'bad' | 'gold'; style?: ViewStyle }) {
  return (
    <View style={[styles.pill, tone === 'bad' && styles.pillBad, style]}>
      <Text style={[styles.pillText, tone === 'good' && styles.goodText, tone === 'bad' && styles.badText, tone === 'gold' && styles.goldText]}>
        {children}
      </Text>
    </View>
  );
}

/**
 * A chip floating over the map or the kingdom, under the top bar: a number, a status, or something
 * to tap. magic: the Mist and spells. bad: a warning. on: a choice to make now.
 */
export function Chip({
  text,
  icon,
  busy,
  tone,
  cancels,
  wrap,
  disabled,
  style,
  onPress,
  accessibilityLabel,
  accessibilityHint,
}: {
  text: string;
  icon?: ImageSourcePropType;
  /** A spinner in the icon's place: it's still coming. */
  busy?: boolean;
  tone?: 'magic' | 'bad' | 'on';
  /** Ends in a ✕: tapping it calls the thing off. */
  cancels?: boolean;
  /** A long line wraps instead of shrinking to fit. */
  wrap?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}) {
  const look = [styles.chip, tone === 'magic' && styles.chipMagic, tone === 'bad' && styles.chipBad, tone === 'on' && styles.chipOn, style];
  const inside = (
    <>
      {busy ? <ActivityIndicator size="small" color={UI.cream} /> : icon && <Image source={icon} style={styles.chipIcon} />}
      <Text style={styles.chipText} numberOfLines={wrap ? undefined : 1} adjustsFontSizeToFit={!wrap} minimumFontScale={wrap ? undefined : 0.8}>
        {text}
      </Text>
      {cancels && <Text style={styles.chipCancel}>✕</Text>}
    </>
  );
  if (!onPress) {
    return (
      <View style={look} accessible accessibilityLabel={accessibilityLabel ?? text}>
        {inside}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? text}
      accessibilityHint={accessibilityHint}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [...look, pressed && styles.pressed]}>
      {inside}
    </Pressable>
  );
}

/** A full screen's way back, at its top left: "‹ Back", or "‹ Kingdom" when that says it better. */
export function BackButton({ label = 'Back', onPress, accessibilityLabel }: { label?: string; onPress: () => void; accessibilityLabel?: string }) {
  return <TopButton text={`‹ ${label}`} side={styles.topLeft} onPress={onPress} accessibilityLabel={accessibilityLabel ?? label} />;
}

/** The way past an introduction, at the screen's top right. */
export function SkipButton({ onPress, accessibilityHint }: { onPress: () => void; accessibilityHint?: string }) {
  return <TopButton text="Skip ›" side={styles.topRight} onPress={onPress} accessibilityLabel="Skip" accessibilityHint={accessibilityHint} />;
}

/** A round button with a picture at the screen's top right: the way to the Settings. */
export function TopIconButton({ children, onPress, accessibilityLabel }: { children: ReactNode; onPress: () => void; accessibilityLabel: string }) {
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.top, styles.topIcon, { top: insets.top + 8 }, pressed && styles.pressed]}>
      {children}
    </Pressable>
  );
}

function TopButton({
  text,
  side,
  onPress,
  accessibilityLabel,
  accessibilityHint,
}: {
  text: string;
  side: ViewStyle;
  onPress: () => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.top, side, { top: insets.top + 8 }, pressed && styles.pressed]}>
      <Text style={styles.topText}>{text}</Text>
    </Pressable>
  );
}

/** What went wrong, where it went wrong. */
export function ErrorNote({ children, lines }: { children: ReactNode; lines?: number }) {
  return (
    <Text style={styles.error} numberOfLines={lines} accessibilityLiveRegion="polite">
      {children}
    </Text>
  );
}

/** A section's label: small gold capitals. */
export function SectionLabel({ children, style }: { children: string; style?: TextStyle }) {
  return (
    <Text style={[TEXT.label, style]} accessibilityRole="header">
      {children.toUpperCase()}
    </Text>
  );
}

/** A screen's or a card's title, in the serif. */
export function Title({ children, size = 24, style }: { children: ReactNode; size?: number; style?: TextStyle }) {
  return (
    <Text style={[styles.title, { fontSize: size }, style]} accessibilityRole="header">
      {children}
    </Text>
  );
}

/** Shared text styles for places that lay text out themselves. */
export const TEXT = StyleSheet.create({
  body: { color: UI.text, fontSize: 15, lineHeight: 21 },
  muted: { color: UI.muted, fontSize: 13, lineHeight: 18 },
  number: { color: UI.cream, fontWeight: '800', fontVariant: ['tabular-nums'] },
  /** Small gold capitals: a section's label, and the line over a title. */
  label: { color: UI.goldText, fontSize: 12, fontWeight: '800', letterSpacing: 1.2 },
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: UI.ink,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: UI.line,
    padding: 16,
  },
  cardStrong: { borderWidth: 1.5, borderColor: UI.goldLine },
  button: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: RADIUS.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: UI.action, borderWidth: 1.5, borderColor: UI.goldLine },
  primaryPressed: { backgroundColor: UI.actionPressed },
  secondary: { borderWidth: 1, borderColor: UI.line },
  danger: { backgroundColor: UI.ember },
  buttonOff: { backgroundColor: UI.raised, borderColor: UI.lineSoft },
  pressed: { opacity: 0.75 },
  buttonText: { color: UI.cream, fontFamily: FONT.title, fontSize: 17, fontWeight: '700' },
  buttonTextOff: { color: UI.faint },
  pill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
    backgroundColor: UI.well,
    borderWidth: 1,
    borderColor: UI.lineSoft,
  },
  pillBad: { borderColor: UI.bad },
  pillText: { color: UI.cream, fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  goodText: { color: UI.good },
  badText: { color: UI.bad },
  goldText: { color: UI.goldText },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    minHeight: 36,
    maxWidth: '100%',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: UI.panel,
  },
  chipMagic: { borderColor: UI.magic, backgroundColor: 'rgba(52,30,84,0.88)' },
  chipBad: { borderColor: UI.bad, backgroundColor: 'rgba(110,30,20,0.88)' },
  chipOn: { backgroundColor: UI.action },
  chipIcon: { width: 20, height: 20 },
  chipText: { flexShrink: 1, color: UI.cream, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  chipCancel: { color: UI.cream, fontSize: 14, fontWeight: '800', paddingLeft: 4 },
  top: {
    position: 'absolute',
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: UI.panel,
  },
  topLeft: { left: 12 },
  topRight: { right: 12 },
  topIcon: { right: 12, width: 40, height: 40, paddingHorizontal: 0, alignItems: 'center' },
  topText: { color: UI.cream, fontSize: 15, fontWeight: '700' },
  error: { color: UI.cream, backgroundColor: UI.ember, borderRadius: RADIUS.box, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, lineHeight: 19 },
  title: { color: UI.cream, fontFamily: FONT.title, fontWeight: '700' },
});
