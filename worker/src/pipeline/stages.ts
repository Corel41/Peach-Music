// Pipeline stages for an acquisition job. Each stage moves the job through the
// spec state machine and records progress in job.metadata so a retry can resume.

import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import type { AssetPayload, JobRow, JobStatus, SongPayload, WorkerDb } from "../db.ts";
import { normalizeText } from "../identity.ts";
import { InvalidAudioError, isAllowedAudio, type ProbeResult } from "../media/probe.ts";
import {
  ProviderError,
  type AcquisitionProvider,
  type SongMetadata,
} from "../providers/provider.ts";
import {
  originalAudioKey,
  type AudioExtension,
  type ObjectStorage,
} from "../storage/object_storage.ts";

export type ProbeFn = (
  filePath: string,
  opts: { ffprobePath: string; ffmpegPath?: string },
) => Promise<ProbeResult>;

export interface PipelineDeps {
  provider: AcquisitionProvider;
  storage: ObjectStorage;
  db: WorkerDb;
  workDir: string;
  ffmpegPath: string;
  ffprobePath: string;
  pollIntervalMs: number;
  pollTimeoutMs: number;
  providerSlug: string;
  secretsToRedact?: string[];
  sleep?: (ms: number) => Promise<void>;
  probe?: ProbeFn;
}

export type Progress = "submitted" | "received" | "validated" | "uploaded";

export class AcquisitionFailedError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, detail: string, retryable = true) {
    super(detail);
    this.name = "AcquisitionFailedError";
    this.code = code;
    this.retryable = retryable;
  }
}

export class UploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadError";
  }
}

export class PublishError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PublishError";
  }
}

export interface UploadedAsset {
  assetId: string;
  storageKey: string;
  reusesExisting: boolean;
}

const TRANSIENT_PROVIDER_CODES = new Set([
  "provider_unavailable",
  "provider_error",
  "download_failed",
  "download_aborted",
  "poll_timeout",
]);

function isTransientProviderCode(code: string): boolean {
  return TRANSIENT_PROVIDER_CODES.has(code);
}

// ---------------------------------------------------------------------------
// Progress helpers (shared with run_job and reaper)

export function progressOf(job: JobRow): string {
  const progress = job.metadata?.progress;
  return typeof progress === "string" ? progress : "";
}

const PROGRESS_RANK: Record<string, number> = {
  "": 0,
  submitted: 1,
  received: 2,
  validated: 3,
  uploaded: 4,
};

export function progressRank(progress: string): number {
  return PROGRESS_RANK[progress] ?? 0;
}

// The job status that matches the last completed stage. Retries and stale-claim
// resets move a job back to this status so the next claim resumes there.
export function resumeStatusForProgress(progress: string): JobStatus {
  switch (progress) {
    case "submitted":
      return "submitted";
    case "received":
      return "received";
    case "validated":
      return "processing";
    case "uploaded":
      return "uploading";
    default:
      return "pending";
  }
}

export function receivedFilePath(workDir: string, jobId: string): string {
  return path.join(workDir, "temporary", jobId, "source");
}

function applyAdvance(job: JobRow, to: JobStatus, patch: Record<string, unknown>): void {
  job.status = to;
  for (const [key, value] of Object.entries(patch)) {
    if (key === "metadata") {
      job.metadata = value as Record<string, unknown>;
    } else {
      (job as unknown as Record<string, unknown>)[key] = value;
    }
  }
}

async function advanceStage(
  db: WorkerDb,
  job: JobRow,
  to: JobStatus,
  patch: Record<string, unknown> = {},
): Promise<void> {
  const from = job.status;
  const moved = await db.advance(job.id, from, to, patch);
  if (!moved) {
    throw new Error(`job ${job.id} could not move from ${from} to ${to}`);
  }
  applyAdvance(job, to, patch);
}

// ---------------------------------------------------------------------------
// Metadata mapping

const VERSIONS = new Set(["original", "remix", "live", "remaster", "edit", "acoustic"]);

function readString(record: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") return value;
  }
  return undefined;
}

