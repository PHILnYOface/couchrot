-- ============================================================
-- avatars_storage: public storage bucket for user avatars
--
-- Path scheme: <user_id>/<filename> — first folder segment is the
-- owning auth.uid(), enforced by RLS on storage.objects.
-- ============================================================

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = excluded.public;

-- Public read for the avatars bucket.
create policy "avatars_read_all" on storage.objects
  for select using (bucket_id = 'avatars');

-- Authenticated users can only write into a folder named after their auth.uid().
create policy "avatars_insert_own" on storage.objects
  for insert
  with check (
    bucket_id = 'avatars'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

create policy "avatars_update_own" on storage.objects
  for update
  using (
    bucket_id = 'avatars'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'avatars'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

create policy "avatars_delete_own" on storage.objects
  for delete
  using (
    bucket_id = 'avatars'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );
