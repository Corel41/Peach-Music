# Peach Music 🍑

**Tagline:** Your music. Your way.  
**Product concept:** Discover once. Store once. Stream everywhere.  
**Repository:** `Corel41/Peach-Music`  
**Initial platform:** Android (Flutter), with an architecture that can expand to iOS and web.

Peach Music is a modern music discovery and streaming platform built around a **shared central music catalogue**. When a user searches for a track, Peach Music checks whether the recording is already in its central library. If it is, the user can stream the existing stored audio. If it is missing, the backend creates an acquisition job, obtains an authorised audio asset through the configured acquisition provider, validates and stores it centrally, registers its metadata, and makes it available to the catalogue.

The defining idea is simple:

> **Discover once. Store once. Stream everywhere.**

This document is the product vision, design brief, technical architecture and implementation specification for the Peach Music MVP and its planned evolution.

---

## 1. Product vision

Peach Music should feel like a complete, polished consumer music application—not a basic downloader, a generic audio player or an admin dashboard.

Its priorities are:

1. A continually growing central music catalogue.
2. Fast search by song, artist and album.
3. Immediate playback when a track is already available.
4. A clear acquisition workflow for missing tracks.
5. Centralised audio storage and duplicate prevention.
6. Reliable background playback.
7. Personal music libraries and playlists.
8. Personalised discovery.
9. Efficient mobile-data use.
10. A distinctive, memorable Peach Music identity.

The initial audience includes everyday music listeners in Kenya and other African markets, with an architecture that can support international expansion.

### Product differentiation

Conventional streaming services generally present catalogues managed by the platform. Peach Music adds a user-driven catalogue-growth model: searches can result in new tracks being acquired and added to one shared library. Once a track is present, multiple users can stream the same central asset rather than creating individual cloud copies.

The catalogue and audio asset are separate concepts:

- A **song record** represents the track and its metadata.
- An **audio asset** represents a particular recording/file and its technical properties.
- Multiple song records or releases may refer to the same audio asset only when they genuinely represent the same recording.
- Different edits, remixes, live versions, remasters and recordings must remain distinguishable.

---

## 2. Competitive product research and feature inspiration

Peach Music should learn from the strongest capabilities of Apple Music, Spotify and Deezer while developing its own visual language and shared-library concept. Do not copy their interfaces or branding.

### Apple Music — presentation and listening experience

Product ideas worth studying:

- Lossless and high-resolution audio options where the source supports them.
- Dolby Atmos/spatial-audio presentation where supported.
- Real-time lyrics and lyric translation.
- Sing-style vocal controls where technically available.
- Curated editorial playlists and artist content.
- Personalised recommendations.
- Collaborative playlists.
- Automatic transitions and crossfade.
- Album-focused presentation and detailed credits.

