// Handler for POST /functions/v1/import-playlist.
// Body: { url: string, limit?: number } -> 200 { source: { kind, id, title }, tracks: [...] }.
// It only reads public YouTube page metadata. No audio is downloaded.

import { jsonResponse, preflight } from "../_shared/cors.ts";
import { parseOEmbed, parsePlaylistHtml, parseYouTubeLink, type YouTubeTrack } from "../_shared/youtube.ts";

export interface ImportSource {
  kind: "playlist" | "video";
  id: string;
  title: string;
}

export interface ImportResult {
  source: ImportSource;
  tracks: YouTubeTrack[];
}

export interface ImportDeps {
  getUser(req: Request): Promise<{ userId: string; jwt: string } | null>;
  fetchImpl?: typeof fetch;
}

export const MAX_TRACKS = 100;
const FETCH_MS = 15000;
const PAGE_LIMIT = 8_000_000;

class SourceError extends Error {
  constructor(public readonly code: string, public readonly status: number) {
    super(code);
  }
}

async function fetchText(fetchImpl: typeof fetch, url: string, headers: Record<string, string>): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_MS);
  try {
    const res = await fetchImpl(url, { headers, signal: ctrl.signal, redirect: "follow" });
    if (!res.ok) throw new SourceError("source_unavailable", 502);
    const text = await res.text();
    if (text.length > PAGE_LIMIT) throw new SourceError("source_too_large", 502);
    return text;
  } catch (error) {
    if (error instanceof SourceError) throw error;
    throw new SourceError("source_unavailable", 502);
  } finally {
    clearTimeout(timer);
  }
}

const PAGE_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36",
  "Accept-Language": "en-US,en;q=0.9",
  "Cookie": "CONSENT=YES+cb; SOCS=CAI",
};

export async function handleImportPlaylist(req: Request, deps: ImportDeps): Promise<Response> {
  const options = preflight(req);
  if (options) return options;
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);

  const user = await deps.getUser(req);
  if (!user) return jsonResponse({ error: "unauthenticated" }, 401);

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return jsonResponse({ error: "invalid_json" }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "invalid_json" }, 400);
  }

  const url = typeof body.url === "string" ? body.url.trim() : "";
  const link = parseYouTubeLink(url);
  if (!link) return jsonResponse({ error: "invalid_youtube_link" }, 400);

  const rawLimit = typeof body.limit === "number" && Number.isFinite(body.limit) ? Math.trunc(body.limit) : MAX_TRACKS;
  const limit = Math.max(1, Math.min(rawLimit, MAX_TRACKS));
  const fetchImpl = deps.fetchImpl ?? fetch;

  try {
    if (link.kind === "video") {
      const watch = `https://www.youtube.com/watch?v=${link.id}`;
      const res = await fetchImpl(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(watch)}&format=json`,
        { headers: { Accept: "application/json" }, redirect: "follow" },
      );
      if (!res.ok) throw new SourceError("source_unavailable", 502);
      let json: unknown;
      try {
        json = await res.json();
      } catch {
        throw new SourceError("source_unavailable", 502);
      }
      const meta = parseOEmbed(json);
      if (!meta) throw new SourceError("source_unavailable", 502);
      const result: ImportResult = {
        source: { kind: "video", id: link.id, title: meta.title },
        tracks: [{ video_id: link.id, title: meta.title, artist: meta.artist, duration_ms: null }],
      };
      return jsonResponse(result);
    }

    const pageUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(link.id)}&hl=en`;
    const html = await fetchText(fetchImpl, pageUrl, PAGE_HEADERS);
    const parsed = parsePlaylistHtml(html, limit);
    if (parsed.tracks.length === 0) {
      return jsonResponse({ error: "playlist_empty" }, 422);
    }
    const result: ImportResult = {
      source: {
        kind: "playlist",
        id: link.id,
        title: parsed.title || "YouTube playlist",
      },
      tracks: parsed.tracks,
    };
    return jsonResponse(result);
  } catch (error) {
    if (error instanceof SourceError) {
      return jsonResponse({ error: error.code }, error.status);
    }
    return jsonResponse({ error: "source_unavailable" }, 502);
  }
}
