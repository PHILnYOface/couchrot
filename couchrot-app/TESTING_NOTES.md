# Testing Notes — Friend Dogfood Session

Started: 2026-05-17

This file is a scratchpad of issues, recommendations, and "fix later" items observed during the dogfood session.
Nothing here is being fixed in real time — capture only, address after testing ends.

## Format

Each entry:
- **Severity** — 🔴 broken / 🟡 worth fixing / 🟢 polish / 💡 idea
- **Where** — file path / screen / flow
- **What** — observed behavior or recommendation
- **Why it matters** — user impact

---

## Open items

### 🔴 Ranking flow may surface items the user hasn't watched
- **Where:** `lib/api.ts:getRankedList` (already patched once 2026-05-17 to filter by user_id) → ranking flow opponents
- **What:** Friend reported "which hit harder" showed movies he hasn't watched. Initial fix added `user_id` filter; pending confirmation after reload whether issue persists.
- **Why it matters:** Core ranking flow looks broken; user confidence in product accuracy.
- **Status:** Awaiting friend's retest after force-reload.

### 💡 Category filter on Rot list (watchlist + rotted)
- **Where:** `app/(tabs)/rot-list.tsx` — both modes (Rot list / Rotted)
- **What:** Add an "All / Movies / Shows / Books / Games" pill row above each list. Mirrors the pattern just shipped on the group detail screen (2026-05-25) and the search tab's category chips. Watchlist mode currently sections by category in code but the Rotted mode sections are already category-grouped; both should still benefit from a top-level filter that collapses everything but one category for focused browsing.
- **Why it matters:** Cross-medium is core to the product, but power users with 50+ items will want a way to look at *just* their movies queue or *just* their books rotted list. Section-grouped views are good for skimming everything; pills are better for "I want to scan only X."
- **Action:** ~30 min. Pull the `CatPill` pattern from `app/(tabs)/groups/[id].tsx` and apply consistently. Consider hoisting `CatPill` to a shared component on this implementation — that's the third screen using the pattern (groups, home feed "All / New to you", soon rot list).

### 💡 Tags / labels on items (or on recs?)
- **Status:** Discussed and wanted — spec needs to be filled in next session.
- **Open questions to nail down before building:**
    - **What gets tagged — the media itself, or the rec event?** Different products:
        - Tag the media → a single shared classification ("comfort show", "horror", "underrated") that lives with the item across all users — closest to Letterboxd-style genre tags.
        - Tag the rec → my personal label for *this* rec ("for sad days", "girls night picks") — closer to playlist semantics.
        - Both are valid; the product implication is very different.
    - **Who creates tags?** Free-text user-generated, curated set, or hybrid (suggest from popular, allow custom)?
    - **Are tags visible to others?** Public on profile? Private organizational only? Shared across a group?
    - **Filter / discovery affordance?** ("Show me everything Brandon tagged #comfort"; or "What's tagged #horror in my groups"?)
    - **Relationship to existing concepts:** tags vs `category` (movies/shows/books/games — a fixed enum already in schema); tags vs notes (free-text per-rec context); tags vs ranking (the relative score).
- **Why it matters:** Tags are how lists get *useful at scale*. Without them, "Brandon's rot list" is a flat ranked list of 200 movies — fine for browsing, useless for "I want a 90-minute Friday-night comedy from Brandon." With tags, it becomes a filterable lens.
- **Action:** Open a discussion next session, pick a shape, then spec the schema + UI.

### 💡 Tag a rec at send time
- **Status:** Surface hypothesis for the parent Tags discussion above — not a separate feature, just a specific moment to capture tags.
- **What:** After the ranking flow completes (or as part of the Done step), surface an optional tag input before/with target selection. Captures the tag while the "why" is fresh.
- **Why it matters:** Lower friction than tagging items in bulk later. Pairs naturally with the per-target notes idea — a note is the freeform "why," a tag is the categorical bucket.
- **Action:** wait for the parent Tags discussion to land on tag-the-media vs tag-the-rec, then decide if this is the right surface.

