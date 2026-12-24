#!/usr/bin/env bash
# Read-only helper for the MVP demo. Prints the state of one recording key:
# acquisition jobs, requests, songs and audio assets. It never writes data.
#
# Usage:
#   DATABASE_URL='postgresql://...' RECORDING_KEY='<recording key>' scripts/mvp_demo.sh
#
# DATABASE_URL should be the Supabase database connection string (read-only use
# is expected). Nothing is stored by this script.

set -euo pipefail

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "error: set DATABASE_URL to the project's Postgres connection string" >&2
  exit 1
fi

if [[ -z "${RECORDING_KEY:-}" ]]; then
  echo "error: set RECORDING_KEY to the recording key to inspect" >&2
  exit 1
fi

if ! command -v psql >/dev/null 2>&1; then
  echo "error: psql is required for this helper" >&2
  exit 1
fi

echo "== acquisition_jobs =="
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v key="$RECORDING_KEY" -P pager=off <<'SQL'
select id, status, provider_slug, retry_count, max_retries, error_code,
       metadata ->> 'progress' as last_stage, song_id, audio_asset_id,
       created_at, submitted_at, completed_at
  from public.acquisition_jobs
 where recording_key = :'key'
 order by created_at desc;
SQL

echo
echo "== acquisition_requests (per job) =="
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v key="$RECORDING_KEY" -P pager=off <<'SQL'
select r.job_id, count(*) as requests, count(r.notified_at) as notified
  from public.acquisition_requests r
  join public.acquisition_jobs j on j.id = r.job_id
 where j.recording_key = :'key'
 group by r.job_id
 order by r.job_id;
SQL

echo
echo "== songs =="
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v key="$RECORDING_KEY" -P pager=off <<'SQL'
select s.id, s.title, ar.name as artist, s.is_published, s.artwork_key, s.created_at
  from public.songs s
  join public.artists ar on ar.id = s.primary_artist_id
 where s.recording_key = :'key';
SQL

echo
echo "== audio_assets linked to the song(s) =="
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v key="$RECORDING_KEY" -P pager=off <<'SQL'
select distinct a.id, a.storage_key, a.format, a.codec, a.status, a.is_lossless,
       a.size_bytes, a.checksum_sha256, a.source_quality
  from public.audio_assets a
  join public.song_audio_links l on l.audio_asset_id = a.id
  join public.songs s on s.id = l.song_id
 where s.recording_key = :'key';
SQL

echo
echo "== object check reminder =="
echo "In R2, confirm exactly one object at audio/original/{assetId}/{checksum}.mp3"
echo "matching the audio_assets row above."
