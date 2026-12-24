# VidsSave provider investigation

Checked: 2026-12-24.

Reference page: https://vidssave.com/youtube-music-download-7fw.
That URL returned HTTP 403 to an automated fetch. The site home page
(https://vidssave.net/), the service description page (https://my.vidssave.com/about)
and the terms of service (https://vidssave.com/terms) were readable.

## Findings

- **Programmatic interface:** none. There is no public API, no developer
  documentation, no API keys and no machine-readable job or status endpoint.
  The site is a browser form: paste a link, pick a format, download the file.
  The terms name no API. No supported integration interface exists.
- **Accepted inputs:** one public URL from a supported platform (YouTube,
  YouTube Music, TikTok, Instagram, Facebook, X, Pinterest, Reddit, SoundCloud).
  No account and no social credentials. Private, deleted and paid content is
  not supported.
- **Output format:** platform-dependent. MP4 for video, MP3 for SoundCloud
  audio, JPG for photos. The page lists no lossless audio option and no stable
  quality guarantee.
- **File delivery:** the file goes from the source platform to the user's
  browser. VidsSave does not store files on its servers. There is no callback,
  no webhook and no server-to-server delivery.
- **Status handling and errors:** none. There is no job id, no polling
  endpoint and no error schema. The FAQ lists common failure causes only:
  private account, deleted post, disabled downloads, region lock.
- **Terms of service (https://vidssave.com/terms):**
  - Section 2.1: the service is for personal, non-commercial use only.
  - Section 4.3(b): automated systems, robots and scrapers are prohibited.
  - Section 4.3(g): commercial solicitation is prohibited.
  - Section 4.3(i): access must use only the means provided or authorised
    by VidsSave.
- **Third-party code:** a public GitHub project calls an undocumented endpoint
  and describes it as "reverse-engineered". That is not a supported interface.
  The plan and this investigation do not use it.

## Decision

VidsSave is **not** a valid acquisition provider for Peach Music. The site has
no supported programmatic interface, and its terms prohibit automated access
and commercial use. Do not scrape it and do not use a reverse-engineered
endpoint.

An authorised provider is selected in
[provider-comparison.md](provider-comparison.md): **Audius**.
The adapter reference is [audius.md](audius.md).
