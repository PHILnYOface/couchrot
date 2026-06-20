-- ============================================================
-- consumed_your_rec notification trigger
--
-- When a user transitions a library_item INTO consumed+ranked, notify
-- any other user who had recommended that same media to them — as long
-- as the rec actually reached this user via a channel they can see
-- (group they belong to, or public-profile target from a follow).
--
-- One notification per distinct recommender per consumption event;
-- multiple groups / channels collapse to a single notification using
-- the most-recent recommendation row.
--
-- Fires ONLY on transition into consumed+ranked, not on re-rank of an
-- already-consumed+ranked item. Re-ranking is a private adjustment;
-- the recommender already heard about it the first time.
--
-- The notification_type and notification_preferences.consumed_your_rec_enabled
-- have existed in the schema since the initial migration; only the
-- trigger that emits them was missing.
-- ============================================================

create or replace function notify_consumed_your_rec()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_should_fire boolean := false;
begin
  if (TG_OP = 'INSERT') then
    v_should_fire := (new.status = 'consumed' and new.rank_in_category is not null);
  elsif (TG_OP = 'UPDATE') then
    v_should_fire := (
      (old.status is distinct from 'consumed' or old.rank_in_category is null)
      and new.status = 'consumed'
      and new.rank_in_category is not null
    );
  end if;

  if not v_should_fire then
    return new;
  end if;

  -- One notification per recommender. Pick the most-recent recommendation
  -- row to attach (so the deep-link from the notification points at the
  -- freshest context). Filter to recommenders who:
  --   * aren't the consumer themselves (defensive — schema already
  --     prevents most paths to self-recommendation),
  --   * reached this consumer via a group they belong to OR a public
  --     target where the consumer follows them,
  --   * have consumed_your_rec_enabled = true (or no preference row,
  --     in which case we default to enabled).
  insert into notifications (user_id, type, actor_id, recommendation_id)
  select distinct on (r.recommender_id)
    r.recommender_id,
    'consumed_your_rec'::notification_type,
    new.user_id,
    r.id
  from recommendations r
  where r.media_id = new.media_id
    and r.recommender_id <> new.user_id
    and (
      exists (
        select 1
        from recommendation_targets rt
        join group_members gm on gm.group_id = rt.group_id
        where rt.recommendation_id = r.id
          and rt.target_type = 'group'
          and gm.user_id = new.user_id
      )
      or exists (
        select 1
        from recommendation_targets rt
        join follows f on f.followee_id = r.recommender_id
        where rt.recommendation_id = r.id
          and rt.target_type = 'public_profile'
          and f.follower_id = new.user_id
      )
    )
    and coalesce(
      (
        select np.consumed_your_rec_enabled
        from notification_preferences np
        where np.user_id = r.recommender_id
      ),
      true
    )
  order by r.recommender_id, r.recommended_at desc;

  return new;
end;
$$;

revoke execute on function notify_consumed_your_rec() from public, anon, authenticated;

drop trigger if exists on_library_item_consumed on library_items;
create trigger on_library_item_consumed
  after insert or update on library_items
  for each row execute function notify_consumed_your_rec();
