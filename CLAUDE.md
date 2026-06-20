# CouchRot

A cross-medium social app for tracking and recommending books, movies, TV shows, and games — built around the way friend groups actually share recs.

> **The rebuild now lives in `couchrot-app/`.** The legacy Flutter/FastAPI code under `Backend/` and `Frontend/` is kept for reference only — never the starting point for new work.

---

## Product (at a glance)

CouchRot solves **group-chat recommendation amnesia**: recs fly in friend chats, get buried, then weeks later someone independently rediscovers the thing and the original recommender has no proof they called it.

The product is a persistent, searchable, **attributed** memory layer for a group chat's recommendations — plus a social layer on top (public/private profiles, follows, public discovery groups).

**Core differentiator:** you can recommend different things to different groups (TV show A → group A, but not group B). Real recs are context-aware; broadcasting to one global audience (Letterboxd-style) is the wrong shape.

**Key product decisions (locked):**
- **Beli-style relative ranking**, not star ratings. Binary "better than X?" comparisons build a ranked list per user per category. The rank IS the strength of the recommendation.
- A bucket-anchored **0-10 score** is derived from rank for display (top third 6.7-10, middle 3.4-6.6, bottom 0-3.3) — same identity feel as Letterboxd/Beli without losing the comparative source of truth.
- **No review/comment field in v1.** The rec itself is the endorsement; the group chat carries color commentary.
- **Watchlist via `status` field** (`want_to_consume` / `consumed`). One-tap save from feed.
- **Three-axis visibility:** user profile public/private × group public/private × per-rec (`is_public` + `group_ids[]`). All three are independent. Enforced via Supabase Row-Level Security.
- **Home screen = unified chronological feed** (recs from groups I'm in + public recs from people I follow), not per-group rows. Each card labels its source channel.
- **Cross-medium is non-negotiable** — books + movies + shows + games at launch.
- **Brand name committed: CouchRot.** Lean fully into the rot/decadent/self-aware energy. Voice is casual, self-deprecating, never wellness-app sterile.

Full strategic context lives in user memory at `~/.claude/projects/-Users-brandonwoods-Developer-couch_rot/memory/` — origin, stack, product decisions, monetization, integrations, brand, and detailed build state.

---

## Stack

| Layer | Choice |
|---|---|
| Frontend | **React Native + Expo** (TypeScript strict, Expo Router) |
| Backend | **Supabase** — Postgres + Auth + RLS + Realtime + Storage + Edge Functions |
| External APIs | TMDB, Google Books, RAWG (proxied through Supabase edge functions; keys live in Supabase secrets only, never on-device) |
| Future integrations | Spotify, Apple Music, Steam, Trakt. Netflix/Hulu/Disney+ have no public APIs — design around manual logging as the forever-primary input. |

Supabase project: `kkgxtpiuwiycqvzwndel` (East US — N. Virginia). CLI is `link`-ed locally; `supabase db push` / `functions deploy` work from `couchrot-app/` without re-auth.

---

## What's shipped

The rebuild is feature-complete enough to dogfood end-to-end. Implemented and phone-tested:

- **Auth + forced first-time profile setup** (username, display name, bio, avatar via Supabase Storage)
- **Search** across movies / shows / books / games / people (edge function proxies TMDB/Books/RAWG)
- **Library**: watchlist (`+ Rot list`) and consumed items
- **Beli-style ranking flow** with three buckets + binary search, 0-10 score derivation
- **Groups**: create, join by 8-char code, public discovery, member list, per-group rec feed
- **Recommendations** with multi-target send (groups + "my followers")
- **Follows**: search users, follow/unfollow, follower/following lists
- **Home feed**: unified group + followed-public recs, aggregated by media, with source-channel labels per card
- **Public profile**: avatar, bio, follow counts, rot list by category with score badges, recently rotted publicly strip
- **Notifications**: bell with unread badge on Home, screen with per-type rows (rec to my group, rec from followed, new follower); marks read on open

What's still on the polish list (see user memory `project_couchrot_buildstate.md` for the running plan): feed-card score badges (require per-recommender ranked-list lookups), genre filter on the Rotted view, `is_group_member` security tightening, Sentry / error reporting before public launch.

---

## Repo layout

```
CLAUDE.md               # This file
README.md               # User-facing
schema.sql              # Original v1 DDL — kept for reference. The remote DB is
                        # ahead of this file; the source of truth is the migrations
                        # folder in couchrot-app/supabase/migrations/.
couchrot-app/           # The active project. Expo + Supabase.
  app/                  # Expo Router file-based routing
    (auth)/sign-in.tsx
    (tabs)/             # Home / Rot / Search / Groups / You
    users/[username]/   # Public profile + followers/following
    setup-profile.tsx
    edit-profile.tsx
    notifications.tsx
  components/           # Shared UI (ranking-flow, media-detail-sheet,
                        # profile-form, user-row, …)
  lib/                  # supabase client, auth context, api helpers, score helper,
                        # generated database.types.ts
  supabase/
    config.toml
    migrations/         # Source of truth for DB state. Apply with `supabase db push`.
    functions/          # Edge functions: search, log-item, rank-item,
                        # create-recommendation
Backend/main.py         # Legacy FastAPI — reference only, do not modify
Frontend/lib/           # Legacy Flutter — reference only
Frontend/frontend/      # Accidental nested flutter create scaffold — safe to delete
```

---

## Working on this project

**Day-to-day from `couchrot-app/`:**

```sh
npm start                                   # dev server (Metro), LAN only
npm run share                               # dev server + tunnel for outside testers
npx tsc --noEmit                            # typecheck
supabase migration new <name>               # create a migration file
supabase db push --linked --include-all     # apply pending migrations to remote
supabase functions deploy <name>            # ship an edge function
supabase gen types typescript --linked \
    2>/dev/null > lib/database.types.ts     # regen types after a migration
supabase db advisors --linked               # lint RLS + perf after schema changes
```

The `2>/dev/null` on the types-regen is required — the CLI prints `Initialising login role...` to stdout by default and corrupts the file.

`npm run share` wraps `expo start --tunnel` via `scripts/start-tunnel.js`. The script polls ngrok's local API and rewrites `EXPO_PUBLIC_INVITE_URL` in `.env.local` to match the active tunnel URL — needed because that env var is baked into the bundle at build time and the tunnel rotates on every fresh start. The in-app "Invite a friend" button (Profile tab) uses this URL so testers can deep-link straight into the running app via Expo Go. Reload the app on your phone after the env updates.

Start the dev server from a non-TTY context with `npx expo start < /dev/null > /tmp/expo.log 2>&1 &` (don't use `--non-interactive`, deprecated; don't use `CI=1`, disables file-watch reload).

**EAS Build (for real device builds + TestFlight + stores):**

`eas.json` is configured with three profiles — `development` (dev client with hot reload), `preview` (signed builds for TestFlight + APK sideload), `production` (Store-bound builds). All builds run on EAS cloud; local Xcode/Android Studio aren't required.

```sh
npx eas-cli login                                       # one-time auth
npx eas-cli init                                        # one-time project link (populates extra.eas.projectId in app.json)
npx eas-cli build --platform ios --profile preview      # TestFlight-ready ipa
npx eas-cli build --platform android --profile preview  # APK for sideload testing
npx eas-cli submit --platform ios --latest              # push latest preview ipa to TestFlight
```

Prerequisites: Apple Developer Program account ($99/yr) for any iOS device/TestFlight build; Google Play Console account ($25 one-time) for Play submissions. EAS auto-manages provisioning profiles + signing keys via its credential service. The free EAS tier covers ~15 builds/month — enough for early stage.

**RLS gotchas to apply on any new table** (these all bit us once; documented at `~/.claude/projects/-Users-brandonwoods-Developer-couch_rot/memory/feedback_supabase_rls_patterns.md`):

1. Default `created_by` / `user_id` columns to bare `auth.uid()` in the DDL. Postgres rejects `(select auth.uid())` in DEFAULT expressions.
2. SELECT policies must allow the row's inserter directly — don't rely on visibility granted by an AFTER trigger, because `INSERT ... RETURNING` evaluates SELECT before AFTER triggers fire.
3. Cross-table EXISTS subqueries in policies that reference each other will recurse. Break the loop with a `SECURITY DEFINER` helper function (and revoke EXECUTE on it).
4. Public storage buckets need write policies only — no SELECT policy. The CDN serves URLs without RLS; a SELECT policy only enables `.list()` enumeration.
5. Never mix a `FOR ALL` policy with an action-specific policy on the same table — split FOR ALL into per-action policies up-front so future broadening is one OR-branch, not a separate permissive policy (which trips `multiple_permissive_policies`).

**Legacy code:** don't port from it. Open `Backend/main.py` or `Frontend/lib/*.dart` only when you want to remember "did we have a screen for X" or "what fields did the old API expose on Y." Visual design and IA are redone from scratch; the new schema/API differ meaningfully from the old.
