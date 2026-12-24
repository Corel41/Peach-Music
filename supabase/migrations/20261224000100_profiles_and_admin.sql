-- Task 2: profiles, preferences and admin tables with RLS.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text unique,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  preferred_quality text not null default 'standard'
    check (preferred_quality in ('data_saver', 'standard', 'high', 'original')),
  crossfade_ms int not null default 0
    check (crossfade_ms between 0 and 12000),
  autoplay boolean not null default true,
  downloads_wifi_only boolean not null default true,
  theme text not null default 'system'
    check (theme in ('system', 'dark', 'light')),
  updated_at timestamptz not null default now()
);

-- Artists and genres are created in the catalogue migration. Their foreign keys
-- are added there.
create table public.user_favorite_artists (
  user_id uuid not null references auth.users (id) on delete cascade,
  artist_id uuid not null,
  primary key (user_id, artist_id)
);

create table public.user_favorite_genres (
  user_id uuid not null references auth.users (id) on delete cascade,
  genre_id int not null,
  primary key (user_id, genre_id)
);

create table public.admin_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'admin' check (role in ('owner', 'admin', 'support')),
  created_at timestamptz not null default now()
);

create table public.system_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.system_events (
  id bigserial primary key,
  type text not null,
  actor_id uuid,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index system_events_type_created_idx on public.system_events (type, created_at desc);

-- Admin check. Security definer so the policy on admin_roles can use it without
-- recursing through RLS.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_roles a where a.user_id = auth.uid()
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated, service_role;

-- Signup: create the profile and default preferences for a new auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_username text;
  v_display_name text;
begin
  v_username := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')), '');
  if v_username is not null
     and exists (select 1 from public.profiles p where p.username = v_username) then
    v_username := null;
  end if;

  v_display_name := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');
  if v_display_name is null then
    v_display_name := nullif(split_part(coalesce(new.email, ''), '@', 1), '');
  end if;

  insert into public.profiles (id, username, display_name)
  values (new.id, v_username, v_display_name)
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Row level security.
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.user_favorite_artists enable row level security;
alter table public.user_favorite_genres enable row level security;
alter table public.admin_roles enable row level security;
alter table public.system_settings enable row level security;
alter table public.system_events enable row level security;

-- Profiles are readable by all signed-in users (usernames and avatars appear on
-- contributor lists). A user can update only their own row.
create policy "profiles are readable by authenticated users"
  on public.profiles for select
  to authenticated
  using (true);

create policy "users update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Own preferences and taste links.
create policy "users manage own preferences"
  on public.user_preferences for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "users manage own favourite artists"
  on public.user_favorite_artists for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "users manage own favourite genres"
  on public.user_favorite_genres for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Admin-only tables. No insert/update/delete policies: the service role bypasses
-- RLS and is the only writer.
create policy "admins read admin_roles"
  on public.admin_roles for select
  to authenticated
  using (public.is_admin());

create policy "admins read system_settings"
  on public.system_settings for select
  to authenticated
  using (public.is_admin());

create policy "admins read system_events"
  on public.system_events for select
  to authenticated
  using (public.is_admin());
