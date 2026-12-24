// Handler for POST /functions/v1/playback-url.
// Returns a short-lived signed R2 URL only for published songs with a ready asset.

import { jsonResponse, preflight } from "../_shared/cors.ts";

export interface PlayableAsset {
  storageKey: string;
  format: string;
}

export interface PlaybackDeps {
  getUser(req: Request): Promise<{ userId: string; jwt: string } | null>;
  findPlayableAsset(songId: string, jwt: string): Promise<PlayableAsset | null>;
  signGetUrl(key: string, expiresSeconds: number, contentType?: string): Promise<string>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const PLAYBACK_URL_TTL_SECONDS = 300;

function contentTypeFor(format: string): string | undefined {
  switch (format.toLowerCase()) {
    case "mp3":
      return "audio/mpeg";
    case "m4a":
    case "mp4":
      return "audio/mp4";
    case "flac":
      return "audio/flac";
    case "ogg":
    case "opus":
      return "audio/ogg";
    case "wav":
      return "audio/wav";
    default:
      return undefined;
  }
}

export async function handlePlaybackUrl(req: Request, deps: PlaybackDeps): Promise<Response> {
  const options = preflight(req);
  if (options) return options;
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);

  const user = await deps.getUser(req);
  if (!user) return jsonResponse({ error: "unauthenticated" }, 401);

  let body: { song_id?: unknown };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "invalid_json" }, 400);
  }
  const songId = typeof body?.song_id === "string" ? body.song_id.trim() : "";
  if (!UUID_RE.test(songId)) return jsonResponse({ error: "invalid_song_id" }, 400);

  const asset = await deps.findPlayableAsset(songId, user.jwt);
  if (!asset) return jsonResponse({ error: "track_not_available" }, 404);

  let url: string;
  try {
    url = await deps.signGetUrl(
      asset.storageKey,
      PLAYBACK_URL_TTL_SECONDS,
      contentTypeFor(asset.format),
    );
  } catch {
    return jsonResponse({ error: "storage_unavailable" }, 503);
  }

  return jsonResponse({ url, expires_in_seconds: PLAYBACK_URL_TTL_SECONDS }, 200);
}
