# Deploys: what a merge to main puts live

Every pull request merged into `main` deploys itself. There is no approval click: the protection is that
nothing reaches `main` without a pull request whose checks passed (the `main` ruleset), and that the
production credentials can only be used by jobs running for `main` (the `legend-map-release` environment).

The pipeline is `.github/workflows/deploy.yml`. Each part of the app deploys only what changed since that
part was last deployed, in this order, and a failed step stops the ones after it:

| Step | Runs when these change | What it does |
| --- | --- | --- |
| Plan | always | Finds each part's last deploy and what changed since (`.github/scripts/deployed.mjs`, `plan.mjs`). Stops everything if a migration rule is broken. |
| Database migrations | `supabase/migrations/` | A dry run against the hosted project, then `supabase db push`. |
| Edge Functions | `supabase/functions/<name>/`, or `_shared/` or `supabase/config.toml` (then all) | Deploys those functions with their `config.toml` settings. |
| Painter | `supabase/legend-map-renderer/`, its workflow | Its tests, then its release ([legend-map-deploy.md](legend-map-deploy.md), "Releases"). |
| App update check | `mobile/` | Validate both fingerprints and compare Android with the latest release. |
| App update | after the runtime check | Publish a signed APK if needed and send compatible preview updates over the air. |

Anything else (documentation, prototypes) deploys nothing.

## Pull requests

`.github/workflows/app-checks.yml` and the renderer's workflow run on every pull request, with no secrets.
The `main` ruleset requires these checks to pass, on a branch that's up to date with `main`, before a merge
(zero approvals stays):

- **Workflow lint** (actionlint, with shellcheck).
- **What merging would deploy:** the pipeline's own tests, then the plan, including exactly which migrations
  will be applied and the migration rules.
- **Renderer tests**, **Database tests** (every migration on a local stack, from scratch and from the hosted
  state) and **Golden tiles**. They're skipped, which counts as passed, when nothing they cover changed.

**App update possible** shows whether an app change can go out over the air; it isn't required, because a
native change is allowed and can trigger an Android build after merge.

**What the required checks can't prevent:** they run from the pull request's own copy of the workflow files,
so a pull request could edit a check (for example the job that skips the renderer checks) to pass. A
ruleset rule that pins the check workflows to `main`'s version ("Require workflows to pass") would close
that, but GitHub only offers it for organization-owned repositories: for this personal repository the API
refuses it (tried on November 27, 2026). With zero approvals and two trusted people with write access, that's
within the owner's trust model: anyone who can merge can also change the pipeline.

There's no dry run against the hosted project on a pull request: it needs the Supabase access token, which
any branch could read by editing a workflow. The migrations the plan lists are exactly what will be applied,
because the deploy refuses anything else.

## Safety

- **One deploy at a time.** A merge waits for the running deploy. If a third merge arrives while one is
  waiting, GitHub replaces the waiting one; that's harmless, because every part deploys everything since it
  was last deployed.
- **Each part has its own "last deployed".** It's the commit of the newest Deploy run that left the part up
  to date: its job succeeded, or it was skipped because nothing of it had changed (and nothing before it
  failed). An app update waiting for a native build doesn't count. So a part that fails neither holds the
  other parts back nor makes every merge redeploy them, and its changes stay pending until it succeeds. One
  pass over the run history finds all four (usually in the previous run).
- **Never deployed by this pipeline:** a part counts from `76f388d`, `main`'s head when the pipeline was
  introduced; everything up to there was deployed by hand or by the earlier painter pipeline. So does a part
  that no run in the last 100 left up to date (the plan says so in a warning): every step is safe to repeat,
  so it deploys everything since the anchor, more rather than less, and a part that's behind (an app update
  waiting long for a native build) never blocks the others.
- **Cancelled runs and missing jobs:** in a cancelled run only jobs that succeeded count (a cancel skips jobs
  that had work to do), and a job missing from a run never counts, so renaming a job can't make a part look
  deployed.
