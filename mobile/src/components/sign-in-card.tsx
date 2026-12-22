// The card that saves the kingdom to an email address (docs/accounts.md), opened from the Settings:
// the address, then the code sent there. An address that already has a kingdom opens that one on
// this phone instead, after a warning, since the one that's here is left behind.

import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';

import { addEmail, CODE_LENGTH, confirmEmail, openKingdom, readCodeDigits, readEmail, sendSignInCode } from '@/lib/account';
import { errorText } from '@/lib/errors';
import { celebrate, tap } from '@/lib/feedback';

import { Medallion } from './dialog-card';
import { CardFrame, CloseButton, lairStyles, MainButton, NamePlate, PLATE, popupWidth, QuietButton } from './lair-ui';
import { RADIUS, UI } from './theme';
import { AppWindow } from './window';

const CASTLE = require('@/assets/ui/icon-castle.png');

type Step =
  | { id: 'email' }
  /** The address already has a kingdom. */
  | { id: 'taken'; email: string }
  /** A code is on its way. `opens`: it opens the kingdom the address has, instead of saving this one. */
  | { id: 'code'; email: string; opens: boolean }
  | { id: 'done'; email: string };

export function SignInCard({ onSaved, onClose }: { onSaved: () => void; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const inner = popupWidth(width);
  const [step, setStep] = useState<Step>({ id: 'email' });
  const [typed, setTyped] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** Something that went well: a new code is on its way. */
  const [news, setNews] = useState<string | null>(null);

  function go(next: Step) {
    setStep(next);
    setCode('');
    setProblem(null);
    setNews(null);
  }

  /** Runs one step with the button spinning, and says what went wrong. */
  async function run(work: () => Promise<void>) {
    if (busy) return;
    tap();
    setBusy(true);
    setProblem(null);
    setNews(null);
    try {
      await work();
    } catch (e) {
      setProblem(errorText(e));
    }
    setBusy(false);
  }

  function saved(email: string) {
    go({ id: 'done', email });
    celebrate('deed');
    onSaved();
  }

  const sendCode = () =>
    run(async () => {
      const email = readEmail(typed);
      if (!email) throw new Error('Enter an email like name@example.com.');
      const answer = await addEmail(email);
      if (answer === 'added') saved(email);
      else go(answer === 'taken' ? { id: 'taken', email } : { id: 'code', email, opens: false });
    });

  const openTheirs = (email: string) =>
    run(async () => {
      await sendSignInCode(email);
      go({ id: 'code', email, opens: true });
    });

  const enterCode = (email: string, opens: boolean, digits: string) =>
    run(async () => {
      if (digits.length < CODE_LENGTH) throw new Error(`The code has ${CODE_LENGTH} digits.`);
      // Opening another kingdom starts the app again.
      if (opens) await openKingdom(email, digits);
      else {
        await confirmEmail(email, digits);
        saved(email);
      }
    });

  const sendAgain = (email: string, opens: boolean) =>
    run(async () => {
      if (opens) await sendSignInCode(email);
      else await addEmail(email);
      setCode('');
      setNews('We sent a new code. Only the newest one works.');
    });

  const close = () => {
    if (!busy) onClose();
  };

  const said = problem ? (
    <Text style={lairStyles.message} accessibilityLiveRegion="polite">
      {problem}
    </Text>
  ) : news ? (
    <Text style={lairStyles.tip} accessibilityLiveRegion="polite">
      {news}
    </Text>
  ) : null;

  return (
    <AppWindow onClose={close}>
      <KeyboardAvoidingView style={styles.root} behavior="padding">
        <Pressable style={styles.scrim} accessibilityRole="button" accessibilityLabel="Close" onPress={close} />
        <View accessibilityViewIsModal style={[lairStyles.card, styles.card, { width: inner + 4, maxHeight: height - 60 }]}>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
            <Medallion
              key={step.id}
              tone={step.id === 'taken' ? 'calm' : 'gold'}
              kicker="Account"
              icon={CASTLE}
              width={inner}
              busy={busy}
              done={step.id === 'done'}
            />

            {step.id === 'email' && (
              <>
                <NamePlate text="Save your kingdom" color={PLATE.gold} />
                <Text style={[lairStyles.blurb, styles.body]}>We’ll email you a code to type in here. No password needed.</Text>
                <TextInput
                  value={typed}
                  onChangeText={(t) => {
                    setTyped(t);
                    setProblem(null);
                  }}
                  onSubmitEditing={() => void sendCode()}
                  editable={!busy}
                  placeholder="name@example.com"
                  placeholderTextColor={UI.faint}
                  keyboardType="email-address"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  textContentType="emailAddress"
                  returnKeyType="send"
                  maxLength={254}
                  accessibilityLabel="Your email"
                  style={styles.input}
                />
                {said ?? <Text style={lairStyles.tip}>We only use your email to sign you in.</Text>}
                <MainButton label="Send code" onPress={() => void sendCode()} busy={busy} disabled={typed.trim() === ''} />
                <QuietButton label="Not now" onPress={close} disabled={busy} />
              </>
            )}

            {step.id === 'taken' && (
              <>
                <NamePlate text="You have a kingdom" color={PLATE.proud} />
                <Text style={[lairStyles.blurb, styles.body]}>{`A kingdom is already saved to ${step.email}. You can open it on this phone.`}</Text>
                <Text style={styles.warning}>You’ll leave the kingdom you have here now, and you can’t get it back.</Text>
                {said}
                <MainButton label="Open that one" onPress={() => void openTheirs(step.email)} busy={busy} danger />
                <QuietButton label="Use another email" onPress={() => go({ id: 'email' })} disabled={busy} />
              </>
            )}

            {step.id === 'code' && (
              <>
                <NamePlate text="Enter the code" color={PLATE.gold} />
                <Text style={[lairStyles.blurb, styles.body]}>{`We sent ${CODE_LENGTH} digits to ${step.email}. Check your spam folder too.`}</Text>
                <TextInput
                  value={code}
                  onChangeText={(t) => {
                    const digits = readCodeDigits(t);
                    setCode(digits);
                    setProblem(null);
                    // The last digit enters it: a number pad has no key for that, and covers the button on a small phone.
                    if (digits.length === CODE_LENGTH && digits !== code) void enterCode(step.email, step.opens, digits);
                  }}
                  onSubmitEditing={() => void enterCode(step.email, step.opens, code)}
                  editable={!busy}
                  placeholder="123456"
                  placeholderTextColor={UI.faint}
                  keyboardType="number-pad"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  returnKeyType="done"
                  accessibilityLabel="The code from the email"
                  style={[styles.input, styles.code]}
                />
                {said}
                <MainButton
                  label={step.opens ? 'Open that kingdom' : 'Save my kingdom'}
                  onPress={() => void enterCode(step.email, step.opens, code)}
                  busy={busy}
                  disabled={code.length < CODE_LENGTH}
                />
                <View style={styles.others}>
                  <QuietButton label="Send a new code" onPress={() => void sendAgain(step.email, step.opens)} disabled={busy} />
                  <QuietButton label="Change the email" onPress={() => go({ id: 'email' })} disabled={busy} />
                </View>
              </>
            )}

            {step.id === 'done' && (
              <>
                <NamePlate text="Kingdom saved" color={PLATE.gold} />
                <Text style={[lairStyles.blurb, styles.body]}>{`To open it on another phone, sign in there with ${step.email}.`}</Text>
                <MainButton label="OK" onPress={close} />
              </>
            )}
          </ScrollView>
          <CardFrame />
          <CloseButton onPress={close} />
        </View>
      </KeyboardAvoidingView>
    </AppWindow>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: UI.scrim },
  card: { flexShrink: 1 },
  scroll: { paddingBottom: 18 },
  body: { marginTop: 12 },
  warning: { color: UI.goldText, fontSize: 14, fontWeight: '700', textAlign: 'center', marginTop: 12, paddingHorizontal: 20 },
  input: {
    minHeight: 52,
    marginTop: 14,
    marginHorizontal: 16,
    paddingHorizontal: 14,
    color: UI.cream,
    fontSize: 18,
    borderRadius: RADIUS.box,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: UI.well,
  },
  code: { fontSize: 28, fontWeight: '700', letterSpacing: 8, textAlign: 'center' },
  others: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 18 },
});