function readNumber(record: Record<string, unknown>, ...keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
      return Number(value);
    }
  }
  return null;
}

export function songMetadataFromJob(job: JobRow): SongMetadata {
  const meta = (job.source_metadata ?? {}) as Record<string, unknown>;
  const versionRaw = readString(meta, "version");
  const version =
    versionRaw && VERSIONS.has(versionRaw)
      ? (versionRaw as NonNullable<SongMetadata["version"]>)
      : undefined;
  return {
    title: readString(meta, "title"),
    artistName: readString(meta, "artistName", "artist_name", "artist"),
    albumTitle: readString(meta, "albumTitle", "album_title") ?? null,
    durationMs: readNumber(meta, "durationMs", "duration_ms"),
    version,
    externalId: readString(meta, "externalId", "external_id", "id"),
    artworkUrl: readString(meta, "artworkUrl", "artwork_url") ?? null,
    genre: readString(meta, "genre") ?? null,
    permalink: readString(meta, "permalink", "sourceUrl", "source_url") ?? job.source_url,
    license: readString(meta, "license") ?? null,
    copyrightLine: readString(meta, "copyrightLine", "copyright_line") ?? null,
  };
}

function extensionForFormat(format: string): AudioExtension {
  switch (format.toLowerCase()) {
    case "mp3":
      return "mp3";
    case "mp4":
    case "m4a":
      return "m4a";
    case "flac":
      return "flac";
    case "ogg":
    case "opus":
      return "ogg";
    case "wav":
      return "wav";
    default:
      throw new InvalidAudioError(`unsupported audio format: ${format}`);
  }
}

function contentTypeForFormat(format: string): string {
  switch (format.toLowerCase()) {
    case "mp3":
      return "audio/mpeg";
    case "mp4":
    case "m4a":
      return "audio/mp4";
    case "flac":
      return "audio/flac";
    case "ogg":
    case "opus":
      return "audio/ogg";
    case "wav":
      return "audio/wav";
    default:
      return "application/octet-stream";
  }
}

// Quality label reflects the stored source. Lossy audio is never labelled lossless.
function sourceQualityFor(probe: ProbeResult): "data_saver" | "standard" | "high" | "original" {
  if (probe.isLossless) return "original";
  if (probe.bitrateKbps !== null && probe.bitrateKbps >= 256) return "high";
  return "standard";
}

export function buildSongPayload(job: JobRow, probe: ProbeResult): SongPayload {
  const meta = songMetadataFromJob(job);
  const title = meta.title?.trim() || "Untitled";
  const artistName = meta.artistName?.trim() || "Unknown Artist";
  const externalIds: Record<string, unknown> = {};
  if (job.provider_slug) externalIds.provider = job.provider_slug;
  if (meta.externalId) externalIds.provider_track_id = meta.externalId;
  if (meta.permalink) externalIds.permalink = meta.permalink;
  if (meta.artworkUrl) externalIds.artwork_url = meta.artworkUrl;
  if (meta.license) externalIds.license = meta.license;
  if (meta.copyrightLine) externalIds.copyright_line = meta.copyrightLine;
  externalIds.source_url = job.source_url;
  return {
    title,
    normalized_title: normalizeText(title),
    artist_name: artistName,
    normalized_artist_name: normalizeText(artistName),
    album_title: meta.albumTitle ?? null,
    recording_key: job.recording_key,
    duration_ms: probe.durationMs,
    artwork_key: null,
    external_ids: externalIds,
  };
}

// ---------------------------------------------------------------------------
// Redaction and error mapping

export function redact(text: string, secrets: string[] = []): string {
  let out = text;
  for (const secret of secrets) {
    if (!secret) continue;
    out = out.split(secret).join("[redacted]");
  }
  return out;
}

export function errorCodeOf(error: unknown): string {
  if (error instanceof InvalidAudioError) return "invalid_audio";
  if (error instanceof AcquisitionFailedError) return error.code;
  if (error instanceof ProviderError) return error.code;
  if (error instanceof UploadError) return "upload_failed";
  if (error instanceof PublishError) return "publish_failed";
  return "worker_error";
}

export function isRetryableError(error: unknown): boolean {
  if (error instanceof UploadError) return true;
  if (error instanceof AcquisitionFailedError) return error.retryable;
  return false;
}

// ---------------------------------------------------------------------------
// Stages

// pending -> submitted
export async function submitJob(
  job: JobRow,
  provider: AcquisitionProvider,
  db: WorkerDb,
  opts: { providerSlug: string },
): Promise<void> {
  if (job.provider_job_id && job.submitted_at) return;

  const sourceUrl = job.source_url;
  if (!sourceUrl) {
    throw new AcquisitionFailedError("missing_source_url", "job has no source_url", false);
  }

  let providerJobId: string;
  try {
    const submitted = await provider.submit({
      sourceUrl,
      recordingKey: job.recording_key,
      metadata: songMetadataFromJob(job),
    });
    providerJobId = submitted.providerJobId;
  } catch (error) {
    if (error instanceof ProviderError) {
      throw new AcquisitionFailedError(error.code, error.message, isTransientProviderCode(error.code));
    }
    if (error instanceof AcquisitionFailedError) throw error;
    throw new AcquisitionFailedError(
      "provider_submit_failed",
      error instanceof Error ? error.message : "provider submit failed",
      true,
    );
  }

  const patch = {
    provider_job_id: providerJobId,
    submitted_at: new Date().toISOString(),
    provider_slug: opts.providerSlug,
    metadata: { ...job.metadata, progress: "submitted" },
  };
  await advanceStage(db, job, "submitted", patch);
}

// submitted -> acquiring -> received (polls the provider, downloads the file)
export async function receiveAudio(
  job: JobRow,
  provider: AcquisitionProvider,
  workDir: string,
  db: WorkerDb,
  opts: { pollIntervalMs: number; pollTimeoutMs: number; sleep?: (ms: number) => Promise<void> },
): Promise<{ filePath: string }> {
  const providerJobId = job.provider_job_id;
  if (!providerJobId) {
    throw new AcquisitionFailedError("missing_provider_job", "job has no provider_job_id", false);
  }
  const sleep =
    opts.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  if (job.status !== "acquiring") {
    await advanceStage(db, job, "acquiring", {});
  }

  const startedAt = Date.now();
  let downloadUrl: string | null = null;
  while (downloadUrl === null) {
    const state = await provider.poll(providerJobId);
    if (state.state === "ready") {
      downloadUrl = state.downloadUrl;
      break;
    }
    if (state.state === "failed") {
      throw new AcquisitionFailedError(
        state.code,
        state.detail,
        isTransientProviderCode(state.code),
      );
    }
    if (Date.now() - startedAt >= opts.pollTimeoutMs) {
      throw new AcquisitionFailedError(
        "poll_timeout",
        `provider did not return audio within ${opts.pollTimeoutMs} ms`,
        true,
      );
    }
    await sleep(opts.pollIntervalMs);
  }

  let download;
  try {
    download = await provider.download(downloadUrl);
  } catch (error) {
    if (error instanceof ProviderError) {
      throw new AcquisitionFailedError(error.code, error.message, isTransientProviderCode(error.code));
    }
    throw new AcquisitionFailedError(
      "download_failed",
      error instanceof Error ? error.message : "download failed",
      true,
    );
  }

  const filePath = receivedFilePath(workDir, job.id);
  await mkdir(path.dirname(filePath), { recursive: true });
  try {
    await pipeline(
      Readable.fromWeb(download.stream as unknown as Parameters<typeof Readable.fromWeb>[0]),
      createWriteStream(filePath),
    );
  } catch (error) {
    throw new AcquisitionFailedError(
      "download_failed",
      error instanceof Error ? error.message : "download failed",
      true,
    );
  }

  const patch = { metadata: { ...job.metadata, progress: "received" } };
  await advanceStage(db, job, "received", patch);
  return { filePath };
}