### 💡 "Don't consume" list (v2, likely out of v1 scope)
- **Status:** Future. Flag now so we don't forget; don't build in v1.
- **What:** A third `library_status` value (e.g. `wont_consume`) for items the user has explicitly decided to NOT consume. Anti-watchlist.
- **Why it matters:** Models the real shape of friend-rec rejection ("Rebecca's pushed Severance three times, I've decided no"). Useful for filtering recs so the user can mute repeat suggestions of things they've rejected. Without this, every re-rec by a friend nags them again.
- **Schema sketch:** extend `library_status` enum with `'wont_consume'`; reuse existing RLS (private by default). UI: a third filter pill or tab on the Rot screen.
- **Open questions:** does a `wont_consume` item suppress group rec notifications for the same media? Probably yes — that's the main value.
- **Action:** revisit post-launch.

### 💡 Watchlist visibility toggle (public/private)
- **Status:** Future enhancement. Today's rot list (status=`want_to_consume`) is implicitly private — only Rotted (consumed + ranked) is visible on public profiles.
- **What:** Let users opt their watchlist into public/followers visibility. So followers can see "what's queued up" not just "what's already rotted."
- **Why it matters:** Discovery angle — pre-consumption signal ("Brandon is about to watch Severance") is interesting in a way that post-consumption rankings aren't. Could pre-empt the "I was going to watch that!" awkwardness when group members are independently queuing the same thing.
- **Implementation sketch:**
    - Profile-level setting `watchlist_visibility: 'private' | 'followers' | 'public'`. Default `'private'` (no behavior change for existing users).
    - Extend `library_items_select` policy to also allow `status='want_to_consume'` when owner's setting permits the viewer.
    - Profile UI: new "Up next" or "Watching soon" section below the existing rot list.
- **Open questions:** does the watchlist need its own ordering (manual? add-date?) or is it always reverse-chronological? Does this expand the three-axis visibility model into a fourth axis, or fold into the existing profile public/private flag?
- **Action:** spec post-launch. Touches the locked visibility model — be deliberate.

### 🟡 Per-target notes on recommendations + show notes on the item detail view
- **Where:**
    - **Send side:** Ranking flow "Done step" (`components/ranking-flow.tsx` → `DoneStep`)
    - **Receive side:** Item detail view (`components/media-detail-sheet.tsx`) — *new* social-context section
    - Edge function (`create-recommendation`), schema (`recommendation_targets`)
- **What — sending:**
    - When choosing targets to send a rec to (group A, group B, my followers), attach an **optional** note to each target independently.
    - Different note per target is allowed: note on private group A, different note on private group B, no note on public followers — any combination.
    - Notes are optional, but the design should make them feel like a normal part of the flow (not a rarely-used escape hatch). User intuition: "most recs come with a reason — no-context is the exception."
- **What — receiving (the big new requirement):**
    - Open an item's detail view → see the media description at the top → **below it, surface the notes from people in your social graph who've recommended this item.**
    - Each note shown with the recommender (name + avatar), and respects per-target visibility:
        - I see Brandon's note if his rec reached me via (a) a group we both belong to where he left a note, OR (b) his public-followers note if I follow him.
        - I do *not* see notes he left to other private groups I'm not in.
    - If no one in my graph has rec'd it, the social-context section is hidden — clean fallback.
    - This turns the item detail view into the actual "why should I watch this" surface — much more compelling than the metadata-only view we have now.
- **Visibility model:**
    - A note's audience = whoever can see that `recommendation_targets` row (group note → group members; public-followers note → followers).
    - Private-group notes never leak into public profile or other-group views.
- **Why it matters:**
    - Real-world rec context is asymmetric — what I'd tell my movie-nerd friends about a film is not what I'd post publicly. Notes capture this without forcing a single tone.
    - The item detail social-context section is the **payoff loop**: see a rec → tap in → read what your people actually said about it → decide to watch. Without this, the detail view is a Letterboxd-lite metadata page.
    - Strengthens the "context-aware, attributed recommendation" core differentiator vs Letterboxd's broadcast model. Aligns with [project_couchrot_origin.md](file:///Users/brandonwoods/.claude/projects/-Users-brandonwoods-Developer-Couch-Rot/memory/project_couchrot_origin.md) ("group-chat rec amnesia layer with attribution").
