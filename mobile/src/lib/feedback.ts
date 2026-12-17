// The game's sounds and vibrations for its reward moments (docs/sound.md): a chest opened, a battle
// won or lost, a deed earned, a building raised, a Ruler level gained. And its music, quietly, on
// the screens away from the map (hooks/use-music.ts). Sounds and music mix with whatever the player
// is listening to (never pausing it), play even when the phone is on silent (the switches are the
// way to mute them), and play only while the app is open. Sounds, music and vibration can each be
// turned off on the Ruler screen; the choice is kept on the phone.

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

/** The music: a harp and recorder waltz that loops (scripts/generate-music.mjs). */
const MUSIC = require('@/assets/sounds/music-realm.wav');
/** How loud the music plays: well under the game's own sounds. */
const MUSIC_VOLUME = 0.3;
/** How long the music takes to fade in or out. */
const MUSIC_FADE_MS = 1200;
/** Leaving a music screen waits this long, so moving between two of them doesn't stop it. */
const MUSIC_LINGER_MS = 400;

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
const MUSIC_KEY = 'music_off';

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
export function musicOn(): boolean {
  return !readOff(MUSIC_KEY);
}
/** Turns the music on or off, at once (fading in on a music screen, or out). */
export function setMusicOn(on: boolean) {
  setKv(MUSIC_KEY, on ? null : '1');
  updateMusic();
}

const players: Partial<Record<Sound, AudioPlayer>> = {};
/**
 * The audio mode, set before the first sound plays. On iOS, staying quiet on silent
 * (playsInSilentMode false) left most players hearing nothing: many keep their iPhone on silent.
 */
let mode: Promise<unknown> | null = null;
function audioMode() {
  mode ??= setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false }).catch(() => {});
  return mode;
}

/** Plays a sound from its start, unless sounds are off or the app isn't in front. */
export function playSound(sound: Sound) {
  if (!soundOn() || AppState.currentState !== 'active') return;
  try {
    let player = players[sound];
    if (!player) {
      player = createAudioPlayer(SOUNDS[sound]);
      player.volume = VOLUME;
      players[sound] = player;
    }
    const p = player;
    audioMode()
      .then(() => p.seekTo(0))
      .catch(() => {})
      .then(() => p.play())
      .catch(() => {});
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

/** Music screens in front now (there may be two for a moment, as one replaces the other). */
let musicScreens = 0;
let music: AudioPlayer | null = null;
let musicFade: ReturnType<typeof setInterval> | null = null;
let musicLinger: ReturnType<typeof setTimeout> | null = null;
let watchingApp = false;

const musicWanted = () => musicScreens > 0 && musicOn() && AppState.currentState === 'active';

/** Eases the music's volume to `target`, then runs `then`. A new fade replaces one under way. */
function fadeMusic(target: number, then?: () => void) {
  const p = music;
  if (!p) return;
  if (musicFade) clearInterval(musicFade);
  const from = p.volume;
  const steps = Math.max(1, Math.round(MUSIC_FADE_MS / 50));
  let step = 0;
  musicFade = setInterval(() => {
    step += 1;
    try {
      p.volume = from + ((target - from) * step) / steps;
    } catch {
      // a player that went away: nothing left to fade
    }
    if (step >= steps) {
      if (musicFade) clearInterval(musicFade);
      musicFade = null;
      then?.();
    }
  }, 50);
}

/** Plays or stops the music to match: a music screen in front, music on, the app in front. */
function updateMusic() {
  if (!watchingApp) {
    watchingApp = true;
    // Leaving the app stops the music at once (a fade wouldn't run in the background); coming back
    // fades it in again.
    AppState.addEventListener('change', (state) => {
      if (state === 'active') return updateMusic();
      if (musicFade) clearInterval(musicFade);
      musicFade = null;
      try {
        music?.pause();
      } catch {
        // nothing playing
      }
    });
  }
  if (musicWanted()) {
    if (musicLinger) clearTimeout(musicLinger);
    musicLinger = null;
    try {
      if (!music) {
        music = createAudioPlayer(MUSIC);
        music.loop = true;
        music.volume = 0;
      }
      const p = music;
      if (p.playing) fadeMusic(MUSIC_VOLUME);
      else
        audioMode().then(() => {
          if (!musicWanted() || p.playing) return;
          p.play();
          fadeMusic(MUSIC_VOLUME);
        });
    } catch {
      // Music that can't play is never worth an error.
    }
  } else if (music && !musicLinger) {
    musicLinger = setTimeout(() => {
      musicLinger = null;
      if (!musicWanted()) fadeMusic(0, () => music?.pause());
    }, MUSIC_LINGER_MS);
  }
}

/**
 * A music screen came to the front: the music plays (fading in) until the returned function says
 * it left. hooks/use-music.ts calls this.
 */
export function wantMusic(): () => void {
  musicScreens += 1;
  updateMusic();
  return () => {
    musicScreens = Math.max(0, musicScreens - 1);
    updateMusic();
  };
}
