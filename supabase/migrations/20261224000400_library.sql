-- Task 5: private library tables with owner-only RLS.

create table public.favorites (
  user_id uuid not null references auth.users (id) on delete cascade,
  item_type text not null check (item_type in ('song', 'album', 'artist')),
  item_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, item_type, item_id)
);

create table public.playlists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  description text,
  cover_key text,
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index playlists_owner_idx on public.playlists (owner_id);

create trigger playlists_touch_updated_at
  before update on public.playlists
  for each row execute function public.touch_updated_at();

create table public.playlist_songs (
  playlist_id uuid not null references public.playlists (id) on delete cascade,
  song_id uuid not null references public.songs (id) on delete cascade,
  position int not null,
  added_by uuid references auth.users (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (playlist_id, song_id)
);

create index playlist_songs_playlist_position_idx on public.playlist_songs (playlist_id, position);

create table public.followed_artists (
  user_id uuid not null references auth.users (id) on delete cascade,
  artist_id uuid not null references public.artists (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, artist_id)
);

create table public.listening_history (
  id bigserial primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  song_id uuid not null references public.songs (id) on delete cascade,
  played_at timestamptz not null default now(),
  completed boolean not null default false,
  ms_played int not null default 0
);

create index listening_history_user_played_idx on public.listening_history (user_id, played_at desc);
create index listening_history_song_idx on public.listening_history (song_id);

create table public.downloads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  song_id uuid not null references public.songs (id) on delete cascade,
  audio_asset_id uuid references public.audio_assets (id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'downloading', 'completed', 'failed', 'removed')),
  local_path text,
  size_bytes bigint,
  quality text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, song_id)
);

create index downloads_user_idx on public.downloads (user_id);

create trigger downloads_touch_updated_at
  before update on public.downloads
  for each row execute function public.touch_updated_at();

-- Table now; the UI and write rules arrive with the collaboration feature.
create table public.playlist_collaborators (
  playlist_id uuid not null references public.playlists (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'editor' check (role in ('editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (playlist_id, user_id)
);

-- Playlist access helpers. Security definer so policies on child tables do not
-- recurse through the RLS policies of playlists.
create or replace function public.can_read_playlist(p_playlist_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.playlists p
    where p.id = p_playlist_id
      and (p.owner_id = auth.uid()
           or p.is_public
           or exists (select 1 from public.playlist_collaborators c
                      where c.playlist_id = p.id and c.user_id = auth.uid()))
  );
$$;

create or replace function public.can_edit_playlist(p_playlist_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.playlists p
    where p.id = p_playlist_id
      and (p.owner_id = auth.uid()
           or exists (select 1 from public.playlist_collaborators c
                      where c.playlist_id = p.id and c.user_id = auth.uid() and c.role = 'editor'))
  );
$$;

create or replace function public.is_playlist_owner(p_playlist_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.playlists p
                 where p.id = p_playlist_id and p.owner_id = auth.uid());
$$;

revoke all on function public.can_read_playlist(uuid) from public;
revoke all on function public.can_edit_playlist(uuid) from public;
revoke all on function public.is_playlist_owner(uuid) from public;
grant execute on function public.can_read_playlist(uuid) to authenticated, service_role;
grant execute on function public.can_edit_playlist(uuid) to authenticated, service_role;
grant execute on function public.is_playlist_owner(uuid) to authenticated, service_role;

-- RLS
alter table public.favorites enable row level security;
alter table public.playlists enable row level security;
alter table public.playlist_songs enable row level security;
alter table public.followed_artists enable row level security;
alter table public.listening_history enable row level security;
alter table public.downloads enable row level security;
alter table public.playlist_collaborators enable row level security;

revoke all on public.favorites, public.playlists, public.playlist_songs,
  public.followed_artists, public.listening_history, public.downloads,
  public.playlist_collaborators
  from anon, authenticated;
revoke all on sequence public.listening_history_id_seq from anon, authenticated;

grant select, insert, update, delete on public.favorites, public.playlists,
  public.playlist_songs, public.followed_artists, public.listening_history,
  public.downloads, public.playlist_collaborators
  to authenticated;
grant usage, select on sequence public.listening_history_id_seq to authenticated;

-- Owner-only tables.
create policy "users manage own favorites"
  on public.favorites for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "users manage own followed artists"
  on public.followed_artists for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "users manage own listening history"
  on public.listening_history for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "users manage own downloads"
  on public.downloads for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Playlists: owner, public, or collaborator can read; owner-only writes here.
create policy "playlists are readable by owner, public or collaborator"
  on public.playlists for select to authenticated
  using (
    owner_id = auth.uid()
    or is_public
    or exists (select 1 from public.playlist_collaborators c
               where c.playlist_id = playlists.id and c.user_id = auth.uid())
  );

create policy "users create own playlists"
  on public.playlists for insert to authenticated
  with check (owner_id = auth.uid());

create policy "owners update playlists"
  on public.playlists for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "owners delete playlists"
  on public.playlists for delete to authenticated
  using (owner_id = auth.uid());

-- Playlist songs follow the access rules of the parent playlist.
create policy "playlist songs readable with the playlist"
  on public.playlist_songs for select to authenticated
  using (public.can_read_playlist(playlist_id));

create policy "playlist songs writable by playlist editors"
  on public.playlist_songs for insert to authenticated
  with check (public.can_edit_playlist(playlist_id));

create policy "playlist songs updatable by playlist editors"
  on public.playlist_songs for update to authenticated
  using (public.can_edit_playlist(playlist_id))
  with check (public.can_edit_playlist(playlist_id));

create policy "playlist songs deletable by playlist editors"
  on public.playlist_songs for delete to authenticated
  using (public.can_edit_playlist(playlist_id));

-- Collaborators: visible to the playlist owner and to the collaborator; only the
-- owner manages the list.
create policy "collaborators visible to owner and self"
  on public.playlist_collaborators for select to authenticated
  using (user_id = auth.uid() or public.is_playlist_owner(playlist_id));

create policy "owners add collaborators"
  on public.playlist_collaborators for insert to authenticated
  with check (public.is_playlist_owner(playlist_id));

create policy "owners update collaborators"
  on public.playlist_collaborators for update to authenticated
  using (public.is_playlist_owner(playlist_id))
  with check (public.is_playlist_owner(playlist_id));

create policy "owners remove collaborators"
  on public.playlist_collaborators for delete to authenticated
  using (public.is_playlist_owner(playlist_id));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.listening_history;
  end if;
end;
$$;
