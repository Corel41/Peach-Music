# Peach Music MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prove the Peach Music shared-library loop: a user finds a missing recording, the backend acquires, validates, stores and publishes it once, and every user can stream the same central asset.

**Architecture:** Three independent pieces sharing one Supabase project. (1) Supabase holds Postgres (schema, RLS, RPCs) and two short-lived Edge Functions (`playback-url`, `request-acquisition`). (2) A Node 24 TypeScript worker (`worker/`) runs the long acquisition and processing jobs, uses replaceable adapters for the acquisition provider and for S3-compatible storage (Cloudflare R2), and talks to Postgres with the service-role key. (3) A Flutter Android app (`app/`) uses Riverpod, GoRouter, `supabase_flutter`, `just_audio` and `audio_service`. A small Flutter web app (`admin/`) is the separate administration interface.

**Tech Stack:** Flutter/Dart (Android first), Supabase (Auth, Postgres, Realtime, Edge Functions on Deno), Node 24 + TypeScript worker (`node --test`), `@supabase/supabase-js`, `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`, `ffmpeg`/`ffprobe`, Cloudflare R2.

**Spec:** `README.md` (sections 21–26 are normative for this plan; advanced features in sections 10–18 outside the MVP list in section 25 are deferred).

## Global Constraints

- Never commit API keys, access keys, secrets or service-role credentials. All secrets live in backend environment variables or the Supabase secrets store. (spec §26.9)
- The Flutter app never holds provider credentials, R2 keys or the service-role key. It only uses the Supabase anon key and the user's session. (spec §7, §9)
- The user interface contains no provider-specific code; provider calls go through `AcquisitionProvider` and storage calls go through `ObjectStorage`. (spec §21)
- Acquisition job states, exact values: `pending`, `submitted`, `acquiring`, `received`, `validating`, `processing`, `uploading`, `registering`, `completed`, `failed`. (spec §7)
- Quality labels must reflect the actual stored source; never label lossy audio as lossless. (spec §11)
- Do not fabricate catalogue entries, popularity figures, lyrics, credits or statistics. Every home/search recommendation comes from real rows. (spec §5, §15, §26.11)
- Personal library rows (favourites, playlists, history, downloads) are private to their owner through RLS; the shared catalogue is readable by any authenticated user. (spec §22)
- Brand tokens (spec §3): Peach Orange `#FF9B79`, Soft Peach `#FFC3A9`, Deep Peach `#F47759`, Background `#101014`, Secondary Background `#19191F`, Elevated Surface `#24242C`, Primary Text `#FFFFFF`, Secondary Text `#A4A4AE`, Muted Text `#70707B`, Success `#69C995`, Error `#F27777`.
- Navigation has exactly four bottom destinations: Home, Search, Library, Profile, with a persistent mini-player above the navigation bar while something is playing. (spec §4)
- R2 object keys follow the spec layout: `audio/original/{asset_id}/{checksum}.mp3`, `audio/processed/{asset_id}/{rendition}.m4a`, `artwork/{song_id}/{image_hash}.jpg`, `temporary/...`. Store keys, never public URLs, in the database. (spec §9)
- Storage stays private; playback uses time-limited signed URLs. `R2_PUBLIC_BASE_URL` stays empty unless the owner deliberately configures public delivery. (spec §9)
- Long-running jobs never run inside an Edge Function. Edge Functions only validate, read and write short rows and sign URLs. (spec §21)
- Build a real functioning app, not mockups. (spec §26.1)

### Machine and repository prerequisites (checked 2026-12-24)

This workspace is a Linux x86_64 box with Node 24.22 and npm. It has **no** `flutter`, `dart`, `supabase`, `java`, `adb`, `ffmpeg`/`ffprobe` and no Android SDK. Before the tasks that need them:

- `supabase` CLI: install the standalone binary (`npm i -g supabase` is not supported; use the release binary from the Supabase docs) and run `supabase login` on a machine with a browser, or set `SUPABASE_ACCESS_TOKEN` / `SUPABASE_DB_URL` as project secrets for the deployment steps. The worker and tests can run against a local `supabase start` stack or a linked project.
- `ffmpeg`/`ffprobe`: install with `apt-get install -y ffmpeg` in the VM.
- Flutter + Android SDK: not installable reliably in this VM within command limits. Run `app/` and `admin/` tasks on a machine with Flutter (stable channel, Dart ≥ 3.5) and Android SDK 34+. Tasks that say "host machine" assume this.
- Supabase and Vercel are connected apps on this account; Cloudflare R2 credentials must be entered by the owner as secrets. Planned secret names are listed in Task 1 and Task 6.

## Review Focus

These failure modes are implied by the spec and are not obvious from any single task. Each one gets a test in the owning task.

1. **Two users request the same missing recording at the same moment.** Expected: exactly one `acquisition_jobs` row exists for that recording, both users have an `acquisition_requests` row on it, and both are notified when it completes. (Tasks 4, 12, 13)
2. **Same title, different recording (remix, live, remaster, different duration).** Expected: two distinct `songs` rows and two audio assets; neither job is merged with the other. (Tasks 3, 9)
3. **Two different songs whose audio files are byte-identical.** Expected: one stored object and one `audio_assets` row, linked to both songs, and no second upload. (Tasks 9, 11)
4. **Playback URL requested for a missing, unpublished or other-user-only row, or with an expired signature.** Expected: 401/403/404 for unpublished or unknown songs, and expired signed URLs are rejected by R2. (Task 5)
5. **Worker dies mid-upload or the provider returns a corrupt file.** Expected: job ends in `failed` with error details and retry count, the song is not published, no orphan object, and a retry resumes from the last successful stage. (Tasks 8, 11, 12)
6. **User reads or writes another user's playlist, favourites or history via PostgREST with their own JWT.** Expected: RLS denies it. (Task 4)
7. **A catalogue row is inserted by a normal user or an anon client.** Expected: RLS denies writes to `songs` and `audio_assets`; only the service role writes them. (Tasks 2, 3)

---

## File Structure (decided up front)

```text
peach-music repo root
├── docs/superpowers/plans/2026-12-24-peach-music-mvp.md   (this file)
├── supabase/
│   ├── config.toml
│   ├── migrations/
│   │   ├── 20261224000100_profiles_and_admin.sql
│   │   ├── 20261224000200_catalogue.sql
│   │   ├── 20261224000300_acquisition.sql
│   │   ├── 20261224000400_library.sql
│   │   └── 20261224000500_rpc_functions.sql
│   ├── functions/
│   │   ├── _shared/cors.ts, auth.ts, r2.ts
│   │   ├── playback-url/index.ts
│   │   └── request-acquisition/index.ts
│   └── tests/*.sql                      (pgTAP, run with `supabase test db`)
├── worker/
│   ├── package.json, tsconfig.json, .env.example
│   ├── src/
│   │   ├── index.ts                     (poll loop entry point)
│   │   ├── config.ts
│   │   ├── db.ts                        (Supabase service-role client + RPC calls)
│   │   ├── identity.ts                  (normalisation + recording key)
│   │   ├── media/probe.ts               (ffprobe wrapper, checksum)
│   │   ├── storage/{object_storage.ts, r2_storage.ts, memory_storage.ts}
│   │   ├── providers/{provider.ts, audius.ts, fixture.ts}
│   │   ├── pipeline/run_job.ts          (state machine driver)
│   │   ├── pipeline/stages.ts           (receive/validate/upload/register/publish)
│   │   └── reaper.ts                    (stale job recovery)
│   └── test/*.test.ts
├── app/                                  (Flutter Android app)
│   ├── pubspec.yaml
│   ├── lib/
│   │   ├── main.dart
│   │   ├── app.dart                      (MaterialApp.router)
│   │   ├── core/{theme.dart, router.dart, supabase.dart, config.dart}
│   │   ├── data/models/{song.dart, audio_asset.dart, artist.dart, album.dart, acquisition_job.dart, playlist.dart, download.dart}
│   │   ├── data/repositories/{catalogue_repository.dart, acquisition_repository.dart, library_repository.dart, playback_url_repository.dart, download_repository.dart}
│   │   ├── services/{playback_service.dart, audio_handler.dart, download_service.dart, local_db.dart}
│   │   ├── features/auth/{auth_controller.dart, login_screen.dart, signup_screen.dart}
│   │   ├── features/home/home_screen.dart
│   │   ├── features/search/{search_screen.dart, search_controller.dart, song_result_tile.dart}
│   │   ├── features/song/{song_sheet.dart, acquisition_progress.dart}
│   │   ├── features/library/{library_screen.dart, playlist_screen.dart, favourites_screen.dart, history_screen.dart, downloads_screen.dart}
│   │   ├── features/player/{now_playing_screen.dart, queue_sheet.dart, mini_player.dart}
│   │   ├── features/profile/profile_screen.dart
│   │   └── widgets/{peach_logo.dart, artwork.dart, state_views.dart, section_header.dart}
│   └── test/...
└── admin/                                (Flutter web app, separate entry point)
    ├── pubspec.yaml
    └── lib/{main.dart, admin_gate.dart, dashboard_screen.dart, catalogue_screen.dart, jobs_screen.dart, users_screen.dart}
```

