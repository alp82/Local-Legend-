// A small panel over the bottom of the map: what was tapped or asked, a line or two, and what to do
// about it. The map stays in view and in reach above it. The "?" marks, a reclaim, the player's castle,
// a site that isn't a mine, and the asks for the player's location all use it.

import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { CloseButton } from './lair-ui';
import { UI } from './theme';
import { Button, Card, TEXT, Title } from './ui';

export type PanelAction = { label: string; onPress: () => void; kind?: 'primary' | 'secondary' };

export function MapPanel({
  title,
  line,
  text,
  children,
  actions = [],
  onClose,
}: {
  title: string;
  /** Under the title, in gold: what it is, how far. */
  line?: string;
  text?: ReactNode;
  /** Under the words: anything else it shows. */
  children?: ReactNode;
  /** Side by side, the one to press last. */
  actions?: PanelAction[];
  /** Without one, the panel waits for an answer. */
  onClose?: () => void;
}) {
  return (
    <Card strong style={styles.panel}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Title size={20}>{title}</Title>
          {line && <Text style={styles.line}>{line}</Text>}
        </View>
        {onClose && <CloseButton inline onPress={onClose} />}
      </View>
      {text && <Text style={TEXT.body}>{text}</Text>}
      {children}
      {actions.length > 0 && (
        <View style={styles.actions}>
          {actions.map((a) => (
            <Button key={a.label} label={a.label} kind={a.kind} onPress={a.onPress} style={styles.action} />
          ))}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // As wide as its words need, sharing the space left over.
  action: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto' },
  panel: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  line: { color: UI.goldText, fontSize: 14, fontWeight: '700', marginTop: 2 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 2 },
});
