# Release Readiness Checklist

Living checklist of what's left before public submission. Items grouped by tier; check off as work lands. Started 2026-05-25 from a full-app audit.

The **name decision** is explicitly out of scope here but bleeds into bundle ID + every Store listing asset. Lock the name before any Store submission — changing post-launch creates a new app entry.

---

## Tier 1 — Hard release blockers (Apple/Google reject without these)

- [x] **Account deletion in-app** — Apple guideline 5.1.1(v). Shipped 2026-05-25. Migration `20260525194546_account_deletion_support` made `groups.created_by` nullable + `on delete set null` so groups survive their creator. Edge function `delete-account` purges avatar storage then calls `auth.admin.deleteUser` — cascade handles profile + follows + group_members + library_items + recommendations + notifications + preferences. Destructive Profile tab button → Alert confirm → edge function → sign out. Untested end-to-end (would require a throwaway account); needs user verification on next dogfood pass.
- [ ] **Privacy Policy URL + Terms of Service URL** — Apple requires both, Google requires Privacy Policy. Need (a) policies drafted, (b) hosted at stable URL (marketing site or Notion-published page), (c) linked from sign-up screen + Store Connect listing.
- [ ] **Apple Privacy Manifest** — required for new submissions. Data collected: email, user-generated content (profile/recs/tags), photo (avatar), usage data (via Sentry). Fill out the App Store Connect "App Privacy" section.
- [ ] **Store listing assets** — screenshots (5 per device class), 30-char subtitle, 4000-char description, keywords, support URL, age rating. Tied to the name decision since bundle ID `app.couchrot.mobile` embeds it.
- [x] **EAS Build scaffolded** — `eas.json` created 2026-05-25 with three profiles: `development` (dev client + hot reload), `preview` (signed TestFlight ipa + Android APK for sideload), `production` (Store-bound, auto-incrementing build numbers, remote-managed version source). CLAUDE.md documents the commands. **Still requires user-interactive setup:** `npx eas-cli login` (one-time), `npx eas-cli init` (links the project + writes `extra.eas.projectId` to `app.json`), Apple Developer Program account ($99/yr) for any iOS build/TestFlight, Google Play Console ($25 one-time) for Play submissions.

## Tier 2 — Strong recommends before public launch

- [ ] **Sentry source maps wired** — currently parked. Without these, every prod crash stack is unreadable. Needs auth token at https://sentry.io/orgs/phil-rot/settings/auth-tokens/ → `SENTRY_AUTH_TOKEN` in `.env.local` + EAS secrets. ~15 min. (See `~/.claude/projects/-Users-brandonwoods-Developer-couch_rot/memory/reference_couchrot_sentry.md`.)
- [x] **Global error boundary** — shipped 2026-05-25. `components/root-error-boundary.tsx` wraps `Sentry.ErrorBoundary` with a branded fallback ("Something rotted. Tap below to try again."). Catches render-time errors in any descendant; auto-reports to Sentry when DSN is set; shows error.message in dev only. Caveats: doesn't catch event-handler / async errors (those still flow through Sentry's global handlers). Wrapped at the outermost level inside `app/_layout.tsx` so it covers AuthProvider + ThemeProvider + all routes.
- [ ] **Forgot password flow** — sign-in has no recovery path. `supabase.auth.resetPasswordForEmail()` + `/reset-password` route reachable from a deep link in the recovery email. ~1 hr.
- [ ] **Email verification flow** — sign-up code handles the "check your email" case with an Alert but no resend / landing UX. Decide: disable confirmation in Supabase dashboard (lower friction, accept some spam) vs build the resend + verified-landing path. Decision + ~30 min.
- [ ] **Search edge function abuse posture** — currently `verify_jwt=false`, no rate limiting, no caching. Anyone on the internet can burn TMDB / Google Books (1000/day cap) / RAWG quota. Needs: flip to `verify_jwt=true`, per-IP rate limit (Deno KV), response cache for `q+category` for 24h. ~1 hr.
- [ ] **Push notifications** — `notification_preferences.expo_push_token` + `push_enabled` columns exist in schema, **zero client wiring**. For an app whose loop is "your friend rec'd you something," push is the active-vs-dormant difference. Needs `expo-notifications` integration + Edge function that fires Expo Push API on each `notifications` insert. ~3-4 hrs.
- [ ] **Auth provider race / loading polish** — the redirect gate occasionally flashes the wrong screen during bootstrap. Mostly handled by `isLoading = initialLoading || (!!session && profileLoading)` but worth a sweep before strangers see it.