Subsystem boundaries: the Flutter app never imports worker code and never knows about R2, Audius or the acquisition provider. The Edge Functions are the only place the app learns provider details, and today they expose none. Social features (Peach Jam, collaborative playlists, Peach Identify, Peach Wrapped, lyrics display) are **not** in this plan; they follow in a separate plan once the MVP ships.

---

## Subsystem A — Database and Edge Functions

### Task 1: Supabase project, repo scaffold and secret list

**Files:**
- Create: `supabase/config.toml`, `supabase/migrations/`, `supabase/functions/`, `supabase/tests/`, `.gitignore`, `.env.example`
- Create: `docs/SETUP.md`

**Interfaces:**
- Produces: a linked Supabase project (`supabase link`), local stack (`supabase start`), and the secret names: Edge Functions `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_ENDPOINT`; worker env `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, the same five `R2_*` names, `ACQUISITION_PROVIDER` (value `audius`), `AUDIUS_API_KEY`, `FFMPEG_PATH`, `POLL_INTERVAL_MS`; app build-time `SUPABASE_URL`, `SUPABASE_ANON_KEY` via `--dart-define`.

- [ ] **Step 1:** Add `.gitignore` entries for `worker/node_modules`, `worker/.env`, `app/.dart_tool`, `app/build`, `admin/build`, `.supabase/`, `*.keystore`, `key.properties`, `app/android/app/google-services.json`, and any file matching `.env*` except `.env.example`.
- [ ] **Step 2:** Initialise `supabase/` with `supabase init` (or write `config.toml` by hand: `project_id = "peach-music"`, `db.port = 54322`). Verify: `supabase status` prints the local API URL, and `supabase test db` exits 0 on an empty `tests/` directory (add `select plan(1); select pass('setup'); select * from finish();` in `tests/000_setup.sql`).
- [ ] **Step 3:** Write `.env.example` files (`worker/.env.example`) and `docs/SETUP.md` listing every secret above, where it goes (Supabase dashboard → Edge Functions secrets; worker host environment; Flutter `--dart-define`), and the owner's steps for creating the R2 bucket and the Supabase project.
- [ ] **Step 4: Commit**

```bash
git add .gitignore .env.example worker/.env.example docs/SETUP.md supabase/
git commit -m "chore: scaffold supabase and worker configuration"
```

### Task 2: Profiles and admin schema

**Files:**
- Create: `supabase/migrations/20261224000100_profiles_and_admin.sql`
- Test: `supabase/tests/010_profiles.sql`

**Interfaces:**
- Produces tables `profiles(id uuid pk references auth.users, username text unique, display_name text, avatar_url text, created_at timestamptz)`, `user_preferences(user_id uuid pk, preferred_quality text check in ('data_saver','standard','high','original') default 'standard', crossfade_ms int default 0 check (crossfade_ms between 0 and 12000), autoplay boolean default true, downloads_wifi_only boolean default true, theme text default 'system' check in ('system','dark','light'), updated_at timestamptz)`, `user_favorite_artists(user_id, artist_id, pk both)`, `user_favorite_genres(user_id, genre_id, pk both)`, `admin_roles(user_id uuid pk, role text check in ('owner','admin','support'), created_at)`, `system_settings(key text pk, value jsonb, updated_at)`, `system_events(id bigserial pk, type text, actor_id uuid, payload jsonb, created_at)`.

- [ ] **Step 1: Write the failing test** in `supabase/tests/010_profiles.sql`:
  - `select has_table('public','profiles','profiles exists');`
  - "signup creates profile": `insert` a user into `auth.users` as the test role, assert `select count(*) from public.profiles where id = <user>` is 1 and `username` is `null` or unique-safe; a trigger `handle_new_user()` on `auth.users` after insert creates the row and a default `user_preferences` row.
  - "duplicate username is rejected": two profiles with the same `username` → unique violation SQLSTATE `23505`. (RLS test with a second user JWT comes from a helper `supabase/tests/helpers.sql` that sets `request.jwt.claims`; "user A cannot update user B's profile": `update profiles set display_name='x' where id = <B>` affects 0 rows.)
- [ ] **Step 2:** Run `supabase db reset && supabase test db` → FAIL (tables do not exist).
- [ ] **Step 3:** Write the migration: tables, `handle_new_user()` trigger (security definer, `set search_path = public`), enable RLS on all of them. Policies: `profiles` select for `authenticated` (needed to show usernames/avatars on contributor lists), update only `auth.uid() = id`; `user_preferences`, `user_favorite_artists`, `user_favorite_genres` all-command policies `auth.uid() = user_id`; `admin_roles` and `system_settings` readable only by holders of an `admin_roles` row (`exists (select 1 from admin_roles a where a.user_id = auth.uid())`); `system_events` insert allowed to service role only, select to admins. Helper `is_admin() returns boolean language sql stable security definer` lives here and is reused by later migrations.
- [ ] **Step 4:** Run `supabase db reset && supabase test db` → PASS.
- [ ] **Step 5: Commit** — `feat(db): add profiles, preferences and admin tables with RLS`

### Task 3: Catalogue schema

**Files:**
- Create: `supabase/migrations/20261224000200_catalogue.sql`
- Test: `supabase/tests/020_catalogue.sql`

**Interfaces:**
- Produces:
  - `artists(id uuid pk default gen_random_uuid(), name text not null, normalized_name text not null, external_ids jsonb default '{}', image_key text, created_at)`; unique index on `normalized_name` where `external_ids->>'youtube_channel_id' is null`… simpler: unique index `artists_external_id_uq` on `(external_ids->>'youtube_channel_id')` where that key exists, plus plain lookup index on `normalized_name`.
  - `albums(id uuid pk, title text not null, primary_artist_id uuid not null references artists, release_date date, artwork_key text, external_ids jsonb default '{}', created_at)`.
  - `songs(id uuid pk, title text not null, normalized_title text not null, primary_artist_id uuid not null references artists, album_id uuid references albums, duration_ms int, track_number int, explicit boolean not null default false, recording_key text not null unique, external_ids jsonb not null default '{}', is_published boolean not null default false, created_at, updated_at)`.
  - `genres(id serial pk, name text not null unique, slug text not null unique)`, `song_genres(song_id, genre_id, pk both)`, `song_artists(song_id, artist_id, role text check in ('primary','featured','producer'), pk song_id+artist_id+role)`.
  - `audio_assets(id uuid pk, song_id uuid not null references songs on delete cascade, storage_key text not null unique, format text not null, codec text not null, size_bytes bigint not null check (size_bytes > 0), duration_ms int not null, bitrate_kbps int, sample_rate_hz int, channels smallint, checksum_sha256 text not null unique, is_lossless boolean not null default false, source_quality text not null check in ('data_saver','standard','high','original'), rendition_of uuid references audio_assets, status text not null check in ('pending','ready','failed','removed') default 'pending', created_at)`.
  - `song_lyrics(song_id uuid pk, plain text, synced jsonb)`, `song_credits(id uuid pk, song_id uuid not null references songs, role text not null, name text not null)`.
  - RLS: select on all catalogue tables for `authenticated` when the row is published (`songs.is_published = true`). No insert/update/delete policies for `authenticated` or `anon`. Service role bypasses RLS.

- [ ] **Step 1: Write the failing tests** in `supabase/tests/020_catalogue.sql`:
  - "remix and original stay separate": two inserts into `songs` titled "Song" with recording keys built from different durations/versions both succeed; a third insert with the *same* `recording_key` fails with `23505`.
  - "duplicate checksum rejected": two `audio_assets` rows with the same `checksum_sha256` fails with `23505`.
  - "unpublished songs are hidden": with `set local role authenticated` and a user JWT, `select count(*) from songs` is 0 while the row has `is_published = false`, and 1 after the service role sets `is_published = true`.
  - "authenticated users cannot write the catalogue": `insert into songs ...` as role `authenticated` fails with `42501`.
  - "two songs may share one audio asset": asset A belongs to song 1; a second asset row for song 2 pointing at the same `storage_key`/checksum is *not* needed — instead the shared link is modelled by `audio_assets.song_id` being the owning song and songs sharing the asset through a `song_audio_links` table. **Decision:** add `song_audio_links(song_id uuid references songs, audio_asset_id uuid references audio_assets, primary key (song_id, audio_asset_id))` in this migration and make `audio_assets.song_id` the owning song. Test: inserting two link rows with the same `audio_asset_id` succeeds; inserting a link for an asset in `status = 'failed'` is blocked by a trigger `check_audio_asset_ready()` raising SQLSTATE `23514`. (Owns Review Focus 3 at schema level; Task 9 completes it.)
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Write the migration with the tables above, indexes on `songs(primary_artist_id)`, `songs(normalized_title)`, `albums(primary_artist_id)`, `audio_assets(song_id)`, and `pg_trgm` GIN indexes on `songs.normalized_title` and `artists.normalized_name` for search (`create extension if not exists pg_trgm`). Add trigger `touch_updated_at()`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** — `feat(db): add shared catalogue and audio asset schema`

### Task 4: Acquisition schema and deduplicated job RPC

**Files:**
- Create: `supabase/migrations/20261224000300_acquisition.sql`
- Test: `supabase/tests/030_acquisition.sql`

**Interfaces:**
- Produces tables:
  - `acquisition_providers(slug text pk, display_name text, is_enabled boolean default false, config jsonb default '{}', created_at, updated_at)` — seeded with `('audius','Audius', false, '{"allowed_hosts":["audius.co","www.audius.co"]}')`.
  - `acquisition_jobs(id uuid pk, recording_key text not null, status text not null default 'pending' check (status in (...ten spec states...)), provider_slug text references acquisition_providers, source_url text, source_metadata jsonb not null default '{}', song_id uuid references songs, audio_asset_id uuid references audio_assets, metadata jsonb not null default '{}', provider_job_id text, retry_count int not null default 0, max_retries int not null default 3, error_code text, error_detail text, claimed_by text, claimed_at timestamptz, submitted_at timestamptz, completed_at timestamptz, created_at, updated_at)`.
  - Unique partial index `acquisition_jobs_active_uq` on `(recording_key)` where `status not in ('completed','failed')`.
  - `acquisition_requests(id uuid pk, job_id uuid not null references acquisition_jobs on delete cascade, user_id uuid not null references auth.users, source_metadata jsonb not null default '{}', notified_at timestamptz, created_at)`, unique `(job_id, user_id)`.
  - `processing_jobs(id uuid pk, acquisition_job_id uuid references acquisition_jobs, audio_asset_id uuid references audio_assets, stage text not null, status text not null check (status in ('pending','running','completed','failed')), details jsonb default '{}', started_at, finished_at, created_at)`.
  - `audio_fingerprints(id uuid pk, audio_asset_id uuid not null references audio_assets, algorithm text not null, value text not null, created_at, unique (audio_asset_id, algorithm))`.
  - `provider_logs(id bigserial pk, provider_slug text, job_id uuid, direction text check in ('request','response','error'), payload jsonb, created_at)` — never stores provider credentials.
  - RLS: all of these selectable only by admins (`is_admin()`); no client writes; service role full access.
- Produces RPC `public.request_acquisition(p_source_url text, p_source_metadata jsonb, p_recording_key text) returns table (job_id uuid, job_status text, song_id uuid, is_new_job boolean)` — `security definer`, `grant execute` to `authenticated` only. Logic: if a published song row exists for `p_recording_key`, return it with `job_status = 'completed'`, `is_new_job = false`, no job. Else `insert ... on conflict (recording_key) where status not in ('completed','failed') do nothing` into `acquisition_jobs`, select the active row, `insert into acquisition_requests ... on conflict (job_id, user_id) do nothing`, return it with `is_new_job = (inserted)`.
- Produces RPC `public.claim_acquisition_job(p_worker_id text) returns setof acquisition_jobs` — picks the oldest job in `pending` (or a retryable `failed` with `retry_count < max_retries` and no claims) using `select ... for update skip locked limit 1`, sets `claimed_by`, `claimed_at`, and returns it. `security definer`, revoke execute from `anon`/`authenticated`, grant to `service_role`.
- Produces RPC `public.advance_acquisition_job(p_job_id uuid, p_from text, p_to text, p_patch jsonb default '{}') returns boolean` — updates only when the current status equals `p_from`, sets `updated_at` and `status = p_to` plus columns present in `p_patch`; returns whether a row changed. Used by the worker for every transition.

- [ ] **Step 1: Write the failing tests** in `supabase/tests/030_acquisition.sql`:
  - "concurrent requests share one job" (owns Review Focus 1): as user A call `request_acquisition('https://music.youtube.com/watch?v=X', '{}', 'key-1')` → `is_new_job = true`; as user B call the same → `is_new_job = false` and the same `job_id`; `select count(*) from acquisition_jobs where recording_key = 'key-1'` is 1; `acquisition_requests` has 2 rows; a second call by user A does not add a third request row.
  - "a different recording key gets a different job": key-2 → new job.
  - "completed recording returns existing song": mark job key-1 `completed` and insert a published `songs` row with `recording_key = 'key-1'`; call `request_acquisition` again → `song_id` is that song, `is_new_job = false`, and no new `acquisition_jobs` row.
  - "invalid state transition rejected": `update acquisition_jobs set status = 'bogus'` fails with `23514`; `advance_acquisition_job(id, 'pending', 'uploading')` returns false when current status is `received`.
  - "claim is exclusive": two `claim_acquisition_job` calls with different worker ids return two different jobs, never the same job twice.
  - "anon cannot call request_acquisition": execute as `anon` fails with `42501`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Write the migration including the three RPCs and `revoke all on function ... from public` before each grant.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** — `feat(db): add acquisition jobs, requests and deduplicated job RPCs`

### Task 5: Library schema

**Files:**
- Create: `supabase/migrations/20261224000400_library.sql`
- Test: `supabase/tests/040_library.sql`

**Interfaces:**
- Produces: `favorites(user_id, item_type check in ('song','album','artist'), item_id uuid, created_at, pk (user_id, item_type, item_id))`; `playlists(id uuid pk, owner_id uuid not null, name text not null, description text, cover_key text, is_public boolean default false, created_at, updated_at)`; `playlist_songs(playlist_id, song_id, position int not null, added_by uuid, added_at, pk (playlist_id, song_id))`; `followed_artists(user_id, artist_id, created_at, pk both)`; `listening_history(id bigserial pk, user_id not null, song_id not null, played_at timestamptz default now(), completed boolean default false, ms_played int default 0)`; `downloads(id uuid pk, user_id not null, song_id not null, audio_asset_id uuid references audio_assets, status text check in ('pending','downloading','completed','failed','removed') default 'pending', local_path text, size_bytes bigint, quality text, created_at, updated_at, unique (user_id, song_id))`; `playlist_collaborators(playlist_id, user_id, role, created_at, pk (playlist_id, user_id))` (table created now, UI deferred).
- RLS: owner-only on favourites, playlists, followed_artists, listening_history, downloads (`auth.uid() = owner_id/user_id`). `playlists` select also allowed when `is_public` or the user is a collaborator. `playlist_songs` readable/writable only when the user can read/write the parent playlist. Catalogue tables stay read-only.

- [ ] **Step 1: Write the failing tests** in `supabase/tests/040_library.sql` (owns Review Focus 6):
  - user A creates a playlist and adds a song; user B (own JWT) `select count(*) from playlists` is 0, `update playlists set name='x' where id = <A's>` affects 0 rows, `insert into favorites` for A's user id fails with `42501`, and `delete from playlist_songs` on A's playlist affects 0 rows.
  - user B cannot add a song to A's private playlist (insert fails with `42501`).
  - a user can favourite a song twice without a duplicate error (`on conflict do nothing` re-run leaves one row).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Write migration. **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** — `feat(db): add private library tables with owner-only RLS`

