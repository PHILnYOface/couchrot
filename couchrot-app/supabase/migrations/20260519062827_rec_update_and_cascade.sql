-- ============================================================
-- recommendations: missing UPDATE policy + cascade-on-library-remove
--
-- Bug 1: the create-recommendation edge function does
--   .upsert(..., { onConflict: 'recommender_id,media_id' })
-- which becomes INSERT ... ON CONFLICT DO UPDATE under the hood.
-- recommendations has SELECT, INSERT, DELETE policies but no UPDATE
-- policy. RLS blocks the UPDATE branch → 500 whenever a user
-- re-recommends an item they've previously recommended (including
-- the "remove from rot list, re-rot, share again" flow).
--
-- Bug 2 (product decision 2026-05-18): removing an item from your
-- rot list should also withdraw any recommendations of it. Existing
-- FKs cascade-clean recommendation_targets and notifications, so a
-- trigger that deletes the parent recommendation is all we need.
-- ============================================================

-- 1. UPDATE policy on recommendations.
create policy recommendations_update_own on recommendations for update
  using (recommender_id = (select auth.uid()))
  with check (recommender_id = (select auth.uid()));

-- 2. Withdraw recs when the recommender removes the item from their library.
create or replace function withdraw_recs_on_library_remove()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from recommendations
  where recommender_id = old.user_id
    and media_id = old.media_id;
  return old;
end;
$$;

revoke execute on function public.withdraw_recs_on_library_remove()
  from public, anon, authenticated;

create trigger on_library_item_delete
  after delete on library_items
  for each row execute function withdraw_recs_on_library_remove();