## Tier 3 — Nice-to-haves (won't block but improve product)

- [ ] **Tag v2 surfaces** — show tags on rec cards (home feed + group detail) and on public profile rot lists. Closes the social loop tags are meant to enable.
- [ ] **Per-target notes on recs** — biggest open 🟡 in `TESTING_NOTES.md`. Schema change + edit-side UI + receive-side surfaces on item detail. Updates a locked v1 product decision; needs spec convo first.
- [x] **`consumed_your_rec` notification trigger** — shipped 2026-05-25. Migration `20260525202214_consumed_your_rec_trigger` adds `notify_consumed_your_rec` (SECURITY DEFINER, search_path locked, execute revoked from public/anon/authenticated) firing AFTER INSERT OR UPDATE on `library_items`. Fires only on TRANSITION into consumed+ranked (not on re-rank). Inserts one notification per distinct recommender who reached the consumer via a group they're in OR a public target where they follow the recommender. Honors `notification_preferences.consumed_your_rec_enabled` (default-enabled if no row). Most-recent recommendation chosen per recommender via DISTINCT ON + ORDER BY recommended_at DESC. UI rendering and tap-routing for this notification type already existed in `app/notifications.tsx` — just needed the event source.
- [ ] **Notification trigger for `group_invite`** — enum value shipped, no trigger emits it. Lower priority than the consumed_your_rec one (group invites today happen by sharing a code, not a "invite to my group" affordance — the trigger would need a UI surface to drive it). Defer until invite-by-username flow exists.
- [ ] **Onboarding tour** — first-time users hit "Quiet in here" with no guidance. 3-card swipe intro or empty-state CTAs that route to actions.
- [ ] **Dead Expo scaffold cleanup** — `assets/images/react-logo*.png`, `assets/images/partial-react-logo.png`, `components/hello-wave.tsx`, `components/themed-text.tsx`, `components/themed-view.tsx`, `components/external-link.tsx`, `components/parallax-scroll-view.tsx`. None used; all ship in the bundle.
- [ ] **`expo-image` migration** — installed but unused. Switching from RN `<Image>` gives disk caching + transitions + better perf on the poster-heavy feed.
- [ ] **Category filter on Rot list (watchlist + rotted)** — captured in `TESTING_NOTES.md`. ~30 min, reuses the `CatPill` pattern from groups + home.

## Tier 4 — Operational / business (non-code)

- [ ] Support email (e.g. `support@<domain>`) — Apple requires working contact
- [ ] Marketing landing page at the final domain
- [ ] TestFlight cohort + Play internal testing group (post-EAS Build)
- [ ] Sentry alerting threshold — who gets paged on what?
- [ ] App Store Connect account (Apple Developer Program, $99/yr)
- [ ] Google Play Console account ($25 one-time)
- [ ] **Lock the name** — out of scope of this checklist by ask, but blocks any Store work

---

## Open dogfood items (separate tracking)

These live in `TESTING_NOTES.md`, not duplicated here:
- 🔴 Ranking flow may surface unwatched items (awaiting friend retest)
- 🟡 Per-target notes on recommendations (listed in Tier 3 above for release context)
- 💡 Several future-ideas (don't-consume list, watchlist visibility, tag filter, etc.)
