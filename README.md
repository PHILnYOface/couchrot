# CouchRot 🛋️🧠

**A cross-medium social app for tracking and recommending books, movies, TV shows, and games — built around the way friend groups actually share recs.**

<p>
  <img alt="React Native" src="https://img.shields.io/badge/React%20Native-Expo-000?logo=expo&logoColor=fff">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=fff">
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-Postgres%20%2B%20RLS-3FCF8E?logo=supabase&logoColor=fff">
  <img alt="License" src="https://img.shields.io/badge/License-MIT-blue">
</p>

---

## The problem

Recommendations fly around friend group chats — a show here, a book there — then get buried in the scroll. Weeks later someone independently rediscovers the thing, and the person who originally called it has no proof they were first.

CouchRot is a persistent, searchable, **attributed** memory layer for a group's recommendations, with a social layer on top: public/private profiles, follows, and public discovery groups.

**Core differentiator:** you recommend different things to different groups. Real recs are context-aware (a show for *this* group, not *that* one) — broadcasting to one global audience the way most apps do is the wrong shape.

## Key product decisions

- **Beli-style relative ranking, not star ratings.** Binary "is this better than X?" comparisons build a ranked list per user per category. The rank *is* the strength of the recommendation. A bucket-anchored **0–10 score** is derived from rank for display.
- **Cross-medium from day one** — books, movies, TV, and games in one place.
- **Three-axis visibility** — user profile (public/private) × group (public/private) × per-rec (`is_public` + `group_ids[]`), all independent, enforced via Postgres Row-Level Security.
- **Unified chronological home feed** — recs from your groups plus public recs from people you follow, each card labeled with its source channel.
- **Watchlist via a `status` field** (`want_to_consume` / `consumed`) with one-tap save from the feed.

## Features

- 🔐 Auth with forced first-time profile setup (username, display name, bio, avatar)
- 🔎 Unified search across movies / shows / books / games / people (external APIs proxied server-side)
- 📚 Library: watchlist + consumed items
- 🏆 Beli-style ranking flow (three buckets + binary search → 0–10 score)
- 👥 Groups: create, join by code, public discovery, per-group feeds
- 📨 Recommendations with multi-target send (groups + your followers)
- ➕ Follows with follower/following lists
- 🏠 Aggregated home feed with per-card source attribution
- 🔔 Notifications with unread badge

## Architecture

```
React Native + Expo (TypeScript strict, Expo Router)
            │
            │  supabase-js
            ▼
Supabase ── Postgres + Row-Level Security  (three-axis visibility enforced in the DB)
        ├─ Auth
        ├─ Storage (avatars)
        ├─ Realtime
        └─ Edge Functions (Deno) ──► TMDB · Google Books · RAWG
                                      (API keys live in Supabase secrets,
                                       never on-device)
```

External media APIs are proxied through Supabase Edge Functions so that **no third-party keys ever ship in the app bundle**. Access control is pushed down into the database via RLS policies rather than enforced in application code.

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | React Native + Expo, TypeScript (strict), Expo Router |
| Backend | Supabase — Postgres, Auth, RLS, Realtime, Storage, Edge Functions |
| External APIs | TMDB, Google Books, RAWG (proxied through edge functions) |
| Tooling | EAS Build (TestFlight / Play), Sentry, Supabase CLI migrations |

## Repository layout

```
couchrot-app/          # The active app — Expo + Supabase
  app/                 # Expo Router file-based routing (Home / Rot / Search / Groups / You)
  components/          # Shared UI (ranking flow, media detail sheet, profile form, …)
  lib/                 # Supabase client, auth context, API + score helpers, generated DB types
  supabase/
    migrations/        # Source of truth for DB schema (RLS policies, triggers)
    functions/         # Edge functions: search, log-item, rank-item, create-recommendation
couchrot-web/          # Static landing + universal-link / deep-link pages
Backend/               # Legacy FastAPI prototype (reference only — superseded by Supabase)
Frontend/              # Legacy Flutter prototype (reference only)
schema.sql             # Original v1 DDL (historical reference)
```

> The app was rebuilt from an earlier Flutter + FastAPI/MongoDB prototype (kept under `Backend/` and `Frontend/` for reference) onto React Native + Supabase. Don't read the legacy dirs as current architecture.

## Getting started (the app)

```sh
cd couchrot-app
npm install
cp .env.example .env.local      # fill in your Supabase URL + publishable key
npm start                       # Expo dev server
npx tsc --noEmit                # typecheck
```

Edge functions and database schema are managed with the Supabase CLI:

```sh
supabase db push --linked --include-all     # apply migrations
supabase functions deploy <name>            # ship an edge function
```

External API keys (TMDB / Google Books / RAWG) and the Supabase service-role key are stored as Supabase secrets / edge-function env vars — never committed. See `couchrot-app/.env.example`.

## Screenshots

<!-- Drop screenshots into docs/screenshots/ and reference them here, e.g.:
![Home feed](docs/screenshots/home.png)
![Ranking flow](docs/screenshots/ranking.png)
-->

_Coming soon._

## License

[MIT](LICENSE) © Brandon Woods
