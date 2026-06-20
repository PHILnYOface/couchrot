-- ============================================================
-- harden_is_group_member
--
-- The SECURITY DEFINER helpers `is_group_member`, `rec_has_visible_target`,
-- and `rec_authored_by` each take a p_user_id parameter. Since these are
-- granted to `authenticated` (and surface at /rest/v1/rpc/), a signed-in
-- user can call them with someone else's id to probe membership / target
-- visibility / authorship — a mild enumeration leak (uuids are not
-- guessable but anyone obtained via the public APIs is fair game).
--
-- Drop the p_user_id parameter. Resolve the caller via auth.uid() inside
-- the function. The function can now only ever answer "is the *caller*
-- (a) a member of this group, (b) able to see this rec's target, or
-- (c) the author of this rec?" — no foreign-id probing possible.
--
-- All three are only ever called from RLS policies with the caller's own
-- auth.uid() anyway, so this is a drop-in replacement.
-- ============================================================

-- New no-arg-on-user-id forms
create or replace function is_group_member(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from group_members
    where group_id = p_group_id
      and user_id = (select auth.uid())
  );
$$;

revoke execute on function is_group_member(uuid) from public, anon;
grant execute on function is_group_member(uuid) to authenticated;

create or replace function rec_has_visible_target(p_rec_id uuid)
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
            where gm.group_id = rt.group_id
              and gm.user_id = (select auth.uid())
          )
        )
      )
  );
$$;

revoke execute on function rec_has_visible_target(uuid) from public, anon;
grant execute on function rec_has_visible_target(uuid) to authenticated;

create or replace function rec_authored_by(p_rec_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from recommendations r
    where r.id = p_rec_id
      and r.recommender_id = (select auth.uid())
  );
$$;

revoke execute on function rec_authored_by(uuid) from public, anon;
grant execute on function rec_authored_by(uuid) to authenticated;

-- Rewrite policies to call the new single-arg forms.

drop policy if exists groups_select_visible on groups;
create policy groups_select_visible on groups for select
  using (
    is_public
    or created_by = (select auth.uid())
    or is_group_member(id)
  );

drop policy if exists group_members_select_visible on group_members;
create policy group_members_select_visible on group_members for select
  using (
    is_group_member(group_id)
    or exists (
      select 1 from groups g
      where g.id = group_id and g.is_public
    )
  );

drop policy if exists recommendations_select_visible on recommendations;
create policy recommendations_select_visible on recommendations for select
  using (
    recommender_id = (select auth.uid())
    or rec_has_visible_target(id)
  );

drop policy if exists recommendation_targets_select_visible on recommendation_targets;
create policy recommendation_targets_select_visible on recommendation_targets for select
  using (
    target_type = 'public_profile'
    or (
      target_type = 'group'
      and is_group_member(group_id)
    )
    or rec_authored_by(recommendation_id)
  );

-- Drop the old two-arg forms now that nothing references them.
drop function if exists is_group_member(uuid, uuid);
drop function if exists rec_has_visible_target(uuid, uuid);
drop function if exists rec_authored_by(uuid, uuid);
