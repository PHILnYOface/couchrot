-- ============================================================
-- groups_v1: join codes, creator auto-admin, join-by-code RPC
-- ============================================================

-- 8-char uppercase code derived from a random UUID.
create or replace function gen_group_join_code()
returns text
language sql
volatile
set search_path = public, pg_temp
as $$
  select upper(substring(replace(gen_random_uuid()::text, '-', '') from 1 for 8));
$$;

-- New column. Populate any existing rows first so we can NOT NULL it.
alter table groups add column join_code text;
update groups set join_code = gen_group_join_code() where join_code is null;
alter table groups alter column join_code set not null;
alter table groups alter column join_code set default gen_group_join_code();
alter table groups add constraint groups_join_code_key unique (join_code);

-- Auto-add creator as admin when a group is created.
create or replace function handle_new_group()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into group_members (group_id, user_id, role)
  values (new.id, new.created_by, 'admin');
  return new;
end;
$$;

create trigger on_group_created
  after insert on groups
  for each row execute function handle_new_group();

revoke execute on function handle_new_group()
  from public, anon, authenticated;

-- Join-by-code: SECURITY DEFINER so it can read groups regardless of RLS and
-- insert the caller as a member. Returns the group_id you joined.
create or replace function join_group_with_code(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_group_id uuid;
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  select id into v_group_id from groups where join_code = p_code;
  if v_group_id is null then
    raise exception 'Invalid join code' using errcode = 'P0002';
  end if;

  insert into group_members (group_id, user_id, role)
  values (v_group_id, v_user_id, 'member')
  on conflict (group_id, user_id) do nothing;

  return v_group_id;
end;
$$;

revoke execute on function join_group_with_code(text) from public, anon;
grant execute on function join_group_with_code(text) to authenticated;
