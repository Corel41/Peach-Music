// Recording identity: normalised text and the recording key shared with the app.
// Keep this algorithm in parity with app/lib/core/recording_key.dart through
// shared/recording_key_vectors.json.

import { createHash } from "node:crypto";

export type RecordingVersion =
  | "original"
  | "remix"
  | "live"
  | "remaster"
  | "edit"
  | "acoustic";

const NOISE_PAREN =
  /[\(\[]\s*(official\s+(?:music\s+)?(?:video|audio)|lyrics?(?:\s+video)?|hd|hq|audio|video|visualizer|mv)\s*[\)\]]/gi;
const NOISE_SUFFIX =
  /\s*[-–—|]\s*(official\s+(?:music\s+)?(?:video|audio)|lyrics?|hd|hq|audio)\s*$/i;

// Lowercase, NFKD, strip diacritics, collapse whitespace, remove noise tags and
// redundant punctuation. "feat." stays in the title as plain words.
export function normalizeText(input: string): string {
  let text = input.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  text = text.replace(NOISE_PAREN, " ");
  text = text.replace(NOISE_SUFFIX, " ");
  text = text.replace(/['’`]/g, "");
  text = text.replace(/[^\p{L}\p{N}\s]/gu, " ");
  text = text.replace(/\s+/g, " ").trim();
  return text;
}

// Round to the nearest 2 seconds. A null or invalid duration is "unknown".
export function durationBucket(ms: number): string {
  if (!Number.isFinite(ms)) return "unknown";
  const rounded = Math.max(0, Math.round(ms / 2000) * 2);
  return `${rounded}s`;
}

export interface RecordingKeyInput {
  title: string;
  artistName: string;
  durationMs: number | null;
  version?: RecordingVersion;
  // Stored beside the key, never part of the hash: the same recording found from
  // two sources yields the same key.
  externalId?: string;
}

export function recordingKey(input: RecordingKeyInput): string {
  const bucket =
    input.durationMs === null || input.durationMs === undefined
      ? "unknown"
      : durationBucket(input.durationMs);
  const preimage = [
    normalizeText(input.title),
    normalizeText(input.artistName),
    bucket,
    input.version ?? "original",
  ].join("|");
  return createHash("sha256").update(preimage).digest("hex");
}
