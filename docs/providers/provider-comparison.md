# Acquisition provider comparison

Checked: 2026-12-24. Sources are linked in each row.

Peach Music needs a provider that meets these conditions:

1. A supported programmatic interface: documented endpoints, status and errors.
2. Audio delivery the backend can receive: a file stream or a direct download URL.
3. Permission to play the audio to users of a music app.
4. Permission to keep the audio in the shared central catalogue (Cloudflare R2).
5. A workable cost and quota for an MVP.

VidsSave fails condition 1 and 3 (see [vidssave.md](vidssave.md)).

## Candidates

| | Audius | Jamendo | Internet Archive | Free To Use |
|---|---|---|---|---|
| Interface | REST v1, OpenAPI spec; API key for higher limits and key-restricted tracks | REST v3 with `client_id` | `advancedsearch` + `metadata` JSON + direct file URLs; no key | Public REST API with OpenAPI spec; no key |
| Audio endpoint | `GET /tracks/{id}/download` and `/stream`, both `302` to a signed file URL | `audio` (stream) and `audiodownload` (download) fields | File URLs in item metadata | Stream and download URLs |
| Rights | Uploading artists; tracks are API-accessible by default; Open Music License (OML) grants Music Players a license to reproduce and distribute | Per-track Creative Commons; download only if `audiodownload_allowed` is true | Per-item CC or public domain; must check each item | Free To Use License; free use is non-commercial user content with attribution |
| Central storage | OML grants reproduction and distribution; API Terms limit copies to "session-based caching" | API Terms: apps must not be built to cache content or give offline access | CC/PD licence allows storage and redistribution, subject to item conditions | Licence bars sharing files as standalone downloads |
| Cost and quota | Free: 10 requests/s, 500,000/month | Free API: non-commercial only, 35,000 requests/month; commercial use needs a quote | Free | Free tier is non-commercial UGC; an app needs the Commercial Plan (paid) |
| Catalogue fit | Large artist-uploaded music catalogue, track search and resolve | Independent CC music | Mixed public-domain and CC recordings, uneven metadata | Royalty-free background music, not a general music catalogue |
| Main limit | Download only when the artist enables it; gating flags must be checked; persistent storage needs written approval from Audius | Free API is non-commercial; no-caching clause; ask Jamendo for a paid plan | Licence and quality vary per item; no job model | Licence model does not fit a streaming catalogue |

Sources:
- Audius: https://docs.audius.co/api , https://api.audius.co/plans ,
  https://audius.co/documents/ApiTerms.pdf , https://audius.org/open-music-license.pdf ,
  https://help.audius.co/product/editing-your-release
- Jamendo: https://developer.jamendo.com/v3.0/tracks ,
  https://devportal.jamendo.com/api_terms_of_use , https://developer.jamendo.com/v3.0
- Internet Archive: https://help.archive.org/help/rights
- Free To Use: https://freetouse.com/license ,
  https://api.freetouse.com/v3/openapi.json ,
  https://freetouse.com/blog/royalty-free-music-api-for-the-apps-you-build

## Recommendation: Audius

Audius is the best fit for the MVP:

- It has a documented public API with a real download endpoint, a stream
  endpoint, track metadata, search and URL resolution.
- Its Open Music License grants apps classed as "Music Players" the right to
  reproduce, distribute, transmit and stream tracks. It is not limited to
  non-commercial use. Attribution is required for commercial use.
- The free plan has no commercial restriction: 10 requests/s and 500,000
  requests per month.
- It is built on artist uploads, so the catalogue is real music with artist
  names and track pages that the app can credit.

### Conditions before production

1. **Persistent copies need written approval.** The API Terms (section
   "Content and data protection", updated 2 July 2025) allow only
   "session-based caching" of content. The OML grants reproduction and
   distribution to Music Players, but the owner should ask Audius in writing
   (api@audius.co) whether copies held in the shared R2 catalogue are
   acceptable. Until the answer is yes, keep R2 copies only while the track is
   active, and delete the copy if the track is removed or hidden.
2. **Only acquire tracks that allow it.** The worker must require
   `is_downloadable: true`, `is_download_gated: false`, `is_streamable: true`,
   `is_stream_gated: false`, `is_available: true`, and an `allowed_api_keys`
   match when that field is not null. Most trending tracks are stream-gated or
   not downloadable; the worker must fail these jobs with a clear error code
   and must not bypass the gate.
3. **Credit the artist.** Store the artist name, track URL
   (`https://audius.co` + `permalink`), the OML notice and the copyright line
   when present. Show them in the app and keep them with the song record.
4. **API key.** Create a free key at https://api.audius.co/plans and set
   `AUDIUS_API_KEY` in the worker environment only. Never place it in the app.

Jamendo is the fallback if the owner wants a per-track CC licence model and
accepts a non-commercial MVP or a paid licence. Internet Archive can be a
second provider for public-domain recordings later.

The adapter contract is in [audius.md](audius.md).
