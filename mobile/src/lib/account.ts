// Signing in with an email address, which is optional (docs/accounts.md). Everyone starts with an
// anonymous account that lives on the phone; adding an email keeps that same account, and the
// kingdom with it, so it can be opened on another phone. No password: a 6-digit code goes to the
// address, and typing it in proves it's theirs.
//
// Two ways in:
// - An address nobody uses yet is added to the account on this phone (`addEmail`, `confirmEmail`).
// - An address that already has a kingdom opens that one here instead (`sendSignInCode`,
//   `openKingdom`). What this phone kept for the other account goes, and the app starts again.
import type { User } from '@supabase/supabase-js';
import { reloadAppAsync } from 'expo';

import { forgetPlayer, getKv, walksWaiting } from './db';
import { ensureSession } from './playerState';
import { uploadNow } from './queue';
import { cancelReminders } from './reminders';
import { supabase, supabaseConfigError } from './supabase';

export const CODE_LENGTH = 6;

function auth() {
  if (!supabase) throw new Error(supabaseConfigError ?? 'Supabase is not configured.');
  return supabase.auth;
}

/** The address the kingdom is saved to, or null while it's only on this phone. */
export async function accountEmail(): Promise<string | null> {
  return emailOf(await ensureSession());
}

function emailOf(user: User | null | undefined): string | null {
  return (!user?.is_anonymous && user?.email) || null;
}

/** An address worth sending to: something@something.something, without spaces. */
export function readEmail(typed: string): string | null {
  const email = typed.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : null;
}

/** The digits of a typed or pasted code, at most a whole code's worth. */
export function readCodeDigits(typed: string): string {
  return typed.replace(/\D/g, '').slice(0, CODE_LENGTH);
}

const SAYS: Record<string, string> = {
  email_address_invalid: 'That email doesn’t look right. Check it and try again.',
  validation_failed: 'That email doesn’t look right. Check it and try again.',
  otp_expired: 'That code is wrong or too old. Check it, or get a new one.',
  over_email_send_rate_limit: 'You can’t get another code yet. Wait a minute, then try again.',
  over_request_rate_limit: 'Too many tries. Wait a few minutes, then try again.',
  // The project has no email service of its own yet (docs/accounts.md).
  email_address_not_authorized: 'We can’t send emails yet. Try again another day.',
  email_provider_disabled: 'We can’t send emails yet. Try again another day.',
};

function codeOf(e: unknown): string | null {
  return e && typeof e === 'object' && 'code' in e && typeof e.code === 'string' ? e.code : null;
}

/** An error in words for the player, or the error itself when there are none for it. */
function inWords(e: unknown): unknown {
  const said = SAYS[codeOf(e) ?? ''];
  return said ? new Error(said) : e;
}

/**
 * Sends a code to add `email` to the account on this phone. 'sent': type it in. 'taken': the
 * address already has a kingdom. 'added': the server didn't ask for a code.
 */
export async function addEmail(email: string): Promise<'sent' | 'taken' | 'added'> {
  await ensureSession();
  const { data, error } = await auth().updateUser({ email });
  if (codeOf(error) === 'email_exists') return 'taken';
  if (error) throw inWords(error);
  if (data.user.email !== email) return 'sent';
  await renew();
  return 'added';
}

/** Adds the address to the account on this phone, with the code sent there. */
export async function confirmEmail(email: string, code: string): Promise<void> {
  const { error } = await auth().verifyOtp({ email, token: code, type: 'email_change' });
  if (error) throw inWords(error);
  await renew();
}

/** The session says anonymous until it's renewed. It renews on its own later, so failing is fine. */
async function renew() {
  await auth()
    .refreshSession()
    .catch(() => {});
}

/** Sends a code to open the kingdom `email` already has. */
export async function sendSignInCode(email: string): Promise<void> {
  const { error } = await auth().signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error) throw inWords(error);
}

/** Opens the kingdom `email` has on this phone, in place of the one here, and starts the app again. */
export async function openKingdom(email: string, code: string): Promise<void> {
  await handInWalks();
  const { error } = await auth().verifyOtp({ email, token: code, type: 'email' });
  if (error) throw inWords(error);
  await startAgain();
}

/** Signs this phone out. The kingdom stays with its address; the phone starts a new one. */
export async function signOut(): Promise<void> {
  await handInWalks();
  const { error } = await auth().signOut({ scope: 'local' });
  if (error) throw inWords(error);
  await startAgain();
}

export const WALK_ON = 'You’re on a walk. Stop it first, then try again.';
export const WALK_WAITING = 'Your last walk isn’t saved yet. Check your connection, then try again.';

/**
 * A walk belongs to the account that walked it, so everything recorded must be with the server
 * before the phone changes accounts.
 */
async function handInWalks() {
  if (getKv('tracking') === '1') throw new Error(WALK_ON);
  // A run already on its way may have started before the last points came in.
  await uploadNow();
  if (walksWaiting()) await uploadNow();
  if (walksWaiting()) throw new Error(WALK_WAITING);
}

async function startAgain() {
  forgetPlayer();
  await cancelReminders().catch(() => {});
  await reloadAppAsync('Another account');
}