- **Never older code over newer.** The plan refuses a run whose commit is older than where a part already
  is, and every deploying job first checks that no newer run has started deploying its part, whether that
  job succeeded or failed partway (one platform published, some functions deployed). GitHub lets a run be
  re-run for 30 days with its original commit; an old run's re-run stops there instead of rolling
  production back.
- **Every step can run again.** `db push` applies only what's pending; a function or an update is replaced;
  a painter release with an unchanged fingerprint carries on. After a failure, fix it and merge, or re-run
  the newest Deploy run with **Re-run all jobs**. Never **Re-run failed jobs** of an older run: it reuses
  that run's old plan (the guard would stop it).
- **No secrets outside `main`.** The deploy runs only on pushes to `main`; fork pull requests and branches
  never get its secrets. Each job reads only the secrets it names, and the painter's called workflow gets
  exactly its two. Permissions are granted per job, actions are pinned by commit, and the Supabase and EAS
  CLIs by version (`eas-cli` is a devDependency in `mobile/package.json`, installed from the lockfile).

## Credentials

All in the `legend-map-release` environment (**Settings > Environments**), usable only from `main`:

| Secret | Used by | What it needs |
| --- | --- | --- |
| `SUPABASE_ACCESS_TOKEN` | Migrations, Edge Functions | A Supabase access token that can manage the project: the Management API, and a short-lived database login the CLI opens for `db push` (so no database password is stored). |
| `EXPO_TOKEN` | App update | An Expo access token that can build Android previews and publish updates for `@alperortac/local-legend` and read its `preview` environment variables. |
| `LEGEND_MAP_PACKAGES_TOKEN`, `LEGEND_MAP_DEPLOY_KEY` | Painter | See [legend-map-deploy.md](legend-map-deploy.md). |

The environment was the painter's first and now holds every deploy credential of the app: one place to
audit, with the deployment-branch rule already in place and checked.

**How broad the tokens are (a trade-off the owner accepted: "the tokens are okay to have more
permissions").** With zero approvals, anyone with write access can merge a workflow change that uses these
tokens, so a token's reach is what such a change could do:

- **Supabase:** a classic personal access token reaches every project of its account, including ones joined
  later, and can delete projects, read service keys, change billing and reset the database password. The
  Dashboard's newer scoped tokens can be limited to chosen organizations, projects and permissions; one
  limited to this project (with what `db push` and `functions deploy` need) would narrow it.
- **Expo:** an unlimited personal access token of the owner can also download the Android keystore and iOS
  certificates, submit to the stores and delete projects. **Limit access** on the token caps it at a role,
  or a robot user with the Developer role can be used (with **Protect credentials** on in the organization).

## Migrations

Rules, checked on the pull request and again before the deploy:

- **Only add migrations.** A migration that existed at the last migration deploy or before this push may
  already be applied: modifying, renaming or deleting it is refused, because the hosted history would no
  longer match the file. Change things with a new migration.
- **New migrations sort last.** One whose timestamp is older than the newest migration on `main` is refused:
  `db push` won't apply a migration older than the last applied one. This happens when two pull requests
  add migrations in parallel. The ruleset requires a pull request to be up to date with `main` before it
  merges, so its check runs again against the other migration and asks for a rename first (`supabase
  migration new` gives a fresh timestamp).
- **Every migration sets a lock timeout for the session,** for example `set lock_timeout = '3s';` at the
  top (not `set local`, see below). A migration that waits for a lock queues every later query behind it,
  including the app's; with a timeout it fails fast and the deploy can run again. (Migrations up to
  `20261126200000` predate the rule.)
