-- Task 6: catalogue search, publish and listening RPCs.

-- Artwork key per song (falls back to the album artwork in search results).
alter table public.songs add column if not exists artwork_key text;

-- Search published songs that have a ready audio asset.
create or replace function public.search_catalogue(
  p_query text,
  p_limit int default 20,
  p_offset int default 0
)
returns table (
  song_id uuid,
  title text,
  artist_name text,
  album_title text,
  artwork_key text,
  duration_ms int,
  is_published boolean,
  asset_ready boolean
)
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
#variable_conflict use_column
declare
  v_q text := lower(btrim(coalesce(p_query, '')));
  v_limit int := greatest(1, least(coalesce(p_limit, 20), 100));
  v_offset int := greatest(coalesce(p_offset, 0), 0);
begin
  if v_q = '' then
    return;
  end if;

  return query
    select s.id,
           s.title,
           ar.name,
           al.title,
           coalesce(s.artwork_key, al.artwork_key),
           s.duration_ms,
           s.is_published,
           true
      from public.songs s
      join public.artists ar on ar.id = s.primary_artist_id
      left join public.albums al on al.id = s.album_id
     where s.is_published
       and exists (
         select 1 from public.song_audio_links l
         join public.audio_assets a on a.id = l.audio_asset_id
         where l.song_id = s.id and a.status = 'ready'
       )
       and (
         s.normalized_title ilike '%' || v_q || '%'
         or ar.normalized_name ilike '%' || v_q || '%'
         or similarity(s.normalized_title, v_q) > 0.2
         or similarity(ar.normalized_name, v_q) > 0.2
       )
     order by
       greatest(
         similarity(s.normalized_title, v_q),
         similarity(ar.normalized_name, v_q),
         case when s.normalized_title = v_q then 1.0 else 0.0 end,
         case when s.normalized_title ilike v_q || '%' then 0.8 else 0.0 end
       ) desc,
       s.title asc
     limit v_limit
     offset v_offset;
end;
$$;