### Task 6: RPCs for playback lookup, search and completion notification

**Files:**
- Create: `supabase/migrations/20261224000500_rpc_functions.sql`
- Test: `supabase/tests/050_rpc.sql`

**Interfaces:**
- Produces RPC `public.search_catalogue(p_query text, p_limit int default 20, p_offset int default 0) returns table (song_id uuid, title text, artist_name text, album_title text, artwork_key text, duration_ms int, is_published boolean, asset_ready boolean)` — returns published songs matching `p_query` via `normalized_title % p_query or normalized_name % p_query` (trigram `similarity > 0.2` or `ilike` prefix), ordered by similarity then title, only where an audio asset with `status = 'ready'` exists through `song_audio_links`. Empty/whitespace query returns 0 rows. Execute granted to `authenticated`.
- Produces RPC `public.publish_acquired_song(p_job_id uuid, p_song jsonb, p_asset jsonb, p_links jsonb) returns uuid` — service-role only. In one transaction: upserts artist/album from `p_song`, inserts or reuses the `songs` row by `recording_key`, inserts/reuses `audio_assets` by `checksum_sha256` (if reused, no new asset; add link), inserts `song_audio_links`, sets `is_published = true` once a ready asset is linked, marks the job `completed` with `song_id` and `audio_asset_id`, and stamps `notified_at = now()` on all requests. Returns the song id.
- Produces RPC `public.record_listening(p_song_id uuid, p_ms_played int, p_completed boolean) returns void` — inserts a `listening_history` row for `auth.uid()`; rejects songs the user cannot see.

