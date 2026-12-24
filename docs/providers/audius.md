# Audius provider reference

Checked: 2026-12-24, against the live API and the official documents.
This is the only source for `worker/src/providers/audius.ts`.

## Base and authentication

- Base URL: `https://api.audius.co/v1`
- Auth: `Authorization: Bearer <AUDIUS_API_KEY>`. A key is optional for
  public tracks and required for tracks that list `allowed_api_keys`.
  Create a free key at https://api.audius.co/plans (10 requests/s,
  500,000 requests/month).
- Env: `AUDIUS_API_KEY` (worker only), `ACQUISITION_PROVIDER=audius`.
- Allowed source hosts for the `request-acquisition` Edge Function:
  `audius.co`, `www.audius.co`.

## Endpoints used by the adapter

| Step | Request | Result seen on 2026-12-24 |
|---|---|---|
| Resolve a source URL | `GET /resolve?url=<encoded https://audius.co/...>` | `302`, `Location: /v1/tracks/<id>` for a track; other paths (`/v1/users/...`, `/v1/playlists/...`) mean the URL is not a track |
| Track metadata and flags | `GET /tracks/{track_id}` | `200` JSON object in `data` |
| Download file | `GET /tracks/{track_id}/download` | `302` to a signed file URL with `filename` and `signature` query values; follow the redirect; supports `Range` (`206`) |
| Stream file | `GET /tracks/{track_id}/stream` | `302` to a signed file URL; do not use for acquisition |

Do not pass `original=true` unless needed. A track may deliver WAV, MP3 or
another format. The media probe in Task 9 accepts `mp3`, `m4a`/`mp4`, `flac`,
`ogg`, `opus` and `wav`, so the download content type must be checked with
ffprobe, not trusted from the header.

## Track fields the adapter must check

From `GET /tracks/{id}` (seen live):

- `id` (string): provider track id.
- `title`, `duration` (seconds), `permalink`, `artwork`, `genre`, `mood`.
- `user.name` (or `user.handle`): artist name for credit.
- `is_streamable` (boolean), `is_stream_gated` (boolean).
- `is_downloadable` (boolean), `is_download_gated` (boolean).
- `is_available` (boolean).
- `allowed_api_keys` (string[] or null).
- `license`, `copyright_line` (may be null).

Also read `docs.audius.co/api` fields `is_stream_gated`,
`download_conditions` and `is_available`; treat a missing boolean as `false`
where that is the safe value (`is_downloadable`, `is_streamable`,
`is_available`) and as gated where that is the safe value.

## Observed responses and errors

| Case | Status | Body |
|---|---|---|
| Unknown track id | `400` | `{"code":400,"error":"invalid trackId"}` |
| Track not downloadable | `404` | `{"code":404,"error":"track is not downloadable"}` |
| Track gated for stream | `403` | `{"code":403,"error":"track not streamable"}` |
| File range request | `206` | `audio/wave`, `Content-Range: bytes 0-1023/34673622` |

The error body is JSON with `code` (number) and `error` (string).
On `429`, wait and retry with backoff; the free plan limit is 10 requests/s.

## Adapter mapping (`AudiusProvider implements AcquisitionProvider`)

- `slug = 'audius'`; `allowedHosts = ['audius.co', 'www.audius.co']`.
- `submit({ sourceUrl, recordingKey, metadata })`:
  1. Resolve `sourceUrl` with `redirect: 'manual'`. Accept only a `302` whose
     `Location` matches `/v1/tracks/<id>` (absolute or relative). Any other
     target returns a failure with code `unsupported_source`.
  2. Fetch `GET /tracks/{id}`. Apply the flags check below. Return
     `{ providerJobId: id }`.
- `poll(providerJobId)`:
  1. Fetch `GET /tracks/{providerJobId}`.
  2. If the flags no longer pass, return `{ state: 'failed', code, detail }`.
  3. Otherwise return `{ state: 'ready', downloadUrl:
     'https://api.audius.co/v1/tracks/<id>/download' }`.
     Audius has no asynchronous job: a ready check is one request per poll.
     Do not poll in a tight loop (Task 11 polls with a delay and a timeout).
- `download(downloadUrl, signal)`:
  1. Accept only a URL whose origin is `https://api.audius.co` and whose path
     starts with `/v1/tracks/`. Reject anything else with
     `ProviderError('invalid_download_url')`. This blocks SSRF.
  2. `GET` with the bearer key if set, `redirect: 'follow'`, `signal`.
  3. On non-2xx, read the JSON error and throw
     `ProviderError(code, detail)`.
  4. Return `{ stream: response.body, contentType: response.headers.get('content-type') }`.

Flag check, in this order, with these error codes:

| Condition | Error code |
|---|---|
| track not found (`400 invalid trackId`) | `not_found` |
| `is_available === false` | `unavailable` |
| `is_streamable !== true` or `is_stream_gated === true` | `not_streamable` |
| `is_downloadable !== true` or `is_download_gated === true` | `not_downloadable` |
| `allowed_api_keys` is not null and does not include `AUDIUS_API_KEY` | `api_key_not_allowed` |
| `429` or 5xx after retries | `provider_unavailable` |

The worker must never try to bypass a gate: no wallet signature, no
alternate node URL, no use of the stream endpoint as a download.

## Metadata to store for the catalogue and for credit

- song: `title`, `duration` → `durationMs`, artist name (`user.name`),
  album or genre when present, artwork URL (`artwork['480x480']` or larger).
- credit and licence: `permalink` (full track URL), `license`,
  `copyright_line`, and the notice "Licensed under the Audius Open Music
  License" with a link to https://audius.org/en/open-music-license.pdf.
- OML section 1.5 requires the artist identification, a copyright notice, an
  OML notice and a link to the track for commercial use.

## Licence and policy limits

- OML (updated 2 July 2025) grants Music Players a royalty-free licence to
  reproduce, perform, distribute, transmit and stream tracks, with
  sublicensing. Attribution is required for commercial use.
- API Terms (updated 2 July 2025) allow only session-based caching of content,
  and it must become unavailable when the session ends. Ask Audius
  (api@audius.co) for written approval before keeping long-lived copies in R2.
  Until then, delete the R2 copy when a track is removed, hidden or fails the
  flag check.
- Artists can disable API access or downloads per track. Re-check flags on
  every playback refresh, not only at acquisition time.

## Official links

- API reference: https://docs.audius.co/api
- Download endpoint: https://docs.audius.co/developers/api/download-track
- Plans and keys: https://api.audius.co/plans
- API terms: https://audius.co/documents/ApiTerms.pdf
- Open Music License: https://audius.org/open-music-license.pdf
- Artist download controls: https://help.audius.co/product/editing-your-release
