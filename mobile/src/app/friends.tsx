// The Friends screen (docs/friends.md), opened from the map's button, the Ruler screen, or an invite
// link: invite someone by sending them a picture of your kingdom with a link and a code, enter a friend's code, and the friends so
// far, each with their kingdom's figures and the way to it on the map. At the foot, what friends see,
// the way to the Settings to hide the kingdom, and a new code. The questions are dialog cards
// (lib/friends.ts has the words).

import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/banner';
import { type Dialog, DialogCard } from '@/components/dialog-card';
import { HERO_ART } from '@/components/hero-art';
import { FONT, RADIUS, UI } from '@/components/theme';
import { BackButton, Button, Card, ErrorNote, SectionLabel, TEXT, Title } from '@/components/ui';
import { becomeFriends, endFriendship, loadFriends, useFriends } from '@/hooks/use-friends';
import { type CardPicture, redrawAfter, useKingdomCard } from '@/hooks/use-kingdom-card';
import { useLandUnit } from '@/hooks/use-land-unit';
import { useLook } from '@/hooks/use-look';
import { askMap } from '@/hooks/use-map-ask';
import { errorText } from '@/lib/errors';
import { celebrate, tap } from '@/lib/feedback';
import { acceptedDialog, friendColor, friendName, inviteDialog, inviteMessage, kingdomLine, readCode, shownCode, WHAT_FRIENDS_SEE } from '@/lib/friends';
import { fetchInviteCode, type Friend, peekInvite, resetInviteCode } from '@/lib/friendsApi';
import { friendLookColor, readLook } from '@/lib/look';
import { shareInvite } from '@/lib/shareInvite';

const PORTRAIT = require('@/assets/ui/ruler-portrait.png');

