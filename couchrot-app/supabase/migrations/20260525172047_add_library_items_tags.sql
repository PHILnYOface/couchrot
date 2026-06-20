-- ============================================================
-- Personal context tags on library_items
--
-- Captured at rank time in the RankingFlow done step. Free-text +
-- suggested chips; lowercased and deduped client-side. Tags describe
-- the *watching context* (when / who with / when not), not the media
-- itself — distinct from genres and from review notes.
--
-- Visibility: tags inherit library_items policies. Public rot list
-- rows already expose tags via the existing public-consumed branch
-- of library_items_select.
--
-- Per-tag length (1-32 chars) is enforced client-side. Postgres
-- CHECK constraints can't contain subqueries, so per-element
-- validation would require a trigger; tags are a personal field
-- where worst case is the user corrupts their own data (RLS
-- prevents cross-user damage), so the trigger isn't justified.
-- If a misbehaving client becomes a real problem we'd add a BEFORE
-- INSERT/UPDATE trigger; for now array_length is enough.
-- ============================================================

alter table library_items
  add column tags text[] not null default '{}';

-- Bound the tag bag to keep the column from being misused as a notes
-- field. array_length is null for an empty array — that's allowed.
alter table library_items
  add constraint library_items_tags_bounded
  check (
    array_length(tags, 1) is null or array_length(tags, 1) <= 12
  );

-- GIN index for future tag-filter UX. Cheap to add now; lets us
-- ship the filter without a follow-up migration.
create index library_items_tags_idx on library_items using gin (tags);
