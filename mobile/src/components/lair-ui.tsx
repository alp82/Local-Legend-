// What every card that opens over a screen is made of, after the concepts in UI Assets/Example -
// lair card.png, Example - lair victory.png and Example - chest card.png: the card itself in its
// gold frame, its art (cut by scripts/cut-lair-art.mjs), the name plate, section titles between gold
// lines, the close button, the big blue button and the quiet one under it, and the panel that sets
// your Attack against a Defense. A new card starts from PopupCard.

import type { ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { FONT, UI } from './theme';
import { AppWindow } from './window';

export const LAIR_ART = {
  cardHero: require('@/assets/lair/card-hero.jpg'),
  victoryHero: require('@/assets/lair/victory-hero.jpg'),
  chest: require('@/assets/lair/chest.jpg'),
  attack: require('@/assets/lair/icon-attack.png'),
  defense: require('@/assets/lair/icon-defense.png'),
  vs: require('@/assets/lair/icon-vs.png'),
  xp: require('@/assets/lair/icon-xp.png'),
};
/** The paintings' shapes (width / height, scripts/cut-lair-art.mjs), so they fill the card's width. */
export const CARD_HERO_RATIO = 842 / 318;
export const VICTORY_HERO_RATIO = 842 / 462;

/** The cards' navy: the art fades into it at its edges. */
export const LAIR_NAVY = '#0F2236';
/** The name plate's color says what a card is about. */
export const PLATE = {
  /** A lair, a loss, something that can't be done. */
  danger: '#6A1E28',
  /** Places and things: a chest, a mine, a building, the Treasury. */
  info: '#16365A',
  /** Won: a mine captured, land reclaimed. */
  won: '#1F6A3A',
  /** A Ruler level, a unit's new tier, the app's own questions. */
  proud: '#1F4E8C',
  /** Trades, land and deeds. */
  gold: '#7A5314',
  /** Spells and the Mist. */
  magic: '#46308C',
};

/** The card's name on a plate with pointed ends (PLATE), over the bottom of its picture. */
export function NamePlate({ text, color = PLATE.danger }: { text: string; color?: string }) {
  return (
    <View style={styles.plateRow} accessibilityRole="header">
      <View style={[styles.plateEnd, { backgroundColor: color }]} />
      <View style={[styles.plate, { backgroundColor: color }]}>
        <Text style={styles.plateStar}>✦</Text>
        <Text style={[styles.plateText, text.length > 15 && styles.plateTextLong]} numberOfLines={1} adjustsFontSizeToFit>
          {text}
        </Text>
        <Text style={styles.plateStar}>✦</Text>
      </View>
      <View style={[styles.plateEnd, { backgroundColor: color }]} />
    </View>
  );
}

/** A section's name in spaced gold capitals between two gold lines. */
export function SectionTitle({ text }: { text: string }) {
  return (
    <View style={styles.sectionRow}>
      <View style={styles.sectionLine} />
      <Text style={styles.sectionText}>{text}</Text>
      <View style={styles.sectionLine} />
    </View>
  );
}

/** A line with gold rules either side, for the line under the name plate. */
export function RuledLine({ children }: { children: ReactNode }) {
  return (
    <View style={styles.ruledRow}>
      <View style={styles.ruledLine} />
      <Text style={styles.ruledText}>{children}</Text>
      <View style={styles.ruledLine} />
    </View>
  );
}

/**
 * Your Attack against the lair's Defense, with the VS shield between them. `tone` tints the
 * panel: good (you'd win), bad (you wouldn't), or plain.
 */
export function Versus({
  attack,
  defense,
  attackColor,
  attackLabel,
  defenseLabel,
  tone = 'plain',
  children,
}: {
  attack: string;
  defense: string;
  attackColor: string;
  attackLabel?: string;
  defenseLabel?: string;
  tone?: 'good' | 'bad' | 'plain';
  children?: ReactNode;
}) {
  return (
    <View style={[styles.versus, tone === 'good' && styles.versusGood, tone === 'bad' && styles.versusBad]}>
      <View style={styles.versusRow}>
        <View style={styles.side}>
          {attackLabel && <Text style={styles.sideLabel}>{attackLabel}</Text>}
          <View style={styles.sideValueRow}>
            <Image source={LAIR_ART.attack} style={styles.sideIcon} />
            <Text style={[styles.sideValue, { color: attackColor }]} numberOfLines={1} adjustsFontSizeToFit>
              {attack}
            </Text>
          </View>
        </View>
        <Image source={LAIR_ART.vs} style={styles.vs} />
        <View style={styles.side}>
          {defenseLabel && <Text style={styles.sideLabel}>{defenseLabel}</Text>}
          <View style={styles.sideValueRow}>
            <Image source={LAIR_ART.defense} style={styles.sideIcon} />
            <Text style={styles.sideValue} numberOfLines={1} adjustsFontSizeToFit>
              {defense}
            </Text>
          </View>
        </View>
      </View>
      {children}
    </View>
  );
}

/** The ✕ in a gold ring at the card's top right, over its picture; `inline`: smaller, in a panel's first row. */
export function CloseButton({ onPress, inline, style }: { onPress: () => void; inline?: boolean; style?: ViewStyle }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Close"
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.close, inline && styles.closeInline, style, pressed && styles.closePressed]}>
      <Text style={[styles.closeText, inline && styles.closeTextInline]}>✕</Text>
    </Pressable>
  );
}

