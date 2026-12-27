// Import a SoundCloud playlist or album (16/12). Like the Spotify import, nothing is played from SoundCloud: the phone
// reads the public page of the playlist (soundcloud.com/<user>/sets/<name>) for its name, cover and songs, and every
// song is then looked up in ZYX's own catalogue (matchUpload below).
// The page carries the whole list of the playlist in its data block (window.__sc_hydration), but only the first few
// songs in full; the others are bare ids. Their titles are read the way the page itself reads them: its own track
// route (api-v2.soundcloud.com/tracks?ids=…), 50 ids a call, with the anonymous client id the same page carries.
// If SoundCloud refuses that, the import keeps the songs it has and says how many were left out.
import { log } from '../data/applog';
import type { Track } from '../data/mock';
import { toTrack, ytmusic } from './lazy';
import type { SpotifyList, SpotifyTrack } from './spotifyImport';
import type { Song } from './ytmusic';

// The desktop page: a phone User-Agent is sent to the mobile site, which is built differently
const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const PAGE = 50; // ids for each call of the track route

// soundcloud.com/<user>/sets/<name> (m. and www. too, a private link's /s-… kept), on.soundcloud.com/… short links
export function isSoundCloudLink(text: string): boolean {
  return /https?:\/\/(?:[a-z0-9-]+\.)?soundcloud\.com\/\S+/i.test(text) || /https?:\/\/soundcloud\.app\.goo\.gl\/\S+/i.test(text);
}
function pageUrl(text: string): string | null {
  const url = text.match(/https?:\/\/\S+/)?.[0]?.replace(/[)\]>.,]+$/, '');
  if (!url || !isSoundCloudLink(url)) return null;
  // the mobile site's address → the desktop one (same path)
  return url.replace(/^https?:\/\/(?:m|www)\.soundcloud\.com\//i, 'https://soundcloud.com/');
}

type ScUser = { username?: string };
type ScTrack = { id?: number; kind?: string; title?: string; duration?: number; full_duration?: number; artwork_url?: string | null; user?: ScUser; publisher_metadata?: { artist?: string } | null };
type ScPlaylist = { id?: number; kind?: string; title?: string; artwork_url?: string | null; is_album?: boolean; track_count?: number; tracks?: ScTrack[]; user?: ScUser };
export type ScPage = { playlist: ScPlaylist; clientId?: string };

// The page's data block: a list of { hydratable, data }. Its playlist entry is the playlist, apiClient the client id
export function parseSoundCloudPage(html: string): ScPage | null {
  const raw = html.match(/window\.__sc_hydration\s*=\s*(\[[\s\S]*?\]);\s*<\/script>/)?.[1];
  if (!raw) return null;
  let blocks: { hydratable?: string; data?: unknown }[];
  try {
    blocks = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(blocks)) return null;
  const playlist = blocks.find((b) => b?.hydratable === 'playlist')?.data as ScPlaylist | undefined;
  if (!playlist || !Array.isArray(playlist.tracks)) return null;
  const client = blocks.find((b) => b?.hydratable === 'apiClient')?.data as { id?: unknown } | undefined;
  return { playlist, clientId: typeof client?.id === 'string' && /^[A-Za-z0-9]{16,64}$/.test(client.id) ? client.id : undefined };
}

// SoundCloud has one title line and the uploader's name, and the line follows no rule: "Artist - Title",
// "Title - Remixer Remix", a whole medley, a file name ending in .mp3. The uploader is often a channel, and the artist
// field of an upload can hold anything (16/12: one held another song's name). So the line is kept whole as the title
// and matched as a whole (matchUpload); the uploader is only a hint.
export function toWanted(t: ScTrack): SpotifyTrack | null {
  const title = (t.title ?? '').replace(/\.(mp3|wav|m4a|flac)\s*$/i, '').replace(/\s+/g, ' ').trim();
  if (!title) return null;
  const uploader = (t.user?.username ?? '').trim();
  const ms = t.full_duration ?? t.duration ?? 0;
  return { title, artists: uploader ? [uploader] : [], duration: Math.round(ms / 1000) };
}

