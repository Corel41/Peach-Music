// POST /functions/v1/playback-url
// Body: { song_id: string } -> 200 { url, expires_in_seconds }.
// 401 unauthenticated, 400 bad song_id, 404 unpublished or no ready asset.

import { handlePlaybackUrl } from "./handler.ts";
import { createUserClient, getUser } from "../_shared/auth.ts";
import { signGetUrl } from "../_shared/r2.ts";

interface AssetRow {
  storage_key?: string;
  format?: string;
  status?: string;
}

interface SongRow {
  song_audio_links?: Array<{ audio_assets?: AssetRow | AssetRow[] | null }>;
}

// Queries with the user's JWT, so RLS hides unpublished songs and non-ready assets.
async function findPlayableAsset(songId: string, jwt: string) {
  const client = createUserClient(jwt);
  const { data, error } = await client
    .from("songs")
    .select("id, is_published, song_audio_links(audio_assets(storage_key, format, status))")
    .eq("id", songId)
    .eq("is_published", true)
    .maybeSingle();
  if (error || !data) return null;

  const row = data as unknown as SongRow;
  for (const link of row.song_audio_links ?? []) {
    const raw = link?.audio_assets;
    const asset = Array.isArray(raw) ? raw[0] : raw;
    if (asset && asset.status === "ready" && typeof asset.storage_key === "string") {
      return { storageKey: asset.storage_key, format: String(asset.format ?? "") };
    }
  }
  return null;
}

if (import.meta.main) {
  Deno.serve((req) =>
    handlePlaybackUrl(req, {
      getUser,
      findPlayableAsset,
      signGetUrl,
    })
  );
}
