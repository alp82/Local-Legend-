// The Settings screen, opened by the gear on the Ruler screen: everything that can be switched on
// or off, and where to turn for help. Saving the kingdom to an email address, which is optional
// (docs/accounts.md), sound and vibration (docs/sound.md), reminders (docs/reminders.md), location for walks,
// acres or square kilometers, whether friends see the kingdom (docs/friends.md), how to play,
// privacy and contact, and the app's version with its update button. The testing tools are at the
// foot (app/debug.tsx).

import Constants from 'expo-constants';
import { hasServicesEnabledAsync } from 'expo-location';
import { router } from 'expo-router';
import { type ReactNode, useEffect, useEffectEvent, useState } from 'react';
import { AppState, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type Dialog, DialogCard } from '@/components/dialog-card';
import { SignInCard } from '@/components/sign-in-card';
import { UI } from '@/components/theme';
import { BackButton, Card, ErrorNote, SectionLabel, TEXT, Title } from '@/components/ui';
import { Welcome } from '@/components/welcome';
import { AppWindow } from '@/components/window';
import { shareKingdom, useFriends } from '@/hooks/use-friends';
import { setLandUnit, useLandUnit } from '@/hooks/use-land-unit';
import { redrawAfter } from '@/hooks/use-kingdom-card';
import { useRuler } from '@/hooks/use-ruler';
import { accountEmail, signOut } from '@/lib/account';
import { updateApp } from '@/lib/appUpdate';
import { errorText } from '@/lib/errors';
import { hapticsOn, musicOn, playSound, setHapticsOn, setMusicOn, setSoundOn, soundOn, tap } from '@/lib/feedback';
import { WHAT_FRIENDS_SEE } from '@/lib/friends';
import { ensureSession } from '@/lib/playerState';
import { reminderState, type ReminderState, turnOffReminders, turnOnReminders } from '@/lib/reminders';
import { openSettings, permissionState, type PermissionState, requestBackground, requestForeground, turnOnLocation } from '@/lib/tracking';

const CASTLE = require('@/assets/ui/icon-castle.png');
const PRIVACY_URL = 'https://github.com/alp82/Local-Legend-/blob/main/docs/privacy.md';
const CONTACT = 'alportac@gmail.com';

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const [howTo, setHowTo] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [update, setUpdate] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const { ruler } = useRuler();

  async function checkForUpdate() {
    setUpdating(true);
    await updateApp(setUpdate);
    setUpdating(false);
  }

  /** Opens an email that says who is writing, so their account can be found. */
  async function writeUs() {
    try {
      const account = (await ensureSession()).id;
      const body = `\n\n\nPlayer: ${ruler?.name ?? '-'}\nAccount: ${account}`;
      await Linking.openURL(`mailto:${CONTACT}?subject=${encodeURIComponent('Sneakers & Swords')}&body=${encodeURIComponent(body)}`);
    } catch {
      setProblem(`Write to ${CONTACT}.`);
    }
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 60, paddingBottom: insets.bottom + 24 }]}>
        <Title size={26} style={styles.center}>
          Settings
        </Title>
        {problem && <ErrorNote>{problem}</ErrorNote>}

        <AccountCard onProblem={setProblem} />
        <SoundCard />
        <RemindersCard onProblem={setProblem} />
        <LocationCard onProblem={setProblem} />
        <MapCard />
        <PrivacyCard />

        <Section title="Help">
          <LinkRow label="How to play" onPress={() => setHowTo(true)} />
          <LinkRow label="Write to us" note="Questions, or to delete your account" onPress={() => void writeUs()} />
          <LinkRow label="Privacy policy" onPress={() => Linking.openURL(PRIVACY_URL).catch(() => setProblem('That page didn’t open. Try again later.'))} last />
        </Section>

        <Section title="App">
          <LinkRow label="Check for an update" note={update ?? `Version ${Constants.expoConfig?.version ?? '–'}`} disabled={updating} onPress={() => void checkForUpdate()} />
          <LinkRow label="Testing tools" onPress={() => router.push('/debug')} last />
        </Section>
      </ScrollView>

      <BackButton onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      {howTo && (
        <AppWindow animation="slide" onClose={() => setHowTo(false)}>
          <Welcome last="Got it" onDone={() => setHowTo(false)} onClose={() => setHowTo(false)} />
        </AppWindow>
      )}
    </View>
  );
}