// ---------------- Matching an upload ----------------
// A Spotify track has a clean title and artist, and is looked up among YouTube Music's songs. A SoundCloud upload is
// mostly a remix or a re-upload that lives on YouTube as a video with much the same title line. So: search with the
// whole line among YouTube Music's songs and music videos and on plain YouTube, and keep the result whose title
// shares the most words with it, as long as it is that same version.
const plain = (x: string) =>
  x
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
// words that say nothing about which song it is
// ("original mix", "radio edit", "extended mix" are the same recording at another length)
const FILLER = new Set(['official', 'mv', 'audio', 'video', 'lyrics', 'lyric', 'music', 'nhac', 'hot', 'trend', 'tiktok', 'tik', 'tok', 'full', 'hd', 'ft', 'feat', 'x', 'prod', 'free', 'download', 'dl', 'mp3', 'ver', 'version', 'the', 'a', 'va', 'vs', 'original', 'mix', 'edit', 'radio', 'extended', 'sc', 'com', 'www', 'ep', 'vol']);
// words that say which cut of the song it is: both sides have to agree on them
const CUTS = ['remix', 'mashup', 'cover', 'live', 'acoustic', 'instrumental', 'karaoke', 'beat', 'lofi', 'slowed', 'sped', 'nightcore', 'nonstop', 'mixtape'];
function wordsOf(x: string): string[] {
  return plain(x)
    .split(' ')
    .filter((w) => w.length > 0 && !FILLER.has(w) && !/^(19|20)\d\d$/.test(w));
}
// YouTube and SoundCloud lines often go on after the song: "Title (X Remix) - Artist ♫ a line of the lyrics",
// "… | Nhạc Hot TikTok". Only the part before that says which song it is
const headOf = (x: string) => x.split(/[♫♪|｜►▶•]|\/\//)[0].trim() || x;
// what an uploader adds to a line to sell it, in brackets or not: [FREE DOWNLOAD], *Free Download*, #FREEDOWNLOAD,
// (OUT NOW), [NOW ON SPOTIFY], [Buy Download], (Free download after 15 reposts); and a track number in front
const PROMO = /free\s*(download|dl)|out\s*now|now\s*on\s*\w+|buy|click|reposts?|download/i;
export function cleanLine(x: string): string {
  return x
    .replace(/[([（【][^()[\]（）【】]*[)\]）】]/g, (m) => (PROMO.test(m) ? ' ' : m))
    .replace(/[*"“”]+[^*"“”]*[*"“”]+/g, (m) => (PROMO.test(m) ? ' ' : m))
    .replace(/#?\s*free\s*(download|dl)\b|\bout\s*now\b!?|\*+/gi, ' ')
    .replace(/^\s*\d{1,2}[\s.)-]+(?=\D)/, '')
    .replace(/\s+/g, ' ')
    .trim();
}
// the line in its parts: split at dashes and brackets ("Nợ Nhau Một Lời", "AIR Remix", "Phúc Chinh")
const partsOf = (x: string) =>
  x
    .split(/\s[-–—]\s|[()[\]（）【】]/)
    .map((part) => wordsOf(part).filter((w) => !CUTS.includes(w)))
    .filter((part) => part.length > 0);
// who made the remix, when the line says so in a clear place: "(X Remix)", "[X Remix]" or "- X Remix"
const REMIX_NOISE = new Set(['official', 'ban', 'chuan', 'hot', 'dj', 'new', 'vip']);
function remixerOf(x: string): string[] {
  const m = x.match(/[([（【]\s*([^()[\]（）【】]{1,40}?)\s*remix\s*[)\]）】]/i) ?? x.match(/\s[-–—]\s*([^-–—()[\]|]{1,40}?)\s*remix\b/i);
  if (!m) return [];
  const w = wordsOf(m[1]).filter((t) => !REMIX_NOISE.has(t) && !CUTS.includes(t));
  return w.length <= 3 ? w : [];
}
export const UPLOAD_MIN = 0.62;
export function scoreUpload(want: SpotifyTrack, got: Song): number {
  const wLine = cleanLine(headOf(want.title));
  const gLine = headOf(got.title);
  const w = wordsOf(wLine);
  const cuts = new Set(w.filter((x) => CUTS.includes(x)));
  const names = w.filter((x) => !CUTS.includes(x));
  // (a guest named in brackets is not part of the name: "Home in Me (feat. Allanjames)")
  const gTitle = wordsOf(gLine.replace(/[([（【]\s*(feat|ft|with)\b[^()[\]（）【】]*[)\]）】]/gi, ' '));
  // everything the result says about itself: its whole title (the tags after a | can name the remixer), its
  // channel, and the channel's name written as one word ("BuiltByTitan")
  const gArtist = wordsOf(got.artist ?? '');
  const gAll = new Set([...wordsOf(got.title), ...gArtist, gArtist.join('')]);
  if (!names.length || !gTitle.length) return 0;
  // how much of the upload's line the result carries, and how much of the result's title is in the line
  const hit = names.filter((x) => gAll.has(x)).length;
  const carried = hit / names.length;
  const wantSet = new Set([...w, ...want.artists.flatMap((a) => wordsOf(a))]);
  const gNames = gTitle.filter((x) => !CUTS.includes(x));
  const backRaw = gNames.length ? gNames.filter((x) => wantSet.has(x)).length / gNames.length : 0;
  let back = backRaw;
  // the uploader's name on the result's side (its channel or its title): the same people put it up in both places
  const uploader = want.artists.flatMap((a) => wordsOf(a));
  const sameHands = uploader.length > 0 && uploader.every((x) => gAll.has(x));
  // one shared word is not a match, unless the line has only that one
  if (hit < Math.min(2, names.length)) return 0;
  // A whole part of three words or more that both lines have ("Chấp Niệm Trong Em") is the song's name: the result is
  // then not marked down for the extra words YouTube puts in a title. The upload's own extra words still have to be
  // there: they say whose version it is ("H2K cover", "OXI x H2O"), and another version is another recording
  // (Tyson, 16/12: better a song left out than a different remix)
  const whole = partsOf(wLine).some((part) => part.length >= 3 && part.every((x) => gAll.has(x))) || partsOf(gLine).some((part) => part.length >= 3 && part.every((x) => wantSet.has(x)));
  if (whole) back = Math.max(back, 0.6);
  let s = carried * 0.6 + back * 0.25;
  // length: close is a good sign; several times longer or shorter is another thing (a one hour nonstop, a short clip).
  // A SoundCloud length under a minute and a half is mostly a preview or a cut, and says nothing
  const timed = want.duration >= 90 && !!got.duration;
  if (timed) {
    const r = (got.duration as number) / want.duration;
    s += r > 0.93 && r < 1.07 ? 0.15 : r > 0.8 && r < 1.25 ? 0.1 : r > 0.5 && r < 2 ? 0.03 : -0.3;
  } else s += 0.05;
  // The same length to the second, and one line wholly inside the other: the same recording put up under another
  // line ("Retain & eXecutive Decision - Home In Me" and "Home in Me" by Retain, both 4:15). The rules on versions
  // below still hold
  const twin = timed && Math.abs((got.duration as number) - want.duration) <= 1 && (carried === 1 || (backRaw === 1 && carried >= 0.6));
  if (twin) s = Math.max(s, 0.85);
  let wrong = false;
  // a remix is not the original, and the other way round
  const gCuts = new Set(gTitle.filter((x) => CUTS.includes(x)));
  for (const c of CUTS) {
    if (cuts.has(c) === gCuts.has(c)) continue;
    // the original in place of its remix (or a karaoke, a live take, an hour of nonstop) is the wrong song. A result
    // that says whose remix it is, where the upload does not say "remix", is marked down only: uploads often name
    // the remixers and leave the word out ("Chấp Niệm Trong Em - OXI x H2O"); whether they are the same ones is
    // checked below
    if (c === 'remix' && !cuts.has(c) && remixerOf(gLine).length) s -= twin ? 0 : 0.1;
    else if (c === 'remix' || c === 'mashup' || c === 'nonstop' || c === 'karaoke' || c === 'live') wrong = true;
    else s -= twin ? 0 : 0.08;
  }
  // Who made the remix: the one the upload names has to be in the result ("AIR Remix" is not "DJ ThaoB Remix"), and
  // a result that names one for an upload that is no remix at all is somebody's remix of it
  const r1 = remixerOf(wLine);
  const r2 = remixerOf(gLine);
  if (r1.some((x) => !gAll.has(x))) wrong = true;
  if (!cuts.has('remix') && r2.some((x) => !wantSet.has(x))) wrong = true;
  if (wrong) return Math.min(s, 0.5) - 0.02;
  // most of the line's words have to be there: "Em Của Ngày Hôm Qua" is not "Em Của Quá Khứ". A long line (a medley,
  // a line with label and tags) may miss a few more. A twin is past this
  if (!twin && carried < (names.length >= 8 ? 0.6 : 0.75)) s = Math.min(s, 0.5);
  // A line of one or two words ("Fearless"), or a result whose title is mostly other words ("COUNTDOWN TO POWER! by
  // Pavel (for STRENGTH GAINS)"), shares its words with many songs: it needs the same length or the same uploader
  if (!twin && !sameHands && (names.length <= 2 || backRaw < 0.4)) s = Math.min(s, 0.5);
  return s;
}
function best(want: SpotifyTrack, songs: Song[]): { song: Song | null; score: number } {
  let song: Song | null = null;
  let score = -1;
  for (const g of songs.slice(0, 12)) {
    const sc = scoreUpload(want, g);
    if (sc > score) {
      song = g;
      score = sc;
    }
  }
  return { song, score };
}
const SURE = 0.9; // a result this close is the upload itself: no need to look further
export async function matchUpload(want: SpotifyTrack): Promise<Track | null> {
  // the search line: the upload's line up to where the lyrics or tags start, without bracket noise like
  // [FREE DOWNLOAD], cut to a length YouTube takes well
  const q = cleanLine(headOf(want.title)).slice(0, 110);
  // the same words without dashes and brackets: YouTube answers the two lines differently
  const q2 = q.replace(/[-–—()[\]（）【】|]+/g, ' ').replace(/\s+/g, ' ').trim();
  let top: { song: Song | null; score: number } = { song: null, score: -1 };
  const look = async (line: string, kind: 'song' | 'youtube') => {
    try {
      const r = await ytmusic().searchMusic(line, kind);
      // YouTube Music: its songs and its music videos (most remixes are there as videos). Plain YouTube: videos only
      const found = best(want, kind === 'song' ? [...r.songs.slice(0, 6), ...r.videos.slice(0, 8)] : r.videos);
      if (found.score > top.score) top = found;
    } catch (e) {
      if (!(e as { noResults?: boolean })?.noResults) log('error', `soundcloud import: ${kind} search failed for "${line}": ${String(e)}`);
    }
  };
  // Both catalogues are asked until one has the upload itself: YouTube Music first, then plain YouTube (uploads that
  // YouTube Music does not list), then both again with the second line
  await look(q, 'song');
  if (top.score < SURE) await look(q, 'youtube');
  if (top.score < UPLOAD_MIN && q2 && q2 !== q) {
    await look(q2, 'youtube');
    if (top.score < UPLOAD_MIN) await look(q2, 'song');
  }
  const found = top as { song: Song | null; score: number };
  if (found.song && found.score >= UPLOAD_MIN) {
    // a match that was not clear-cut goes to the log too, so a wrong one can be found and the rules tightened
    if (found.score < 0.8) log('music', `soundcloud import: close call ${found.score.toFixed(2)} · "${want.title}" (${want.duration}s) → "${found.song.title}" by ${found.song.artist} (${found.song.duration ?? '?'}s)`);
    return toTrack(found.song);
  }
  // what came closest goes to the log, so the bar and the word lists can be tuned on real cases
  log('music', `soundcloud import: no match for "${want.title}" (${want.duration}s) · closest ${found.song ? `"${found.song.title}" by ${found.song.artist} (${found.song.duration ?? '?'}s) ${found.score.toFixed(2)}` : 'nothing'}`);
  return null;
}

async function fetchTracks(ids: number[], clientId: string): Promise<{ got: Map<number, ScTrack>; refused?: number }> {
  const got = new Map<number, ScTrack>();
  for (let i = 0; i < ids.length; i += PAGE) {
    const part = ids.slice(i, i + PAGE);
    const res = await fetch(`https://api-v2.soundcloud.com/tracks?ids=${part.join(',')}&client_id=${clientId}`, { headers: { 'User-Agent': DESKTOP_UA, Accept: 'application/json', Origin: 'https://soundcloud.com', Referer: 'https://soundcloud.com/' } });
    if (!res.ok) {
      log('music', `soundcloud import: track route refused (${res.status}) after ${got.size}/${ids.length}`);
      return { got, refused: res.status };
    }
    const rows = (await res.json()) as ScTrack[];
    if (Array.isArray(rows)) for (const r of rows) if (typeof r?.id === 'number') got.set(r.id, r);
  }
  return { got };
}

export async function fetchSoundCloudList(text: string): Promise<SpotifyList | null> {
  const url = pageUrl(text.trim());
  if (!url) return null;
  const t0 = Date.now();
  const res = await fetch(url, { headers: { 'User-Agent': DESKTOP_UA, 'Accept-Language': 'en' } });
  if (!res.ok) {
    log('error', `soundcloud import: page ${res.status}`);
    return null;
  }
  const html = await res.text();
  const page = parseSoundCloudPage(html);
  if (!page) {
    // a song, a profile or a page in a shape we don't know: say what it was, so a new shape can be read next time
    const kinds = [...html.matchAll(/"hydratable":"([a-zA-Z]+)"/g)].map((m) => m[1]);
    log('music', `soundcloud import: no playlist on ${res.url} (${html.length} bytes) · blocks: ${[...new Set(kinds)].join(', ') || 'none'}`);
    return null;
  }
  const { playlist, clientId } = page;
  const rows = playlist.tracks ?? [];
  const bare = rows.filter((t) => !t.title && typeof t.id === 'number').map((t) => t.id as number);
  log('music', `soundcloud import: "${playlist.title}" lists ${rows.length}, ${rows.length - bare.length} in full, client id ${clientId ? 'yes' : 'no'}`);
  let more = new Map<number, ScTrack>();
  if (bare.length && clientId) {
    try {
      more = (await fetchTracks(bare, clientId)).got;
    } catch (e) {
      log('error', `soundcloud import: reading the other songs failed: ${String(e)}`);
    }
  }
  // the playlist's own order; a song SoundCloud did not give (private, removed, or refused) is left out
  const tracks: SpotifyTrack[] = [];
  let cover = playlist.artwork_url ?? undefined;
  for (const row of rows) {
    const t = row.title ? row : typeof row.id === 'number' ? more.get(row.id) : undefined;
    if (!t) continue;
    cover = cover ?? t.artwork_url ?? undefined;
    const want = toWanted(t);
    if (want) tracks.push(want);
  }
  const list: SpotifyList = {
    from: 'soundcloud',
    kind: playlist.is_album ? 'album' : 'playlist',
    id: String(playlist.id ?? ''),
    name: (playlist.title ?? '').trim() || 'SoundCloud',
    cover: cover?.replace(/-large\.(jpg|png)$/, '-t500x500.$1'),
    tracks,
    total: Math.max(playlist.track_count ?? 0, rows.length, tracks.length),
  };
  log('music', `soundcloud import: "${list.name}" ${tracks.length}/${list.total} songs in ${Date.now() - t0}ms`);
  return list;
}
