-- ============================================================
-- Fixes for the warnings from `supabase db advisors --linked`
-- run immediately after applying the initial migration.
--
-- Three classes of fixes:
--   1. Lock down SECURITY DEFINER trigger functions so they're not
--      exposed as RPC endpoints to anon / authenticated.
--   2. Add explicit search_path to all SECURITY DEFINER functions.
--   3. Rewrite RLS policies to use (select auth.uid()) so Postgres
--      evaluates the auth call once per query, not once per row.
-- ============================================================

-- ============================================================
-- 1. Revoke RPC access on trigger functions
-- ============================================================

revoke execute on function public.handle_new_user()
  from public, anon, authenticated;

revoke execute on function public.fanout_recommendation_notifications()
  from public, anon, authenticated;

revoke execute on function public.notify_new_follower()
  from public, anon, authenticated;

-- ============================================================
-- 2. Lock search_path on the two trigger functions that lacked it
-- (handle_new_user already has `set search_path = public`)
-- ============================================================

alter function public.fanout_recommendation_notifications()
  set search_path = public, pg_temp;

alter function public.notify_new_follower()
  set search_path = public, pg_temp;

-- ============================================================
-- 3. Recreate RLS policies with (select auth.uid()) wrapper
-- ============================================================

-- profiles
drop policy if exists profiles_select_visible on profiles;
create policy profiles_select_visible on profiles for select
  using (is_public or id = (select auth.uid()));

drop policy if exists profiles_update_own on profiles;
create policy profiles_update_own on profiles for update
  using (id = (select auth.uid()));

-- follows
drop policy if exists follows_insert_own on follows;
create policy follows_insert_own on follows for insert
  with check (follower_id = (select auth.uid()));

drop policy if exists follows_delete_own on follows;
create policy follows_delete_own on follows for delete
  using (follower_id = (select auth.uid()));

-- groups
drop policy if exists groups_select_visible on groups;
create policy groups_select_visible on groups for select
  using (
    is_public
    or exists (
      select 1 from group_members
      where group_id = groups.id and user_id = (select auth.uid())
    )
  );

drop policy if exists groups_insert_authed on groups;
create policy groups_insert_authed on groups for insert
  with check (created_by = (select auth.uid()));

drop policy if exists groups_update_creator on groups;
create policy groups_update_creator on groups for update
  using (created_by = (select auth.uid()));

-- group_members
drop policy if exists group_members_select_visible on group_members;
create policy group_members_select_visible on group_members for select
  using (
    exists (
      select 1 from groups g
      where g.id = group_id
        and (
          g.is_public
          or exists (
            select 1 from group_members gm2
            where gm2.group_id = g.id and gm2.user_id = (select auth.uid())
          )
        )
    )
  );

drop policy if exists group_members_join_public on group_members;
create policy group_members_join_public on group_members for insert
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from groups g where g.id = group_id and g.is_public)
  );

drop policy if exists group_members_leave_self on group_members;
create policy group_members_leave_self on group_members for delete
  using (user_id = (select auth.uid()));

-- library_items
drop policy if exists library_items_own on library_items;
create policy library_items_own on library_items for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- recommendations
drop policy if exists recommendations_select_visible on recommendations;
create policy recommendations_select_visible on recommendations for select
  using (
    recommender_id = (select auth.uid())
    or exists (
      select 1 from recommendation_targets rt
      where rt.recommendation_id = recommendations.id
        and (
          rt.target_type = 'public_profile'
          or (
            rt.target_type = 'group'
            and exists (
              select 1 from group_members gm
              where gm.group_id = rt.group_id and gm.user_id = (select auth.uid())
            )
          )
        )
    )
  );

drop policy if exists recommendations_insert_own on recommendations;
create policy recommendations_insert_own on recommendations for insert
  with check (recommender_id = (select auth.uid()));

drop policy if exists recommendations_delete_own on recommendations;
create policy recommendations_delete_own on recommendations for delete
  using (recommender_id = (select auth.uid()));

-- recommendation_targets
drop policy if exists recommendation_targets_select_visible on recommendation_targets;
create policy recommendation_targets_select_visible on recommendation_targets for select
  using (
    target_type = 'public_profile'
    or (
      target_type = 'group'
      and exists (
        select 1 from group_members gm
        where gm.group_id = recommendation_targets.group_id
          and gm.user_id = (select auth.uid())
      )
    )
    or exists (
      select 1 from recommendations r
      where r.id = recommendation_id and r.recommender_id = (select auth.uid())
    )
  );

drop policy if exists recommendation_targets_insert_own on recommendation_targets;
create policy recommendation_targets_insert_own on recommendation_targets for insert
  with check (
    exists (
      select 1 from recommendations r
      where r.id = recommendation_id and r.recommender_id = (select auth.uid())
    )
  );

-- notifications
drop policy if exists notifications_own on notifications;
create policy notifications_own on notifications for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- notification_preferences
drop policy if exists notification_preferences_own on notification_preferences;
create policy notification_preferences_own on notification_preferences for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