export default function FriendsScreen() {
  const insets = useSafeAreaInsets();
  const { code: linked } = useLocalSearchParams<{ code?: string }>();
  const { friends, error } = useFriends();
  /** The player's own code, or null until it loads. */
  const [code, setCode] = useState<string | null>(null);
  const kingdomCard = useKingdomCard();
  /** The picture to send, unless it's of an earlier code. */
  const picture = kingdomCard.card?.code === code ? kingdomCard.card : null;
  const [typed, setTyped] = useState('');
  const [looking, setLooking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  /** Looks up whose code it is and asks before becoming friends. */
  async function open(invite: string) {
    setLooking(true);
    setProblem(null);
    try {
      const peek = await peekInvite(invite);
      setTyped('');
      setDialog(
        inviteDialog(peek, async () => {
          const r = await becomeFriends(invite);
          if (r.ok) celebrate('deed');
          return acceptedDialog(r);
        }),
      );
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setLooking(false);
    }
  }

  const onMount = useEffectEvent(() => {
    void loadFriends();
    fetchInviteCode().then(setCode, (e: unknown) => setProblem(errorText(e)));
  });
  useEffect(() => onMount(), []);

  // Opened from an invite link, now or while the screen is already up.
  const onLink = useEffectEvent((text: string) => {
    const invite = readCode(text);
    if (invite) void open(invite);
    else setProblem('This invite link doesn’t work. Ask your friend for their code.');
  });
  useEffect(() => {
    if (!linked) return;
    const timer = setTimeout(() => onLink(linked), 0);
    return () => clearTimeout(timer);
  }, [linked]);

  /** Opens the share sheet with the message, and the picture unless only the link is wanted. */
  async function invite(withPicture: boolean) {
    if (!code) return;
    tap();
    try {
      await shareInvite(inviteMessage(code, process.env.EXPO_PUBLIC_SUPABASE_URL), withPicture ? picture : null);
    } catch (e) {
      setProblem(errorText(e));
    }
  }

  function enter() {
    const invite = readCode(typed);
    if (invite) void open(invite);
    else setProblem('A code has 8 letters and numbers, like K7QM-4XRP.');
  }

  function askRemove(friend: Friend) {
    setDialog({
      tone: 'calm',
      kicker: 'Friends',
      scene: 'friends',
      title: 'Remove this friend?',
      body: `You and ${friendName(friend)} will no longer see each other’s kingdoms.`,
      confirm: {
        label: 'Remove',
        danger: true,
        run: async () => {
          await endFriendship(friend.id);
          return null;
        },
      },
    });
  }

  function askNewCode() {
    setDialog({
      tone: 'calm',
      kicker: 'Friends',
      scene: 'friends',
      title: 'Make a new code?',
      body: 'Your old code and links stop working. You keep your friends.',
      confirm: {
        label: 'New code',
        run: async () => {
          const fresh = resetInviteCode();
          void redrawAfter(fresh);
          setCode(await fresh);
          return null;
        },
      },
    });
  }

  function showOnMap(friend: Friend) {
    tap();
    askMap({ friend: friend.id });
    router.navigate('/');
  }

  const list = friends?.friends ?? [];
  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingTop: insets.top + 60, paddingBottom: insets.bottom + 24 }]}>
        <Title size={26} style={styles.center}>
          Friends
        </Title>
        <Text style={[TEXT.muted, styles.center, styles.intro]}>See each other’s kingdoms on the map.</Text>
        {(problem ?? error) && <ErrorNote>{problem ?? error}</ErrorNote>}

        <Card strong style={styles.card}>
          <SectionLabel style={styles.center}>Your invite</SectionLabel>
          <InvitePicture picture={picture} loading={!problem && (!code || kingdomCard.loading)} />
          {code && (
            <Text style={[styles.code, picture && styles.codeSmall]} selectable accessibilityLabel={`Your code: ${code.split('').join(' ')}`}>
              {shownCode(code)}
            </Text>
          )}
          <Button
            label="Invite a friend"
            onPress={() => void invite(true)}
            disabled={!code}
            accessibilityHint={`Sends ${picture ? 'this picture, ' : ''}your code and a link through another app`}
          />
          {picture && (
            <>
              <Text style={[TEXT.muted, styles.center]}>
                {friends?.shareKingdom === false
                  ? 'Your kingdom is hidden, so your land isn’t in the picture.'
                  : 'The picture shows the shape of your land, but no streets or places.'}
              </Text>
              <Pressable accessibilityRole="button" onPress={() => void invite(false)} hitSlop={8} style={({ pressed }) => [styles.center, pressed && styles.pressed]}>
                <Text style={styles.linkText}>Send without the picture</Text>
              </Pressable>
            </>
          )}
        </Card>

        <Card style={styles.card}>
          <SectionLabel>Got a friend’s code?</SectionLabel>
          <View style={styles.enter}>
            <TextInput
              value={typed}
              onChangeText={(t) => {
                setTyped(t);
                setProblem(null);
              }}
              onSubmitEditing={enter}
              placeholder="K7QM-4XRP"
              placeholderTextColor={UI.faint}
              autoCapitalize="characters"
              autoCorrect={false}
              autoComplete="off"
              returnKeyType="go"
              accessibilityLabel="A friend’s code"
              style={styles.input}
            />
            <Button label={looking ? 'Looking…' : 'Add'} kind="secondary" onPress={enter} disabled={looking || typed.trim() === ''} style={styles.add} />
          </View>
        </Card>

        {friends && (
          <SectionLabel style={styles.section}>{list.length === 0 ? 'Your friends' : `Your friends · ${list.length} of ${friends.max}`}</SectionLabel>
        )}
        {friends && list.length === 0 && (
          <Text style={[TEXT.muted, styles.center, styles.intro]}>No friends yet. When someone uses your code, their castle appears on your map.</Text>
        )}
        {list.map((f) => (
          <FriendRow key={f.id} friend={f} onMap={() => showOnMap(f)} onRemove={() => askRemove(f)} />
        ))}
        {!friends && !error && <ActivityIndicator color={UI.cream} style={styles.loading} />}

        <Card style={styles.card}>
          <SectionLabel>What friends see</SectionLabel>
          <Text style={TEXT.body}>{`Friends see ${WHAT_FRIENDS_SEE}.`}</Text>
          <Text style={TEXT.muted}>The outline can show which part of town you walk in, so only add people you know.</Text>
          <Pressable accessibilityRole="button" onPress={() => router.push('/settings')} hitSlop={8} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
            <Text style={styles.linkText}>{friends?.shareKingdom === false ? 'Your kingdom is hidden. Show it in Settings' : 'Hide my kingdom in Settings'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={askNewCode} hitSlop={8} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
            <Text style={styles.linkText}>Make a new code</Text>
          </Pressable>
        </Card>
      </ScrollView>

      <BackButton onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      {dialog && <DialogCard dialog={dialog} onClose={() => setDialog(null)} />}
    </KeyboardAvoidingView>
  );
}

