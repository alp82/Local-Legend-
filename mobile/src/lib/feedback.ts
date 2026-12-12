// The game's sounds and vibrations for its reward moments (docs/sound.md): a chest opened, a battle
// won or lost, a deed earned, a building raised, a Ruler level gained. Sounds mix with whatever the
// player is listening to (never pausing it), stay quiet when the phone is on silent, and play only
// while the app is open. Both can be turned off on the Ruler screen; the choice is kept on the phone.

import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { AppState } from 'react-native';

import { getKv, setKv } from './db';
import type { RewardKind } from './detoursApi';

/** The sounds (scripts/generate-sounds.mjs). */
const SOUNDS = {
  chestGold: require('@/assets/sounds/chest-gold.wav'),
  chestCrystal: require('@/assets/sounds/chest-crystal.wav'),
  chestGem: require('@/assets/sounds/chest-gem.wav'),
  victory: require('@/assets/sounds/victory.wav'),
  defeat: require('@/assets/sounds/defeat.wav'),
  deed: require('@/assets/sounds/deed.wav'),
  build: require('@/assets/sounds/build.wav'),
  levelUp: require('@/assets/sounds/level-up.wav'),
} as const;
export type Sound = keyof typeof SOUNDS;

/** How loud the game's sounds play, so they sit under the player's own music. */
const VOLUME = 0.7;

export type Reward = 'chest' | 'victory' | 'defeat' | 'deed' | 'build' | 'levelUp';

/** What each reward moment plays and how it buzzes. */
const MOMENTS: Record<Reward, { sound: Sound; buzz: () => Promise<void> }> = {
  chest: { sound: 'chestGold', buzz: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) },
  victory: { sound: 'victory', buzz: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) },
  defeat: { sound: 'defeat', buzz: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error) },
  deed: { sound: 'deed', buzz: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) },
  build: { sound: 'build', buzz: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium) },
  levelUp: { sound: 'levelUp', buzz: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) },
};
const CHEST_SOUNDS: Record<RewardKind, Sound> = { common: 'chestGold', crystal: 'chestCrystal', gem: 'chestGem' };

const SOUND_KEY = 'sound_off';
const HAPTICS_KEY = 'haptics_off';

function readOff(key: string): boolean {
  try {
    return getKv(key) === '1';
  } catch {
    return false;
  }
}

export function soundOn(): boolean {
  return !readOff(SOUND_KEY);
}
export function hapticsOn(): boolean {
  return !readOff(HAPTICS_KEY);
}
export function setSoundOn(on: boolean) {
  setKv(SOUND_KEY, on ? null : '1');
}
export function setHapticsOn(on: boolean) {
  setKv(HAPTICS_KEY, on ? null : '1');
}

const players: Partial<Record<Sound, AudioPlayer>> = {};
let modeSet = false;

/** Plays a sound from its start, unless sounds are off or the app isn't in front. */
export function playSound(sound: Sound) {
  if (!soundOn() || AppState.currentState !== 'active') return;
  try {
    if (!modeSet) {
      modeSet = true;
      setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false }).catch(() => {});
    }
    let player = players[sound];
    if (!player) {
      player = createAudioPlayer(SOUNDS[sound]);
      player.volume = VOLUME;
      players[sound] = player;
    }
    const p = player;
    p.seekTo(0)
      .catch(() => {})
      .then(() => p.play());
  } catch {
    // A sound that can't play is never worth an error.
  }
}

/** A light tap under the finger, for the main buttons (March out, Build, Claim). */
export function tap() {
  if (!hapticsOn()) return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

/** A reward moment: its sound and its buzz. A chest plays the sound of what it held. */
export function celebrate(reward: Reward, chest?: RewardKind) {
  const moment = MOMENTS[reward];
  playSound(chest ? CHEST_SOUNDS[chest] : moment.sound);
  if (hapticsOn() && AppState.currentState === 'active') moment.buzz().catch(() => {});
}
