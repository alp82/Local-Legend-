// Contract between the app and the server for friends (docs/friends.md): the player's invite code,
// whose code a friend's is, becoming friends, and the friends with the day's picture of their
// kingdoms. Server side: supabase/migrations/*_friends.sql and *_friend_kingdoms.sql.

import type { HeroId } from './heroes';
import { client, withRetries } from './kingdomApi';

/** What a friend sees of a kingdom: a picture taken once a game day, never live. */
export type FriendKingdom = {
  /** The game day it's from, "2026-12-20". */
  day: string;
  hero: HeroId | null;
  rulerLevel: number;
  keepLevel: number;
  areaM2: number;
  /** The middle of their biggest area, [lng, lat]; never their home. Null without land. */
  castle: [number, number] | null;
  /** Their land, blurred: polygons. */
  outline: GeoJSON.FeatureCollection;
};

export type Friend = {
  id: string;
  /** Null until they name their Ruler. */
  name: string | null;
  /** When the friendship began, ISO. */
  since: string;
  /** Which of the friends' map colors is theirs, from 0 (FRIEND_COLORS in friends.ts). */
  color: number;
  /** The look they picked (lib/look.ts), as it is now. Null before they pick, and while they hide their kingdom. */
  look?: { color: string; emblem: string } | null;
  /** They keep their kingdom to themselves. */
  hidden: boolean;
  /** Null while it's hidden, or before their first picture. */
  kingdom: FriendKingdom | null;
};

export type Friends = {
  /** Oldest friendship first. */
  friends: Friend[];
  max: number;
  /** Whether the player's own kingdom shows to their friends. */
  shareKingdom: boolean;
};

export type InvitePeek = { found: false } | { found: true; name: string | null; own: boolean; alreadyFriends: boolean };

export type AcceptResult =
  | { ok: true; duplicate: boolean; friend: { id: string; name: string | null; since: string } }
  | { ok: false; reason: 'unknown_code' | 'own_code' }
  | { ok: false; reason: 'too_many_friends' | 'inviter_full'; max: number };

/** The picture that goes with an invite (supabase/functions/kingdom-card). */
export type KingdomCard = {
  /** A PNG anyone with the link can fetch, for an hour. Its file is named after what's on it. */
  url: string;
  /** The invite code on it. */
  code: string;
  width: number;
  height: number;
};

// Every call is safe to repeat, so each is retried when the network drops it.

export async function fetchFriends(): Promise<Friends> {
  return withRetries(async () => {
    const { data, error } = await client().rpc('get_friends');
    if (error) throw error;
    return data as unknown as Friends;
  });
}

/** The player's own invite code, made the first time. */
export async function fetchInviteCode(): Promise<string> {
  return withRetries(async () => {
    const { data, error } = await client().rpc('get_invite');
    if (error) throw error;
    return (data as { code: string }).code;
  });
}

/** The player's own card as it is now, drawn on the spot when something on it has changed. */
export async function fetchKingdomCard(): Promise<KingdomCard> {
  return withRetries(async () => {
    const { data, error } = await client().functions.invoke<KingdomCard>('kingdom-card', { body: {} });
    if (error || !data) throw error ?? new Error('No picture came back.');
    return data;
  });
}

/** A new code in place of the old one, which stops working. Friends stay. */
export async function resetInviteCode(): Promise<string> {
  return withRetries(async () => {
    const { data, error } = await client().rpc('reset_invite');
    if (error) throw error;
    return (data as { code: string }).code;
  });
}

/** Whose invite a code is, before accepting it. */
export async function peekInvite(code: string): Promise<InvitePeek> {
  return withRetries(async () => {
    const { data, error } = await client().rpc('peek_invite', { p_code: code });
    if (error) throw error;
    return data as unknown as InvitePeek;
  });
}

/** Becomes friends with the code's owner. Doing it twice changes nothing. */
export async function acceptInvite(code: string): Promise<AcceptResult> {
  return withRetries(async () => {
    const { data, error } = await client().rpc('accept_invite', { p_code: code });
    if (error) throw error;
    return data as unknown as AcceptResult;
  });
}

/** Ends a friendship, for both. */
export async function removeFriend(id: string): Promise<void> {
  return withRetries(async () => {
    const { error } = await client().rpc('remove_friend', { p_friend: id });
    if (error) throw error;
  });
}

/** Shows the player's kingdom to their friends, or hides it from all of them. */
export async function setShareKingdom(on: boolean): Promise<void> {
  return withRetries(async () => {
    const { error } = await client().rpc('set_share_kingdom', { p_on: on });
    if (error) throw error;
  });
}
