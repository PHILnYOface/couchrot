-- ============================================================
-- fix_recommendations_rls_recursion
--
-- Second recursion fix in the schema. recommendations_select_visible queries
-- recommendation_targets, recommendation_targets_select_visible queries
-- recommendations — same mutual-reference loop as groups/group_members had.
-- Hit on the first INSERT into recommendations with RETURNING (from the
-- create-recommendation edge function).
--
-- Fix: two SECURITY DEFINER helpers — one checks whether a recommendation has
-- any target visible to the caller; the other checks whether a target's
-- recommendation was authored by the caller. Policies use the helpers
-- instead of inline cross-table subqueries.
-- ============================================================

create or replace function rec_has_visible_target(p_rec_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from recommendation_targets rt
    where rt.recommendation_id = p_rec_id
      and (
        rt.target_type = 'public_profile'
        or (
          rt.target_type = 'group'
          and exists (
            select 1 from group_members gm
            where gm.group_id = rt.group_id and gm.user_id = p_user_id
          )
        )
      )
  );
$$;

revoke execute on function rec_has_visible_target(uuid, uuid) from public, anon;
grant execute on function rec_has_visible_target(uuid, uuid) to authenticated;

create or replace function rec_authored_by(p_rec_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from recommendations r
    where r.id = p_rec_id and r.recommender_id = p_user_id
  );
$$;

revoke execute on function rec_authored_by(uuid, uuid) from public, anon;
grant execute on function rec_authored_by(uuid, uuid) to authenticated;

-- recommendations: visible if I authored, OR (via helper) at least one target
-- is something I can see. Helper bypasses RLS so it can read targets without
-- re-triggering the recommendation_targets policy.
drop policy if exists recommendations_select_visible on recommendations;
create policy recommendations_select_visible on recommendations for select
  using (
    recommender_id = (select auth.uid())
    or rec_has_visible_target(id, (select auth.uid()))
  );

-- recommendation_targets: visible if target is public profile, or I'm in the
-- target group, or (via helper) I authored the recommendation. Helper bypasses
-- RLS so it can read recommendations without re-triggering the rec policy.
drop policy if exists recommendation_targets_select_visible on recommendation_targets;
create policy recommendation_targets_select_visible on recommendation_targets for select
  using (
    target_type = 'public_profile'
    or (
      target_type = 'group'
      and is_group_member(group_id, (select auth.uid()))
    )
    or rec_authored_by(recommendation_id, (select auth.uid()))
  );