/** The card's one thing to do: big and blue, with a gold rim. `children` draw behind its words. */
export function MainButton({
  label,
  onPress,
  disabled,
  busy,
  danger,
  children,
  accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Waiting for the server: a spinner in the words' place. */
  busy?: boolean;
  /** Something that can't be undone: red. */
  danger?: boolean;
  children?: ReactNode;
  accessibilityHint?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        lairStyles.button,
        danger && styles.buttonDanger,
        disabled && lairStyles.buttonOff,
        pressed && (danger ? styles.buttonDangerPressed : lairStyles.buttonPressed),
      ]}>
      {children}
      {busy ? (
        <ActivityIndicator color={UI.cream} />
      ) : (
        <Text style={[lairStyles.buttonText, disabled && lairStyles.buttonTextOff]} numberOfLines={1} adjustsFontSizeToFit>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/** The way out under the main button: "Not now", "Later". */
export function QuietButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.quiet, pressed && styles.quietPressed]}>
      <Text style={styles.quietText}>{label}</Text>
    </Pressable>
  );
}

/** How things stand, in a box: gold, or green when it's done. */
export function StatusBox({ text, good }: { text: string; good?: boolean }) {
  return (
    <View style={[styles.status, good && styles.statusGood]}>
      <Text style={[styles.statusText, good && styles.statusTextGood]}>{text}</Text>
    </View>
  );
}

type PopupProps = {
  children: ReactNode;
  onClose: () => void;
};

/** A card over whatever screen is open, in its own window: the gold frame and the ✕, and it scrolls on a short phone. */
export function PopupCard(props: PopupProps) {
  return (
    <AppWindow onClose={props.onClose}>
      <PopupCardView {...props} />
    </AppWindow>
  );
}

/** PopupCard without the window, for the overlay of a building's screen. */
export function PopupCardView({ children, onClose }: PopupProps) {
  return (
    <View style={styles.popupRoot}>
      <Pressable style={styles.popupScrim} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
      <View style={[lairStyles.card, styles.popup]} accessibilityViewIsModal>
        <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={styles.popupScroll}>
          {children}
        </ScrollView>
        <CardFrame />
        <CloseButton onPress={onClose} />
      </View>
    </View>
  );
}

/** The width inside PopupCard's border, for the picture at its top. */
export function popupWidth(screenWidth: number): number {
  return Math.min(screenWidth - 2 * POPUP_MARGIN, POPUP_MAX) - 2 * POPUP_BORDER;
}

/** The card's frame: a thin gold line inside its gold border, and a diamond in each corner. */
export function CardFrame() {
  return (
    <>
      <View style={styles.frame} pointerEvents="none" />
      {(['tl', 'tr', 'bl', 'br'] as const).map((c) => (
        <View key={c} style={[styles.corner, CORNERS[c]]} pointerEvents="none" />
      ))}
    </>
  );
}

export const LAIR_RADIUS = 22;
const POPUP_MAX = 400;
const POPUP_MARGIN = 14;
const POPUP_BORDER = 2;
const INSET = 5;
const CORNERS = {
  tl: { left: INSET - 4, top: INSET - 4 },
  tr: { right: INSET - 4, top: INSET - 4 },
  bl: { left: INSET - 4, bottom: INSET - 4 },
  br: { right: INSET - 4, bottom: INSET - 4 },
};

