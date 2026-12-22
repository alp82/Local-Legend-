// Contract between the app and the server for the player's look (docs/my-look.md). Server side:
// supabase/migrations/*_my_look.sql.

import { client, withRetries } from './kingdomApi';
import { type Look, readLook } from './look';
import { ensureSession } from './playerState';

/** The player's saved look, or null before they pick one. */
export async function fetchLook(): Promise<Look | null> {
  await ensureSession();
  return withRetries(async () => {
    const { data, error } = await client().rpc('get_look');
    if (error) throw error;
    return data ? readLook(data) : null;
  });
}

/** Saves the look. Saving it twice changes nothing, so retries are safe. */
export async function saveLook(look: Look): Promise<void> {
  await ensureSession();
  return withRetries(async () => {
    const { error } = await client().rpc('set_look', { p_color: look.color, p_emblem: look.emblem, p_trail: look.trail });
    if (error) throw error;
  });
}