// received -> validating -> processing (runs ffprobe)
export async function validateAudio(
  job: JobRow,
  filePath: string,
  probe: ProbeFn,
  ctx: { db: WorkerDb; ffprobePath: string; ffmpegPath?: string },
): Promise<ProbeResult> {
  await advanceStage(ctx.db, job, "validating", {});

  const result = await probe(filePath, {
    ffprobePath: ctx.ffprobePath,
    ffmpegPath: ctx.ffmpegPath,
  });
  if (!isAllowedAudio(result)) {
    throw new InvalidAudioError(
      `audio is not allowed: format=${result.format} codec=${result.codec} durationMs=${result.durationMs}`,
    );
  }

  await advanceStage(ctx.db, job, "processing", {
    metadata: { ...job.metadata, progress: "validated", probe: result },
  });
  return result;
}

// processing -> uploading, or reuse a ready asset with the same checksum.
export async function uploadOriginal(
  job: JobRow,
  probe: ProbeResult,
  filePath: string,
  storage: ObjectStorage,
  db: WorkerDb,
): Promise<UploadedAsset> {
  const existing = await db.findReadyAssetByChecksum(probe.checksumSha256);
  if (existing) {
    const asset: UploadedAsset = {
      assetId: existing.id,
      storageKey: existing.storageKey,
      reusesExisting: true,
    };
    const metadata = { ...job.metadata, progress: "uploaded", asset };
    await db.updateJob(job.id, { metadata });
    job.metadata = metadata;
    return asset;
  }

  const previous = job.metadata.asset as UploadedAsset | undefined;
  if (
    previous &&
    !previous.reusesExisting &&
    (await storage.headObject(previous.storageKey)).exists
  ) {
    return previous;
  }

  const assetId = randomUUID();
  const extension = extensionForFormat(probe.format);
  const storageKey = originalAudioKey(assetId, probe.checksumSha256, extension);
  const bytes = new Uint8Array(await readFile(filePath));

  if (job.status !== "uploading") {
    await advanceStage(db, job, "uploading", {});
  }
  try {
    await storage.putObject(storageKey, bytes, contentTypeForFormat(probe.format));
  } catch (error) {
    throw new UploadError(error instanceof Error ? error.message : "storage upload failed");
  }

  const asset: UploadedAsset = { assetId, storageKey, reusesExisting: false };
  const metadata = { ...job.metadata, progress: "uploaded", asset };
  await db.updateJob(job.id, { metadata });
  job.metadata = metadata;
  return asset;
}

// uploading|processing -> registering -> completed (publish_acquired_song RPC)
export async function registerAndPublish(
  job: JobRow,
  probe: ProbeResult,
  asset: UploadedAsset,
  songMeta: SongPayload,
  db: WorkerDb,
): Promise<string> {
  await advanceStage(db, job, "registering", {});

  const assetPayload: AssetPayload = {
    storage_key: asset.storageKey,
    format: probe.format,
    codec: probe.codec,
    size_bytes: probe.sizeBytes,
    duration_ms: probe.durationMs,
    bitrate_kbps: probe.bitrateKbps,
    sample_rate_hz: probe.sampleRateHz,
    channels: probe.channels,
    checksum_sha256: probe.checksumSha256,
    is_lossless: probe.isLossless,
    source_quality: sourceQualityFor(probe),
    status: "ready",
  };

  try {
    const songId = await db.publishAcquiredSong(job.id, songMeta, assetPayload, []);
    applyAdvance(job, "completed", { song_id: songId, audio_asset_id: asset.assetId });
    return songId;
  } catch (error) {
    throw new PublishError(error instanceof Error ? error.message : "publish failed");
  }
}

// Terminal failure: sets failed, error_code and a redacted, truncated detail.
export async function failJob(
  db: WorkerDb,
  job: JobRow,
  error: unknown,
  secrets: string[] = [],
): Promise<void> {
  const code = errorCodeOf(error);
  const message = error instanceof Error ? error.message : String(error);
  const detail = redact(message, secrets).slice(0, 2000);
  await db.failJob(job.id, code, detail);
  job.status = "failed";
  job.error_code = code;
  job.error_detail = detail;
}
