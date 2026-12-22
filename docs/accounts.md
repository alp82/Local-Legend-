# Accounts

Nobody has to sign in. Everyone starts with an anonymous account that lives on
their phone, and the whole game works with it. Without anything more, a lost
phone or a reinstall means a lost kingdom, so the Settings offer to save it to
an email address.

## What the player sees

**Settings → Account → Sign in with your email.** The small text under it says
why: you keep your kingdom if you lose or change your phone, and you can play it
on another one.

1. They enter their email. There is no password.
2. A 6-digit code comes by email. It works for an hour, and only the newest one
   works.
3. They type it in. The kingdom is saved. Nothing in the game changes.

On another phone, the same steps open that kingdom. The app says that the email
already has one, and warns that the kingdom started on this phone will be left
behind. The app doesn't merge two kingdoms.

**Sign out** is in the same place once they're signed in. The kingdom stays with
the email, and the phone starts a new one.

## How it works

`mobile/src/lib/account.ts`, with the card in `components/sign-in-card.tsx`.

| Step | Supabase call |
| --- | --- |
| Add an email to the account on this phone | `updateUser({ email })` |
| Check its code | `verifyOtp({ type: 'email_change' })` |
| The email has a kingdom already (`email_exists`): send a code to open it | `signInWithOtp({ shouldCreateUser: false })` |
| Check that code | `verifyOtp({ type: 'email' })` |

- **Saving keeps the same account.** The user id stays, so no game data moves.
- **Changing accounts starts the app again.** Walks are uploaded first, because
  they belong to whoever walked them; without a connection, or during a walk,
  the app says so and changes nothing. Then everything the phone kept about the
  other player is deleted (`forgetPlayer` in `lib/db.ts`). Sound, units and other
  settings of the phone stay (`PHONE_KEYS`).
- **Two phones at once** work: both read and write the same kingdom.

## Set up the emails (once)

Until this is done, players see "We can't send emails yet". Supabase's own
email service only writes to members of the project's team, twice an hour.

1. **Get an email service.** Any SMTP service works, such as Resend, Brevo or
   Postmark. It will ask you to prove that you own the domain the emails come
   from.
2. **Connect it.** In the Supabase dashboard, open **Authentication → Emails →
   SMTP Settings**, turn on custom SMTP, and enter the host, port, username and
   password from the service. Sender name: `Sneakers & Swords`.
3. **Put the code in two emails.** Under **Authentication → Emails → Templates**:
   - **Change Email Address** (saving a kingdom)
   - **Magic Link** (opening it on another phone)

   Use this text for both, with the subject `Your code: {{ .Token }}`:

   ```html
   <h2>Your code for Sneakers &amp; Swords</h2>
   <p style="font-size: 28px; letter-spacing: 6px"><b>{{ .Token }}</b></p>
   <p>Type it in the app. It works for an hour.</p>
   <p>Didn’t ask for this? You can ignore this email.</p>
   ```

   Leave the link out: the app needs the code, and some mail programs open links
   on their own, which uses the code up.
4. **Check the settings** under **Authentication → Sign In / Providers → Email**:
   the Email provider is on, confirming emails is on, the code is 6 digits long
   and lasts 3600 seconds.
5. **Check the limit** under **Authentication → Rate Limits**. With your own
   service it starts at 30 emails an hour for everyone together. Raise it before
   you announce the feature.
6. **Try it** with an address that isn't in the Supabase team: save a kingdom,
   then sign in with it on a second phone.

None of this is pushed by the deploy ([deploy](deploy.md)): it lives in the
dashboard only.

## Not built

- **Deleting the account in the app.** Today players write to us. Apple asks for
  a delete button in apps where people can make an account, so it's needed before
  the App Store release.
- **Google and Apple sign-in.** Both need their own accounts and keys, and a new
  build of the app. Apple requires its own sign-in next to Google's.