- [ ] **Step 1: Write the failing tests** in `supabase/tests/050_rpc.sql`:
  - recall test: songs "Tumaini" by "Sauti Band" and "Tumaini (Live)" by "Sauti Band"; `search_catalogue('tumaini')` returns both; `search_catalogue('tumai')` returns both (partial); `search_catalogue('')` returns 0; a song with no ready asset is not returned; an unpublished song is not returned.
  - publish test: call `publish_acquired_song` with fixture json → one song, one asset, one link, job `completed`, request `notified_at` not null. Call it again for a second song with the same `checksum_sha256` and same `storage_key` → no second asset row, both songs linked and published. (Owns Review Focus 3 end to end.)
  - completion notification: after publish, `select notified_at from acquisition_requests` is not null for both users.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Write the RPCs. **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** — `feat(db): add catalogue search, publish and listening RPCs`

### Task 7: Edge Functions `playback-url` and `request-acquisition`

**Files:**
- Create: `supabase/functions/_shared/{cors.ts, auth.ts, r2.ts}`, `supabase/functions/playback-url/index.ts`, `supabase/functions/request-acquisition/index.ts`, `supabase/functions/deno.json`
- Test: `supabase/functions/tests/playback_url_test.ts`, `request_acquisition_test.ts` (Deno tests against local stack; `supabase functions serve --env-file`)

**Interfaces:**
- `_shared/auth.ts`: `getUser(req: Request): Promise<{ userId: string; jwt: string } | null>` — validates `Authorization: Bearer <jwt>` with `supabase.auth.getUser(jwt)` using the anon key; returns null on missing/invalid.
- `_shared/r2.ts`: `signGetUrl(key: string, expiresSeconds: number): Promise<string>` using AWS Signature V4 against `R2_ENDPOINT` (via `@aws-sdk/s3-request-presigner` or hand-rolled SigV4 over `fetch`; choose whichever works in the Deno runtime, keep it inside this one file).
- `POST /functions/v1/playback-url` body `{ song_id: string }` → `200 { url: string, expires_in_seconds: 300 }`. 401 when unauthenticated; 400 when `song_id` is not a UUID; 404 when the song is unpublished or has no ready asset (**owns Review Focus 4** — no signed URL is produced for these).
- `POST /functions/v1/request-acquisition` body `{ recording_key: string, source_url: string, source_metadata: object }` → `200 { job_id, status, song_id, is_new_job }`. 401 when unauthenticated; 400 when `recording_key` is empty or `source_url` is not `https://`. Calls `request_acquisition` RPC with the user's JWT (RLS intact). Only accepts `source_url` hosts that the worker's enabled provider supports (list of allowed hosts read from `acquisition_providers.config->'allowed_hosts'`; empty → reject with 503 `provider_not_configured`).

