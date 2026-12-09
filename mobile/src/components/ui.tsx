// The shared pieces every screen and card is built from, in the look of components/theme.ts:
// a card, a button, a pill, a section label and a title. Use these before styling anew.

import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, type TextStyle, View, type ViewStyle } from 'react-native';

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
      <Text style={[styles.buttonText, kind === 'secondary' && styles.secondaryText, disabled && styles.buttonTextOff]} numberOfLines={1}>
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

/** A section's label: small gold capitals. */
export function SectionLabel({ children, style }: { children: string; style?: TextStyle }) {
  return (
    <Text style={[styles.section, style]} accessibilityRole="header">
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
    paddingHorizontal: 18,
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
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  secondaryText: { color: UI.cream },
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
  section: { color: UI.goldText, fontSize: 12, fontWeight: '800', letterSpacing: 1.2 },
  title: { color: UI.cream, fontFamily: FONT.title, fontWeight: '700' },
});
