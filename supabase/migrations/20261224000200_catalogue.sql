-- Task 3: shared catalogue and audio asset schema.

create extension if not exists pg_trgm with schema extensions;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create table public.artists (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text not null,
  external_ids jsonb not null default '{}'::jsonb,
  image_key text,
  created_at timestamptz not null default now()
);

-- One artist per external YouTube channel id (when that id is known).
create unique index artists_external_id_uq
  on public.artists ((external_ids ->> 'youtube_channel_id'))
  where (external_ids ->> 'youtube_channel_id') is not null;

create index artists_normalized_name_idx on public.artists (normalized_name);
create index artists_normalized_name_trgm_idx
  on public.artists using gin (normalized_name gin_trgm_ops);

create table public.albums (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  primary_artist_id uuid not null references public.artists (id),
  release_date date,
  artwork_key text,
  external_ids jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index albums_primary_artist_idx on public.albums (primary_artist_id);

create table public.songs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  normalized_title text not null,
  primary_artist_id uuid not null references public.artists (id),
  album_id uuid references public.albums (id) on delete set null,
  duration_ms int,
  track_number int,
  explicit boolean not null default false,
  recording_key text not null unique,
  external_ids jsonb not null default '{}'::jsonb,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index songs_primary_artist_idx on public.songs (primary_artist_id);
create index songs_normalized_title_idx on public.songs (normalized_title);
create index songs_normalized_title_trgm_idx
  on public.songs using gin (normalized_title gin_trgm_ops);
create index songs_album_idx on public.songs (album_id);

create trigger songs_touch_updated_at
  before update on public.songs
  for each row execute function public.touch_updated_at();

create table public.genres (
  id serial primary key,
  name text not null unique,
  slug text not null unique
);

create table public.song_genres (
  song_id uuid not null references public.songs (id) on delete cascade,
  genre_id int not null references public.genres (id) on delete cascade,
  primary key (song_id, genre_id)
);

create table public.song_artists (
  song_id uuid not null references public.songs (id) on delete cascade,
  artist_id uuid not null references public.artists (id) on delete cascade,
  role text not null check (role in ('primary', 'featured', 'producer')),
  primary key (song_id, artist_id, role)
);

-- audio_assets.song_id is the owning song. Other songs that use the same audio
-- bytes link to the asset through song_audio_links.
create table public.audio_assets (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references public.songs (id) on delete cascade,
  storage_key text not null unique,
  format text not null,
  codec text not null,
  size_bytes bigint not null check (size_bytes > 0),
  duration_ms int not null,
  bitrate_kbps int,
  sample_rate_hz int,
  channels smallint,
  checksum_sha256 text not null unique,
  is_lossless boolean not null default false,
  source_quality text not null check (source_quality in ('data_saver', 'standard', 'high', 'original')),
  rendition_of uuid references public.audio_assets (id),
  status text not null default 'pending' check (status in ('pending', 'ready', 'failed', 'removed')),
  created_at timestamptz not null default now()
);

create index audio_assets_song_idx on public.audio_assets (song_id);
create index audio_assets_status_idx on public.audio_assets (status);

create table public.song_audio_links (
  song_id uuid not null references public.songs (id) on delete cascade,
  audio_asset_id uuid not null references public.audio_assets (id) on delete cascade,
  primary key (song_id, audio_asset_id)
);

create index song_audio_links_asset_idx on public.song_audio_links (audio_asset_id);

create table public.song_lyrics (
  song_id uuid primary key references public.songs (id) on delete cascade,
  plain text,
  synced jsonb
);

create table public.song_credits (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references public.songs (id) on delete cascade,
  role text not null,
  name text not null
);

create index song_credits_song_idx on public.song_credits (song_id);

-- Only ready audio assets may be linked to a song.
create or replace function public.check_audio_asset_ready()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  select a.status into v_status from public.audio_assets a where a.id = new.audio_asset_id;
  if v_status is distinct from 'ready' then
    raise exception 'audio asset % is not ready (status %)', new.audio_asset_id, coalesce(v_status, 'missing')
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger song_audio_links_check_ready
  before insert or update on public.song_audio_links
  for each row execute function public.check_audio_asset_ready();

-- Foreign keys for the taste tables created in Task 2.
alter table public.user_favorite_artists
  add constraint user_favorite_artists_artist_id_fkey
  foreign key (artist_id) references public.artists (id) on delete cascade;

alter table public.user_favorite_genres
  add constraint user_favorite_genres_genre_id_fkey
  foreign key (genre_id) references public.genres (id) on delete cascade;

create trigger user_preferences_touch_updated_at
  before update on public.user_preferences
  for each row execute function public.touch_updated_at();

-- Row level security: the catalogue is readable by signed-in users when the
-- song is published, and never writable by clients.
alter table public.artists enable row level security;
alter table public.albums enable row level security;
alter table public.songs enable row level security;
alter table public.genres enable row level security;
alter table public.song_genres enable row level security;
alter table public.song_artists enable row level security;
alter table public.audio_assets enable row level security;
alter table public.song_audio_links enable row level security;
alter table public.song_lyrics enable row level security;
alter table public.song_credits enable row level security;

revoke all on public.artists, public.albums, public.songs, public.genres,
  public.song_genres, public.song_artists, public.audio_assets,
  public.song_audio_links, public.song_lyrics, public.song_credits
  from anon, authenticated;
revoke all on sequence public.genres_id_seq from anon, authenticated;

grant select on public.artists, public.albums, public.songs, public.genres,
  public.song_genres, public.song_artists, public.audio_assets,
  public.song_audio_links, public.song_lyrics, public.song_credits
  to authenticated;

create policy "published songs are readable"
  on public.songs for select
  to authenticated
  using (is_published = true);

create policy "artists of published songs are readable"
  on public.artists for select
  to authenticated
  using (
    exists (
      select 1 from public.songs s
      where s.is_published
        and (s.primary_artist_id = artists.id
             or exists (select 1 from public.song_artists sa
                        where sa.song_id = s.id and sa.artist_id = artists.id))
    )
  );

create policy "albums of published songs are readable"
  on public.albums for select
  to authenticated
  using (
    exists (select 1 from public.songs s
            where s.album_id = albums.id and s.is_published)
  );

create policy "genres of published songs are readable"
  on public.genres for select
  to authenticated
  using (
    exists (
      select 1 from public.song_genres sg
      join public.songs s on s.id = sg.song_id
      where sg.genre_id = genres.id and s.is_published
    )
  );

create policy "song_genres of published songs are readable"
  on public.song_genres for select
  to authenticated
  using (exists (select 1 from public.songs s where s.id = song_id and s.is_published));

create policy "song_artists of published songs are readable"
  on public.song_artists for select
  to authenticated
  using (exists (select 1 from public.songs s where s.id = song_id and s.is_published));

create policy "audio assets of published songs are readable"
  on public.audio_assets for select
  to authenticated
  using (
    exists (
      select 1 from public.song_audio_links l
      join public.songs s on s.id = l.song_id
      where l.audio_asset_id = audio_assets.id and s.is_published
    )
  );

create policy "audio links of published songs are readable"
  on public.song_audio_links for select
  to authenticated
  using (exists (select 1 from public.songs s where s.id = song_id and s.is_published));

create policy "lyrics of published songs are readable"
  on public.song_lyrics for select
  to authenticated
  using (exists (select 1 from public.songs s where s.id = song_id and s.is_published));

create policy "credits of published songs are readable"
  on public.song_credits for select
  to authenticated
  using (exists (select 1 from public.songs s where s.id = song_id and s.is_published));
