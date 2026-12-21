// kingdom-card: the picture that goes with a friend invite (docs/friends.md).
//
// POST -> { url, code, width, height }
//
// The signed-in player's own card, with the code that's on it. `url` is a PNG that can be fetched
// without signing in for an hour. What the card shows comes from public.get_kingdom_card, which is
// what friends see and nothing more; whom the player sends the picture to is up to them.

import { withSupabase } from 'npm:@supabase/server@1.9.2';

import { CARD_H, CARD_W, type CardData } from './card.ts';
import { renderCard } from './render.ts';
import { BUCKET, type Bucket, cardLink } from './store.ts';

Deno.serve(
  withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') {
      return Response.json({ message: 'Use POST' }, { status: 405 });
    }
    const { data, error } = await ctx.supabase.rpc('get_kingdom_card');
    if (error) {
      const status = error.code === '42501' ? 401 : 500;
      return Response.json({ message: error.message, code: error.code }, { status });
    }
    const card = data as CardData;
    const player = ctx.userClaims!.id;
    const started = Date.now();
    try {
      const bucket = ctx.supabaseAdmin.storage.from(BUCKET) as unknown as Bucket;
      const url = await cardLink(bucket, player, card, renderCard);
      return Response.json({ url, code: card.code, width: CARD_W, height: CARD_H });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(JSON.stringify({ ms: Date.now() - started, error: message }));
      return Response.json({ message: 'The picture couldn’t be drawn. Try again in a moment.' }, { status: 500 });
    }
  }),
);
