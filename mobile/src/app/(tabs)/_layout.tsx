// The bottom tab bar, styled like the kingdom mockup in UI Assets/, with the design
// document's four tabs: Map, Kingdom, Army, Chronicle (see docs/art.md for why not Battle
// and Store). The Chronicle shows as coming soon until it exists. Tab screens stay
// mounted when you switch, so the map keeps its state. A new player picks a hero and names
// their Ruler first: the hero picker covers the tabs until they do.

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
  chronicle: require('@/assets/ui/tab-chronicle.png'),
} satisfies Record<string, ImageSourcePropType>;

type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> & { icon: ImageSourcePropType; label: string };

function TabButton({ icon, label, isFocused, ...props }: TabButtonProps) {
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: isFocused }}
      style={({ pressed }) => [styles.tab, isFocused && styles.tabOn, pressed && styles.pressed]}>
      <Image source={icon} style={styles.icon} />
      <Text style={[styles.label, isFocused && styles.labelOn]}>{label}</Text>
    </Pressable>
  );
}

/** A tab for a screen that doesn't exist yet. */
function SoonTab({ icon, label }: { icon: ImageSourcePropType; label: string }) {
  return (
    <View style={[styles.tab, styles.soon]} accessible accessibilityRole="tab" accessibilityLabel={`${label}, coming soon`} accessibilityState={{ disabled: true }}>
      <Image source={icon} style={styles.icon} />
      <Text style={styles.label}>Soon</Text>
    </View>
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
            <SoonTab icon={ICONS.chronicle} label="Chronicle" />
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
  root: { flex: 1, backgroundColor: UI.ink },
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    gap: 4,
    paddingTop: 6,
    paddingHorizontal: 8,
    backgroundColor: UI.ink,
    borderTopWidth: 2,
    borderTopColor: UI.goldLine,
  },
  tab: {
    flex: 1,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  tabOn: { backgroundColor: UI.selected, borderColor: UI.goldLine },
  soon: { opacity: 0.4 },
  pressed: { opacity: 0.7 },
  icon: { width: 34, height: 34 },
  label: { color: UI.muted, fontSize: 11, fontWeight: '600' },
  labelOn: { color: UI.gold },
});
