-- ============================================================
-- rec_uniqueness
--
-- Originally the create-recommendation edge function INSERTed a new
-- recommendations row each time, even if the user had already recommended
-- the same media. Re-ranking + sending to the same group multiple times
-- produced N copies of the same rec in the group feed.
--
-- Fix: one rec per (recommender, media). Re-sending updates the existing
-- rec's timestamp + rank (so it re-floats to top of feed) and is a no-op
-- on the target side if the same group is already targeted.
-- ============================================================

-- 1. Dedupe existing recommendations: keep the latest per (recommender, media),
--    delete the rest. Cascade will clean their targets.
with ranked as (
  select id,
         row_number() over (
           partition by recommender_id, media_id
           order by recommended_at desc, id
         ) as rn
  from recommendations
)
delete from recommendations
where id in (select id from ranked where rn > 1);

-- 2. Belt-and-suspenders: dedupe targets within the same rec (shouldn't have
--    been possible before, but just in case the cleanup left any).
with ranked as (
  select id,
         row_number() over (
           partition by recommendation_id, group_id
           order by id
         ) as rn
  from recommendation_targets
)
delete from recommendation_targets
where id in (select id from ranked where rn > 1);

-- 3. Enforce one rec per (recommender, media) going forward.
create unique index recommendations_unique_per_media
  on recommendations (recommender_id, media_id);

-- 4. Enforce one target per (rec, group_id). NULLS NOT DISTINCT means a NULL
--    group_id (public_profile target) is also unique per recommendation,
--    so you can't accidentally double-publish to your profile either.
create unique index recommendation_targets_unique
  on recommendation_targets (recommendation_id, group_id) nulls not distinct;