/** The kingdom card that goes with the invite, or its place while it's being drawn. */
function InvitePicture({ picture, loading }: { picture: CardPicture | null; loading: boolean }) {
  if (picture) {
    return (
      <Image
        source={{ uri: picture.uri }}
        style={[styles.picture, { aspectRatio: picture.aspect }]}
        accessibilityLabel="The picture that goes with your invite: the shape of your land with your castle, your name, your levels and your code"
      />
    );
  }
  return loading ? (
    <View style={[styles.picture, styles.pictureWait]}>
      <ActivityIndicator color={UI.cream} />
    </View>
  ) : null;
}

/** One friend: their hero in a ring of their map color, their kingdom's figures, their banner, and what to do. */
function FriendRow({ friend, onMap, onRemove }: { friend: Friend; onMap: () => void; onRemove: () => void }) {
  const hero = friend.kingdom?.hero;
  const name = friendName(friend);
  const unit = useLandUnit();
  const { look } = useLook();
  return (
    <Card style={styles.friend}>
      <View style={styles.row}>
        <Image source={hero ? HERO_ART[hero].portrait : PORTRAIT} style={[styles.portrait, { borderColor: friendColor(friend, look.color) }]} />
        <View style={styles.flex}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          <Text style={TEXT.muted}>{kingdomLine(friend, unit)}</Text>
        </View>
        {friend.kingdom && <Banner color={friendLookColor(friend, look.color)} emblem={readLook(friend.look).emblem} height={52} />}
      </View>
      <View style={styles.actions}>
        {friend.kingdom?.castle && (
          <>
            <Pressable accessibilityRole="button" accessibilityLabel={`See ${name}’s kingdom on the map`} onPress={onMap} hitSlop={6} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
              <Text style={styles.linkText}>See on the map</Text>
            </Pressable>
            <View style={styles.divider} />
          </>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${name}`} onPress={onRemove} hitSlop={6} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
          <Text style={[styles.linkText, styles.quiet]}>Remove</Text>
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: UI.night },
  content: { paddingHorizontal: 12, gap: 12 },
  center: { textAlign: 'center', alignSelf: 'center' },
  intro: { paddingHorizontal: 12 },
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  loading: { marginTop: 20 },
  section: { marginTop: 6, marginLeft: 4 },

  card: { gap: 12 },
  code: { color: UI.cream, fontFamily: FONT.title, fontSize: 34, lineHeight: 42, fontWeight: '700', letterSpacing: 2, textAlign: 'center' },
  codeSmall: { fontSize: 22, lineHeight: 28 },
  picture: { width: '100%', borderRadius: RADIUS.box, borderWidth: 1, borderColor: UI.line },
  pictureWait: { aspectRatio: 1200 / 630, alignItems: 'center', justifyContent: 'center', backgroundColor: UI.well },
  enter: { flexDirection: 'row', gap: 10 },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    paddingHorizontal: 14,
    color: UI.cream,
    fontSize: 18,
    letterSpacing: 1,
    borderRadius: RADIUS.box,
    borderWidth: 1.5,
    borderColor: UI.goldLine,
    backgroundColor: UI.well,
  },
  add: { minWidth: 96 },

  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  friend: { padding: 12, gap: 8 },
  portrait: { width: 48, height: 48, borderRadius: 24, borderWidth: 3 },
  name: { color: UI.cream, fontFamily: FONT.title, fontSize: 18, fontWeight: '700' },
  actions: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: UI.lineSoft, paddingTop: 8 },
  action: { flex: 1, alignItems: 'center', paddingVertical: 2 },
  divider: { width: 1, height: 18, backgroundColor: UI.line },
  link: { alignSelf: 'flex-start' },
  linkText: { color: UI.goldText, fontSize: 14, fontWeight: '800' },
  quiet: { color: UI.muted },
});
