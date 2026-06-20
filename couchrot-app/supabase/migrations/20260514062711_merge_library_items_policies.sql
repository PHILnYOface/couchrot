-- ============================================================
-- merge_library_items_policies
--
-- The previous migration added library_items_select_public_consumed
-- alongside the existing FOR ALL library_items_own policy. Postgres
-- runs both predicates for every SELECT, triggering the
-- multiple_permissive_policies advisor warning.
--
-- Replace with one explicit policy per action: a single combined
-- SELECT policy that ORs both visibility branches, and per-action
-- write policies for owner-only mutation.
-- ============================================================

drop policy if exists library_items_own on library_items;
drop policy if exists library_items_select_public_consumed on library_items;

create policy library_items_select on library_items for select
  using (
    user_id = (select auth.uid())
    or (
      status = 'consumed'
      and rank_in_category is not null
      and exists (
        select 1 from profiles p
        where p.id = library_items.user_id
          and p.is_public = true
      )
    )
  );

create policy library_items_insert on library_items for insert
  with check (user_id = (select auth.uid()));

create policy library_items_update on library_items for update
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy library_items_delete on library_items for delete
  using (user_id = (select auth.uid()));
