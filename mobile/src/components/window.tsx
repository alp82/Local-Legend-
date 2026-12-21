// Everything that opens over a screen: the cards, the dialogs, and whole screens like a building's.
// <AppWindow> goes where the thing is opened, and <WindowHost>, around the app (app/_layout.tsx),
// draws every open one over the app, the newest on top.
//
// They are plain views in the app's own window, never React Native's Modal. On iOS a Modal is a
// window of its own, and iOS drops or delays closing one while another opens, or while a
// LayoutAnimation runs: the player was left with an empty black window after building the Barracks
// in the first steps. Plain views can open over each other, and several can close and open at once.

import { createContext, type ReactNode, use, useEffect, useEffectEvent, useId, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { Animated, BackHandler, Easing, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

type Entrance = 'fade' | 'slide';
type Layer = { id: string; content: ReactNode; onClose: () => void; animation: Entrance; closing: boolean };

/** How long one takes to open and to go, in ms. */
const OPEN_MS: Record<Entrance, number> = { fade: 200, slide: 320 };
const CLOSE_MS: Record<Entrance, number> = { fade: 160, slide: 260 };

let layers: readonly Layer[] = [];
const listeners = new Set<() => void>();

function set(next: readonly Layer[]) {
  layers = next;
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Opens a window, or draws an open one again with what it holds now. */
function show(layer: Omit<Layer, 'closing'>) {
  const open = { ...layer, closing: false };
  set(layers.some((l) => l.id === layer.id) ? layers.map((l) => (l.id === layer.id ? open : l)) : [...layers, open]);
}

/** Lets a window go: it fades with what it last held, then `remove` takes it away. */
function hide(id: string) {
  if (layers.some((l) => l.id === id && !l.closing)) set(layers.map((l) => (l.id === id ? { ...l, closing: true } : l)));
}

function remove(id: string) {
  set(layers.filter((l) => l.id !== id || !l.closing));
}

/** Inside a window: whether it's going. A window opened from inside it goes with it. */
const Closing = createContext(false);

type Props = {
  children: ReactNode;
  /** Android's back button, and VoiceOver's escape gesture. */
  onClose: () => void;
  /** `slide`: up from the bottom, for whole screens. */
  animation?: Entrance;
};

/** Shows `children` over the whole app for as long as it's rendered. */
export function AppWindow({ children, onClose, animation = 'fade' }: Props) {
  const id = useId();
  const closing = use(Closing);
  // Before paint, so the window never shows a frame behind the screen that opened it.
  useLayoutEffect(() => {
    if (closing) hide(id);
    else show({ id, content: children, onClose, animation });
  }, [id, closing, children, onClose, animation]);
  useLayoutEffect(() => () => hide(id), [id]);
  return null;
}

/** The app with its open windows over it. */
export function WindowHost({ children }: { children: ReactNode }) {
  const open = useSyncExternalStore(subscribe, () => layers, () => layers);
  const top = open.findLast((l) => !l.closing);
  const back = useEffectEvent(() => top?.onClose());
  const covered = top !== undefined;
  useEffect(() => {
    if (Platform.OS !== 'android' || !covered) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => sub.remove();
  }, [covered]);
  return (
    <View style={styles.root}>
      <View style={styles.app} collapsable={false} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}>
        {children}
      </View>
      {open.map((l) => (
        <LayerView key={l.id} layer={l} top={l === top} />
      ))}
    </View>
  );
}

function LayerView({ layer, top }: { layer: Layer; top: boolean }) {
  const { id, animation, closing } = layer;
  const { height } = useWindowDimensions();
  const [shown] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const duration = closing ? CLOSE_MS[animation] : OPEN_MS[animation];
    Animated.timing(shown, {
      toValue: closing ? 0 : 1,
      duration,
      easing: closing ? Easing.in(Easing.quad) : Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    if (!closing) return;
    // On a timer, not when the fade says it's done: a fade cut short must not leave it standing.
    const t = setTimeout(() => remove(id), duration + 20);
    return () => clearTimeout(t);
  }, [id, animation, closing, shown]);

  return (
    <Animated.View
      collapsable={false}
      // One that's going no longer takes taps.
      pointerEvents={closing ? 'none' : 'auto'}
      accessibilityViewIsModal={top}
      importantForAccessibility={top ? 'auto' : 'no-hide-descendants'}
      onAccessibilityEscape={layer.onClose}
      style={[
        StyleSheet.absoluteFill,
        animation === 'fade'
          ? { opacity: shown }
          : { transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }] },
      ]}>
      <Closing value={closing}>{layer.content}</Closing>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  // Its own stack: nothing in the app can reach over an open window.
  app: { flex: 1, zIndex: 0 },
});