/** The email address the kingdom is saved to, if the player wants one (lib/account.ts). */
function AccountCard({ onProblem }: { onProblem: (text: string) => void }) {
  /** undefined while it loads; null without one. */
  const [email, setEmail] = useState<string | null>();
  const [signingIn, setSigningIn] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const read = useEffectEvent(() => {
    accountEmail().then(setEmail, (e: unknown) => {
      setEmail(null);
      onProblem(errorText(e));
    });
  });
  useEffect(() => read(), []);

  function askSignOut(from: string) {
    setDialog({
      tone: 'calm',
      kicker: 'Account',
      icon: CASTLE,
      title: 'Sign out?',
      body: `Your kingdom stays saved to ${from}. This phone starts a new one until you sign in again.`,
      confirm: {
        label: 'Sign out',
        danger: true,
        // It starts the app again.
        run: async () => {
          await signOut();
          return null;
        },
      },
    });
  }

  return (
    <Section title="Account">
      {email ? (
        <LinkRow label="Sign out" note={`Your kingdom is saved to ${email}`} onPress={() => askSignOut(email)} last />
      ) : (
        <LinkRow
          label="Sign in with your email"
          note="Optional. You keep your kingdom if you lose or change your phone, and you can play it on another one."
          disabled={email === undefined}
          onPress={() => setSigningIn(true)}
          last
        />
      )}
      {signingIn && <SignInCard onSaved={() => accountEmail().then(setEmail, () => {})} onClose={() => setSigningIn(false)} />}
      {dialog && <DialogCard dialog={dialog} onClose={() => setDialog(null)} />}
    </Section>
  );
}

/** Sounds, music and vibration, each on or off (lib/feedback.ts). */
function SoundCard() {
  const [sound, setSound] = useState(soundOn);
  const [music, setMusic] = useState(musicOn);
  const [haptics, setHaptics] = useState(hapticsOn);
  return (
    <Section title="Sound">
      <SwitchRow
        label="Sounds"
        value={sound}
        onChange={(on) => {
          setSoundOn(on);
          setSound(on);
          if (on) playSound('chestGold');
        }}
      />
      <SwitchRow
        label="Music"
        note="Plays along with your own music or podcast"
        value={music}
        onChange={(on) => {
          setMusicOn(on);
          setMusic(on);
        }}
      />
      <SwitchRow
        label="Vibration"
        value={haptics}
        onChange={(on) => {
          setHapticsOn(on);
          setHaptics(on);
          if (on) tap();
        }}
        last
      />
    </Section>
  );
}

/** Whether the phone may remind the player to come back, at most twice a week (lib/reminders.ts). */
function RemindersCard({ onProblem }: { onProblem: (text: string) => void }) {
  const [state, setState] = useState<ReminderState | null>(null);

  const read = useEffectEvent(() => {
    reminderState().then(setState, () => {});
  });
  useEffect(() => {
    read();
    // Back from the phone's own settings.
    const sub = AppState.addEventListener('change', (s) => s === 'active' && read());
    return () => sub.remove();
  }, []);

  async function change(on: boolean) {
    try {
      if (on) setState(await turnOnReminders());
      else {
        setState('off');
        await turnOffReminders();
      }
    } catch (e) {
      onProblem(errorText(e));
    }
  }

  return (
    <Section title="Notifications">
      <SwitchRow
        label="Reminders"
        note={
          state === 'blocked'
            ? 'Notifications are off for the app. Tap the switch to open your phone’s settings.'
            : 'At most 2 a week: the weekend boss, and chests or lairs'
        }
        value={state === 'on'}
        disabled={state === null}
        onChange={(on) => void change(on)}
        last
      />
    </Section>
  );
}

const LOCATION_NOTES: Record<PermissionState, string> = {
  granted: 'On, also while your phone is locked',
  'background-ask': 'On only while the app is open, so walks can’t be recorded yet',
  'background-denied': 'On only while the app is open, so walks can’t be recorded yet',
  'foreground-ask': 'Off. You need it to record walks and fight bosses.',
  'foreground-denied': 'Off. You need it to record walks and fight bosses.',
};

