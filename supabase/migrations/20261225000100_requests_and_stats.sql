-- Two read RPCs for the signed-in user:
--   my_acquisition_requests: the tracks the user asked Peach to find, with the
--     job state and, once ready, the published song.
--   listening_stats: real totals, top songs and artists, and plays per day from
--     the user's own listening history.

create or replace function public.my_acquisition_requests(p_limit int default 50)
returns table (
  request_id uuid,
  job_id uuid,
  job_status text,
  recording_key text,
  source_url text,
  title text,
  artist text,
  error_code text,
  song_id uuid,
  song_title text,
  artist_name text,
  artwork_key text,
  duration_ms int,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_limit int := greatest(1, least(coalesce(p_limit, 50), 100));
begin
  if v_user is null then
    return;
  end if;

  return query
    select r.id,
           j.id,
           j.status,
           j.recording_key,
           j.source_url,
           coalesce(
             nullif(btrim(coalesce(j.source_metadata ->> 'title', '')), ''),
             nullif(btrim(coalesce(r.source_metadata ->> 'title', '')), ''),
             s.title,
             'Requested track'
           ),
           coalesce(
             nullif(btrim(coalesce(j.source_metadata ->> 'artist', '')), ''),
             nullif(btrim(coalesce(r.source_metadata ->> 'artist', '')), ''),
             ar.name,
             ''
           ),
           j.error_code,
           j.song_id,
           s.title,
           ar.name,
           coalesce(s.artwork_key, al.artwork_key),
           s.duration_ms,
           r.created_at,
           greatest(j.updated_at, r.created_at)
      from public.acquisition_requests r
      join public.acquisition_jobs j on j.id = r.job_id
      left join public.songs s on s.id = j.song_id and s.is_published
      left join public.artists ar on ar.id = s.primary_artist_id
      left join public.albums al on al.id = s.album_id
     where r.user_id = v_user
     order by r.created_at desc
     limit v_limit;
end;
$$;

create or replace function public.listening_stats(p_days int default 365)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_days int := greatest(1, least(coalesce(p_days, 365), 366));
  v_since timestamptz := now() - make_interval(days => v_days);
  v_total_ms bigint;
  v_total_plays int;
  v_completed int;
  v_songs int;
  v_top_songs jsonb;
  v_top_artists jsonb;
  v_days_json jsonb;
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select coalesce(sum(h.ms_played), 0)::bigint,
         count(*)::int,
         count(*) filter (where h.completed)::int,
         count(distinct h.song_id)::int
    into v_total_ms, v_total_plays, v_completed, v_songs
    from public.listening_history h
   where h.user_id = v_user
     and h.played_at >= v_since;

  select coalesce(jsonb_agg(x order by x.plays desc, x.ms_played desc), '[]'::jsonb)
    into v_top_songs
    from (
      select s.id as song_id,
             s.title,
             ar.name as artist_name,
             coalesce(s.artwork_key, al.artwork_key) as artwork_key,
             count(*)::int as plays,
             coalesce(sum(h.ms_played), 0)::bigint as ms_played
        from public.listening_history h
        join public.songs s on s.id = h.song_id
        join public.artists ar on ar.id = s.primary_artist_id
        left join public.albums al on al.id = s.album_id
       where h.user_id = v_user
         and h.played_at >= v_since
         and s.is_published
       group by s.id, s.title, ar.name, coalesce(s.artwork_key, al.artwork_key)
       order by plays desc, ms_played desc
       limit 10
    ) x;

  select coalesce(jsonb_agg(y order by y.plays desc, y.ms_played desc), '[]'::jsonb)
    into v_top_artists
    from (
      select ar.id as artist_id,
             ar.name as artist_name,
             count(*)::int as plays,
             coalesce(sum(h.ms_played), 0)::bigint as ms_played
        from public.listening_history h
        join public.songs s on s.id = h.song_id
        join public.artists ar on ar.id = s.primary_artist_id
       where h.user_id = v_user
         and h.played_at >= v_since
         and s.is_published
       group by ar.id, ar.name
       order by plays desc, ms_played desc
       limit 10
    ) y;

  select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'plays', d.plays, 'ms_played', d.ms_played) order by d.day), '[]'::jsonb)
    into v_days_json
    from (
      select to_char(h.played_at at time zone 'UTC', 'YYYY-MM-DD') as day,
             count(*)::int as plays,
             coalesce(sum(h.ms_played), 0)::bigint as ms_played
        from public.listening_history h
       where h.user_id = v_user
         and h.played_at >= v_since
       group by 1
    ) d;

  return jsonb_build_object(
    'window_days', v_days,
    'total_ms', v_total_ms,
    'total_plays', v_total_plays,
    'completed_plays', v_completed,
    'different_songs', v_songs,
    'top_songs', v_top_songs,
    'top_artists', v_top_artists,
    'days', v_days_json
  );
end;
$$;

revoke all on function public.my_acquisition_requests(int) from public;
revoke all on function public.listening_stats(int) from public;

grant execute on function public.my_acquisition_requests(int) to authenticated, service_role;
grant execute on function public.listening_stats(int) to authenticated, service_role;
