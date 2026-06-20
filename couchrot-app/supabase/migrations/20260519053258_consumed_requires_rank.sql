-- Enforce that a library_items row with status='consumed' has rank_in_category set.
--
-- Background: the rank-item edge function previously inserted a consumed-status
-- row before validating neighbors, so a 400 on neighbor validation left behind
-- orphans (status='consumed', rank_in_category=null). The function has been
-- reordered to do a single atomic write; this migration is the belt-and-suspenders
-- DB-layer guarantee that the bug can't reappear, plus a one-shot cleanup of any
-- existing orphans.

-- Step 1: revert existing orphans to want_to_consume so the constraint can apply.
update library_items
set status = 'want_to_consume',
    consumed_at = null
where status = 'consumed'
  and rank_in_category is null;

-- Step 2: enforce the invariant going forward.
alter table library_items
  add constraint library_items_consumed_has_rank
  check (status <> 'consumed' or rank_in_category is not null);
