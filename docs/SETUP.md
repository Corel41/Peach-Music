# Peach Music setup

This page lists the secrets, where each one goes, and the owner steps to create
the Supabase project and the Cloudflare R2 bucket.

Never commit real secrets. Files that match `.env*` are ignored by git, except
`.env.example` files. The Flutter app holds only `SUPABASE_URL` and
`SUPABASE_ANON_KEY`. It must never hold the service-role key, R2 keys or the
Audius key.

## Secret list

| Variable | Where it goes | Notes |
|---|---|---|
| `R2_ACCOUNT_ID` | Edge Function secrets and worker env | Cloudflare account id |
| `R2_ACCESS_KEY_ID` | Edge Function secrets and worker env | R2 API token access key |
| `R2_SECRET_ACCESS_KEY` | Edge Function secrets and worker env | R2 API token secret |
| `R2_BUCKET_NAME` | Edge Function secrets and worker env | Private media bucket, for example `peach-music-media` |
| `R2_ENDPOINT` | Edge Function secrets and worker env | `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` |
| `R2_PUBLIC_BASE_URL` | Worker env (optional) | Leave empty. Set it only for a deliberate public-delivery setup |
| `SUPABASE_URL` | Worker env and app build | Project URL; the app gets it with `--dart-define` |
| `SUPABASE_SERVICE_ROLE_KEY` | Worker env only | Full database access. Never put it in the app |
| `ACQUISITION_PROVIDER` | Worker env | Set to `audius` |
| `AUDIUS_API_KEY` | Worker env and Edge Function secrets | Free key from https://api.audius.co/plans. See [providers/audius.md](providers/audius.md). The `audius-find` function uses it for YouTube import lookups |
| `FFMPEG_PATH` | Worker env | Path to the `ffmpeg` program. `ffprobe` is expected next to it, or on `PATH` |
| `POLL_INTERVAL_MS` | Worker env | Delay between job claims. Start with `2000` |
| `SUPABASE_ANON_KEY` | App build only | Public client key; pass it with `--dart-define` |

"Edge Function secrets" means: Supabase dashboard, project, Edge Functions,
Secrets (or `supabase secrets set`). "Worker env" means `worker/.env` on your
machine and the host environment variables in deployment. See `.env.example`
and `worker/.env.example`.

## Tools

- Node.js 24 and npm for the worker.
- Supabase CLI and Docker for the local stack and database tests.
- `ffmpeg` and `ffprobe` for audio checks.
- Flutter and the Android SDK for the app and admin tasks (Tasks 13 and up).
- A Supabase account, a Cloudflare account with R2, and a free Audius API key.

## Owner steps

### 1. Create the Supabase project

1. Create a project in the Supabase dashboard. Note the project ref.
2. Open Project Settings, API. Copy the Project URL, the `anon` key and the
   `service_role` key. Keep the service-role key out of the app and out of git.
3. On your machine, link the repository to the project:

   ```bash
   supabase login
   supabase link --project-ref <your-project-ref>
   ```

4. Set the Edge Function secrets in the dashboard (Edge Functions, Secrets):
   `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
   `R2_BUCKET_NAME`, `R2_ENDPOINT`. Do not set the R2, Audius or service-role
   keys as app build values.

### 2. Run the local stack (optional, needs Docker)

The local configuration is in `supabase/config.toml`. It was written by hand
because this build machine has no Supabase CLI or Docker.

```bash
supabase start          # local API at http://127.0.0.1:54321
supabase status         # prints the local API URL and local keys
supabase db reset       # applies migrations in supabase/migrations/
supabase test db        # runs supabase/tests/*.sql (pgTAP)
```

`supabase/tests/000_setup.sql` is the first pgTAP test. It must pass before any
migration exists. Use the local keys from `supabase status` in `worker/.env`
for local development.

### 3. Create the Cloudflare R2 bucket

1. In the Cloudflare dashboard, open R2 and create a bucket, for example
   `peach-music-media`. Keep it private.
2. Create an R2 API token with Object Read and Write access for this bucket.
   Copy the access key id and the secret access key once.
3. Copy the account id from the R2 overview page.
4. The endpoint is `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`.
5. Leave `R2_PUBLIC_BASE_URL` empty. Playback uses time-limited signed URLs.

### 4. Create the Audius API key

1. Go to https://api.audius.co/plans and create a free key (10 requests/s,
   500,000 requests per month).
2. Put the key in the worker env as `AUDIUS_API_KEY`. Never put it in the app.
3. Read the policy limits in [providers/audius.md](providers/audius.md). Ask
   Audius (api@audius.co) in writing before you keep long-lived copies in R2.

### 5. Fill the worker environment

```bash
cp worker/.env.example worker/.env
# edit worker/.env with the values above
```

Install `ffmpeg` so that both `ffmpeg` and `ffprobe` are available. If
`ffmpeg` is not on `PATH`, set `FFMPEG_PATH` to its full path.

### 6. Build the Flutter app (later tasks)

Build and run with build-time values only:

```bash
flutter run \
  --dart-define=SUPABASE_URL=https://<project-ref>.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=<anon-key>
```

## Safety rules

- Do not commit a real secret, and do not put secrets in logs, error text,
  database rows or the Flutter app.
- If a key leaks, rotate it in the provider dashboard, then update the Edge
  Function secrets or the worker env.
- The Edge Functions answer playback and acquisition requests for signed-in
  users only. The worker uses the service-role key and runs outside the app.

### 7. R2 live check (manual)

The worker unit tests sign R2 URLs offline with fake keys. To check the real
bucket, fill the `R2_*` values in `worker/.env` and run this smoke test from
`worker/`. It writes one temporary object, reads its size, prints a signed URL,
and deletes the object. It never prints a credential.

```bash
cd worker
node --env-file=.env --input-type=module -e "import { loadConfig } from './src/config.ts'; import { R2Storage } from './src/storage/r2_storage.ts'; const c = loadConfig(process.env); const s = new R2Storage(c.r2); const key = 'temporary/smoke/' + Date.now(); await s.putObject(key, new TextEncoder().encode('ok'), 'text/plain'); console.log(await s.headObject(key)); console.log(await s.signGetUrl(key, 60)); await s.deleteObject(key); console.log('deleted');"
```

Expected: `{ exists: true, sizeBytes: 2 }`, a URL on your `R2_ENDPOINT` with
`X-Amz-Expires=60`, then `deleted`.

### 8. Deploy the YouTube import functions

The import feature adds two Edge Functions and one migration:

- `import-playlist` reads the public song list from a YouTube or YouTube Music
  link. It returns the link kind, title and songs. It does not download audio.
- `audius-find` searches Audius for a missing song and returns a public,
  downloadable match with its `audius.co` link. The worker's existing gate
  checks still apply when the song is requested.
- `20261225000100_requests_and_stats.sql` adds the `my_acquisition_requests`
  and `listening_stats` database functions for the My requests and My listening
  pages.

```bash
supabase db push
supabase functions deploy playback-url request-acquisition import-playlist audius-find
supabase secrets set AUDIUS_API_KEY=<your-audius-key>
```

No Edge Function needs a new secret for YouTube import. The app still holds
only `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Lyrics come from LRCLIB, which
needs no key.
