// Reads public YouTube / YouTube Music playlist and video pages to get a list
// of songs (title, artist, length). It never fetches audio.

export interface YouTubeTrack {
  video_id: string;
  title: string;
  artist: string;
  duration_ms: number | null;
}

export interface YouTubeSource {
  kind: "playlist" | "video";
  id: string;
  title: string;
  tracks: YouTubeTrack[];
}

export interface ParsedLink {
  kind: "playlist" | "video";
  id: string;
}

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const LIST_ID_RE = /^[A-Za-z0-9_-]{10,100}$/;
const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "www.youtu.be",
]);

/** Turns a YouTube or YouTube Music link into a playlist or video id. */
export function parseYouTubeLink(input: string): ParsedLink | null {
  const raw = (input ?? "").trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;

  if (host === "youtu.be" || host === "www.youtu.be") {
    const id = url.pathname.split("/").filter(Boolean)[0] ?? "";
    return VIDEO_ID_RE.test(id) ? { kind: "video", id } : null;
  }

  const list = url.searchParams.get("list") ?? "";
  const video = url.searchParams.get("v") ?? "";
  const path = url.pathname;

  // A watch link that sits in a playlist should import the playlist.
  if (path === "/playlist" || path === "/watch" || path.startsWith("/playlist")) {
    if (LIST_ID_RE.test(list)) return { kind: "playlist", id: list };
  }
  if (path.startsWith("/shorts/") || path.startsWith("/live/") || path.startsWith("/embed/")) {
    const id = path.split("/").filter(Boolean)[1] ?? "";
    if (LIST_ID_RE.test(list)) return { kind: "playlist", id: list };
    return VIDEO_ID_RE.test(id) ? { kind: "video", id } : null;
  }
  if (VIDEO_ID_RE.test(video)) return { kind: "video", id: video };
  if (LIST_ID_RE.test(list)) return { kind: "playlist", id: list };
  return null;
}

/** "3:45" or "1:02:03" to milliseconds; null when unreadable. */
export function parseLengthMs(text: string | null | undefined): number | null {
  if (!text) return null;
  const parts = text.trim().split(":");
  if (parts.length < 1 || parts.length > 3) return null;
  let seconds = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    seconds = seconds * 60 + Number(part);
  }
  return seconds > 0 ? seconds * 1000 : null;
}

function textOf(node: unknown): string {
  if (typeof node === "string") return node;
  if (!node || typeof node !== "object") return "";
  const obj = node as Record<string, unknown>;
  if (typeof obj.simpleText === "string") return obj.simpleText;
  if (typeof obj.content === "string") return obj.content;
  if (Array.isArray(obj.runs)) {
    return obj.runs
      .map((run) => (run && typeof run === "object" ? String((run as Record<string, unknown>).text ?? "") : ""))
      .join("")
      .trim();
  }
  return "";
}

function cleanArtist(name: string): string {
  return name.replace(/\s*-\s*Topic\s*$/i, "").trim();
}

