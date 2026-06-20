-- ============================================================
-- public_rot_list_rls
--
-- Allow public read of a user's ranked rot list (their consumed +
-- rank_in_category-set library rows) when their profile is public.
--
-- Combined with the existing library_items_own (FOR ALL) policy,
-- owners still see everything (watchlist + consumed); the public can
-- only see consumed/ranked rows from public profiles.
-- ============================================================

create policy library_items_select_public_consumed on library_items for select
  using (
    status = 'consumed'
    and rank_in_category is not null
    and exists (
      select 1 from profiles p
      where p.id = library_items.user_id
        and p.is_public = true
    )
  );
