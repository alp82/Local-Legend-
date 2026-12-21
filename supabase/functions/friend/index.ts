// Deployed by the deploy pipeline on merge (docs/deploy.md, Edge Functions).
// friend: where a shared invite link goes. Chat apps only make https links tappable, so the link
// is https://<project>.supabase.co/functions/v1/friend/<code>, and this sends the phone on to the
// app (locallegend://friend/<code>), which asks before anyone becomes friends (docs/friends.md).
//
// GET /friend/<code> -> 302 to the app
//
// It's open to anyone, reads nothing and says nothing about the code: whose it is, or whether it
// exists. Only a signed-in player learns that, through peek_invite. On a phone without the app the
// link can't open, which is why the shared message also says where to get the app.

import { appLink } from './link.ts';

Deno.serve((req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response('Use GET', { status: 405 });
  }
  const to = appLink(new URL(req.url).pathname);
  if (!to) return new Response('This invite link is incomplete. Ask your friend to share it again.', { status: 404 });
  return new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store' } });
});