- **⚠️ Updates a locked v1 decision:** [project_couchrot_product_decisions.md](file:///Users/brandonwoods/.claude/projects/-Users-brandonwoods-Developer-Couch-Rot/memory/project_couchrot_product_decisions.md) says **"No review/comment field in v1. The rec itself is the endorsement; the group chat carries color commentary."**
    - Reconcile: this is *not* a global review of the media (no "Brandon rated this 7/10 — here's his Letterboxd-style review"). It's a **contextual, per-target send note** that doubles as the item-detail social-context layer.
    - Effective shift: "the group chat carries color commentary" → "the per-target note carries color commentary, surfaced on the item itself." This is arguably a sharper expression of the original product idea, not a departure from it.
    - **Action when shipped:** update [project_couchrot_product_decisions.md](file:///Users/brandonwoods/.claude/projects/-Users-brandonwoods-Developer-Couch-Rot/memory/project_couchrot_product_decisions.md) to reflect the new position — and the buildstate memory to flag this as a v1.1 expansion.
- **Implementation sketch:**
    - **Schema:** add `note text null` (with a CHECK on length, e.g. ≤500 chars) to `recommendation_targets` (new migration). Visibility falls out from existing RLS on that table — no separate policy needed.
    - **Edge function (`create-recommendation`):** accept a map of `target → note` instead of just a list of targets. E.g.:
      ```ts
      group_targets: Array<{ group_id: string; note?: string | null }>
      to_public_profile?: { enabled: boolean; note?: string | null }
      ```
    - **Send UI (`ranking-flow.tsx:DoneStep`):** each checked target row gets a collapsible "Add a note (optional)" input below it. Character counter shown. Suggested limit 280 to start (tweetable, forces brevity); revisit after dogfood.
    - **Receive UI — item detail social context (NEW):**
        - New API helper `getNotesForMedia(mediaId)` that returns `{ recommender, note, target_label }[]` filtered by what current user can see (RLS does the heavy lifting).
        - Render section below media description: "What your people said" / "Why they rec'd it" — list of name + avatar + note + small attribution label ("via The Couch Crew" or "publicly").
        - Section hidden when list is empty.
    - **Group feed card / follower feed card:** also surface the note inline under the rec card — italicized, ≤2 lines, "tap to read more" if longer.

### 🟡 No app-level invite — Universal Link + App Store URL (post-launch)
- **Status:** Pre-launch piece shipped 2026-05-25 (see Closed). Remaining: swap `EXPO_PUBLIC_INVITE_URL` for a Universal Link or App Store URL once the app is on stores, add referral codes if growth model wants them, marketing site.
- **Where the button lives:** `app/(tabs)/profile.tsx` (Invite a friend button) → `lib/share.ts:shareAppInvite` → `EXPO_PUBLIC_INVITE_URL` env var (falls back to `https://couchrot.app`).
- **Action when on stores:** update `EXPO_PUBLIC_INVITE_URL` to the App Store / Play Store link, or to a marketing landing page that detects the OS and routes correctly. The button stays put; only the destination changes.

---

## Closed (for reference)

### 🟡 → fixed 2026-05-25 — Add an "Invite a friend" button
- **Where:** `app/(tabs)/profile.tsx` — new prominent gold button below "Edit profile".
- **Fix:** new `shareAppInvite()` helper in `lib/share.ts` that fires the OS share sheet with brand-voice copy ("Come rot with me on CouchRot — recs from real friends, not the algorithm.") plus an invite URL. URL comes from `EXPO_PUBLIC_INVITE_URL` env var; falls back to `https://couchrot.app` when unset. During Expo Go dogfooding, drop the active `expo start --tunnel` URL into the env to let testers deep-link straight into the running app.
- **Migration path:** parent issue (Universal Link + App Store URL post-launch) remains open — the button stays put, only the env var changes.

### 🟡 → fixed 2026-05-25 — Feed double-counts a single recommender when they're in your group AND followed
- **Where:** `lib/api.ts:getHomeFeed` — feed aggregation logic.
- **Symptom:** if User A is in my group X AND I follow A, and A sends a rec to both group X and their public followers (a multi-target send), the card rendered as "X · FROM A FOLLOW" — implying multi-channel social proof when it was really one person reaching me twice.
- **Fix:** track per-recommender channels in scratch state on the aggregator (`_recsViaGroup: Set<string>`, `_recsViaPublic: Set<string>`). At finalization, `viaPublic` is true only if there's at least one recommender who reached us via public AND wasn't already attributed via a group. Single recommenders across both channels collapse to just their group attribution; genuine multi-recommender multi-channel cards (A via group + B via follow) still show both labels correctly. Recommender deduplication itself was already correct (via `_recDates.has`).
- **Lesson:** when a card aggregates contributions from multiple channels, the dedupe needs to happen per-channel-per-contributor, not at the card-level boolean. A single boolean per dimension hides the per-contributor structure that distinguishes real multi-channel social proof from redundant attribution.

### 🟡 → fixed 2026-05-25 — Group feed mixes all media types in one undifferentiated list
- **Where:** `app/(tabs)/groups/[id].tsx`
- **Fix:** added a category pill row ("All / Movies / Shows / Books / Games") above the rec list, filtering client-side via `useMemo`. Pill row is only rendered when `categoriesPresent.length > 1` — single-category groups stay clean. If the active filter's category disappears from `categoriesPresent` (e.g. last rec withdrawn), an effect resets the filter to "all" so the user isn't stranded on an empty list with no visible pill.
- **Pattern:** doesn't reuse the rot-list `GenreChip` component directly (different file), but mirrors the same shape — local `CatPill` component + `catPill*` styles. Considered hoisting to a shared component; deferred since the styling needed to match this screen's tone (rounded radius, padding) and abstracting one extra screen wasn't worth the indirection.

### 🟡 → fixed 2026-05-25 — Score badge on rec cards is decontextualized
- **Where:** `app/(tabs)/index.tsx` `FeedCard`, `app/(tabs)/groups/[id].tsx` `RecCard`, position math in `lib/api.ts:attachScores`.
- **Symptom:** card showed a bare "3.3"; readers parsed it as a Letterboxd-style quality rating, when it actually meant "position within this recommender's list."
- **Fix:** replaced the averaged 0-10 score on rec cards with a position-of-N badge — `#10/12` for single recommender, `#3/12+2` for multi (best position + extra-recommender count). `attachScores` now returns `bestPosition: { position, total } | null` + `withPositionCount` instead of `score`. Helper `formatPosition` in `lib/score.ts`.
- **Scope deliberately limited:** the detail-sheet "YOUR ROT" badge already showed "8.4 / 10" alongside "#10 of 12 in MOVIES" — full context, no change needed. Own rot list and public-profile rot list also still show the 0-10 score because the viewer has list context.
- **Lesson:** a derived score is only safe to render where the viewer can see what it's derived from. On a rec card the friend's full list isn't visible, so the raw position is the more honest signal.

### 🔴 → fixed 2026-05-17 — Rank failed: 400 better_neighbor: Neighbor does not belong to user
- **Where:** `lib/api.ts:getRankedList`, `lib/api.ts:getLibrary`
- **What:** Queries missing `user_id` filter; relied on RLS which (correctly) allows visibility into other users' public rot lists. Mixed-ownership candidates broke server-side validation.
- **Fix:** Added `.eq('user_id', user.id)` to both queries.
- **Lesson:** Saved to memory as RLS pattern #5.

### 🔴 → fixed 2026-05-18 — Group-screen rec cards aren't tappable
- **Where:** `app/(tabs)/groups/[id].tsx`
- **What:** `RecCard` was a plain `View`; no detail sheet was rendered on the screen.
- **Fix:** Wrapped `RecCard` in a `Pressable`, added a `selected: SearchResult | null` state, rendered `MediaDetailSheet` at the bottom of the scroll, and added a `recToSearchResult` helper mirroring the home feed at `app/(tabs)/index.tsx:239`. Tapping a rec now opens the same detail sheet as the home feed, so save/rank/etc. come along for free.

### 🔴 → fixed 2026-05-18 — Marking something "rotted" doesn't auto-trigger the ranking flow
- **Root cause was not where the notes guessed.** `media-detail-sheet.tsx` was already correctly wired — "I rotted it" calls `setRankingOpen(true)` and `RankingFlow` opens.
- **Actual cause:** `supabase/functions/rank-item/index.ts` was inserting a `library_items` row with `status='consumed'` BEFORE validating neighbors. If neighbor validation returned 400 (which is exactly what was happening during the closed bug above, pre-`user_id` fix), the orphan `status=consumed`, `rank_in_category=null` row was left in the DB. Subsequent loads filter on `rank IS NOT NULL`, so the item became invisible in the Rotted list — and the friend remembered the experience as "marked rotted but no ranking prompt."
- **Fix (three layers):**
    - **Reordered `rank-item`** to validate neighbors first, then write `library_items` in a single statement (UPDATE for existing rows, INSERT with rank+status+consumed_at all set for new ones). Eliminates the orphan-row failure mode structurally.
    - **Migration `20260519053258_consumed_requires_rank.sql`** — one-shot UPDATE reverts any existing orphans to `status='want_to_consume'`, `consumed_at=null`; then `library_items_consumed_has_rank` CHECK constraint enforces the invariant at the DB layer.
    - **Deployed to remote** + types regen'd + advisors clean.
- **Side effect to mention to the dogfood cohort:** anyone who had orphan rows will see those items pop back from Rotted into their Rot list (still in their library, just unranked). They can re-rot them from the watchlist and the rank will stick this time.
- **Lesson:** when a user reports a UX symptom, the testing-notes hypothesis about *where* the bug lives is just a hypothesis — verify by reading the actual code path before fixing. The cause here was 4 layers deeper than the surface guess.

### 🟡 → fixed 2026-05-18 — No way to remove an item from the rotted list
- **Where:** `app/(tabs)/rot-list.tsx`, `components/media-detail-sheet.tsx`
- **Fix:** added `SwipeableRottedRow` wrapping `RottedRow` in the Rot tab (swipe-left → Remove with destructive `Alert.alert` confirm); added a `Remove from rot list` destructive button to the consumed-state and watchlist-state ActionFooter in the detail sheet, with a context-appropriate confirm message ("You'll lose its ranking" vs "This will remove it from your Rot list"); added `onRemoved` callback prop wired to rot-list's `reloadAfterClose` so the screen refreshes on close.
- **DELETE** the `library_items` row directly — no FK references to `library_items.id`, so historical recommendations stay attached to the rec event independently (until the cascade trigger below).

### 🔴 → fixed 2026-05-18 — 500 on re-add + share flow
- **Where:** `create-recommendation` edge function path; root cause in DB RLS, not function code.
- **Symptom:** user removed Movie A from rotted, re-rotted it, picked groups to share, tap Send → 500.
- **Root cause:** `recommendations` table had SELECT, INSERT, DELETE policies but **no UPDATE policy**. The edge function does `.upsert(..., { onConflict: 'recommender_id,media_id' })` which becomes `INSERT ... ON CONFLICT DO UPDATE` — and the UPDATE branch was blocked by RLS whenever a user re-recommended an item they'd previously recommended (a latent bug since v1, triggered cleanly by the remove+re-rec flow).
- **Fix:** migration `20260519062827_rec_update_and_cascade.sql` adds `recommendations_update_own` policy.
- **Lesson:** when policies are written per-action (SELECT/INSERT/DELETE), `for all` audits are critical — easy to miss UPDATE when upsert is the access pattern. Add to the RLS-checklist memory.

### 🟡 → fixed 2026-05-18 — Removing from rotted didn't withdraw existing recs
- **Where:** New trigger on `library_items` table.
- **Product decision (2026-05-18):** when a user removes an item from their rot list, that should also retract any recommendations of it. Matches user intuition that "yanking from my list = retracting my endorsement."
- **Fix:** migration `20260519062827_rec_update_and_cascade.sql` adds an `after delete on library_items` trigger calling `withdraw_recs_on_library_remove()` (security definer, locked search_path) that `delete from recommendations where recommender_id = old.user_id and media_id = old.media_id`. `recommendation_targets` and `notifications` cascade-delete via existing FKs.
- **Bonus:** this also implicitly closes the "can't remove my own rec from a group" gap — pulling something off your rot list now removes it from every group you sent it to.
- **Memory update needed:** [project_couchrot_product_decisions.md](file:///Users/brandonwoods/.claude/projects/-Users-brandonwoods-Developer-Couch-Rot/memory/project_couchrot_product_decisions.md) should reflect that "remove from rot list" is now a withdrawal action, not just a personal-list edit.

### 🟢 → fixed 2026-05-18 — No pull-to-refresh on group detail screen
- **Where:** `app/(tabs)/groups/[id].tsx`
- **Fix:** converted `load()` to `load(showSpinner: boolean)`, added `refreshing` state, wired `RefreshControl` on the ScrollView (tinted `#f5d28a`). Mirrors the home feed pattern.
