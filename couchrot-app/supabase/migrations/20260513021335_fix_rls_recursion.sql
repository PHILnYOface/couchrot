-- ============================================================
-- fix_rls_recursion
--
-- The original schema's policies on `groups` and `group_members` referenced
-- each other (and group_members referenced itself), causing Postgres to throw
-- "infinite recursion detected in policy for relation group_members" on any
-- create-group / select-with-private-group flow. Triggered the first time the
-- user actually created a group in v1.
--
-- Fix: introduce a SECURITY DEFINER helper that checks membership without
-- re-applying RLS, and rewrite the two recursive policies to use it instead
-- of inline subqueries on group_members.
-- ============================================================

create or replace function is_group_member(p_group_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from group_members
    where group_id = p_group_id and user_id = p_user_id
  );
$$;

revoke execute on function is_group_member(uuid, uuid) from public, anon;
grant execute on function is_group_member(uuid, uuid) to authenticated;

-- groups: visible if public OR if I'm a member (via helper, no recursion)
drop policy if exists groups_select_visible on groups;
create policy groups_select_visible on groups for select
  using (
    is_public
    or is_group_member(id, (select auth.uid()))
  );

-- group_members: visible if I'm looking at members of a public group OR I'm a
-- member of the group myself. Both branches avoid querying group_members
-- directly: the public-group branch only touches groups.is_public, and the
-- member branch goes through the SECURITY DEFINER helper.
drop policy if exists group_members_select_visible on group_members;
create policy group_members_select_visible on group_members for select
  using (
    is_group_member(group_id, (select auth.uid()))
    or exists (
      select 1 from groups g
      where g.id = group_id and g.is_public
    )
  );