- **Never a reset, never seed data.** The pipeline only runs `db push`.
- **The escape hatch: a migration that never reached the hosted project.** A migration that fails on the
  hosted project (or one that got onto `main` out of order) stops every later migration deploy, and the
  rules above forbid changing it. List its version in `.github/migration-fixes.json` (`never_applied`) in the
  pull request that fixes, renames or deletes it. The plan then allows the change, and the deploy first
  checks the hosted history: if that version was applied after all, it refuses.

The deploy first runs `supabase db push --dry-run --output-format json` against the hosted project and
prints exactly what it would apply. If that includes anything not added since the last migration deploy, it
stops: someone changed the hosted history by hand. Then it applies them and prints the hosted history.

**What "a failed migration applies nothing" depends on.** The CLI runs each file in one transaction, so a
lock timeout or deadlock leaves nothing of it behind, and the job can simply be re-run. That's no longer
true when a file contains `CREATE INDEX CONCURRENTLY`, `VACUUM`, explicit `BEGIN`/`COMMIT`, or a
`-- pg-delta: transaction=false` line: the CLI then splits it, and whatever came before the failing part
stays committed. Make such migrations safe to run again (`if not exists`, `create or replace`). A
`set local` is lost at such a split, which is why the rule asks for a session-level `set lock_timeout`.

**Why no statement timeout is required.** `lock_timeout` covers the dangerous case, a migration queued
behind another lock while everything else queues behind it. It doesn't limit a statement that holds a lock
for long once it has it (a table rewrite, a large update). A fixed statement timeout in every migration
would cut off legitimate long data migrations halfway; instead, a migration that rewrites a big table should
set its own `statement_timeout`, and the pull request is where that's judged.

**See what was applied:** the run's **Database migrations** job, or
`npx supabase migration list --remote`, or `select version, name from supabase_migrations.schema_migrations
order by version desc limit 5` in the SQL editor.

**Undo:** there are no down migrations. Write a new migration that reverses the change and merge it.

**An emergency fix by hand:** in this order, so the next deploy doesn't apply it twice:

1. Write the fix as a migration file (a new, later timestamp), idempotent (`if not exists`,
   `create or replace`, guarded updates), with `set lock_timeout`.
2. Run that file's SQL in the SQL editor.
3. Mark it applied: `npx supabase migration repair --status applied <version> --remote`.
4. Merge the pull request with the file **right away**. Until it's on `main`, every deploy that touches
   migrations stops, because the hosted history has a version `main` doesn't. The deploy's dry run then
   finds nothing to apply.


## Edge Functions

The deploy runs `supabase functions deploy <name> --use-api` for each changed function. Settings come from
`supabase/config.toml` (`[functions.<name>]`, today `verify_jwt = true` for all but `friend`, the public invite link), so they stay as they were. A new function is deployed once it has a folder with `index.ts`; add
its `[functions.<name>]` section in the same pull request. Deleting a folder doesn't delete the hosted
function (do that by hand: `npx supabase functions delete <name> --remote`).

A change to `supabase/config.toml` redeploys every function, but nothing else in that file goes live: auth,
storage and API settings aren't pushed by this pipeline (there's no `config push`). Change those in the
Dashboard.

**See what's deployed:** `npx supabase functions list --remote` (version and update time per function), or
**Edge Functions** in the Supabase Dashboard.

**Undo:** revert the commit and merge; the function is deployed again from the reverted code. By hand:
`git checkout <good commit> -- supabase/functions/<name>` then
`npx supabase functions deploy <name> --remote --use-api`, and commit the result.

## Painter

Its tests and release run as before, now called by the deploy after the migrations and functions, so a
painter that needs a new migration never goes live first. The release fails, rather than passing without
publishing, if its two secrets are missing. Everything else is in
[legend-map-deploy.md](legend-map-deploy.md): releases, the webhook that makes Coolify deploy, rollback by
digest.

## App updates

An over-the-air update only reaches phones whose installed build has the same **runtime version**. For this
app that's its fingerprint (`runtimeVersion` policy `fingerprint` in `mobile/app.json`): it changes whenever
native code or native configuration changes.