-- Publish one acquired song. Reuses the asset when the checksum already exists,
-- links every given song to the asset, marks the job completed and notifies
-- requesters. Runs as one transaction.
create or replace function public.publish_acquired_song(
  p_job_id uuid,
  p_song jsonb,
  p_asset jsonb,
  p_links jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_artist_name text;
  v_artist_norm text;
  v_artist_id uuid;
  v_album_id uuid;
  v_song_id uuid;
  v_asset_id uuid;
  v_extra uuid;
  v_element jsonb;
begin
  if p_song is null or nullif(btrim(coalesce(p_song ->> 'recording_key', '')), '') is null then
    raise exception 'song.recording_key is required' using errcode = '22023';
  end if;
  if p_asset is null or nullif(btrim(coalesce(p_asset ->> 'checksum_sha256', '')), '') is null then
    raise exception 'asset.checksum_sha256 is required' using errcode = '22023';
  end if;

  -- Artist
  v_artist_name := coalesce(nullif(btrim(coalesce(p_song ->> 'artist_name', '')), ''), 'Unknown Artist');
  v_artist_norm := coalesce(nullif(btrim(coalesce(p_song ->> 'normalized_artist_name', '')), ''),
                            lower(v_artist_name));
  select a.id into v_artist_id
    from public.artists a
   where a.normalized_name = v_artist_norm
   order by a.created_at
   limit 1;
  if v_artist_id is null then
    insert into public.artists (name, normalized_name, external_ids)
    values (v_artist_name, v_artist_norm, coalesce(p_song -> 'artist_external_ids', '{}'::jsonb))
    returning id into v_artist_id;
  end if;

  -- Album (optional)
  if nullif(btrim(coalesce(p_song ->> 'album_title', '')), '') is not null then
    select al.id into v_album_id
      from public.albums al
     where al.primary_artist_id = v_artist_id
       and lower(al.title) = lower(p_song ->> 'album_title')
     limit 1;
    if v_album_id is null then
      insert into public.albums (title, primary_artist_id, artwork_key)
      values (p_song ->> 'album_title', v_artist_id, p_song ->> 'artwork_key')
      returning id into v_album_id;
    end if;
  end if;

  -- Song by recording key
  select s.id into v_song_id
    from public.songs s
   where s.recording_key = p_song ->> 'recording_key'
   for update;
  if v_song_id is null then
    insert into public.songs (title, normalized_title, primary_artist_id, album_id, duration_ms,
                               recording_key, external_ids, artwork_key, is_published)
    values (
      coalesce(nullif(btrim(coalesce(p_song ->> 'title', '')), ''), 'Untitled'),
      coalesce(nullif(btrim(coalesce(p_song ->> 'normalized_title', '')), ''),
               lower(coalesce(p_song ->> 'title', 'untitled'))),
      v_artist_id,
      v_album_id,
      nullif(p_song ->> 'duration_ms', '')::int,
      p_song ->> 'recording_key',
      coalesce(p_song -> 'external_ids', '{}'::jsonb),
      p_song ->> 'artwork_key',
      false
    )
    returning id into v_song_id;
  end if;

  -- Asset by checksum, else insert as ready.
  select a.id into v_asset_id
    from public.audio_assets a
   where a.checksum_sha256 = p_asset ->> 'checksum_sha256';
  if v_asset_id is null then
    insert into public.audio_assets (song_id, storage_key, format, codec, size_bytes, duration_ms,
                                      bitrate_kbps, sample_rate_hz, channels, checksum_sha256,
                                      is_lossless, source_quality, status)
    values (
      v_song_id,
      p_asset ->> 'storage_key',
      p_asset ->> 'format',
      p_asset ->> 'codec',
      (p_asset ->> 'size_bytes')::bigint,
      (p_asset ->> 'duration_ms')::int,
      nullif(p_asset ->> 'bitrate_kbps', '')::int,
      nullif(p_asset ->> 'sample_rate_hz', '')::int,
      nullif(p_asset ->> 'channels', '')::smallint,
      p_asset ->> 'checksum_sha256',
      coalesce((p_asset ->> 'is_lossless')::boolean, false),
      coalesce(nullif(p_asset ->> 'source_quality', ''), 'standard'),
      coalesce(nullif(p_asset ->> 'status', ''), 'ready')
    )
    returning id into v_asset_id;
  end if;

  -- Link the primary song to the asset (the trigger requires status = 'ready').
  insert into public.song_audio_links (song_id, audio_asset_id)
  values (v_song_id, v_asset_id)
  on conflict (song_id, audio_asset_id) do nothing;

  -- Link additional songs (array of uuid strings or objects with song_id).
  if p_links is not null and jsonb_typeof(p_links) = 'array' then
    for v_element in select value from jsonb_array_elements(p_links) loop
      v_extra := nullif(coalesce(v_element ->> 'song_id', v_element #>> '{}'), '')::uuid;
      if v_extra is not null then
        insert into public.song_audio_links (song_id, audio_asset_id)
        values (v_extra, v_asset_id)
        on conflict (song_id, audio_asset_id) do nothing;
        update public.songs set is_published = true where id = v_extra;
      end if;
    end loop;
  end if;

  update public.songs set is_published = true where id = v_song_id;

  update public.acquisition_jobs
     set status = 'completed',
         completed_at = now(),
         song_id = v_song_id,
         audio_asset_id = v_asset_id,
         error_code = null,
         error_detail = null
   where id = p_job_id;

  update public.acquisition_requests
     set notified_at = now()
   where job_id = p_job_id and notified_at is null;

  return v_song_id;
end;
$$;

-- Record a playback event for the signed-in user.
create or replace function public.record_listening(
  p_song_id uuid,
  p_ms_played int,
  p_completed boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.songs s
     where s.id = p_song_id and s.is_published
       and exists (select 1 from public.song_audio_links l
                   join public.audio_assets a on a.id = l.audio_asset_id
                   where l.song_id = s.id and a.status = 'ready')
  ) then
    raise exception 'song is not available' using errcode = '42501';
  end if;

  insert into public.listening_history (user_id, song_id, ms_played, completed)
  values (v_user, p_song_id, greatest(coalesce(p_ms_played, 0), 0), coalesce(p_completed, false));
end;
$$;

revoke all on function public.search_catalogue(text, int, int) from public;
revoke all on function public.publish_acquired_song(uuid, jsonb, jsonb, jsonb) from public;
revoke all on function public.record_listening(uuid, int, boolean) from public;

grant execute on function public.search_catalogue(text, int, int) to authenticated, service_role;
grant execute on function public.publish_acquired_song(uuid, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.record_listening(uuid, int, boolean) to authenticated, service_role;
