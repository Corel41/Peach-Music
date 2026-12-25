# Peach Music — MVP demo record and handover

## Status of the demo

**The two-user shared-catalogue demo has NOT been run on a deployed stack yet.**
This build environment has no Supabase project, no R2 bucket, no worker host, no
Audius key, no Flutter/Android SDK and no device. So no deployed row ids or
timestamps exist to record here.

What was verified in this environment:

| Area | Check | Result |
| --- | --- | --- |
| SQL migrations + pgTAP tests (000001–000006) | PGlite harness with a pgTAP shim (no Docker/Supabase CLI here) | PASS: 000 1/1, 010 22/22, 020 12/12, 030 22/22, 040 14/14, 050 25/25, 060 15/15 |
| Edge Functions (`playback-url`, `request-acquisition`) | Deno tests with injected dependencies | PASS: 12/12; `deno check` exit 0 |
| Worker (providers, identity, probe, storage, pipeline, reaper, polling loop) | `npm test` with real ffprobe and in-memory DB/storage fakes | PASS: 50/50; `tsc --noEmit` exit 0 |
| Flutter app (`app/`) | not run: no Flutter/Dart/Android SDK here | Code and tests written; `flutter analyze` / `flutter test` / APK build not run |
| Admin web app (`admin/`) | not run: no Flutter/Dart SDK here | Code and tests written; `flutter analyze` / `flutter test` not run |
| Live services (Supabase, R2, Audius, device) | not run | No credentials or linked project here |

`supabase db reset && supabase test db` on Docker and the manual R2 check in
`docs/SETUP.md` §7 still need a host that has them.

## How to run the demo on the deployed stack

Prerequisites: migrations applied, Edge Functions deployed, R2 bucket and worker
host configured, `audius` provider enabled in the admin app (or via SQL), two
test users A and B created, and the app installed on a device.

1. As user A, search for a track that is missing from the catalogue and request it
   (Search → "Request a track", or the SongSheet "Find this track" button).
2. Watch the job move through the ten states in the admin Jobs screen or with the
   helper script:

   ```bash
   DATABASE_URL='postgresql://...' RECORDING_KEY='<recording key>' scripts/mvp_demo.sh
   ```

3. Confirm after completion:
   - one object in R2 at `audio/original/{assetId}/{checksum}.mp3`
   - one `songs` row with `is_published = true`
   - one `audio_assets` row with `status = 'ready'`, `format = 'mp3'`, `is_lossless = false`
   - one `acquisition_jobs` row with `status = 'completed'`
4. Play the song as user A on the device.
5. As user B, search for the same track. It must appear from the catalogue (not as a
   discovery request). Play it.
6. Confirm: no second job for the recording key, no second object in R2, and both
   users stream the same `audio_assets.id`.

### Demo results (to be filled on the deployed stack)

| Item | Value |
| --- | --- |
| Date / operator | _not run_ |
| Recording key | _not run_ |
| Acquisition job id | _not run_ |
| Job created / completed at | _not run_ |
| Song id | _not run_ |
| Audio asset id | _not run_ |
| R2 object key | _not run_ |
| User A request time, first play time | _not run_ |
| User B first search hit, first play time | _not run_ |
| Second job for the same key? | _not run_ |
| Second R2 object? | _not run_ |

## Negative checks (run by hand after the demo)