1. App checks estimates the release plan on pull requests. Deploy recomputes both fingerprints with the
   EAS preview environment on main, exports the bundles, checks the Supabase host and publishable key,
   and verifies the fingerprints again before publication.
2. The latest public GitHub Release registers the Android runtime in its tag
   (`android-<fingerprint>-<run>-<attempt>`). Reserve the latest release for Android previews.
   The first deployment reuses the signed December 12 APK if compatible and still available.
   Later merges with the same fingerprint only publish OTA updates.
3. A changed Android runtime triggers an EAS preview build using the existing signing credentials.
   This consumes build quota and can hold the deploy queue for up to two hours. The workflow checks
   the commit, project, package, channel, runtime and signing certificate before releasing the APK
   together with `runtime.txt`. A failed verification leaves the previous download intact.
   Re-run the newest Deploy after fixing a failure. A retry before release can consume another build.
4. Android preview clients check the published runtime at launch and on foregrounding at most every
   15 minutes. A different runtime offers the [latest APK](https://github.com/alp82/Local-Legend-/releases/latest/download/Local-Legend.apk).
   Android asks the tester to confirm installation. The app keeps working offline.
5. Expo publishes iOS updates for the exact fingerprint. Only compatible builds fetch them. TestFlight
   runs independently after a successful Deploy, so Apple processing never blocks Android or the next merge.
   There is no runtime registration file.

**TestFlight** uses `.github/workflows/testflight.yml` and the existing release environment. The Expo token
must be able to read Apple status through the project's submission credentials, build iOS and submit.
The workflow checks the latest successfully deployed main commit, resolves the numeric Apple app ID
with `eas submit:status`, and compares the newest Apple upload with the iOS preview runtime.
A new runtime triggers a signed build. A daily check at 06:23 UTC renews matching builds after 80 days.
Apple gives each upload [90 days of testing](https://testflight.apple.com/). In public repositories,
[GitHub disables schedules after 60 days without activity](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).
Re-enable the workflow and run **TestFlight → Run workflow** on main if the project has been dormant.

If Apple is processing a build or EAS is building one, the job waits for the next check. A scheduled
check defers when the latest EAS build differs from the last Apple upload. Check the latest submission
and re-run on main after fixing any problem. A retry can reuse a finished CI build for the same commit
until its artifact expires. A new build consumes quota. Every run then puts the newest unexpired Apple build in the external
**Friends** group and submits it to Beta App Review (`.github/scripts/testers.mjs`), waiting up to
45 minutes for Apple to process a fresh upload. It uses the `ASC_KEY_ID`, `ASC_ISSUER_ID` and
`ASC_PRIVATE_KEY` secrets of the release environment. A rejected review fails the job. The workflow
never submits to App Store review or accepts Apple declarations. See [test distribution](test-distribution.md#invite-external-testers).

**See what's live:** `npx eas update:list --branch preview` in `mobile/`, or the project's **Updates** page on
expo.dev. Each platform has its own update group. The Debug screen on a phone shows its update ID and
`BUILD_MARKER`.

**Undo:** roll back each platform's group (each platform has its own):

```sh
cd mobile
npx eas update:rollback <android group id> --platform android --message "Roll back <what>" --non-interactive
npx eas update:rollback <ios group id> --platform ios --message "Roll back <what>" --non-interactive
```

`update:rollback` republishes the group before it, and refuses if the given group isn't the latest any more.
To go back further, `npx eas update:republish --group <group id> --platform <android|ios> --message "…"
--non-interactive` republishes any earlier group. Then revert the commit on `main`, so the next app change
doesn't bring it back.

## What deployed

- **Actions > Deploy:** one run per merge. **Plan** prints each part's last deploy and what it found to
  deploy; each later job is skipped (nothing to do), green (deployed) or red (stopped there).
- **Settings > Environments > legend-map-release:** every job that used it, with its run.