/** Whether the phone shares its location, and the way to change that. */
function LocationCard({ onProblem }: { onProblem: (text: string) => void }) {
  const [state, setState] = useState<PermissionState | null>(null);
  /** The phone's own location switch, for every app. */
  const [phoneOn, setPhoneOn] = useState(true);
  const allowed = state !== null && !state.startsWith('foreground');
  const phoneOff = allowed && !phoneOn;

  const read = useEffectEvent(() => {
    permissionState().then(setState, () => {});
    hasServicesEnabledAsync().then(setPhoneOn, () => {});
  });
  useEffect(() => {
    read();
    // Back from the phone's own settings.
    const sub = AppState.addEventListener('change', (s) => s === 'active' && read());
    return () => sub.remove();
  }, []);

  async function change() {
    try {
      if (phoneOff) setPhoneOn(await turnOnLocation());
      else if (state === 'foreground-ask') setState(await requestForeground());
      else if (state === 'background-ask') setState(await requestBackground());
      else await openSettings();
    } catch (e) {
      onProblem(errorText(e));
    }
  }

  return (
    <Section title="Location">
      <LinkRow
        label={phoneOff ? 'Turn on your phone’s location' : state === 'foreground-ask' || state === 'background-ask' ? 'Turn on for walks' : 'Open phone settings'}
        note={phoneOff ? 'Off for every app. You need it to record walks and fight bosses.' : state ? LOCATION_NOTES[state] : '…'}
        onPress={() => void change()}
        last
      />
    </Section>
  );
}

/** How the map says things. */
function MapCard() {
  const unit = useLandUnit();
  return (
    <Section title="Map">
      <SwitchRow
        label="Land in square kilometers"
        note="Instead of acres. A tap on Land, on the map, switches it too."
        value={unit === 'metric'}
        onChange={(on) => setLandUnit(on ? 'metric' : 'acres')}
        last
      />
    </Section>
  );
}

/** Whether friends see the kingdom. */
function PrivacyCard() {
  const { friends, error } = useFriends();
  return (
    <Section title="Friends">
      <SwitchRow
        label="Show my kingdom to friends"
        note={`They see ${WHAT_FRIENDS_SEE}.`}
        value={friends?.shareKingdom ?? true}
        disabled={!friends}
        onChange={(on) => void redrawAfter(shareKingdom(on))}
        last
      />
      {error && <ErrorNote>{error}</ErrorNote>}
    </Section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <SectionLabel style={styles.label}>{title}</SectionLabel>
      <Card style={styles.card}>{children}</Card>
    </View>
  );
}

function SwitchRow({
  label,
  note,
  value,
  onChange,
  disabled,
  last,
}: {
  label: string;
  note?: string;
  value: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  last?: boolean;
}) {
  return (
    <View style={[styles.row, !last && styles.divided]}>
      <View style={styles.flex}>
        <Text style={styles.rowLabel}>{label}</Text>
        {note && <Text style={TEXT.muted}>{note}</Text>}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: UI.gold, false: UI.raised }}
        thumbColor={UI.cream}
      />
    </View>
  );
}

function LinkRow({ label, note, onPress, disabled, last }: { label: string; note?: string; onPress: () => void; disabled?: boolean; last?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={note ? `${label}. ${note}` : label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, !last && styles.divided, (pressed || disabled) && styles.pressed]}>
      <View style={styles.flex}>
        <Text style={styles.rowLabel}>{label}</Text>
        {note && (
          <Text style={TEXT.muted} accessibilityLiveRegion="polite">
            {note}
          </Text>
        )}
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: UI.night },
  content: { paddingHorizontal: 12, gap: 16 },
  center: { textAlign: 'center' },
  flex: { flex: 1, gap: 2 },
  pressed: { opacity: 0.6 },
  section: { gap: 6 },
  label: { marginLeft: 6 },
  card: { paddingVertical: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingVertical: 9 },
  divided: { borderBottomWidth: 1, borderBottomColor: UI.lineSoft },
  rowLabel: { color: UI.cream, fontSize: 16, fontWeight: '600' },
  chevron: { color: UI.gold, fontSize: 24, fontWeight: '700', lineHeight: 26 },
});
