// The bottom tab bar, in the game's navy and gold (components/theme.ts), with the design
// document's tabs: Map, Kingdom, Army (see docs/art.md for why not Battle and Store; the
// Chronicle joins them once it exists). Tab screens stay mounted when you switch, so the map
// keeps its state. A new player picks a hero and names their Ruler first: the hero picker
// covers the tabs until they do.

import { TabList, TabSlot, TabTrigger, type TabTriggerSlotProps, Tabs } from 'expo-router/ui';
import { Image, type ImageSourcePropType, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HeroPicker } from '@/components/hero-picker';
import { UI } from '@/components/theme';
import { useRuler } from '@/hooks/use-ruler';

const ICONS = {
  map: require('@/assets/ui/tab-map.png'),
  kingdom: require('@/assets/ui/tab-kingdom.png'),
  army: require('@/assets/ui/tab-army.png'),
} satisfies Record<string, ImageSourcePropType>;

type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> & { icon: ImageSourcePropType; label: string };

function TabButton({ icon, label, isFocused, ...props }: TabButtonProps) {
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: isFocused }}
      style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
      <Image source={icon} style={[styles.icon, !isFocused && styles.iconOff]} />
      <Text style={[styles.label, isFocused && styles.labelOn]}>{label}</Text>
      <View style={[styles.mark, isFocused && styles.markOn]} />
    </Pressable>
  );
}

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { ruler } = useRuler();
  return (
    <View style={styles.root}>
      <Tabs style={styles.root}>
        <TabSlot />
        <TabList asChild>
          {/* TabList's asChild child must get one style object, not an array. */}
          <View style={StyleSheet.flatten([styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }])}>
            <TabTrigger name="map" href="/" asChild>
              <TabButton icon={ICONS.map} label="Map" />
            </TabTrigger>
            <TabTrigger name="kingdom" href="/kingdom" asChild>
              <TabButton icon={ICONS.kingdom} label="Kingdom" />
            </TabTrigger>
            <TabTrigger name="army" href="/army" asChild>
              <TabButton icon={ICONS.army} label="Army" />
            </TabTrigger>
          </View>
        </TabList>
      </Tabs>
      {/* null: loaded, and no hero yet. undefined (loading, or offline) leaves the game playable. */}
      {ruler === null && (
        <View style={StyleSheet.absoluteFill}>
          <HeroPicker onDone={() => {}} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: UI.night },
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingTop: 6,
    paddingHorizontal: 8,
    backgroundColor: UI.ink,
    borderTopWidth: 1,
    borderTopColor: UI.line,
  },
  tab: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2 },
  pressed: { opacity: 0.7 },
  icon: { width: 32, height: 32 },
  iconOff: { opacity: 0.65 },
  label: { color: UI.muted, fontSize: 11, fontWeight: '600' },
  labelOn: { color: UI.goldText },
  // A short gold bar under the selected tab.
  mark: { width: 22, height: 3, borderRadius: 2, marginTop: 2, backgroundColor: 'transparent' },
  markOn: { backgroundColor: UI.gold },
});
