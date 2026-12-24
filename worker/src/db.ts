// Supabase service-role data access for the worker. Uses the service-role key and
// talks to Postgres through RPCs and table operations.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type JobStatus =
  | "pending"
  | "submitted"
  | "acquiring"
  | "received"
  | "validating"
  | "processing"
  | "uploading"
  | "registering"
  | "completed"
  | "failed";

export interface JobRow {
  id: string;
  recording_key: string;
  status: JobStatus;
  provider_slug: string | null;
  source_url: string | null;
  source_metadata: Record<string, unknown>;
  song_id: string | null;
  audio_asset_id: string | null;
  metadata: Record<string, unknown>;
  provider_job_id: string | null;
  retry_count: number;
  max_retries: number;
  error_code: string | null;
  error_detail: string | null;
  claimed_by: string | null;
  claimed_at: string | null;
  submitted_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProviderLogEntry {
  providerSlug: string | null;
  jobId: string | null;
  direction: "request" | "response" | "error";
  payload: Record<string, unknown>;
}

export interface SongPayload {
  title: string;
  normalized_title: string;
  artist_name: string;
  normalized_artist_name: string;
  album_title?: string | null;
  recording_key: string;
  duration_ms?: number | null;
  artwork_key?: string | null;
  external_ids?: Record<string, unknown>;
}

export interface AssetPayload {
  storage_key: string;
  format: string;
  codec: string;
  size_bytes: number;
  duration_ms: number;
  bitrate_kbps?: number | null;
  sample_rate_hz?: number | null;
  channels?: number | null;
  checksum_sha256: string;
  is_lossless: boolean;
  source_quality: string;
  status: string;
}

export interface ReadyAssetRef {
  id: string;
  storageKey: string;
}

export interface WorkerDb {
  claimJob(workerId: string): Promise<JobRow | null>;
  advance(jobId: string, from: JobStatus, to: JobStatus, patch?: Record<string, unknown>): Promise<boolean>;
  updateJob(jobId: string, patch: Record<string, unknown>): Promise<void>;
  failJob(jobId: string, code: string, detail: string): Promise<void>;
  logProvider(entry: ProviderLogEntry): Promise<void>;
  findReadyAssetByChecksum(checksum: string): Promise<ReadyAssetRef | null>;
  publishAcquiredSong(
    jobId: string,
    song: SongPayload,
    asset: AssetPayload,
    links: string[],
  ): Promise<string>;
  findStaleClaimedJobs(cutoffIso: string): Promise<JobRow[]>;
}

function fail(context: string, error: { message?: string } | null): never {
  throw new Error(`${context}: ${error?.message ?? "unknown Supabase error"}`);
}

export class SupabaseDb implements WorkerDb {
  private readonly client: SupabaseClient;

  constructor(supabaseUrl: string, serviceRoleKey: string) {
    this.client = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async claimJob(workerId: string): Promise<JobRow | null> {
    const { data, error } = await this.client.rpc("claim_acquisition_job", {
      p_worker_id: workerId,
    });
    if (error) fail("claim_acquisition_job", error);
    const row = Array.isArray(data) ? data[0] : data;
    return (row as JobRow | null) ?? null;
  }

  async advance(
    jobId: string,
    from: JobStatus,
    to: JobStatus,
    patch: Record<string, unknown> = {},
  ): Promise<boolean> {
    const { data, error } = await this.client.rpc("advance_acquisition_job", {
      p_job_id: jobId,
      p_from: from,
      p_to: to,
      p_patch: patch,
    });
    if (error) fail("advance_acquisition_job", error);
    return data === true;
  }

  async updateJob(jobId: string, patch: Record<string, unknown>): Promise<void> {
    const { error } = await this.client
      .from("acquisition_jobs")
      .update(patch)
      .eq("id", jobId);
    if (error) fail("update acquisition_jobs", error);
  }

  async failJob(jobId: string, code: string, detail: string): Promise<void> {
    const { error } = await this.client
      .from("acquisition_jobs")
      .update({
        status: "failed",
        error_code: code,
        error_detail: detail.slice(0, 2000),
        claimed_by: null,
        claimed_at: null,
      })
      .eq("id", jobId);
    if (error) fail("fail acquisition job", error);
  }

  async logProvider(entry: ProviderLogEntry): Promise<void> {
    const { error } = await this.client.from("provider_logs").insert({
      provider_slug: entry.providerSlug,
      job_id: entry.jobId,
      direction: entry.direction,
      payload: entry.payload,
    });
    // Logging must never break the pipeline.
    if (error) {
      console.error(JSON.stringify({ event: "provider_log_failed", message: error.message }));
    }
  }

  async findReadyAssetByChecksum(checksum: string): Promise<ReadyAssetRef | null> {
    const { data, error } = await this.client
      .from("audio_assets")
      .select("id, storage_key")
      .eq("checksum_sha256", checksum)
      .eq("status", "ready")
      .maybeSingle();
    if (error) fail("find audio asset by checksum", error);
    if (!data) return null;
    const row = data as { id: string; storage_key: string };
    return { id: row.id, storageKey: row.storage_key };
  }

  async publishAcquiredSong(
    jobId: string,
    song: SongPayload,
    asset: AssetPayload,
    links: string[],
  ): Promise<string> {
    const { data, error } = await this.client.rpc("publish_acquired_song", {
      p_job_id: jobId,
      p_song: song,
      p_asset: asset,
      p_links: links,
    });
    if (error) fail("publish_acquired_song", error);
    if (typeof data !== "string") {
      throw new Error("publish_acquired_song: no song id returned");
    }
    return data;
  }

  async findStaleClaimedJobs(cutoffIso: string): Promise<JobRow[]> {
    const { data, error } = await this.client
      .from("acquisition_jobs")
      .select("*")
      .not("claimed_by", "is", null)
      .lt("claimed_at", cutoffIso)
      .neq("status", "completed");
    if (error) fail("find stale claimed jobs", error);
    return (data as JobRow[] | null) ?? [];
  }
}