- [ ] **Step 1: Write the failing Deno tests:** `playback_url` with no Authorization header → 401; with a valid user JWT for a published song with a ready asset → 200 and `url` starts with `https://` and contains an `X-Amz-Expires=300` query parameter; for an unpublished song → 404 and no `url` key; for a random UUID → 404. `request-acquisition` with unauthenticated request → 401; with `source_url = 'http://x'` → 400; when the provider row is disabled → 503. (Expiry itself is the storage provider's check; the test asserts the signature carries the 300-second lifetime.)
- [ ] **Step 2:** Run `supabase functions serve` then `deno test --allow-net --allow-env supabase/functions/tests/` → FAIL.
- [ ] **Step 3:** Implement both functions and shared helpers. Read secrets only from `Deno.env`.
- [ ] **Step 4:** Run tests → PASS. Deploy with `supabase functions deploy playback-url request-acquisition` and set secrets via `supabase secrets set`.
- [ ] **Step 5: Commit** — `feat(functions): add playback-url and request-acquisition edge functions`

---

## Subsystem B — Acquisition and processing worker

### Task 8: Worker scaffold, config and provider adapter interface

**Files:**
- Create: `worker/package.json` (`"type": "module"`, scripts `test: node --test test/*.test.ts`, `start: node src/index.ts`), `worker/tsconfig.json` (`strict`, `noUncheckedIndexedAccess`, target ES2023, module NodeNext, allowImportingTsExtensions + rewriteRelativeImportExtensions), `worker/src/config.ts`, `worker/src/db.ts`, `worker/src/providers/provider.ts`, `worker/src/providers/fixture.ts`, `worker/src/providers/audius.ts`
- Test: `worker/test/identity.test.ts`, `worker/test/providers.test.ts`, `worker/test/audius_provider.test.ts`

**Interfaces:**
- `config.ts`: `interface WorkerConfig { supabaseUrl: string; serviceRoleKey: string; workerId: string; pollIntervalMs: number; ffmpegPath: string; ffprobePath: string; providerSlug: string; r2: R2Config }`; `loadConfig(env: Record<string, string | undefined>): WorkerConfig` throws `ConfigError` naming the missing variable.
- `db.ts`: thin wrapper over `@supabase/supabase-js` created with the service-role key: `claimJob(): Promise<JobRow | null>`, `advance(jobId, from, to, patch?): Promise<boolean>`, `failJob(jobId, code, detail): Promise<void>`, `updateJob(jobId, patch): Promise<void>`, `logProvider(entry): Promise<void>`.
- `providers/provider.ts`:
  ```ts
  export type ProviderState = { state: 'in_progress' } | { state: 'ready'; downloadUrl: string; expiresAt?: string } | { state: 'failed'; code: string; detail: string };
  export interface AcquisitionProvider {
    readonly slug: string;
    readonly allowedHosts: string[];
    submit(input: { sourceUrl: string; recordingKey: string; metadata: SongMetadata }): Promise<{ providerJobId: string }>;
    poll(providerJobId: string): Promise<ProviderState>;
    download(downloadUrl: string, signal?: AbortSignal): Promise<{ stream: ReadableStream<Uint8Array>; contentType: string | null }>;
  }
  export function createProvider(slug: string, env: Record<string, string | undefined>): AcquisitionProvider;
  ```
- `providers/fixture.ts`: `FixtureProvider` — test-only, reads a manifest of fake jobs from an injected map; used by all worker tests, never enabled in production (`createProvider('fixture', ...)` throws unless `NODE_ENV === 'test'`).
- `providers/audius.ts`: `AudiusProvider implements AcquisitionProvider` using only the endpoints in `docs/providers/audius.md` (resolve URL, read track flags, download through `/tracks/{id}/download`). The VidsSave investigation is complete: it has no programmatic interface and its terms bar automated use (`docs/providers/vidssave.md`). Audius is the selected provider (`docs/providers/provider-comparison.md`). `createProvider('audius', env)` needs `AUDIUS_API_KEY` and throws `ConfigError` when it is missing.

- [ ] **Step 1: Write failing tests:** `loadConfig({})` throws `ConfigError` mentioning `SUPABASE_URL`; `createProvider('fixture', env)` in test mode returns a provider with `slug === 'fixture'`; `createProvider('fixture', { NODE_ENV: 'production' })` throws; `createProvider('unknown', ...)` throws; `createProvider('audius', { NODE_ENV: 'production' })` without `AUDIUS_API_KEY` throws `ConfigError` mentioning `AUDIUS_API_KEY`; `audius_provider.test.ts` with a stubbed `fetch` returns `not_downloadable` for `is_downloadable: false`, `not_streamable` for `is_stream_gated: true`, `unsupported_source` for a resolve redirect to `/v1/users/...`, and rejects a download URL on another host.
- [ ] **Step 2:** Run `cd worker && npm install && npm test` → FAIL.
- [ ] **Step 3:** Implement config, db wrapper, provider interface, fixture provider and `AudiusProvider`.
- [ ] **Step 4:** Run `npm test` → PASS; run `npx tsc --noEmit` → exit 0.
- [ ] **Step 5: Commit** — `feat(worker): scaffold worker config and replaceable acquisition provider interface`

### Task 9: Recording identity and audio probe

**Files:**
- Create: `worker/src/identity.ts`, `worker/src/media/probe.ts`
- Test: `worker/test/identity.test.ts`, `worker/test/probe.test.ts` (uses `ffmpeg` test fixtures generated at test start with `ffmpeg -f lavfi -i sine=frequency=440:duration=2` — two generated files, one re-encoded at a different bitrate with the same bytes is not byte-identical, so tests create a byte-identical copy with `cp` too)

**Interfaces:**
- `identity.ts`: `normalizeText(input: string): string` (lowercase, NFKD, strip diacritics, collapse whitespace, strip "(official video)", "(official audio)", "(lyrics)", "(hd)", trailing "feat. ..." kept in title but redundant punctuation removed); `recordingKey(input: { title: string; artistName: string; durationMs: number | null; version?: 'original' | 'remix' | 'live' | 'remaster' | 'edit' | 'acoustic'; externalId?: string }): string` → `sha256` hex of `${normalizedTitle}|${normalizedArtist}|${durationBucket}|${version ?? 'original'}` where `durationBucket` rounds to the nearest 2 seconds (`null` → `unknown`). An `externalId` is stored alongside, never substituted for the content parts, so the same recording found from two sources yields the same key. Exported `durationBucket(ms: number): string`.
- `media/probe.ts`: `interface ProbeResult { format: string; codec: string; durationMs: number; bitrateKbps: number | null; sampleRateHz: number | null; channels: number | null; sizeBytes: number; isLossless: boolean; checksumSha256: string }`; `probeFile(path: string, opts: { ffprobePath: string; ffmpegPath?: string }): Promise<ProbeResult>`; `sha256File(path: string): Promise<string>`; `isAllowedAudio(probe: ProbeResult): boolean` — accepts only containers `mp3`, `m4a`/`mp4`, `flac`, `ogg`, `opus`, `wav` with audio streams and `durationMs > 0`; rejects zero-length, video-only, or unknown formats with `InvalidAudioError`.

- [ ] **Step 1: Write failing tests:**
  - `recordingKey` for "Tumaini" / "Sauti Band" / 200_000 ms equals the key for "TUMAINI (Official Audio)" / "Sauti Band" / 200_900 ms; differs for version `'live'`; differs for 240_000 ms (240 s vs 200 s bucket); stable across calls (fixed expected lowercase hex for one known input).
  - `probeFile` on a generated MP3 returns `format: 'mp3'`, `durationMs` within ±150 ms of 2000, `codec: 'mp3'`, and `checksumSha256` matches `sha256sum` of the same file; `probeFile` on a text file renamed `.mp3` throws `InvalidAudioError`; `isAllowedAudio` rejects a video-only mp4.
- [ ] **Step 2:** Run `npm test` → FAIL. **Step 3:** Implement both modules (use `node:child_process` `execFile` with argument arrays, never shell strings; parse `ffprobe -v error -print_format json -show_format -show_streams`; compute checksum with `node:crypto` stream). **Step 4:** Run → PASS. **Step 5: Commit** — `feat(worker): add recording identity and ffprobe-based audio validation`

### Task 10: Storage adapter and R2 implementation

**Files:**
- Create: `worker/src/storage/{object_storage.ts, r2_storage.ts, memory_storage.ts}`
- Test: `worker/test/r2_storage.test.ts` (Moto or `s3rver` not required: unit test the key builder and the interface contract against `MemoryStorage`; a live R2 check is a manual step documented in `docs/SETUP.md`)

**Interfaces:**
- `object_storage.ts`:
  ```ts
  export interface ObjectStorage {
    putObject(key: string, body: ReadableStream<Uint8Array> | Uint8Array, contentType: string): Promise<{ etag: string; sizeBytes: number }>;
    headObject(key: string): Promise<{ exists: boolean; sizeBytes?: number }>;
    deleteObject(key: string): Promise<void>;
    signGetUrl(key: string, expiresSeconds: number): Promise<string>;
  }
  export function originalAudioKey(assetId: string, checksum: string, extension: 'mp3' | 'm4a' | 'flac' | 'ogg' | 'wav'): string; // audio/original/{assetId}/{checksum}.{ext}
  export function temporaryKey(jobId: string, name: string): string; // temporary/{jobId}/{name}
  ```
- `r2_storage.ts`: `class R2Storage implements ObjectStorage` — S3 client with `endpoint = R2_ENDPOINT`, `region = 'auto'`, `forcePathStyle = true`, credentials from env; `signGetUrl` uses `getSignedUrl` with `expiresIn` clamped to 60–3600 and `ResponseContentType: 'audio/mpeg'` for mp3. Never logs credentials.
- `memory_storage.ts`: `MemoryStorage` for tests with the same interface.

- [ ] **Step 1: Write failing tests:** `originalAudioKey('a1', 'abc', 'mp3') === 'audio/original/a1/abc.mp3'`; `temporaryKey('j1', 'x.bin') === 'temporary/j1/x.bin'`; `MemoryStorage` contract: `putObject` then `headObject` → `exists: true` with the same size; `headObject` of a missing key → `exists: false`; `deleteObject` then `headObject` → `exists: false`; `putObject` of the same key twice overwrites (idempotent upload).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5: Commit** — `feat(worker): add S3-compatible storage adapter with R2 implementation`

### Task 11: Pipeline stages and state machine

**Files:**
- Create: `worker/src/pipeline/stages.ts`, `worker/src/pipeline/run_job.ts`, `worker/src/reaper.ts`
- Test: `worker/test/pipeline.test.ts`

**Interfaces:**
- `stages.ts` (each function is pure-ish and takes injected dependencies so tests use `MemoryStorage` and `FixtureProvider`):
  - `submitJob(job, provider, db): Promise<void>` — `pending → submitted`, stores `provider_job_id`, sets `submitted_at`; sets `provider_slug` from config.
  - `receiveAudio(job, provider, workDir, db): Promise<{ filePath: string }>` — polls `provider.poll` until `ready` (bounded by `ACQUISITION_POLL_TIMEOUT_MS`), `submitted → acquiring → received`, downloads to `temporary/{jobId}/source` in `workDir`; on `failed` throws `AcquisitionFailedError(code, detail)`.
  - `validateAudio(job, filePath, probe): Promise<ProbeResult>` — `received → validating → processing`, runs `probeFile`; reject with `InvalidAudioError`.
  - `uploadOriginal(job, probe, filePath, storage, db): Promise<{ assetId: string; reusesExisting: boolean }>` — checks `audio_assets` by `checksum_sha256` first: if a row with `status = 'ready'` exists, skip upload and return that asset id; else `processing → uploading`, `putObject(originalAudioKey(crypto.randomUUID(), checksum, ext), stream)`, record `registering`. Always deletes temp file in `finally`.
  - `registerAndPublish(job, probe, asset, songMeta, db): Promise<string>` — `uploading|processing → registering`, calls `publish_acquired_song` RPC with song, asset and links; failure marks job `failed`.
  - `failJob(db, job, err)` — sets `failed`, `error_code`, `error_detail` (truncated to 2000 chars, secrets redacted by a `redact()` helper that removes the R2 secret and service key values).
- `run_job.ts`: `runJob(job, deps): Promise<JobOutcome>` — drives the stages; on `failed` job with `retry_count < max_retries` and a retryable error (`AcquisitionFailedError` or `UploadError`), increments `retry_count` and leaves the job in the last successful status so the next claim resumes there (skip stages whose timestamps/columns are already set). `JobOutcome = 'completed' | 'failed' | 'retry_scheduled'`.
- `reaper.ts`: `reclaimStaleJobs(db, { olderThanMs: 10 * 60 * 1000 }): Promise<number>` — returns jobs whose `claimed_by` is set and `claimed_at` is older than the limit to `pending` (or `failed` if `retry_count >= max_retries`); never touches `completed`.

- [ ] **Step 1: Write failing tests:**
  - happy path with `FixtureProvider` (2 s generated mp3) and `MemoryStorage` against a test Postgres (local Supabase): job reaches `completed`; one object in storage at `audio/original/{assetId}/{checksum}.mp3`; song published; asset `status = 'ready'`, `is_lossless = false`, `format = 'mp3'`; temp object removed.
  - corrupt download (provider returns a text stream): job `failed`, no object under `audio/`, no published song, `error_code = 'invalid_audio'`. (Owns Review Focus 5.)
  - duplicate checksum: second job for a second song with byte-identical audio completes without calling `putObject` a second time; `song_audio_links` has two rows for one asset. (Owns Review Focus 3 at worker level.)
  - temp upload failure (storage throws on first `putObject` when the stage is `uploading`): job `failed` with retry scheduled, `retry_count` 1, status remains `uploading`… assert the next `runJob` for that job does not call `provider.submit` again.
  - `redact()` output never contains the configured secret strings.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement stages, driver, reaper. **Step 4:** Run → PASS; `npx tsc --noEmit` → 0. **Step 5: Commit** — `feat(worker): add resumable acquisition pipeline, dedup upload and stale job reaper`

### Task 12: Worker entry point and polling loop

**Files:**
- Create: `worker/src/index.ts`
- Test: covered by `worker/test/loop.test.ts` using an injected `claimJob` fake

**Interfaces:**
- `runOnce(deps): Promise<'idle' | JobOutcome>` — claims one job; if none, returns `'idle'`; otherwise runs it and never throws (errors are logged as structured JSON with job id, status, code; no secrets).
- `startLoop(deps): { stop(): Promise<void> }` — calls `runOnce` repeatedly with `pollIntervalMs` delay, runs `reclaimStaleJobs` every 60 s, handles `SIGTERM`/`SIGINT` by finishing the current job and exiting 0. Entry point only calls `startLoop` when executed directly (`import.meta.url === pathToFileURL(process.argv[1]).href`).

- [ ] **Step 1: Write failing test:** with a fake `claimJob` returning `null`, `runOnce` returns `'idle'`; when `runJob` throws, `runOnce` returns `'failed'` and does not rethrow; `startLoop(...).stop()` resolves after the in-flight `runOnce`. **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run `npm test && npx tsc --noEmit` → PASS. **Step 5: Commit** — `feat(worker): add polling loop entry point with graceful shutdown`

---

## Subsystem C — Flutter application (Android first)

> Tasks 13–19 run on a machine with Flutter and the Android SDK. Verification command for each is `cd app && flutter analyze && flutter test`. Commits follow the same pattern; only non-obvious assertions are listed.

### Task 13: App scaffold, brand theme, router and navigation shell

**Files:**
- Create: `app/pubspec.yaml` (deps: `flutter_riverpod`, `go_router`, `supabase_flutter`, `just_audio`, `audio_service`, `audio_session`, `cached_network_image`, `path_provider`, `sqflite`, `dio`, `flutter_secure_storage`; dev: `flutter_test`, `flutter_lints`, `mocktail`), `app/lib/main.dart`, `app/lib/app.dart`, `app/lib/core/{theme.dart, router.dart, config.dart, supabase.dart}`, `app/lib/features/home/home_screen.dart` (empty state), `app/lib/features/search/search_screen.dart`, `app/lib/features/library/library_screen.dart`, `app/lib/features/profile/profile_screen.dart`, `app/lib/widgets/{peach_logo.dart, state_views.dart}`, `app/lib/features/player/mini_player.dart` (placeholder hidden when nothing plays)
- Test: `app/test/theme_test.dart`, `app/test/navigation_test.dart`

**Interfaces:**
- `core/config.dart`: `class AppConfig { static const supabaseUrl = String.fromEnvironment('SUPABASE_URL'); static const supabaseAnonKey = String.fromEnvironment('SUPABASE_ANON_KEY'); }`.
- `core/theme.dart`: `ThemeData peachTheme()` — Material 3 dark theme built from `ColorScheme.dark` with the exact spec tokens (`PeachColors.peachOrange` etc. as constants); text theme using Inter or Manrope (bundled asset in `app/assets/fonts/`, not fetched at runtime); rounded cards (radius 16), buttons (radius 28), bottom sheets (radius 24). No gradients.
- `core/router.dart`: `GoRouter createRouter(AuthState auth)` with routes `/login`, `/signup`, `/home`, `/search`, `/library`, `/profile`, `/now-playing`, `/song/:id`, `/playlist/:id`, `/queue`, `/downloads`. `StatefulShellRoute.indexedStack` for the 4 tabs; redirect to `/login` when signed out and away from `/login`/`/signup` when signed in.
- `widgets/peach_logo.dart`: `PeachLogo({double size})` — original peach-silhouette mark drawn with `CustomPainter` (peach body `#FF9B79`, leaf in `#69C995`, small headphone arc), not a music note.

- [ ] **Step 1: Write failing tests:** `peachTheme()` primary is `#FF9B79`, scaffold background `#101014`, surface `#24242C`; pumping `PeachApp` signed out lands on the login route; signed in shows `NavigationBar` with exactly 4 destinations labelled Home, Search, Library, Profile; mini-player is absent when `playbackState.currentSong == null`. **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** `flutter analyze && flutter test` → PASS. **Step 5: Commit** — `feat(app): scaffold peach theme, router and four-tab shell`

### Task 14: Authentication and profile basics

**Files:**
- Create: `app/lib/features/auth/{auth_controller.dart, login_screen.dart, signup_screen.dart}`, `app/lib/features/profile/profile_screen.dart`, `app/lib/data/repositories/profile_repository.dart`
- Test: `app/test/auth_controller_test.dart`, `app/test/login_screen_test.dart`

**Interfaces:**
- `class AuthController extends AsyncNotifier<Session?>`: `signUp(email, password, {String? username})`, `signIn(email, password)`, `signOut()`, `resetPassword(email)`; wraps `Supabase.instance.client.auth`, listens to `onAuthStateChange`. Supabase errors are mapped to human messages (invalid credentials → "Email or password is incorrect", network → "Check your connection and try again").
- `ProfileRepository`: `getProfile(userId)`, `updateProfile(userId, {displayName, username, avatarUrl})`, `getPreferences(userId)`, `updatePreferences(userId, UserPreferences)`.
- Login and Signup screens: email/password fields, validation (email format, password ≥ 8), loading state on submit, inline error text, link to switch screens. Profile screen: avatar placeholder, display name, username, sign-out button, playback settings section bound to `user_preferences` (quality, crossfade, autoplay, Wi-Fi-only downloads, theme) with save feedback.

- [ ] **Step 1: Write failing tests:** with a mocked GoTrue client, wrong credentials produce the mapped message and state stays unauthenticated; valid sign-in sets session and router redirects to `/home`; signup rejects a 7-character password with a validation message; profile screen shows the signed-in user's display name from the repository. **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5: Commit** — `feat(app): add email authentication and profile screen`

### Task 15: Data layer — models and repositories

**Files:**
- Create: `app/lib/data/models/{song.dart, artist.dart, album.dart, acquisition_job.dart}`, `app/lib/data/repositories/{catalogue_repository.dart, acquisition_repository.dart, playback_url_repository.dart}`
- Test: `app/test/repositories_test.dart`

**Interfaces:**
- `class Song { final String id, title, artistName; final String? albumTitle, artworkKey, primaryArtistId; final int? durationMs; ... factory Song.fromRow(Map<String, dynamic>) }`. `class AcquisitionJob { final String id, status; final String? errorCode, songId; bool get isTerminal; bool get isFailed; }` with the ten spec states as an enum `AcquisitionStatus`.
- `CatalogueRepository`: `Future<List<Song>> search(String query, {int limit = 20, int offset = 0})` → calls `search_catalogue` RPC; `Future<List<Song>> recentCatalogue({int limit = 20})` → published songs with ready assets ordered by `created_at desc`; `Future<Song?> getSong(String id)`.
- `AcquisitionRepository`: `Future<AcquisitionRequestResult> request({required String recordingKey, required String sourceUrl, required Map<String, dynamic> sourceMetadata})` → invokes Edge Function `request-acquisition`; `Stream<AcquisitionJob> watchJob(String jobId)` → Supabase Realtime on `acquisition_jobs` filtered by `id`.
- `PlaybackUrlRepository`: `Future<String> getPlaybackUrl(String songId)` → invokes Edge Function `playback-url`; throws `TrackNotAvailableException` on 404.

- [ ] **Step 1: Write failing tests:** `Song.fromRow` maps snake_case RPC columns including `asset_ready`; `AcquisitionStatus.fromString('failed').isFailed` is true and every spec state parses; unknown status throws `ArgumentError`; `search('tumaini')` calls the RPC with the right parameters (mock PostgREST client) and empty query returns `[]` without a network call; Edge Function 404 maps to `TrackNotAvailableException`. **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5: Commit** — `feat(app): add song models and catalogue/acquisition repositories`

### Task 16: Search screen, song sheet and acquisition flow

**Files:**
- Create: `app/lib/features/search/{search_controller.dart, song_result_tile.dart, search_screen.dart}`, `app/lib/features/song/{song_sheet.dart, acquisition_progress.dart}`, `app/lib/services/local_db.dart` (sqflite table `search_history(query text primary key, searched_at int)`)
- Test: `app/test/search_controller_test.dart`, `app/test/song_sheet_test.dart`

**Interfaces:**
- `SearchController extends AsyncNotifier<SearchState>`: debounce 300 ms; `SearchState { query, results, isLoading, error, history, trending }`; `search(query)`, `clear()`, `selectHistory(query)`. Search history saved locally (last 20, de-duplicated, newest first). When the user has no history, show "Recently added" (from `recentCatalogue`) instead of search history. No trending searches are shown in the MVP, because no real aggregate exists yet.
- `SongResultTile(song)`: artwork (`cached_network_image` using signed artwork URL or a peach placeholder), title, artist, album, duration, overflow menu (Play, Add to queue, Add to playlist, Download, Share).
- `SongSheet`: on tap of a result, if the song has a ready asset → play. If the song is a discovery result not in the catalogue, show "Finding music" and call `AcquisitionRepository.request` with the recording key from `identity` logic (shared Dart copy `app/lib/core/recording_key.dart` implementing the same normalisation as Task 9; test parity with a shared test-vector JSON file `shared/recording_key_vectors.json` read by both the worker test and the Dart test).
- `AcquisitionProgress(job)`: shows human labels for the spec states: pending/submitted → "Finding music", acquiring/received/validating/processing → "Preparing audio", uploading/registering → "Adding to library", completed → "Ready to play", failed → "Could not get this track" with a Retry button. Subscribes with `watchJob`; on `completed` calls `PlaybackController.playSong(songId)`.
- Discovery source results: when `ACQUISITION_PROVIDER` is not configured, search shows catalogue results only and the song sheet says "Not in the catalogue yet" with the acquisition button disabled and a clear reason. Do not fake discovery results.

- [ ] **Step 1: Write failing tests:** typing "tum" fires one repository call after the debounce, not three; history order is newest-first and capped at 20; empty results show the empty state and not an error; pressing Retry after a failed job re-invokes `request` with the same recording key; the progress widget maps each state string to its label; `recording_key.dart` passes every vector in `shared/recording_key_vectors.json`. **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5: Commit** — `feat(app): add search, song sheet and acquisition progress flow`

### Task 17: Playback engine, mini-player, Now Playing and queue

**Files:**
- Create: `app/lib/services/{audio_handler.dart, playback_service.dart}`, `app/lib/features/player/{now_playing_screen.dart, queue_sheet.dart, mini_player.dart}`, `app/lib/data/models/queue_item.dart`
- Modify: `app/lib/app.dart` (provider `playbackControllerProvider`), `app/android/app/src/main/AndroidManifest.xml` (foreground service, wake lock, media service), `app/android/app/build.gradle` (minSdk 24)
- Test: `app/test/playback_controller_test.dart` (fake `AudioPlayer` interface injected)

**Interfaces:**
- `audio_handler.dart`: `class PeachAudioHandler extends BaseAudioHandler with SeekHandler` — wraps `AudioPlayer` + `AudioSession`; exposes `playSong(Song song, String url)`, `setQueue(List<Song> songs, int index)`, `addToQueue`, `playNext`, `removeAt`, `move`, `clearQueue`, `setShuffle(bool)`, `setLoopMode(LoopMode)`, `setSpeed(double)`, `setSleepTimer(Duration?)`; handles audio focus (`AudioSessionConfiguration.music()`), interruptions (pause/resume), becoming-noisy (pause), and MediaItem notifications with artwork. Auto-advance to next track; repeat one/all; shuffle order kept in queue state; AutoPlay: when the last track ends and `user_preferences.autoplay` is true, append up to 5 songs from `recentCatalogue` excluding already-queued ids — real rows only.
- `playback_service.dart`: `class PlaybackController extends Notifier<PlaybackState>` with `PlaybackState { Song? currentSong; List<Song> queue; int index; bool isPlaying; Duration position, duration; bool shuffle; LoopMode loopMode; double speed; Duration? sleepTimerRemaining }`; resolves playback URL through `PlaybackUrlRepository` right before playing a track; if `TrackNotAvailableException`, surfaces "This track is not ready to play" and skips to the next; never caches signed URLs beyond the current play. Persists queue + index + position to `shared_preferences` on change and restores on startup (spec §10).
- Crossfade: `setCrossfade(Duration)` supported 0–12 s; 0 means plain sequential playback. Sleep timer pauses playback when it ends (remaining time ticks in state).
- `MiniPlayer`: artwork, title, artist, play/pause, thin progress bar; visible on all four tabs; tap opens `/now-playing`.
- `NowPlayingScreen`: large rounded artwork, title/artist/album, seek bar with elapsed and remaining time, play/pause, previous/next, shuffle, repeat, favourite button (writes `favorites`), queue button, context menu. Subtle artwork transition (AnimatedSwitcher) only.
- `QueueSheet`: reorder (drag), remove, play next, add, clear, save-as-playlist (creates a playlist with the current queue in order).

- [ ] **Step 1: Write failing tests:** controller with a fake player: `playSong` fetches a URL once and sets `currentSong`; URL failure sets the error message and advances to the next track; auto-advance moves `index` and plays the next; repeat-one replays the same track at completion; shuffle covers every track exactly once before repeating; `addToQueue`/`playNext` order is correct; saving queue as playlist calls the library repository with the same ordered song ids; mini-player shows the current title while playing. **Step 2:** Run → FAIL. **Step 3:** Implement handler, controller, widgets. **Step 4:** Run → PASS. **Step 5: Commit** — `feat(app): add background playback, mini-player, now playing and queue`

### Task 18: Personal library — favourites, playlists, history

**Files:**
- Create: `app/lib/data/repositories/library_repository.dart`, `app/lib/features/library/{library_screen.dart, favourites_screen.dart, playlist_screen.dart, history_screen.dart, playlist_editor_sheet.dart}`
- Test: `app/test/library_repository_test.dart`, `app/test/library_screen_test.dart`

**Interfaces:**
- `LibraryRepository`: `toggleFavorite(FavoriteType type, String itemId)`, `listFavorites(type)`, `createPlaylist(name, {description})`, `renamePlaylist(id, name)`, `deletePlaylist(id)`, `duplicatePlaylist(id)`, `addSongToPlaylist(playlistId, songId)`, `removeSongFromPlaylist`, `reorderPlaylist(playlistId, List<String> songIds)`, `listPlaylists()`, `getPlaylistWithSongs(id)`, `watchHistory()` (Realtime or stream of query, newest first, grouped by day in UI), `recordPlayback(songId, msPlayed, completed)` (calls `record_listening` when a track finishes or is skipped past 50%).
- `LibraryScreen`: tabs/sections for Favourites, Playlists, Recently played, Downloads (from Task 19). Empty states explain what to do ("Tap the heart on a song to save it here"). Create-playlist sheet, rename, delete with confirmation, duplicate, reorder via drag handles, add-to-playlist from song menus.

- [ ] **Step 1: Write failing tests:** toggle favourite inserts then deletes; `reorderPlaylist` writes sequential `position` values 0..n-1; history groups 23:50 yesterday and 00:10 today under different headers; deleting a playlist removes its `playlist_songs` (cascade verified against local stack or mocked RPC); empty library shows the favourites empty state; duplicate playlist copies songs in order into a new playlist owned by the same user. **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5: Commit** — `feat(app): add favourites, playlists and listening history`

### Task 19: Basic offline downloads

**Files:**
- Create: `app/lib/services/download_service.dart`, `app/lib/data/repositories/download_repository.dart`, `app/lib/features/library/downloads_screen.dart`, `app/lib/data/models/download.dart`
- Test: `app/test/download_service_test.dart`

**Interfaces:**
- `DownloadService`: `enqueue(song, quality)` — inserts `downloads` row `pending` → `downloading`; fetches a signed playback URL via `playback-url`, downloads with `dio` to `${appDocuments}/peach_music/{assetId}.{ext}` with progress callbacks, supports pause/resume (HTTP Range via `dio` `resume`… if range is unsupported, restart) and cancel; verifies file size equals `Content-Length`; sets `completed` with `localPath` and `sizeBytes`; Wi-Fi-only guard reads `user_preferences.downloads_wifi_only` and checks `connectivity_plus`; when offline, `playSong` prefers a completed local file. `removeDownload(id)` deletes the file and row. `clearAll(exceptFavorites: false)`.
- `DownloadsScreen`: total size, free storage (`path_provider` disk space API or platform channel), per-item delete, clear all, pause/resume buttons. Clearly labelled "On this device" to separate from cloud availability.
- Download quality choice: only offers `original` when the asset is lossless; otherwise shows the stored quality and states download uses the stored source. Never label it lossless for MP3.

- [ ] **Step 1: Write failing tests:** a fake HTTP client serving 1 MB: progress reaches 100%, file exists, row `completed` with correct size; paused download resumes from the offset and final bytes equal the source; Wi-Fi-only preference with a mocked mobile connection fails with a clear message and leaves the row `pending`; an MP3 asset's quality options do not contain the word "lossless"; offline playback picks the local path and does not call `playback-url`. **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5: Commit** — `feat(app): add offline downloads with resume and storage controls`

### Task 20: Home screen from real data

**Files:**
- Modify: `app/lib/features/home/home_screen.dart`
- Create: `app/lib/features/home/home_controller.dart`
- Test: `app/test/home_controller_test.dart`

**Interfaces:**
- `HomeController extends AsyncNotifier<HomeState>` — `HomeState { greeting, continueListening, recentlyAdded, yourPlaylists, becauseYouListenedTo: {artistName, songs}?, newForYou }`. Data sources only: `listening_history` (continue listening, "Because you listened to X" ← the most-played artist in the user's history in the last 30 days, then catalogue songs by that artist), `recentCatalogue` (recently added), playlists (user's), and songs by artists the user follows or has played (new for you). Sections with no rows are hidden. No popularity numbers are shown anywhere.
- Greeting uses local time: "Good morning" before 12:00, "Good afternoon" before 17:00, else "Good evening".
- "Play" on a section plays its songs in order (optionally shuffled).

- [ ] **Step 1: Write failing tests:** new user with no history gets greeting + recently added only, no "Because you listened to"; user with history gets "Because you listened to <artist>" and songs by that artist; a section with an empty list is hidden; greeting boundaries 11:59/12:00/16:59/17:00 are correct. **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5: Commit** — `feat(app): build data-driven home screen`

### Task 21: App icon, splash and Android release build

**Files:**
- Create: `app/assets/icon/icon.png` (1024×1024 original peach mark, generated from the `PeachLogo` painter or exported SVG → PNG), `app/android/app/src/main/res/...` via `flutter_launcher_icons` and `flutter_native_splash` config in `pubspec.yaml`, `app/android/key.properties.example`, `docs/RELEASE.md`
- Modify: `app/android/app/build.gradle` (signing config reading `key.properties` when present), `app/android/app/src/main/AndroidManifest.xml` (INTERNET, FOREGROUND_SERVICE, FOREGROUND_SERVICE_MEDIA_PLAYBACK, POST_NOTIFICATIONS, WAKE_LOCK; no storage permission needed for app-private downloads)

- [ ] **Step 1:** Add dev dependencies `flutter_launcher_icons`, `flutter_native_splash`; configure adaptive icon background `#101014`, foreground the peach mark; splash background `#101014` with the mark. Run both generators.
- [ ] **Step 2:** Document in `docs/RELEASE.md`: keystore creation (`keytool -genkeypair ...`), `key.properties` (git-ignored), `flutter build apk --release --dart-define=SUPABASE_URL=... --dart-define=SUPABASE_ANON_KEY=...` (host machine with Android SDK), where the APK lands (`app/build/app/outputs/flutter-apk/app-release.apk`), and that no secret may be placed in the repo.
- [ ] **Step 3:** On the host machine: `cd app && flutter build apk --release ...` exits 0 and installs on an Android device/emulator with `adb install`. **Step 4: Commit** — `feat(app): add peach icon, splash and release signing setup`

---

## Subsystem D — Administration and MVP proof

### Task 22: Admin web app

**Files:**
- Create: `admin/pubspec.yaml`, `admin/lib/main.dart`, `admin/lib/{admin_gate.dart, dashboard_screen.dart, catalogue_screen.dart, jobs_screen.dart, users_screen.dart}`, `admin/lib/admin_repository.dart`
- Test: `admin/test/admin_gate_test.dart`

**Interfaces:**
- `AdminRepository` (same Supabase project, anon key, user JWT): `isAdmin()` → `select count(*) from admin_roles where user_id = auth.uid()`; `dashboard()` → counts of profiles, songs, artists, albums, audio assets, storage bytes (sum of `audio_assets.size_bytes` where status ready), jobs by status, failed jobs, most-streamed songs from `listening_history` (only aggregates over real rows; show "No data yet" otherwise); `listJobs(status, page)`, `retryJob(jobId)` → RPC `retry_acquisition_job(p_job_id)` (service-role-free path: allowed only for admins via `is_admin()`, sets a failed job with `retry_count < max_retries` back to its last successful status and clears `claimed_by`/`claimed_at` — add this RPC to a new migration `20261224000600_admin_rpc.sql` with a pgTAP test), `songs(page, query)`, `songAssets(songId)`, `duplicateCandidates()` (same `checksum_sha256` or same recording key) , `users(page)`, `setProviderEnabled(slug, bool)` (writes `acquisition_providers.is_enabled`; storage credentials are **not** entered here in the MVP — they stay in environment variables; the screen shows configured/missing status only).
- `AdminGate`: login form, then a check of `isAdmin()`; non-admins see "This area is for Peach Music staff" and no data. `JobsScreen`: job list with status filter, error detail, Retry button for failed jobs, auto-refresh via Realtime. `CatalogueScreen`: search, song detail, asset list (format, codec, size, checksum, storage key), duplicate candidates.

- [ ] **Step 1: Write failing tests:** non-admin user sees the staff-only message and no dashboard widgets; `retryJob` calls the RPC and the job row returns to the resumable status (pgTAP test in `supabase/tests/060_admin_rpc.sql`: non-admin call fails with `42501`, admin call succeeds, job already `completed` returns false). **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** `flutter analyze && flutter test` in `admin/` → PASS. **Step 5: Commit** — `feat(admin): add admin web app for dashboard, catalogue and job retry`

### Task 23: End-to-end MVP proof and handover

**Files:**
- Create: `docs/MVP_DEMO.md`, `scripts/mvp_demo.sh` (optional helper that only runs read queries and prints the state of a recording key)

- [ ] **Step 1:** On the deployed stack (Supabase project, R2 bucket, worker host, enabled provider): create two test users A and B. As A, search a track missing from the catalogue and request it. Watch the job move through the ten states in the admin Jobs screen or via SQL. Confirm: one object in R2 at `audio/original/{assetId}/{checksum}.mp3`; one `songs` row published; one `audio_assets` row `ready`; one `acquisition_jobs` row `completed`. Play as A (on device). As B, search the same track → it appears from the catalogue; play it. Confirm no second job, no second object, and the same `audio_assets.id` is used. Record the observed row ids and timestamps in `docs/MVP_DEMO.md`.
- [ ] **Step 2:** Run the negative checks by hand: request an unpublished song's playback URL with `curl` (expect 404), try `select * from playlists` as user B with B's JWT (expect only B's rows), call `playback-url` with a URL older than its lifetime (expect R2 to reject).
- [ ] **Step 3:** Write `docs/MVP_DEMO.md`: the demo result, the list of MVP items from spec §25 with status (done / not done), known gaps (e.g. discovery source results depend on the acquisition provider; Audius acquisition is limited to tracks that allow downloads; long-lived R2 copies need written approval from Audius), and the next-phase plan pointer.
- [ ] **Step 4: Commit** — `docs: record MVP demonstration results and known gaps`

---

## Deferred to later plans (explicitly not in the MVP)

Peach Flow, Peach Discover, New Music Radar, Smart Shuffle, Taste Controls, recommendation engine tuning, lyrics display and translations, Peach Identify, Peach Jam, collaborative playlists, Peach Wrapped/Monthly, sharing links, playlists cover images, profile pictures upload, notifications beyond in-app Realtime, download queue (album/playlist download), equaliser, beat-aware Peach Mix, provider settings UI for storage credentials (owner uses environment variables in the MVP). Each maps to spec phases 6–8 and gets its own plan after Task 23.

## Self-review notes

- **Spec coverage (MVP list, §25):** 1 auth → Task 14; 2 search → Tasks 6, 16; 3 metadata/artwork → Tasks 3, 6, 15; 4 catalogue lookup → Task 6; 5 acquisition → Tasks 4, 7, 8, 11, 12; 6 validation/storage → Tasks 10, 11; 7 duplicate detection → Tasks 3, 6, 11; 8 shared streaming → Tasks 7, 17; 9 full player → Task 17; 10 background playback → Task 17; 11 favourites → Task 18; 12 playlists → Task 18; 13 history → Task 18; 14 basic offline → Task 19; 15 basic admin → Task 22. Non-MVP sections are listed as deferred. Home (§5) is included as Task 20 because the app needs a first screen.
- **Naming:** `request_acquisition`, `claim_acquisition_job`, `advance_acquisition_job`, `publish_acquired_song`, `search_catalogue`, `record_listening`, `retry_acquisition_job` are used with the same names in tasks and tests. Worker types `AcquisitionProvider`, `ObjectStorage`, `ProbeResult`, `JobOutcome` are consistent across Tasks 8–12. Dart `AcquisitionStatus` values match the SQL check constraint.
- **Review Focus tests:** 1 → Task 4; 2 → Tasks 3, 9; 3 → Tasks 3, 6, 11; 4 → Tasks 7, 23; 5 → Tasks 11, 23; 6 → Task 5; 7 → Tasks 3, 22.
- **Resolved provider choice:** VidsSave has no programmatic interface and bars automated access (`docs/providers/vidssave.md`). Audius is selected (`docs/providers/provider-comparison.md`, `docs/providers/audius.md`). Open point for the owner: create the free API key at https://api.audius.co/plans and set `AUDIUS_API_KEY` as a worker secret, and ask Audius in writing (api@audius.co) whether long-lived copies in the shared R2 catalogue are permitted under its API Terms. The pipeline does not depend on that answer.
