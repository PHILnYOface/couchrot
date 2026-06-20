-- Drop the broad SELECT policy on storage.objects for the avatars bucket.
-- The bucket is public, so direct URL fetches work without RLS. The SELECT
-- policy only enabled `.list()` calls, which let clients enumerate every
-- user's avatar uploads (leaks user_ids and upload timestamps).
drop policy if exists "avatars_read_all" on storage.objects;