export const lairStyles = StyleSheet.create({
  /** The card itself: navy with a gold border. */
  card: {
    width: '100%',
    maxWidth: POPUP_MAX,
    borderRadius: LAIR_RADIUS,
    borderWidth: POPUP_BORDER,
    borderColor: UI.goldLine,
    backgroundColor: LAIR_NAVY,
    overflow: 'hidden',
  },
  blurb: {
    color: UI.text,
    fontFamily: FONT.title,
    fontSize: 15,
    fontStyle: 'italic',
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 6,
    paddingHorizontal: 22,
    opacity: 0.9,
  },
  /** The big blue button with a gold rim. */
  button: {
    marginTop: 16,
    marginHorizontal: 16,
    minHeight: 56,
    paddingHorizontal: 14,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: UI.goldText,
    backgroundColor: UI.action,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: UI.gold,
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  buttonOff: { backgroundColor: UI.raised, borderColor: UI.faint, shadowOpacity: 0, elevation: 0 },
  buttonPressed: { backgroundColor: UI.actionPressed },
  buttonText: { color: UI.cream, fontFamily: FONT.title, fontSize: 22, fontWeight: '800' },
  buttonTextOff: { color: UI.muted },
  /** What a battle would bring, under the two sides in Versus. */
  outcome: { fontFamily: FONT.title, fontSize: 15, fontStyle: 'italic', fontWeight: '700', textAlign: 'center', marginTop: 8, paddingHorizontal: 8 },
  /** Small print above the button, and what went wrong below it. */
  tip: { color: UI.muted, fontSize: 13, lineHeight: 18, textAlign: 'center', marginTop: 10, paddingHorizontal: 20 },
  message: { color: UI.bad, fontSize: 14, fontWeight: '700', textAlign: 'center', marginTop: 10, paddingHorizontal: 18 },
});

const styles = StyleSheet.create({
  // The zIndex keeps the pointed ends' own (-1) inside the row. Without it, phones tuck them under
  // the card's picture too, and only their lower halves show.
  plateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: -26, paddingHorizontal: 24, zIndex: 0 },
  plate: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 18,
    borderTopWidth: 2,
    borderBottomWidth: 2,
    borderColor: UI.goldText,
  },
  // The pointed ends: squares turned on their corners, tucked under the plate.
  plateEnd: {
    width: 37,
    height: 37,
    marginHorizontal: -18,
    borderWidth: 2,
    borderColor: UI.goldText,
    transform: [{ rotate: '45deg' }],
    zIndex: -1,
  },
  plateStar: { color: UI.goldText, fontSize: 14 },
  plateText: {
    color: UI.cream,
    fontFamily: FONT.title,
    fontSize: 28,
    fontWeight: '800',
    flexShrink: 1,
    textShadowColor: 'rgba(0,0,0,0.55)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
  // Over 15 letters don't fit a phone's card at full size.
  plateTextLong: { fontSize: 20 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18, paddingHorizontal: 22 },
  sectionLine: { flex: 1, height: 1.5, backgroundColor: UI.line },
  sectionText: { color: UI.goldText, fontFamily: FONT.title, fontSize: 14, fontWeight: '800', letterSpacing: 3 },
  ruledRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 10, paddingHorizontal: 16 },
  ruledLine: { flex: 1, maxWidth: 46, height: 1.5, backgroundColor: UI.goldLine },
  ruledText: { color: UI.cream, fontFamily: FONT.title, fontSize: 16, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  versus: {
    marginTop: 14,
    marginHorizontal: 14,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: 'rgba(6,18,34,0.7)',
  },
  versusGood: { backgroundColor: 'rgba(30,84,52,0.55)' },
  versusBad: { backgroundColor: 'rgba(96,30,36,0.5)', borderColor: 'rgba(255,138,117,0.6)' },
  versusRow: { flexDirection: 'row', alignItems: 'center' },
  side: { flex: 1, alignItems: 'center' },
  sideLabel: { color: UI.cream, fontFamily: FONT.title, fontSize: 15, fontWeight: '700' },
  sideValueRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  sideIcon: { width: 30, height: 30 },
  sideValue: { color: UI.cream, fontFamily: FONT.title, fontSize: 30, fontWeight: '800', fontVariant: ['tabular-nums'], flexShrink: 1 },
  vs: { width: 44, height: 44, marginHorizontal: 2 },
  frame: {
    position: 'absolute',
    left: INSET,
    right: INSET,
    top: INSET,
    bottom: INSET,
    borderRadius: LAIR_RADIUS - INSET,
    borderWidth: 1,
    borderColor: 'rgba(232,196,106,0.4)',
  },
  corner: { position: 'absolute', width: 8, height: 8, backgroundColor: UI.gold, transform: [{ rotate: '45deg' }] },
  close: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: UI.goldText,
    backgroundColor: 'rgba(15,34,54,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  closeInline: { position: 'relative', top: 0, right: 0, width: 32, height: 32, borderRadius: 16, borderWidth: 1.5 },
  closePressed: { opacity: 0.75, transform: [{ scale: 0.94 }] },
  closeText: { color: UI.cream, fontSize: 18, fontWeight: '800', marginTop: -1 },
  closeTextInline: { fontSize: 14 },
  buttonDanger: { backgroundColor: UI.ember },
  buttonDangerPressed: { opacity: 0.8 },
  quiet: { alignSelf: 'center', marginTop: 6, minHeight: 44, paddingHorizontal: 24, justifyContent: 'center' },
  quietPressed: { opacity: 0.6 },
  quietText: { color: UI.muted, fontFamily: FONT.title, fontSize: 17, fontWeight: '700' },
  status: {
    marginTop: 16,
    marginHorizontal: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(232,178,58,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(232,178,58,0.45)',
  },
  statusGood: { backgroundColor: 'rgba(140,224,138,0.12)', borderColor: 'rgba(140,224,138,0.5)' },
  statusText: { color: UI.text, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  statusTextGood: { color: UI.good },
  popupRoot: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: POPUP_MARGIN },
  popupScrim: { ...StyleSheet.absoluteFill, backgroundColor: UI.scrim },
  popup: { maxHeight: '94%' },
  popupScroll: { paddingBottom: 18 },
});
