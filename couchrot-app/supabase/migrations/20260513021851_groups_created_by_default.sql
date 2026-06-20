-- ============================================================
-- groups.created_by defaults to auth.uid()
--
-- Removes a footgun where the client had to manually pass user.id, and any
-- mismatch with the JWT's auth.uid() failed the groups_insert_authed policy.
-- Now the client only inserts {name, description, is_public} and the DB fills
-- in created_by from the authenticated session. If the session is invalid,
-- auth.uid() returns null and the NOT NULL constraint surfaces a clear error
-- instead of an opaque RLS violation.
-- ============================================================

alter table groups alter column created_by set default auth.uid();
