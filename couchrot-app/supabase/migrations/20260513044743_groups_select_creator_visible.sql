-- ============================================================
-- groups_select_creator_visible
--
-- INSERT INTO groups (...) RETURNING * was failing for private groups because
-- the SELECT policy is evaluated against the just-inserted row *before* the
-- handle_new_group AFTER trigger runs and adds the creator as a member. The
-- check `is_public OR is_group_member(...)` was false at that moment (group is
-- not yet public, user not yet a member), so RETURNING failed, taking the
-- whole INSERT down with the misleading "violates RLS for table groups" error.
--
-- Fix: creators can always see their own groups, regardless of membership
-- state or visibility. This is the natural semantic and resolves the
-- RETURNING race.
-- ============================================================

drop policy if exists groups_select_visible on groups;
create policy groups_select_visible on groups for select
  using (
    is_public
    or created_by = (select auth.uid())
    or is_group_member(id, (select auth.uid()))
  );