1. **Unpublished song playback URL** — request a URL for an unpublished song and
   expect HTTP 404:

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' \
     -X POST "https://<project-ref>.supabase.co/functions/v1/playback-url" \
     -H "Authorization: Bearer <user-jwt>" -H "Content-Type: application/json" \
     -d '{"song_id":"<unpublished-song-id>"}'
   # expect: 404
   ```

2. **Private playlists** — read playlists as user B with B's JWT and expect only B's
   rows:

   ```bash
   curl -s "https://<project-ref>.supabase.co/rest/v1/playlists?select=id,owner_id" \
     -H "apikey: <anon-key>" -H "Authorization: Bearer <user-B-jwt>"
   # expect: only rows owned by B (or public playlists)
   ```

3. **Expired signed URL** — open a playback URL after its 300 s lifetime and expect
   R2 to reject it (HTTP 403).

Result of these checks on the deployed stack: _not run_.

## MVP items from spec §25

Status key: **Verified locally** = automated checks passed here (SQL/Deno/Node).
**Code written** = Dart code and tests exist but Flutter analyze/test/build were not run.

| # | Item | Status |
| --- | --- | --- |
| 1 | Authentication (sign up, sign in, reset, sign out) | Code written (App tasks 14); auth schema + trigger verified in SQL |
| 2 | Search shared catalogue | SQL RPC verified (050); app search code written (Task 16) |
| 3 | Song metadata and artwork | Metadata schema/RPC verified; **artwork not downloaded** (known gap below) |
| 4 | Catalogue lookup before acquisition | Verified in SQL (050: published song returns existing song; no new job) |
| 5 | Acquisition from Audius | Worker pipeline + Edge Function verified locally; live Audius not run |
| 6 | Validation and storage (dedup, R2 object) | Worker verified locally (dedup by checksum, object key, probe); live R2 not run |
| 7 | Duplicate detection | Verified locally in SQL (020/050) and worker tests |
| 8 | Shared streaming (signed URL) | Edge Function verified locally; not deployed |
| 9 | Full player (queue, repeat, shuffle, seek, speed) | Code written (Task 17) |
| 10 | Background playback and notification | Code written (Task 17) |
| 11 | Favourites | SQL verified (040); app code written (Task 18) |
| 12 | Playlists | SQL verified (040); app code written (Task 18) |
| 13 | Listening history | SQL verified (040/050); app code written (Task 18) |
| 14 | Basic offline downloads | App code written (Task 19); not run |
| 15 | Basic admin (dashboard, jobs, retry, catalogue, users) | Admin RPC verified (060); admin app code written (Task 22) |

## Features added after the MVP (v0.0.10)

| Feature | What it does | Status |
|---|---|---|
| YouTube playlist import (`/import`) | Reads a public YouTube link, matches songs to the catalogue, finds missing songs on Audius and requests them. No audio is copied from YouTube | Functions: Deno tests pass (fixtures only). App code written; not compiled here |
| Lyrics in Now Playing | LRCLIB lyrics. Synced lines follow playback | App code written; parsing tested in `app/test/lyrics_parse_test.dart` (not run here) |
| My requests (`/requests`) | Request list with live job state, play ready songs, retry failed jobs | SQL function tested (070); app code written |
| My listening (`/stats`) | Listening totals, plays per day, top songs and artists | SQL function tested (070); app code written |
| Now Playing polish | Soft peach glow behind the artwork, Lyrics button | App code written; not viewed on a device |

## Known gaps

- **Deployed demo not run.** No deployed row ids or timestamps yet; the table above
  must be filled on the real stack.
- **Flutter code is not compiled here.** `app/` and `admin/` were written without a
  Flutter/Dart/Android SDK. Run `flutter pub get && flutter analyze && flutter test`
  in each, then build the APK per `docs/RELEASE.md`.
- **Supabase CLI/Docker not available here.** SQL was verified with PGlite and a
  pgTAP shim, not `supabase test db` on real Postgres. Run the real suite on the host.
- **Edge Functions not deployed and live R2 check not run.** Do both per `docs/SETUP.md`.
  `import-playlist` and `audius-find` are new and not deployed or called live yet.
- **Audius approval is open.** The owner should ask Audius in writing
  (api@audius.co) whether long-lived copies in the shared R2 catalogue are allowed
  under its API Terms. The pipeline does not depend on the answer. Audius
  acquisition only works for tracks that allow downloads; gated tracks are never
  bypassed.
- **Provider is disabled by default.** `audius` must be enabled in the admin app
  (or by SQL) and the worker needs `AUDIUS_API_KEY` for live acquisition.
- **Artwork is not downloaded.** `songs.artwork_key` stays null; the source artwork
  URL is kept in `external_ids`. The app shows the peach placeholder.
- **Icon/splash generators not run.** `flutter_launcher_icons` and
  `flutter_native_splash` are configured in `app/pubspec.yaml`, and the generated
  PNG/XML assets were produced by a local rasteriser instead. Re-run the generators
  per `docs/RELEASE.md` if you want the Flutter tooling's exact outputs.
- **Crossfade setting only.** 0–12 s crossfade is stored and shown; audible fading is
  not implemented. 0 means plain sequential playback.
- **Download "lossless" rule.** The client does not read `audio_assets.is_lossless` in
  the MVP, so downloads are labelled as the stored source and never "lossless".
- **Admin dashboard counts** read rows and count in Dart (MVP scale). Switch to count
  aggregates if tables grow.

## Next phase

The deferred list is at the end of `docs/superpowers/plans/2026-12-24-peach-music-mvp.md`:
Peach Flow, Peach Discover, New Music Radar, Smart Shuffle, Taste Controls,
recommendation tuning, lyrics display and translations, Peach Identify, Peach Jam,
collaborative playlists, Peach Wrapped/Monthly, sharing links, playlist covers,
profile picture upload, push notifications, download queue, equaliser, beat-aware
Peach Mix, and a storage-credential settings UI. Each maps to spec phases 6–8 and
gets its own plan after this MVP.
