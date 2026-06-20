-- ============================================================
-- Account deletion support
--
-- Apple guideline 5.1.1(v): any app with account creation must offer
-- in-app account deletion. The cascade chain from auth.users → profiles
-- → (follows, group_members, library_items, recommendations,
-- notifications, notification_preferences) is already correct via
-- existing FKs. The one blocker is groups.created_by, which today is
-- `on delete restrict` — any user who ever created a group would fail
-- to delete.
--
-- Decision: groups survive their creator. created_by becomes nullable
-- and the FK switches to `on delete set null` so shared spaces aren't
-- destroyed when one person leaves the platform. Existing group admins
-- (via group_members.role='admin') retain control.
--
-- A sole-member group whose only member deletes their account becomes
-- a dead row (no members, null creator, invisible behind RLS). Not
-- harmful but worth a follow-up cleanup pass eventually.
-- ============================================================

alter table groups
  alter column created_by drop not null;

alter table groups
  drop constraint groups_created_by_fkey;

alter table groups
  add constraint groups_created_by_fkey
  foreign key (created_by) references profiles(id) on delete set null;
