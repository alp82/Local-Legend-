// Picking a hero and naming the Ruler (docs/heroes.md): shown full screen at first launch, and
// from the Ruler screen to rename or, once a season, change the hero. First the 8 heroes as
// cards, then the chosen hero in full with a name field. The Ruler is "<name> the <title>".

import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HERO_ART } from '@/components/hero-art';
import { UI } from '@/components/theme';
import { saveRuler } from '@/hooks/use-ruler';
import { HERO_IDS, HEROES, type HeroId, nameProblem, rulerTitle } from '@/lib/heroes';
import type { Ruler } from '@/lib/rulerApi';

const CREAM = '#F6E7C1';
const BG = '#121833';

function dateText(day: string) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
}

type Props = {
  /** The current Ruler when renaming or changing hero; none at first launch. */
  current?: Ruler | null;
  onDone: (ruler: Ruler) => void;
  /** Shows a close button; not offered at first launch. */
  onCancel?: () => void;
  /** Open on this hero's page (renaming) instead of the list. */
  startWith?: HeroId;
};

export function HeroPicker({ current, onDone, onCancel, startWith }: Props) {
  const insets = useSafeAreaInsets();
  const heroLocked = current ? !current.canChangeHero : false;
  // Renaming with a locked hero goes straight to that hero.
  const [hero, setHero] = useState<HeroId | null>(current && heroLocked ? current.hero : (startWith ?? null));
  const [name, setName] = useState(current?.name ?? '');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const problem = nameProblem(name);
  const tidy = name.trim().replace(/\s+/g, ' ');

  async function submit() {
    setTouched(true);
    if (!hero || problem || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await saveRuler(hero, tidy);
      if (r.ok) onDone(r.ruler);
      else if (r.reason === 'bad_name') setError('That name can’t be used. Letters, spaces, apostrophes and hyphens only.');
      else setError(`You can change your hero again on ${dateText(r.nextHeroChangeOn)}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t reach the kingdom. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const close = onCancel && (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Close"
      onPress={onCancel}
      hitSlop={8}
      style={({ pressed }) => [styles.topButton, styles.close, { top: insets.top + 8 }, pressed && styles.pressed]}>
      <Text style={styles.topButtonText}>✕</Text>
    </Pressable>
  );

  if (!hero) {
    return (
      <View style={styles.screen}>
        <ScrollView contentContainerStyle={[styles.gridPage, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 24 }]}>
          <Text style={styles.heading} accessibilityRole="header">
            {current ? 'Change your hero' : 'Choose your hero'}
          </Text>
          <Text style={styles.lead}>
            {current
              ? 'You can change your hero once a season. Your name stays.'
              : 'Your hero rules your kingdom and gives it one gift. You name them next.'}
          </Text>
          <View style={styles.grid}>
            {HERO_IDS.map((id) => {
              const h = HEROES[id];
              const mine = current?.hero === id;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  accessibilityLabel={`${h.title}: ${h.ability}${mine ? ', your hero now' : ''}`}
                  onPress={() => setHero(id)}
                  style={({ pressed }) => [styles.card, mine && styles.cardMine, pressed && styles.pressed]}>
                  <Image source={HERO_ART[id].card} style={styles.cardArt} resizeMode="cover" />
                  <View style={styles.cardText}>
                    <Text style={styles.cardTitle}>{h.title}</Text>
                    <Text style={styles.cardAbility} numberOfLines={2}>
                      {h.ability}
                    </Text>
                  </View>
                  {mine && (
                    <View style={styles.mineTag}>
                      <Text style={styles.mineTagText}>Now</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
        {close}
      </View>
    );
  }

  const h = HEROES[hero];
  const changing = current && current.hero !== hero;
  const button = !current ? 'Begin your reign' : changing ? `Become the ${h.title}` : 'Save name';

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.detailPage, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.portraitWrap}>
          <Image source={HERO_ART[hero].card} style={styles.bigArt} resizeMode="cover" accessibilityIgnoresInvertColors />
          {[0.2, 0.45, 0.7, 0.92].map((o, i) => (
            <View key={o} style={[styles.fade, { height: 70 - i * 16, opacity: o }]} />
          ))}
          <View style={styles.titleOver}>
            <Text style={styles.forWho}>{h.forWho}</Text>
            <Text style={styles.bigTitle} accessibilityRole="header">
              {`The ${h.title}`}
            </Text>
          </View>
        </View>

        <View style={styles.ability}>
          <Text style={styles.abilityHead}>{h.ability}</Text>
          <Text style={styles.abilityText}>{h.detail}</Text>
          <Text style={styles.quote}>{`“${h.quote}”`}</Text>
        </View>

        <Text style={styles.label}>Your name</Text>
        <TextInput
          value={name}
          onChangeText={(t) => {
            setName(t);
            setError(null);
          }}
          onBlur={() => setTouched(true)}
          onSubmitEditing={submit}
          placeholder="Your first name"
          placeholderTextColor="#7F86A0"
          maxLength={24}
          autoCapitalize="words"
          autoCorrect={false}
          autoComplete="given-name"
          returnKeyType="done"
          accessibilityLabel="Your Ruler's name"
          style={styles.input}
        />
        <Text style={[styles.preview, touched && problem ? styles.problem : null]}>
          {touched && problem ? problem : tidy.length >= 2 && !problem ? rulerTitle(tidy, hero) : `You’ll be known as: Name the ${h.title}`}
        </Text>
        {heroLocked && current && (
          <Text style={styles.note}>{`You can change your hero again on ${dateText(current.nextHeroChangeOn)}.`}</Text>
        )}
        {!current && <Text style={styles.note}>You can rename any time, and change your hero once a season.</Text>}
        {error && <Text style={[styles.note, styles.problem]}>{error}</Text>}

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={submit}
          style={({ pressed }) => [styles.go, (pressed || busy) && styles.pressed, (problem || busy) && styles.goOff]}>
          {busy ? <ActivityIndicator color={UI.ink} /> : <Text style={styles.goText}>{button}</Text>}
        </Pressable>
      </ScrollView>

      {!heroLocked && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="All heroes"
          onPress={() => setHero(null)}
          hitSlop={8}
          style={({ pressed }) => [styles.topButton, styles.back, { top: insets.top + 8 }, pressed && styles.pressed]}>
          <Text style={styles.topButtonText}>‹ All heroes</Text>
        </Pressable>
      )}
      {close}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BG },
  pressed: { opacity: 0.75 },
  gridPage: { paddingHorizontal: 16 },
  heading: { color: CREAM, fontSize: 26, fontWeight: '800', textAlign: 'center' },
  lead: { color: UI.muted, fontSize: 14, textAlign: 'center', marginTop: 6, marginBottom: 18, paddingHorizontal: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  card: {
    width: '48.5%',
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: UI.ink,
    borderWidth: 1.5,
    borderColor: 'rgba(201,161,74,0.55)',
  },
  cardMine: { borderColor: UI.gold, borderWidth: 2.5 },
  cardArt: { width: '100%', aspectRatio: 3 / 4 },
  cardText: { paddingHorizontal: 10, paddingVertical: 8, minHeight: 58 },
  cardTitle: { color: CREAM, fontSize: 16, fontWeight: '800' },
  cardAbility: { color: UI.gold, fontSize: 12.5, fontWeight: '600', marginTop: 2 },
  mineTag: { position: 'absolute', top: 8, left: 8, backgroundColor: UI.gold, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  mineTagText: { color: UI.ink, fontSize: 11, fontWeight: '800' },

  detailPage: { paddingHorizontal: 20 },
  portraitWrap: { alignSelf: 'center', width: '82%', maxWidth: 340, aspectRatio: 3 / 4, borderRadius: 18, overflow: 'hidden', marginTop: 32 },
  bigArt: { width: '100%', height: '100%' },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: BG },
  titleOver: { position: 'absolute', left: 0, right: 0, bottom: 10, alignItems: 'center' },
  forWho: { color: UI.gold, fontSize: 12, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  bigTitle: { color: CREAM, fontSize: 28, fontWeight: '800' },
  ability: {
    marginTop: 14,
    padding: 14,
    borderRadius: 12,
    backgroundColor: UI.ink,
    borderWidth: 1,
    borderColor: 'rgba(201,161,74,0.45)',
  },
  abilityHead: { color: UI.gold, fontSize: 16, fontWeight: '800' },
  abilityText: { color: UI.text, fontSize: 14, lineHeight: 20, marginTop: 4 },
  quote: { color: UI.muted, fontSize: 13, fontStyle: 'italic', marginTop: 8 },
  label: { color: CREAM, fontSize: 14, fontWeight: '700', marginTop: 20, marginBottom: 6 },
  input: {
    backgroundColor: '#0B1028',
    color: UI.text,
    fontSize: 18,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: UI.goldLine,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  preview: { color: CREAM, fontSize: 14, marginTop: 8, fontWeight: '600' },
  problem: { color: UI.ember },
  note: { color: UI.muted, fontSize: 12.5, marginTop: 8 },
  go: { marginTop: 20, backgroundColor: UI.gold, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  goOff: { opacity: 0.55 },
  goText: { color: UI.ink, fontSize: 17, fontWeight: '800' },
  topButton: { position: 'absolute', backgroundColor: UI.panel, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  topButtonText: { color: UI.text, fontSize: 14, fontWeight: '700' },
  back: { left: 12 },
  close: { right: 12 },
});