/** Finds the ytInitialData JSON object inside a YouTube page. */
export function extractInitialData(html: string): unknown | null {
  const markers = ["ytInitialData = ", 'ytInitialData" = ', "ytInitialData"]; // ordered by specificity
  let start = -1;
  for (const marker of markers) {
    const at = html.indexOf(marker);
    if (at < 0) continue;
    const brace = html.indexOf("{", at + marker.length);
    if (brace >= 0 && (start < 0 || brace < start)) start = brace;
  }
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function titleFromRenderer(renderer: Record<string, unknown>): string {
  return textOf(renderer.title);
}

function rendererTrack(renderer: Record<string, unknown>): YouTubeTrack | null {
  const videoId = typeof renderer.videoId === "string" ? renderer.videoId : "";
  if (!VIDEO_ID_RE.test(videoId)) return null;
  const title = titleFromRenderer(renderer) || "Untitled";
  const byline = textOf(renderer.shortBylineText) || textOf(renderer.longBylineText) || textOf(renderer.ownerText);
  const duration = parseLengthMs(textOf(renderer.lengthText));
  return { video_id: videoId, title, artist: cleanArtist(byline), duration_ms: duration };
}

function lockupTrack(node: Record<string, unknown>): YouTubeTrack | null {
  const contentId = typeof node.contentId === "string" ? node.contentId : "";
  if (!VIDEO_ID_RE.test(contentId)) return null;
  const meta = (node.metadata ?? {}) as Record<string, unknown>;
  const lockupMeta = (meta.lockupMetadataViewModel ?? {}) as Record<string, unknown>;
  const title = textOf(lockupMeta.title) || "Untitled";
  let artist = "";
  const rows = (meta.metadataRows ?? (lockupMeta.metadata as Record<string, unknown> | undefined)?.contentMetadataViewModel) as
    | Record<string, unknown>
    | undefined;
  if (rows) {
    const list = (rows.metadataRows ?? []) as unknown[];
    for (const row of list) {
      const parts = (((row as Record<string, unknown>).metadataParts ?? []) as unknown[])
        .map((part) => textOf((part as Record<string, unknown>).text))
        .filter(Boolean);
      if (parts.length) {
        artist = parts[0];
        break;
      }
    }
  }
  let duration: number | null = null;
  const badges = (((node.thumbnail ?? {}) as Record<string, unknown>).thumbnailViewModel ?? {}) as Record<string, unknown>;
  const badgeList = ((((badges.overlays ?? []) as unknown[])[0] ?? {}) as Record<string, unknown>).thumbnailOverlayBadgeViewModel as
    | Record<string, unknown>
    | undefined;
  const badgeItems = (badgeList?.thumbnailBadges ?? []) as unknown[];
  for (const badge of badgeItems) {
    const text = textOf(((badge as Record<string, unknown>).thumbnailBadgeViewModel as Record<string, unknown> | undefined)?.text);
    const parsed = parseLengthMs(text);
    if (parsed != null) {
      duration = parsed;
      break;
    }
  }
  return { video_id: contentId, title, artist: cleanArtist(artist), duration_ms: duration };
}

function findPlaylistTitle(data: unknown): string {
  let found = "";
  const walk = (node: unknown) => {
    if (found || !node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    const obj = node as Record<string, unknown>;
    const meta = obj.playlistMetadataRenderer as Record<string, unknown> | undefined;
    if (meta && typeof meta.title === "string") {
      found = meta.title;
      return;
    }
    for (const key of Object.keys(obj)) walk(obj[key]);
  };
  walk(data);
  return found;
}

/** Reads the song list from a YouTube playlist page. */
export function parsePlaylistHtml(html: string, maxTracks = 100): { title: string; tracks: YouTubeTrack[] } {
  const data = extractInitialData(html);
  if (!data) return { title: "", tracks: [] };
  const title = findPlaylistTitle(data);
  const tracks: YouTubeTrack[] = [];
  const seen = new Set<string>();

  const add = (track: YouTubeTrack | null) => {
    if (!track || seen.has(track.video_id)) return;
    if (tracks.length >= maxTracks) return;
    seen.add(track.video_id);
    tracks.push(track);
  };

  const walk = (node: unknown) => {
    if (!node || typeof node !== "object" || tracks.length >= maxTracks) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    const video = obj.playlistVideoRenderer as Record<string, unknown> | undefined;
    if (video) {
      add(rendererTrack(video));
    }
    const lockup = obj.lockupViewModel as Record<string, unknown> | undefined;
    if (lockup) {
      add(lockupTrack(lockup));
    }
    for (const key of Object.keys(obj)) walk(obj[key]);
  };
  walk(data);
  return { title, tracks };
}

/** Title and uploader from a single video's oEmbed response. */
export function parseOEmbed(json: unknown): { title: string; artist: string } | null {
  if (!json || typeof json !== "object") return null;
  const obj = json as Record<string, unknown>;
  const title = typeof obj.title === "string" ? obj.title.trim() : "";
  if (!title) return null;
  const author = typeof obj.author_name === "string" ? obj.author_name.trim() : "";
  return { title, artist: cleanArtist(author) };
}