Reference: [Apple Music](https://www.apple.com/apple-music/)

### Spotify — discovery and social listening

Product ideas worth studying:

- Discover Weekly.
- Release Radar.
- Daily mixes and personalised playlists.
- Daylist-style time- and mood-aware discovery.
- Smart Shuffle.
- AI DJ-style guided listening as a later experiment.
- Collaborative listening sessions.
- Shared playlists.
- Cross-device playback.
- Song/artist/album discovery and music-credit exploration.

References: [Spotify](https://www.spotify.com/) · [Spotify Features](https://www.spotify.com/premium/)

### Deezer — personalisation and interactive discovery

Product ideas worth studying:

- Flow: continuous personalised listening.
- SongCatcher-style music recognition.
- Listening statistics and annual recaps.
- Music quizzes and interactive discovery.
- Personalisation controls.
- HiFi playback where source quality supports it.
- Lyrics and playlist customisation.
- Music-library transfer as a future utility.

Reference: [Deezer](https://www.deezer.com/)

### Peach Music feature equivalents

| Peach Music feature | Inspiration | Planned behaviour |
|---|---|---|
| Peach Flow | Deezer Flow | Continuous personalised listening |
| Peach Discover | Spotify Discover Weekly | Weekly discovery playlist |
| New Music Radar | Spotify Release Radar | New music from followed artists |
| Peach Mix | Apple AutoMix / Spotify transitions | Crossfade and intelligent transitions |
| Live Lyrics | Apple Music / Deezer | Synchronized lyrics and translations |
| Peach Collab | Apple / Spotify | Collaborative playlists |
| Peach Jam | Spotify Jam | Synchronized group listening |
| Peach Identify | Deezer SongCatcher | Identify music playing nearby |
| Peach Wrapped | Spotify Wrapped / Deezer Year | Shareable listening recap |
| Taste Controls | Deezer / Spotify | User control over recommendations |
| Quality Selector | Apple / Deezer | Source-aware audio quality choices |

These are product inspirations, not all first-release requirements. Build the reliable catalogue, acquisition, storage and player foundation before advanced discovery or social features.

---

## 3. Brand identity and design system

### Brand personality

Peach Music should be:

- Youthful, modern and premium.
- Friendly and playful without looking childish.
- Technologically polished.
- Simple and comfortable for everyday use.
- Visually distinctive without excessive decoration.

The peach is the central brand symbol. Do not use a generic music-note logo.

### Colour palette

| Token | Colour | Usage |
|---|---|---|
| Peach Orange | `#FF9B79` | Primary actions and brand accents |
| Soft Peach | `#FFC3A9` | Secondary highlights |
| Deep Peach | `#F47759` | Pressed/active states |
| Background | `#101014` | Main dark background |
| Secondary Background | `#19191F` | Page sections |
| Elevated Surface | `#24242C` | Cards and sheets |
| Primary Text | `#FFFFFF` | Main text |
| Secondary Text | `#A4A4AE` | Supporting text |
| Muted Text | `#70707B` | Disabled/tertiary text |
| Success | `#69C995` | Success states |
| Error | `#F27777` | Error states |

Use artwork as the primary source of colour variation. Avoid excessive gradients, neon glow and colourful dashboard-style cards.

### Typography and components

Use a modern sans-serif typeface such as Inter or Manrope. Establish a clear hierarchy with bold page titles, medium section headings, compact metadata and readable body text.

Use:
- Rounded album artwork and cards.
- Consistent spacing and corner radii.
- Subtle transitions and playback animations.
- Bottom sheets for contextual actions.
- Skeleton loading states.
- Clear empty, offline and error states.
- Accessible touch targets and contrast.
- Responsive layouts for different Android screen sizes.

### Logo and application icon

Create an original peach-shaped mark that remains recognisable at small launcher sizes. Explore a minimal peach silhouette with a leaf and subtle audio/headphone detail. Do not imitate Apple's logo or another music service's icon.

---

## 4. Application navigation

Use four primary bottom-navigation destinations:

1. **Home**
2. **Search**
3. **Library**
4. **Profile**

Show a persistent mini-player above the bottom navigation whenever music is playing. It should include artwork, title, artist, play/pause and a subtle progress indicator. Tapping it opens the full Now Playing screen.

Keep navigation consistent throughout the application.

---

## 5. Home experience

Build a personalised home screen that changes with the user's listening activity.

Include:

- Contextual greeting (morning, afternoon or evening).
- Recently played songs, albums and playlists.
- Quick access to frequently used playlists.
- Recommended songs, artists and albums.
- Similar music and artist recommendations.
- Popular music globally.
- Popular music in Kenya and East Africa.
- Trending artists and tracks where reliable data exists.
- Recently added catalogue entries.
- Continue listening.
- Your daily mix.
- Because you listened to...
- New music for you.
- Discover something different.

Populate sections from real catalogue and user-activity data. Do not fabricate popularity figures or recommendations.

---

## 6. Music search and discovery

Search is a core feature and must be fast, forgiving and useful.

### Search capabilities

Support:
- Song title.
- Artist.
- Album.
- Partial title and artist matches.
- Search suggestions.
- Search history.
- Trending searches.
- Popular genres.
- Recently searched artists.

Search both the Peach Music catalogue and configured discovery sources. Search results should show artwork, title, artist, album where available, duration and a context menu.

### Track-selection workflow

When a user selects a track:

1. Identify the requested recording using available metadata and source identifiers.
2. Search the central Peach Music catalogue.
3. Check whether a matching audio asset exists.
4. If an asset exists, generate a playback URL and begin playback.
5. If it is missing, create or join an acquisition job.
6. Display an understandable progress state.
7. Receive and validate the resulting audio asset.
8. Extract and verify metadata.
9. Calculate a checksum and check for an identical existing asset.
10. Store the asset in central cloud storage.
11. Register its metadata and storage key in Supabase.
12. Publish the track in the shared catalogue.
13. Start playback.

Display clear states:
- Available.
- Finding music.
- Preparing audio.
- Adding to library.
- Ready to play.
- Acquisition failed.
- Retry available.

Users should not need to understand the backend process.

---

## 7. Acquisition provider and VidsSave reference

### Initial provider reference

Use the following page as the initial provider reference for evaluating and configuring the acquisition workflow:

**VidsSave — YouTube Music Downloader**  
https://vidssave.com/youtube-music-download-7fw

Keep acquisition-provider functionality isolated behind a backend adapter. The VidsSave page URL is a provider reference, not an assumed API endpoint. Inspect the provider's actual supported integration options and document its accepted inputs, output format, response behaviour, file delivery mechanism, status handling and error responses before implementation.

The acquisition service must be replaceable without rewriting the Flutter application or the shared catalogue.

### Acquisition architecture

Implement the following backend workflow for audio that the platform is authorised to acquire and distribute:

1. Receive a track acquisition request.
2. Resolve the source and recording identity.
3. Check for an existing catalogue asset.
4. Create or join a deduplicated acquisition job.
5. Submit the authorised source to the configured provider using its supported integration interface.
6. Receive the resulting audio file through the backend.
7. Validate the file and inspect its actual format.
8. Extract metadata and calculate a cryptographic checksum.
9. Check whether identical audio is already stored.
10. Upload the audio to the configured cloud-storage bucket.
11. Register the object key and audio metadata in Supabase.
12. Publish the track in the central catalogue.
13. Notify interested users that it is ready for playback.

Do not put provider credentials, storage secrets or privileged service keys in the Flutter application. Keep provider-specific code out of screens and widgets.

### Acquisition job states

Persist job state in Supabase. Use these states:

- `pending`
- `submitted`
- `acquiring`
- `received`
- `validating`
- `processing`
- `uploading`
- `registering`
- `completed`
- `failed`

Record retry count, error details and timestamps. A retry should resume from the last successful stage where practical rather than repeating the entire workflow.

### Concurrent requests

If multiple users request the same missing recording at the same time, consolidate them into one acquisition job. Track interested requests separately and notify all requesting users when the shared catalogue entry becomes available.

---

## 8. Central shared music library

This is Peach Music's defining technical feature.

### Shared catalogue

All users access the same central catalogue. A track acquired once becomes available to every user. Do not create separate cloud copies for individual accounts.

### Track identity and duplicate prevention

Use a combination of:
- Normalised title.
- Normalised artist.
- Album metadata.
- Duration.
- External source identifiers.
- Audio fingerprint where available.
- File checksum.

Do not identify recordings by title alone. Different edits, remixes, live versions, remasters and recordings must remain distinguishable.

Use two complementary checks:
- **Recording identity:** determines whether two catalogue entries represent the same recording.
- **File identity:** checksum determines whether two files are byte-identical.

### Audio asset metadata

Every stored asset should have:
- Unique asset ID.
- Song ID.
- Storage object key.
- File format and codec.
- File size.
- Duration.
- Bitrate and sample rate where available.
- Checksum.
- Processing status.
- Creation timestamp.

The song record and audio asset must be separate database entities.

### Shared playback

When another user requests an existing song:
- Retrieve the central catalogue entry.
- Locate its existing audio asset.
- Generate a secure playback URL.
- Stream the stored asset.
- Record the listening event.

Do not create a new acquisition job or upload another copy unnecessarily.

---

## 9. Cloud storage configuration

### Initial storage destination

Use **Cloudflare R2** as the initial central object-storage destination. Keep the storage layer compatible with S3-style object storage so another provider can be substituted later.

Cloudflare R2 reference: https://developers.cloudflare.com/r2/

The project owner will enter their own storage credentials during deployment. Build a secure configuration flow and never commit real credentials to the repository.

### Required backend environment variables

```env
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
R2_ENDPOINT=
R2_PUBLIC_BASE_URL=
```

`R2_PUBLIC_BASE_URL` is optional and should only be configured if a deliberate public-delivery setup is used. Prefer private storage and secure, time-limited playback URLs.

Store secrets in backend environment variables or a secrets manager. Never expose them in Flutter, client-side configuration, public database rows or logs.

### Storage organisation

Use a predictable object-key structure:

```text
peach-music/
├── audio/
│   ├── original/
│   └── processed/
├── artwork/
├── waveforms/
└── temporary/
```

Example object keys:

```text
audio/original/{asset_id}/{checksum}.mp3
audio/processed/{asset_id}/{rendition}.m4a
artwork/{song_id}/{image_hash}.jpg
```

Store object keys in the database rather than permanently hardcoding public URLs.

### Storage service responsibilities

Implement a backend storage service for:
- Uploading audio and artwork.
- Checking whether objects exist.
- Retrieving object metadata.
- Generating secure playback URLs.
- Supporting HTTP range requests for seeking.
- Handling interrupted and failed uploads.
- Cleaning up temporary files.
- Detecting orphaned objects.
- Monitoring storage consumption.
- Removing assets when appropriate.

The player must support seeking without downloading the entire file first.

### Owner configuration interface

Provide a secure configuration area for the owner to enter:
- Storage account ID.
- Access key.
- Secret key.
- Bucket name.
- Endpoint.
- Optional delivery domain.
- Acquisition-provider configuration.

After saving, do not reveal secret values again. Provide a connection test and a clear success or failure result. Never display secrets in logs.

---

## 10. Music player

Playback reliability is more important than decorative complexity.

### Mini-player

Show artwork, song title, artist, play/pause and progress. Keep it available across primary navigation screens.

### Full Now Playing screen

Display:
- Large album artwork.
- Song title and artist.
- Album information.
- Playback progress and elapsed/remaining time.
- Play/pause.
- Previous and next.
- Shuffle and repeat.
- Queue access.
- Favourite control.
- Context menu.

Use subtle artwork transitions and a clear visual hierarchy.

### Queue management

Support:
- View queue.
- Add to queue.
- Play next.
- Remove track.
- Reorder tracks.
- Clear queue.
- Save queue as playlist.

Preserve queue state when navigating between screens or reopening the application.

### Advanced playback

Implement:
- Background playback.
- Android notification controls.
- Lock-screen media controls.
- Headphone and Bluetooth controls.
- Audio focus and interruption handling.
- Playback-state persistence.
- Automatic next-track playback.
- Gapless playback where supported.
- Crossfade.
- Sleep timer.
- Playback speed where supported.

### AutoPlay

When a queue ends, suggest and optionally continue with similar music based on the user's preferences. Let users disable AutoPlay.

### Peach Mix

Create a transition feature inspired by Apple Music AutoMix and Spotify transitions:
- Configurable crossfade duration.
- Smooth track transitions.
- Optional beat-aware transitions in a later version.
- Ability to disable transitions.

Do not force transitions when the user prefers conventional playback.

---

## 11. Audio quality and data management

Give users control over quality and mobile-data consumption.

### Quality settings

Offer:
- Data Saver.
- Standard.
- High Quality.
- Original Quality.

Only advertise quality levels supported by the actual stored source. Do not label lossy source audio as lossless.

### Network preferences

Allow separate preferences for Wi-Fi streaming, mobile-data streaming and offline playback.

### Data Saver

When enabled:
- Prefer smaller compatible audio renditions.
- Avoid unnecessary artwork downloads.
- Reduce background requests.
- Avoid automatic high-quality streaming.
- Limit unnecessary preloading.

### Audio processing

The backend processing pipeline should:
- Validate file integrity.
- Read technical metadata.
- Extract duration.
- Detect codecs and formats.
- Record source quality.
- Generate compatible renditions when appropriate.
- Generate waveform metadata where useful.

Preserve the original asset where appropriate and record the relationship between originals and processed renditions.

---

## 12. Offline music

Allow users to download available tracks to their device for offline playback.

Support:
- Download song.
- Download album.
- Download playlist.
- Download queue.
- Download progress.
- Pause and resume.
- Remove download.
- Downloaded music library.
- Offline playback.

Clearly distinguish central cloud availability from a local device download.

Provide storage-management controls:
- Total downloaded size.
- Available device storage.
- Delete individual downloads.
- Clear all downloads.
- Download quality.
- Wi-Fi-only downloads.

---

## 13. Personal music library

Build a dedicated Library section.

### Favourites

Allow users to favourite songs, albums and artists.

### Playlists

Users should be able to:
- Create and rename playlists.
- Add descriptions and cover images.
- Add and remove songs.
- Reorder songs.
- Share playlists.
- Duplicate playlists.
- Delete playlists.

### Albums and artists

Display saved albums, followed artists and their catalogue entries.

### Listening history

Display recently played songs, albums and playlists, with useful date grouping.

### Pins and shortcuts

Allow users to pin favourite playlists, albums and artists to the top of their library.

---

## 14. Personalisation and discovery

### Peach Flow

Create a continuous personalised listening stream combining:
- Familiar favourites.
- Favourite artists.
- Similar artists.
- New discoveries.
- Different genres.
- Less frequently played favourites.

Allow listening directions such as Relax, Focus, Workout, Road Trip, Party, Love, Nostalgia, African Hits and Discover Something New.

### Peach Discover

Generate a weekly discovery playlist using listening behaviour, favourite artists, genres and skipped tracks.

### New Music Radar

Show new releases from followed and recommended artists.

### Smart Shuffle

Shuffle a playlist while optionally introducing compatible recommendations. Clearly distinguish original playlist tracks from suggested additions.

### Taste Controls

Allow users to:
- Choose favourite genres.
- Choose favourite artists.
- Select preferred moods.
- Request more like this.
- Request less like this.
- Exclude an artist.
- Hide a song.
- Reset recommendations.

### Recommendation engine

Start with transparent rules-based recommendations using:
- Listening history.
- Play counts.
- Completion rates.
- Likes and skips.
- Search activity.
- Favourite artists.
- Playlist additions.
- Genre preferences.

Introduce more advanced models only when they add measurable value. Avoid expensive AI dependencies in the first release.

---

## 15. Lyrics and music information

Build a lyrics experience with:
- Lyrics display.
- Synchronized highlighting when timing data exists.
- Current-line highlighting.
- Automatic scrolling.
- Full-screen lyrics.
- Translations where available.
- Pronunciation assistance where available.

Allow switching between artwork and lyrics views.

Display songwriters, producers, featured artists, album information, release year, genre and track number where reliable metadata exists. Never fabricate missing lyrics or credits.

---

## 16. Social and shared listening

### Collaborative playlists

Allow multiple users to join a shared playlist, add songs, remove songs where permitted, reorder tracks, react to songs and view contributors. Support invitation links.

### Peach Jam

Create a shared listening session inspired by Spotify Jam.

A host can create a session, invite friends, share an invitation link or QR code and control the queue.

Participants can join, view the current track, add songs to the shared queue and react to music.

Synchronise playback position and track changes between participants. Treat this as a later-phase feature after the core player is reliable.

### Sharing

Allow sharing songs, albums, artists, playlists and listening statistics. Shared links should open the relevant Peach Music destination.

---

## 17. Peach Identify

Create a music-recognition feature inspired by Deezer SongCatcher.

Allow users to identify music playing nearby using the device microphone.

Display the identified song, artist, album, artwork and duration. Allow the user to add the identified song to their library.

Use an appropriate music-recognition service. Handle microphone permission and recognition failures gracefully. This is a later-phase feature.

---

## 18. Peach Monthly and Peach Wrapped

### Personal statistics

Display:
- Total listening time.
- Most-played songs.
- Most-played artists.
- Favourite genres.
- Recently discovered artists.
- Listening trends.
- Most active listening periods.

### Peach Monthly

Generate monthly listening summaries.

### Peach Wrapped

Create an annual recap inspired by Spotify Wrapped and Deezer's annual recap:
- Top songs.
- Top artists.
- Top albums.
- Total minutes listened.
- Favourite genres.
- Discovery statistics.
- Listening personality.
- Shareable visual cards.

Use real listening data and make the presentation engaging.

---

## 19. Accounts and settings

Implement:
- Registration and login.
- Logout and password recovery.
- Profile editing.
- Profile picture.
- Display name and username.
- Listening preferences.
- Privacy settings.
- Notification preferences.

### Playback settings

- Audio quality.
- Crossfade.
- AutoPlay.
- Shuffle behaviour.
- Playback speed where supported.
- Equaliser where supported.

### Download settings

- Download quality.
- Wi-Fi-only downloads.
- Storage management.

### Appearance

- Dark mode.
- Light mode.
- System theme.
- Accent preferences.

### Notifications

- New music.
- Followed-artist releases.
- Playlist invitations.
- Listening-session invitations.

---

## 20. Administration

Build a separate, lightweight administration interface. Do not clutter the consumer application.

### Dashboard

Display:
- Total users.
- Total songs.
- Total artists and albums.
- Total audio assets.
- Storage consumption.
- Acquisition jobs.
- Failed jobs.
- Most-requested songs.
- Most-streamed songs.

### Catalogue management

- Browse songs.
- Edit metadata.
- View audio assets.
- Identify duplicates.
- Remove invalid entries.
- Inspect storage information.

### Acquisition monitoring

- Job queue.
- Processing status.
- Retry failed jobs.
- Error logs.
- Provider health.

### User management

- View users.
- Account status.
- Basic account controls.

### System management

- Provider configuration.
- Storage configuration.
- Processing configuration.
- System logs.
- Operational monitoring.

Protect administration functions with explicit roles and permissions.

---

## 21. Technical architecture

### Flutter mobile application

Use Flutter and Dart.

Recommended packages:
- `just_audio` for audio playback.
- `audio_service` for background playback and media controls.
- `audio_session` for audio focus.
- `cached_network_image` for artwork caching.
- Riverpod for state management.
- GoRouter for navigation.
- Supabase Flutter SDK for backend integration.

Select compatible, actively maintained package versions.

### Supabase backend

Use Supabase for:
- Authentication.
- PostgreSQL database.
- Row-level security.
- Realtime updates.
- Edge Functions.
- User data.

Use a dedicated background-processing service for long-running acquisition and audio-processing jobs. Do not run long-running jobs inside short-lived request handlers.

### Cloudflare R2

Use R2 for central audio files, artwork, generated renditions and other media assets.

Keep storage private by default and generate secure, time-limited playback URLs.

### External service adapters

Create independent adapters for:
- YouTube music discovery and metadata.
- Configured audio acquisition provider, initially VidsSave.
- Metadata providers.
- Lyrics providers.
- Music recognition.
- Recommendation services.

Keep the mobile application independent of provider-specific implementation details.

### Processing pipeline

The backend pipeline should follow this sequence:

```text
Search request
    ↓
Catalogue lookup
    ↓
Recording identity / duplicate check
    ↓
Acquisition job
    ↓
Audio reception
    ↓
File validation
    ↓
Metadata extraction
    ↓
Audio processing
    ↓
Cloud upload
    ↓
Database registration
    ↓
Catalogue publication
    ↓
Playback URL generation
```

Every stage must have a persistent status, timestamp and useful error state.

---

## 22. Database design

Design a normalised PostgreSQL schema with suitable indexes, foreign keys, unique constraints, timestamps and row-level security.

### Users and preferences

- `profiles`
- `user_preferences`
- `user_favorite_artists`
- `user_favorite_genres`

### Music catalogue

- `artists`
- `albums`
- `songs`
- `genres`
- `song_genres`
- `song_artists`
- `audio_assets`
- `song_lyrics`
- `song_credits`

### User library

- `favorites`
- `playlists`
- `playlist_songs`
- `playlist_collaborators`
- `followed_artists`
- `listening_history`
- `downloads`

### Acquisition and processing

- `acquisition_jobs`
- `acquisition_requests`
- `acquisition_providers`
- `processing_jobs`
- `audio_fingerprints`

### Social features

- `listening_sessions`
- `session_participants`
- `session_queue`
- `playlist_invitations`
- `song_reactions`

### Administration

- `admin_roles`
- `system_settings`
- `provider_logs`
- `system_events`

Personal library records must remain private to their owners, while the shared music catalogue is accessible to application users according to the intended access model.

---

## 23. Performance and reliability

Prioritise:
- Fast application startup.
- Fast search.
- Fast initial playback.
- Efficient audio streaming.
- HTTP range requests.
- Artwork caching.
- Pagination for large catalogues.
- Reliable background playback.
- Weak-network handling.
- Interrupted-download recovery.
- Acquisition retry handling.
- Concurrency control.
- Duplicate-job prevention.
- Minimal unnecessary database queries.
- Useful error messages.
- Structured logging and basic monitoring.

Keep the application lightweight for ordinary Android devices and mobile networks.

Avoid unnecessary microservices and excessive abstraction.

---

## 24. Development phases

### Phase 1 — Foundation
- Flutter project.
- Brand identity and design system.
- Navigation.
- Supabase integration.
- Authentication.
- Database foundation.
- Main screens.

### Phase 2 — Music discovery
- Search interface.
- YouTube discovery integration.
- Metadata handling.
- Central catalogue search.
- Song details.

### Phase 3 — Acquisition and shared storage
- Acquisition adapter.
- Job queue.
- Audio processing.
- R2 integration.
- Metadata extraction.
- Duplicate detection.
- Shared catalogue publication.

### Phase 4 — Playback
- Audio streaming.
- Mini-player.
- Full player.
- Queue.
- Background playback.
- Notification controls.
- Playback persistence.

### Phase 5 — Personal library
- Favourites.
- Playlists.
- Listening history.
- Albums and artists.
- User preferences.

### Phase 6 — Discovery
- Peach Flow.
- Peach Discover.
- Smart Shuffle.
- Personalised recommendations.
- New Music Radar.

### Phase 7 — Advanced features
- Offline music.
- Lyrics.
- Crossfade.
- Peach Jam.
- Collaborative playlists.
- Peach Wrapped.
- Peach Identify.

### Phase 8 — Release preparation
- Performance optimisation.
- Android permissions.
- Application icon.
- Splash screen.
- Release signing.
- APK generation.
- Android release build.

---

## 25. MVP definition

Do not attempt to implement every advanced feature before the core product works.

The first usable release must include:

1. Registration and login.
2. Music search.
3. Song metadata and artwork.
4. Central catalogue lookup.
5. Missing-track acquisition workflow.
6. Audio validation and central storage.
7. Duplicate detection.
8. Shared streaming.
9. Full music player.
10. Background playback.
11. Personal favourites.
12. Playlists.
13. Listening history.
14. Basic offline downloads.
15. Basic administration.

### Defining MVP demonstration

1. User A searches for a recording that is missing from the catalogue.
2. The backend creates an acquisition job.
3. The resulting audio asset is validated and stored in Cloudflare R2.
4. Supabase records its metadata and storage key.
5. User A streams the song.
6. User B searches for the same recording.
7. Peach Music finds the existing asset.
8. User B streams the same stored audio without another acquisition or duplicate upload.

**Success criterion:** One centrally stored audio asset, multiple independent listeners and no unnecessary duplicate acquisition.

---

## 26. Implementation rules

1. Build a real, functioning application, not static mockups.
2. Do not implement every advanced feature in the first release.
3. Prioritise acquisition, central storage, deduplication and playback.
4. Keep the acquisition provider replaceable.
5. Keep storage provider configuration secure and replaceable.
6. Keep the user interface independent of backend provider details.
7. Use reusable Flutter components.
8. Organise database migrations.
9. Never commit API keys, access keys, secrets or service-role credentials.
10. Implement proper loading, empty, offline and error states.
11. Do not fabricate catalogue entries, lyrics, credits or statistics.
12. Keep the application lightweight.
13. Maintain a consistent visual identity.
14. Build Android first.
15. Preserve an architecture that supports iOS and web clients.
16. Avoid unnecessary dependencies and microservices.
17. Do not overengineer the MVP.
18. Document required environment variables and external service setup.
19. Implement features end-to-end rather than presenting disconnected screens.
20. Deliver a working Android APK for installation and evaluation.

---

## 27. Final product standard

Peach Music should combine:

- Apple Music's visual polish and listening experience.
- Spotify's discovery and social-listening ideas.
- Deezer's personalisation and interactive discovery.
- Peach Music's own shared music catalogue and user-driven acquisition model.

The first release must prove the central shared-library experience. Advanced features should build on that foundation rather than delay it.

**PEACH MUSIC 🍑**  
**Discover more. Listen freely. Keep the music playing.**
