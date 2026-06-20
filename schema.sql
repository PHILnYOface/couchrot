-- ============================================================
-- CouchRot v1 Postgres schema (target: Supabase)
--
-- Reference DDL for the rebuild. Do NOT run this against the
-- old MongoDB-backed app — it's for the new React Native +
-- Supabase project. Apply via `supabase migration new` once
-- the new project is scaffolded.
--
-- Design decisions captured in /Users/brandonwoods/.claude/projects/-Users-brandonwoods-Developer-Couch-Rot/memory/
-- ============================================================

-- ============================================================
-- ENUMS
-- ============================================================

create type media_category as enum ('movies', 'shows', 'books', 'games');
create type library_status as enum ('want_to_consume', 'consumed');
create type group_role as enum ('admin', 'member');
create type rec_target_type as enum ('group', 'public_profile');
create type notification_type as enum (
  'rec_to_my_group',
  'rec_from_followed',
  'new_follower',
  'group_invite',
  'consumed_your_rec'
);

-- ============================================================
-- profiles: 1:1 with auth.users, public-facing identity
-- ============================================================

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null
    check (char_length(username) between 3 and 30
           and username ~ '^[a-z0-9_]+$'),
  display_name text,
  bio text,
  avatar_url text,
  is_public boolean not null default true,
  created_at timestamptz not null default now()
);

create index profiles_username_idx on profiles(username);

-- ============================================================
-- follows: asymmetric (follower → followee)
-- ============================================================

create table follows (
  follower_id uuid not null references profiles(id) on delete cascade,
  followee_id uuid not null references profiles(id) on delete cascade,
  followed_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);

create index follows_followee_idx on follows(followee_id);

-- ============================================================
-- groups + group_members
-- ============================================================

create table groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  description text,
  is_public boolean not null default false,
  avatar_url text,
  banner_url text,
  created_by uuid not null references profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index groups_public_idx on groups(is_public) where is_public;

