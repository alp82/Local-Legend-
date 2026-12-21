// Friends (docs/friends.md), the pure part: invite codes as shown and as typed, the message an
// invite is shared with, the words of the friends' cards, and friends' kingdoms as map features.
// The server's side is friendsApi.ts.

import type { Dialog } from '@/components/dialog-card';

import { acres } from './format';
import type { AcceptResult, Friend, InvitePeek } from './friendsApi';
import { artTier } from './kingdom';
import { rules } from './rules.generated';

/**
 * Friends' colors on the map, by their place in the list (`Friend.color`). Clear of the player's
 * gold border, the Mist's violet and the parchment. As many as private.friend_map_rules() has.
 */
export const FRIEND_COLORS = ['#35C4B4', '#F0705A', '#5AB0F2', '#8FD45A', '#F07FBE', '#F59A3E', '#C3A6FF', '#EAF0F8'] as const;

export function friendColor(friend: Pick<Friend, 'color'>): string {
  return FRIEND_COLORS[friend.color % FRIEND_COLORS.length];
}

export function friendName(friend: { name: string | null }): string {
  return friend.name ?? 'A nameless Ruler';
}

/** Invite codes: 8 characters without 0/O and 1/I/L (private.invite_alphabet). */
const CODE = /^[A-HJKMNP-Z2-9]{8}$/;

/** "K7QM-4XRP": easier to read aloud and to copy by hand. */
export function shownCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** The code in what a player typed or pasted: the code alone, an invite link, or the whole message. */
export function readCode(text: string): string | null {
  const link = /friend\/([A-Za-z0-9-]{8,9})(?![A-Za-z0-9])/.exec(text)?.[1];
  const code = (link ?? text).replace(/[\s-]/g, '').toUpperCase();
  return CODE.test(code) ? code : null;
}

/** Where testers get the app (docs/test-distribution.md). */
const GET_IPHONE = 'https://testflight.apple.com/join/gJkpQWqB';
const GET_ANDROID = 'https://github.com/alp82/Local-Legend-/releases/latest/download/Local-Legend.apk';

/**
 * What an invite is shared as. The link opens the app (supabase/functions/friend) on a phone that
 * has it; the code works everywhere else.
 */
export function inviteMessage(code: string, server: string | undefined): string {
  return [
    'Join me in Sneakers & Swords! It turns the streets you walk into your own kingdom, and we’ll see each other’s on the map.',
    [
      server && `Have the app? Tap ${server.replace(/\/+$/, '')}/functions/v1/friend/${code}`,
      `${server ? 'Or enter' : 'Have the app? Enter'} my code under Friends: ${shownCode(code)}`,
    ]
      .filter(Boolean)
      .join('\n'),
    `New here? Get it first:\niPhone: ${GET_IPHONE}\nAndroid: ${GET_ANDROID}`,
  ].join('\n\n');
}

/** What a friend sees, said before anyone agrees to it. */
export const WHAT_FRIENDS_SEE = 'the rough outline of your land, your hero and your levels, updated once a day. Never your home, your walks or where you are';

/** The card a friend's code opens. `accept` makes them friends and returns the card to show next. */
export function inviteDialog(invite: InvitePeek, accept: () => Promise<Dialog>): Dialog {
  if (!invite.found) return refusedInvite('unknown_code');
  if (invite.own) return refusedInvite('own_code');
  const name = friendName(invite);
  if (invite.alreadyFriends) return { tone: 'gold', kicker: 'Friends', glyph: '🤝', title: name, body: 'You’re already friends. Look for their castle on the map.' };
  return {
    tone: 'gold',
    kicker: 'Friends',
    glyph: '🤝',
    title: name,
    body: `Become friends? You’ll see each other’s kingdoms on the map: ${WHAT_FRIENDS_SEE}.`,
    confirm: { label: 'Become friends', run: accept },
  };
}

/** The card for a code that led nowhere, or a friendship that couldn't be made. */
function refusedInvite(reason: Extract<AcceptResult, { ok: false }>['reason'], max?: number): Dialog {
  const base = { tone: 'bad' as const, kicker: 'Friends', glyph: '✉️', close: 'Close' };
  switch (reason) {
    case 'unknown_code':
      return { ...base, title: 'Nobody has this code', body: 'Check it with your friend. They may have made a new one since.' };
    case 'own_code':
      return { ...base, title: 'That’s your own code', body: 'Send it to a friend, and they enter it on their phone.' };
    case 'too_many_friends':
      return { ...base, title: 'Your hall is full', body: `You can have ${max} friends. Remove one to make room.` };
    case 'inviter_full':
      return { ...base, title: 'Their hall is full', body: `They already have ${max} friends, the most anyone can have.` };
  }
}

/** The card after accepting an invite. */
export function acceptedDialog(r: AcceptResult): Dialog {
  if (!r.ok) return refusedInvite(r.reason, 'max' in r ? r.max : undefined);
  return {
    tone: 'gold',
    kicker: 'Friends',
    glyph: '🤝',
    title: friendName(r.friend),
    body: 'You’re friends now! Look for their castle on your map; they’ll find yours on theirs.',
    done: true,
    close: 'Splendid',
  };
}

/** "Ruler Lv 5 · Keep Lv 3 · 14 acres", or why there's nothing to see. */
export function kingdomLine(friend: Friend): string {
  const k = friend.kingdom;
  if (friend.hidden) return 'Keeps their kingdom hidden';
  if (!k) return 'Their kingdom shows by tomorrow';
  return `Ruler Lv ${k.rulerLevel} · Keep Lv ${k.keepLevel} · ${k.castle ? acres(k.areaM2) : 'no land yet'}`;
}

const collection = (features: GeoJSON.Feature[]) => JSON.stringify({ type: 'FeatureCollection', features });

/** Friends' land for the map: each area with its owner's `color`. */
export function friendsLandJson(friends: readonly Friend[]): string {
  return collection(
    friends.flatMap((f) => (f.kingdom?.outline.features ?? []).map((area) => ({ ...area, properties: { id: f.id, color: friendColor(f) } }))),
  );
}

/** Friends' castles for the map: whose, in what color, and which of the Keep's paintings. */
export function friendsCastlesJson(friends: readonly Friend[]): string {
  return collection(
    friends.flatMap((f) =>
      f.kingdom?.castle
        ? [
            {
              type: 'Feature' as const,
              properties: {
                id: f.id,
                color: friendColor(f),
                name: friendName(f),
                icon: `friend-castle-${artTier(f.kingdom.keepLevel, rules.buildings.keep.maxLevel)}`,
              },
              geometry: { type: 'Point' as const, coordinates: f.kingdom.castle },
            },
          ]
        : [],
    ),
  );
}
