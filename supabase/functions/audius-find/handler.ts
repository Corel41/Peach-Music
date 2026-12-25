// Handler for POST /functions/v1/audius-find.
// Body: { title, artist?, duration_ms? } -> 200 { match: AudiusMatch | null }.
// It searches Audius and returns the best track that is public and allowed to
// download. The app then asks request-acquisition to add it to the catalogue.
// No audio passes through this function.

import { jsonResponse, preflight } from "../_shared/cors.ts";

export interface FindDeps {
  getUser(req: Request): Promise<{ userId: string; jwt: string } | null>;
  getEnabledProvider(): Promise<{ slug: string; allowedHosts: string[] } | null>;
  fetchImpl?: typeof fetch;
  apiKey?: string | null;
}

export interface AudiusTrack {
  id?: string;
  title?: string;
  duration?: number;
  permalink?: string;
  artwork?: Record<string, string> | null;
  user?: { name?: string; handle?: string } | null;
  is_streamable?: boolean;
  is_stream_gated?: boolean;
  is_downloadable?: boolean;
  is_download_gated?: boolean;
  is_available?: boolean;
  allowed_api_keys?: string[] | null;
}

export interface AudiusMatch {
  audius_id: string;
  source_url: string;
  title: string;
  artist: string;
  duration_ms: number | null;
  artwork_url: string | null;
}

const API_BASE = "https://api.audius.co/v1";
const APP_NAME = "PeachMusic";
const FETCH_MS = 12000;

function norm(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function tokens(value: string): string[] {
  return norm(value).split(" ").filter((t) => t.length > 1);
}

/** Word overlap of two names, 0..1. */
export function nameScore(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.length || !tb.length) return 0;
  if (norm(a) === norm(b)) return 1;
  const setB = new Set(tb);
  const hits = ta.filter((t) => setB.has(t)).length;
  return hits / Math.max(ta.length, tb.length);
}

/** Title score, 0..1. Smaller titles that are part of the other count as a match. */
export function titleScore(wanted: string, found: string): number {
  const w = norm(wanted);
  const f = norm(found);
  if (!w || !f) return 0;
  if (w === f) return 1;
  const shorter = w.length <= f.length ? w : f;
  const longer = w.length <= f.length ? f : w;
  if (shorter.length >= 4 && longer.includes(shorter)) {
    const ratio = shorter.length / longer.length;
    return ratio >= 0.5 ? 0.85 : 0.6;
  }
  return nameScore(wanted, found) * 0.8;
}

export function isAcquirable(track: AudiusTrack, apiKey: string): boolean {
  if (track.is_available !== true) return false;
  if (track.is_streamable !== true || track.is_stream_gated === true) return false;
  if (track.is_downloadable !== true || track.is_download_gated === true) return false;
  if (Array.isArray(track.allowed_api_keys) && track.allowed_api_keys.length > 0) {
    if (!apiKey || !track.allowed_api_keys.includes(apiKey)) return false;
  }
  return true;
}

function artistOf(track: AudiusTrack): string {
  return (track.user?.name ?? track.user?.handle ?? "").trim();
}

function sourceUrlOf(track: AudiusTrack): string | null {
  const permalink = (track.permalink ?? "").trim();
  if (!permalink) return null;
  if (/^https:\/\/[^/]*audius\.co\//i.test(permalink)) return permalink;
  if (permalink.startsWith("/")) return `https://audius.co${permalink}`;
  return null;
}

/** Picks the best Audius track for a song, or null. */
export function pickMatch(
  tracks: AudiusTrack[],
  wanted: { title: string; artist?: string; durationMs?: number | null },
  apiKey: string,
): AudiusMatch | null {
  let best: { score: number; track: AudiusTrack; match: AudiusMatch } | null = null;
  for (const track of tracks) {
    if (!track || typeof track.id !== "string" || !track.title) continue;
    if (!isAcquirable(track, apiKey)) continue;
    const sourceUrl = sourceUrlOf(track);
    if (!sourceUrl) continue;

    const tScore = titleScore(wanted.title, track.title);
    if (tScore < 0.6) continue;
    const artistWanted = (wanted.artist ?? "").trim();
    const aScore = artistWanted ? nameScore(artistWanted, artistOf(track)) : 0.5;
    // If an artist is given, the track must share at least one name word with it.
    if (artistWanted && aScore < 0.5) continue;

    let score = tScore * 0.65 + aScore * 0.35;
    const trackMs = typeof track.duration === "number" && track.duration > 0 ? track.duration * 1000 : null;
    if (wanted.durationMs && trackMs) {
      const diff = Math.abs(trackMs - wanted.durationMs);
      if (diff <= 5000) score += 0.15;
      else if (diff <= 20000) score += 0.05;
      else if (diff > 60000) score -= 0.2;
    }
    if (!best || score > best.score) {
      const artwork = track.artwork ?? null;
      const artworkUrl = artwork ? (artwork["480x480"] ?? artwork["150x150"] ?? artwork["1000x1000"] ?? null) : null;
      best = {
        score,
        track,
        match: {
          audius_id: track.id,
          source_url: sourceUrl,
          title: track.title.trim(),
          artist: artistOf(track),
          duration_ms: trackMs,
          artwork_url: artworkUrl ?? null,
        },
      };
    }
  }
  return best && best.score >= 0.55 ? best.match : null;
}

export async function handleAudiusFind(req: Request, deps: FindDeps): Promise<Response> {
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

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) return jsonResponse({ error: "title_required" }, 400);
  const artist = typeof body.artist === "string" ? body.artist.trim() : "";
  const durationMs =
    typeof body.duration_ms === "number" && Number.isFinite(body.duration_ms) && body.duration_ms > 0
      ? Math.trunc(body.duration_ms)
      : null;

  const provider = await deps.getEnabledProvider();
  if (!provider || provider.slug !== "audius") {
    return jsonResponse({ error: "provider_not_configured" }, 503);
  }
  const apiKey = (deps.apiKey ?? "").trim();
  const fetchImpl = deps.fetchImpl ?? fetch;

  const query = [title, artist].filter(Boolean).join(" ");
  const url = `${API_BASE}/tracks/search?query=${encodeURIComponent(query)}&limit=10&app_name=${APP_NAME}`;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_MS);
  try {
    const res = await fetchImpl(url, { headers, signal: ctrl.signal, redirect: "follow" });
    if (!res.ok) {
      return jsonResponse({ error: "provider_unavailable" }, res.status === 429 ? 503 : 502);
    }
    const json = (await res.json()) as { data?: unknown };
    const list = Array.isArray(json?.data) ? (json.data as AudiusTrack[]) : [];
    const match = pickMatch(list, { title, artist, durationMs }, apiKey);
    return jsonResponse({ match });
  } catch {
    return jsonResponse({ error: "provider_unavailable" }, 502);
  } finally {
    clearTimeout(timer);
  }
}