create table group_members (
  group_id uuid not null references groups(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role group_role not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create index group_members_user_idx on group_members(user_id);

-- ============================================================
-- media_items: shared catalog, sourced from TMDB/Books/RAWG
-- ============================================================

create table media_items (
  id uuid primary key default gen_random_uuid(),
  source text not null,  -- 'tmdb_movie' | 'tmdb_show' | 'google_books' | 'rawg'
  source_id text not null,
  category media_category not null,
  title text not null,
  metadata jsonb not null default '{}'::jsonb,
  cached_at timestamptz not null default now(),
  unique (source, source_id)
);

create index media_items_category_idx on media_items(category);
create index media_items_metadata_idx on media_items using gin (metadata);

-- ============================================================
-- library_items: per-user collection (watchlist + consumed)
-- Ranking lives here via rank_in_category (Beli-style float)
-- ============================================================

create table library_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  media_id uuid not null references media_items(id) on delete restrict,
  status library_status not null,
  rank_in_category double precision,  -- set when status='consumed'
  rank_overall double precision,      -- nullable, opt-in cross-medium master list
  added_at timestamptz not null default now(),
  consumed_at timestamptz,
  unique (user_id, media_id)
);

create index library_items_user_status_idx on library_items(user_id, status);
create index library_items_user_media_idx on library_items(user_id, media_id);
create index library_items_rank_idx on library_items(user_id, rank_in_category)
  where status = 'consumed' and rank_in_category is not null;

-- ============================================================
-- recommendations + targets (the social act)
-- ============================================================

create table recommendations (
  id uuid primary key default gen_random_uuid(),
  recommender_id uuid not null references profiles(id) on delete cascade,
  media_id uuid not null references media_items(id) on delete restrict,
  rank_at_recommendation double precision,  -- snapshot
  recommended_at timestamptz not null default now()
);

create index recommendations_recommender_idx
  on recommendations(recommender_id, recommended_at desc);
create index recommendations_media_idx on recommendations(media_id);

create table recommendation_targets (
  id uuid primary key default gen_random_uuid(),
  recommendation_id uuid not null references recommendations(id) on delete cascade,
  target_type rec_target_type not null,
  group_id uuid references groups(id) on delete cascade,
  check (
    (target_type = 'group' and group_id is not null)
    or (target_type = 'public_profile' and group_id is null)
  )
);

create index recommendation_targets_rec_idx on recommendation_targets(recommendation_id);
create index recommendation_targets_group_idx
  on recommendation_targets(group_id) where group_id is not null;

-- ============================================================
-- notifications + per-user preferences
-- ============================================================

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  type notification_type not null,
  actor_id uuid references profiles(id) on delete set null,
  recommendation_id uuid references recommendations(id) on delete cascade,
  group_id uuid references groups(id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_unread_idx
  on notifications(user_id, created_at desc) where read_at is null;
create index notifications_all_idx
  on notifications(user_id, created_at desc);

create table notification_preferences (
  user_id uuid primary key references profiles(id) on delete cascade,
  rec_to_my_group_enabled boolean not null default true,
  rec_from_followed_enabled boolean not null default true,
  new_follower_enabled boolean not null default true,
  group_invite_enabled boolean not null default true,
  consumed_your_rec_enabled boolean not null default true,
  push_enabled boolean not null default true,
  expo_push_token text,
  email_digest_frequency text not null default 'weekly'
    check (email_digest_frequency in ('never', 'daily', 'weekly'))
);

-- ============================================================
-- TRIGGERS
-- ============================================================

-- Auto-create profile + notification_preferences when a user signs up
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into profiles (id, username, display_name, is_public)
  values (
    new.id,
    'user_' || substring(replace(new.id::text, '-', '') from 1 for 8),
    coalesce(new.raw_user_meta_data->>'full_name', null),
    true
  );

  insert into notification_preferences (user_id) values (new.id);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- Fan out notifications when a recommendation target is created
create or replace function fanout_recommendation_notifications()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_recommender uuid;
begin
  select recommender_id into v_recommender
  from recommendations where id = new.recommendation_id;

  if new.target_type = 'group' then
    insert into notifications (user_id, type, actor_id, recommendation_id, group_id)
    select gm.user_id, 'rec_to_my_group', v_recommender, new.recommendation_id, new.group_id
    from group_members gm
    left join notification_preferences np on np.user_id = gm.user_id
    where gm.group_id = new.group_id
      and gm.user_id <> v_recommender
      and coalesce(np.rec_to_my_group_enabled, true);

  elsif new.target_type = 'public_profile' then
    insert into notifications (user_id, type, actor_id, recommendation_id)
    select f.follower_id, 'rec_from_followed', v_recommender, new.recommendation_id
    from follows f
    left join notification_preferences np on np.user_id = f.follower_id
    where f.followee_id = v_recommender
      and coalesce(np.rec_from_followed_enabled, true);
  end if;

  return new;
end;
$$;

create trigger on_recommendation_target_insert
  after insert on recommendation_targets
  for each row execute function fanout_recommendation_notifications();

-- Notify followee when someone follows them
create or replace function notify_new_follower()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into notifications (user_id, type, actor_id)
  select new.followee_id, 'new_follower', new.follower_id
  from notification_preferences np
  where np.user_id = new.followee_id
    and coalesce(np.new_follower_enabled, true);
  return new;
end;
$$;

create trigger on_follow_insert
  after insert on follows
  for each row execute function notify_new_follower();

-- ============================================================
-- LOCK DOWN SECURITY DEFINER TRIGGER FUNCTIONS
-- These are triggers, not callable RPCs. Revoke EXECUTE so the
-- Data API doesn't expose them at /rest/v1/rpc/<name>.
-- ============================================================

revoke execute on function public.handle_new_user()
  from public, anon, authenticated;
revoke execute on function public.fanout_recommendation_notifications()
  from public, anon, authenticated;
revoke execute on function public.notify_new_follower()
  from public, anon, authenticated;

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

alter table profiles enable row level security;
alter table follows enable row level security;
alter table groups enable row level security;
alter table group_members enable row level security;
alter table media_items enable row level security;
alter table library_items enable row level security;
alter table recommendations enable row level security;
alter table recommendation_targets enable row level security;
alter table notifications enable row level security;
alter table notification_preferences enable row level security;

-- profiles
create policy profiles_select_visible on profiles for select
  using (is_public or id = (select auth.uid()));
create policy profiles_update_own on profiles for update
  using (id = (select auth.uid()));

-- follows: public read (Twitter/Letterboxd convention), self-managed writes
create policy follows_select_all on follows for select using (true);
create policy follows_insert_own on follows for insert
  with check (follower_id = (select auth.uid()));
create policy follows_delete_own on follows for delete
  using (follower_id = (select auth.uid()));

-- groups: see public groups OR groups you're in
create policy groups_select_visible on groups for select
  using (
    is_public
    or exists (
      select 1 from group_members
      where group_id = groups.id and user_id = (select auth.uid())
    )
  );
create policy groups_insert_authed on groups for insert
  with check (created_by = (select auth.uid()));
create policy groups_update_creator on groups for update
  using (created_by = (select auth.uid()));

-- group_members: see members of groups you can see
create policy group_members_select_visible on group_members for select
  using (
    exists (
      select 1 from groups g
      where g.id = group_id
        and (
          g.is_public
          or exists (
            select 1 from group_members gm2
            where gm2.group_id = g.id and gm2.user_id = (select auth.uid())
          )
        )
    )
  );
-- Join public group: insert yourself only
create policy group_members_join_public on group_members for insert
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from groups g where g.id = group_id and g.is_public)
  );
-- Leave: delete yourself
create policy group_members_leave_self on group_members for delete
  using (user_id = (select auth.uid()));

-- media_items: public read; writes via edge function only (service role bypasses RLS)
create policy media_items_select_all on media_items for select using (true);

-- library_items: strictly private
create policy library_items_own on library_items for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- recommendations: visible if you authored, OR if you can see at least one target
create policy recommendations_select_visible on recommendations for select
  using (
    recommender_id = (select auth.uid())
    or exists (
      select 1 from recommendation_targets rt
      where rt.recommendation_id = recommendations.id
        and (
          rt.target_type = 'public_profile'
          or (
            rt.target_type = 'group'
            and exists (
              select 1 from group_members gm
              where gm.group_id = rt.group_id and gm.user_id = (select auth.uid())
            )
          )
        )
    )
  );
create policy recommendations_insert_own on recommendations for insert
  with check (recommender_id = (select auth.uid()));
create policy recommendations_delete_own on recommendations for delete
  using (recommender_id = (select auth.uid()));

-- recommendation_targets: visible if target is public OR you're in the target group
create policy recommendation_targets_select_visible on recommendation_targets for select
  using (
    target_type = 'public_profile'
    or (
      target_type = 'group'
      and exists (
        select 1 from group_members gm
        where gm.group_id = recommendation_targets.group_id and gm.user_id = (select auth.uid())
      )
    )
    or exists (
      select 1 from recommendations r
      where r.id = recommendation_id and r.recommender_id = (select auth.uid())
    )
  );
create policy recommendation_targets_insert_own on recommendation_targets for insert
  with check (
    exists (
      select 1 from recommendations r
      where r.id = recommendation_id and r.recommender_id = (select auth.uid())
    )
  );

-- notifications: strictly your own
create policy notifications_own on notifications for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- notification_preferences: strictly your own
create policy notification_preferences_own on notification_preferences for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
