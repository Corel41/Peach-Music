import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import type {
  AssetPayload,
  JobRow,
  JobStatus,
  ProviderLogEntry,
  ReadyAssetRef,
  SongPayload,
  WorkerDb,
} from "../src/db.ts";
import { FixtureProvider, type FixtureJob } from "../src/providers/fixture.ts";
import { MemoryStorage } from "../src/storage/memory_storage.ts";
import type { PutResult } from "../src/storage/object_storage.ts";
import { reclaimStaleJobs } from "../src/reaper.ts";
import { redact, type PipelineDeps } from "../src/pipeline/stages.ts";
import { runJob } from "../src/pipeline/run_job.ts";

const STATIC_DIR = "/tmp/tools/ffmpeg-7.0.2-amd64-static";
const FFMPEG = process.env.FFMPEG_PATH || (existsSync(`${STATIC_DIR}/ffmpeg`) ? `${STATIC_DIR}/ffmpeg` : "ffmpeg");
const FFPROBE = process.env.FFPROBE_PATH || (existsSync(`${STATIC_DIR}/ffprobe`) ? `${STATIC_DIR}/ffprobe` : "ffprobe");

let tmpRoot = "";
let mp3Bytes: Uint8Array;

before(() => {
  tmpRoot = mkdtempSync(path.join(os.tmpdir(), "peach-pipeline-"));
  const mp3Path = path.join(tmpRoot, "fixture.mp3");
  execFileSync(FFMPEG, [
    "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
    "-codec:a", "libmp3lame", "-b:a", "128k", mp3Path,
  ]);
  mp3Bytes = new Uint8Array(readFileSync(mp3Path));
});

after(() => {
  if (tmpRoot) rmSync(tmpRoot, { recursive: true, force: true });
});

interface FakeAsset {
  id: string;
  checksum: string;
  storageKey: string;
  status: string;
  format: string;
  isLossless: boolean;
}

interface FakeSong {
  id: string;
  recordingKey: string;
  title: string;
  published: boolean;
  assetId: string;
}

// In-memory WorkerDb with the same semantics as the SQL RPCs verified in
// supabase/tests/030_acquisition.sql and 050_rpc.sql.
class FakeDb implements WorkerDb {
  jobs = new Map<string, JobRow>();
  assets = new Map<string, FakeAsset>();
  songs = new Map<string, FakeSong>();
  links: Array<{ songId: string; assetId: string }> = [];
  history: JobStatus[] = [];
  publishCalls = 0;

  constructor(job: JobRow) {
    this.jobs.set(job.id, job);
    this.history.push(job.status);
  }

  async claimJob(): Promise<JobRow | null> {
    return null;
  }

  async advance(jobId: string, from: JobStatus, to: JobStatus, patch: Record<string, unknown> = {}): Promise<boolean> {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== from) return false;
    Object.assign(job, patch, { status: to });
    this.history.push(to);
    return true;
  }

  async updateJob(jobId: string, patch: Record<string, unknown>): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error(`no job ${jobId}`);
    Object.assign(job, patch);
    if (typeof patch.status === "string") this.history.push(patch.status as JobStatus);
  }

  async failJob(jobId: string, code: string, detail: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error(`no job ${jobId}`);
    job.status = "failed";
    job.error_code = code;
    job.error_detail = detail;
    job.claimed_by = null;
    job.claimed_at = null;
    this.history.push("failed");
  }

  async logProvider(_entry: ProviderLogEntry): Promise<void> {}

  async findReadyAssetByChecksum(checksum: string): Promise<ReadyAssetRef | null> {
    const asset = this.assets.get(checksum);
    return asset && asset.status === "ready" ? { id: asset.id, storageKey: asset.storageKey } : null;
  }

  async publishAcquiredSong(jobId: string, song: SongPayload, asset: AssetPayload, _links: string[]): Promise<string> {
    this.publishCalls++;
    let existingAsset = this.assets.get(asset.checksum_sha256);
    if (!existingAsset) {
      existingAsset = {
        id: randomUUID(),
        checksum: asset.checksum_sha256,
        storageKey: asset.storage_key,
        status: asset.status,
        format: asset.format,
        isLossless: asset.is_lossless,
      };
      this.assets.set(asset.checksum_sha256, existingAsset);
    }
    let existingSong = this.songs.get(song.recording_key);
    if (!existingSong) {
      existingSong = {
        id: randomUUID(),
        recordingKey: song.recording_key,
        title: song.title,
        published: false,
        assetId: existingAsset.id,
      };
      this.songs.set(song.recording_key, existingSong);
    }
    existingSong.published = true;
    if (!this.links.some((l) => l.songId === existingSong.id && l.assetId === existingAsset.id)) {
      this.links.push({ songId: existingSong.id, assetId: existingAsset.id });
    }
    const job = this.jobs.get(jobId);
    if (!job) throw new Error(`no job ${jobId}`);
    job.status = "completed";
    job.song_id = existingSong.id;
    job.audio_asset_id = existingAsset.id;
    job.completed_at = new Date().toISOString();
    this.history.push("completed");
    return existingSong.id;
  }

  async findStaleClaimedJobs(cutoffIso: string): Promise<JobRow[]> {
    return [...this.jobs.values()].filter(
      (j) => j.claimed_by !== null && j.claimed_at !== null && j.claimed_at < cutoffIso && j.status !== "completed",
    );
  }
}

let jobCounter = 0;

function makeJob(overrides: Partial<JobRow> = {}): JobRow {
  jobCounter++;
  const id = overrides.id ?? `00000000-0000-4000-8000-${String(jobCounter).padStart(12, "0")}`;
  const now = new Date().toISOString();
  return {
    id,
    recording_key: `recording-key-${jobCounter}`,
    status: "pending",
    provider_slug: null,
    source_url: `https://fixture.local/track/${jobCounter}`,
    source_metadata: { title: "Tumaini", artistName: "Sauti Band" },
    song_id: null,
    audio_asset_id: null,
    metadata: {},
    provider_job_id: null,
    retry_count: 0,
    max_retries: 3,
    error_code: null,
    error_detail: null,
    claimed_by: "worker-1",
    claimed_at: now,
    submitted_at: null,
    completed_at: null,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

interface Harness {
  db: FakeDb;
  provider: FixtureProvider;
  storage: MemoryStorage;
  deps: PipelineDeps;
  workDir: string;
  tempFile(jobId: string): string;
}

function makeHarness(job: JobRow, manifest: Record<string, FixtureJob>, storage = new MemoryStorage(), overrides: Partial<PipelineDeps> = {}): Harness {
  const workDir = mkdtempSync(path.join(tmpRoot, "work-"));
  const db = new FakeDb(job);
  const provider = new FixtureProvider(manifest);
  const deps: PipelineDeps = {
    provider,
    storage,
    db,
    workDir,
    ffmpegPath: FFMPEG,
    ffprobePath: FFPROBE,
    pollIntervalMs: 1,
    pollTimeoutMs: 5000,
    providerSlug: "fixture",
    secretsToRedact: ["super-secret-r2", "service-role-key"],
    sleep: async () => {},
    ...overrides,
  };
  return {
    db,
    provider,
    storage,
    deps,
    workDir,
    tempFile: (jobId: string) => path.join(workDir, "temporary", jobId, "source"),
  };
}

test("happy path: job reaches completed with one stored object and a published song", async () => {
  const job = makeJob();
  const h = makeHarness(job, {
    [job.source_url!]: { state: "ready", bytes: mp3Bytes, contentType: "audio/mpeg", progressPolls: 1 },
  });

  const outcome = await runJob(job, h.deps);
  assert.equal(outcome, "completed");

  const stored = h.db.jobs.get(job.id);
  assert.equal(stored?.status, "completed");
  assert.equal(stored?.completed_at !== null, true);

  // State machine order, including the ten spec states that apply to a run.
  assert.deepEqual(h.db.history, [
    "pending", "submitted", "acquiring", "received", "validating",
    "processing", "uploading", "registering", "completed",
  ]);

  // One object in storage under the spec layout; no temp object.
  assert.equal(h.storage.putCalls, 1);
  assert.equal(h.storage.keysWithPrefix("temporary/").length, 0);
  const keys = h.storage.keys();
  assert.equal(keys.length, 1);
  assert.match(keys[0] ?? "", /^audio\/original\/[0-9a-f-]+\/[0-9a-f]{64}\.mp3$/);

  // Song and asset rows.
  assert.equal(h.db.songs.size, 1);
  const song = [...h.db.songs.values()][0];
  assert.equal(song?.published, true);
  assert.equal(song?.title, "Tumaini");
  const asset = [...h.db.assets.values()][0];
  assert.equal(asset?.status, "ready");
  assert.equal(asset?.format, "mp3");
  assert.equal(asset?.isLossless, false);
  assert.equal(h.db.links.length, 1);
  assert.equal(stored?.audio_asset_id, asset?.id);

  // Temp file removed after completion.
  assert.equal(existsSync(h.tempFile(job.id)), false);
  assert.equal(h.provider.calls.submit, 1);
  assert.equal(h.provider.calls.download, 1);
});

test("corrupt download: job fails with invalid_audio and no stored object or published song", async () => {
  const job = makeJob();
  const h = makeHarness(job, {
    [job.source_url!]: { state: "ready", bytes: new TextEncoder().encode("this is not audio"), contentType: "audio/mpeg" },
  });

  const outcome = await runJob(job, h.deps);
  assert.equal(outcome, "failed");

  const stored = h.db.jobs.get(job.id);
  assert.equal(stored?.status, "failed");
  assert.equal(stored?.error_code, "invalid_audio");
  assert.equal(stored?.retry_count, 0);
  assert.equal(h.storage.keysWithPrefix("audio/").length, 0);
  assert.equal(h.storage.keys().length, 0);
  assert.equal(h.db.songs.size, 0);
  assert.equal(h.db.publishCalls, 0);
  assert.equal(existsSync(h.tempFile(job.id)), false);
});

test("duplicate checksum: second song reuses the asset without a second upload", async () => {
  const sharedBytes = mp3Bytes;
  const job1 = makeJob();
  const h1 = makeHarness(job1, { [job1.source_url!]: { state: "ready", bytes: sharedBytes, contentType: "audio/mpeg" } });
  assert.equal(await runJob(job1, h1.deps), "completed");

  const assetId = [...h1.db.assets.values()][0]?.id;
  const storageKey = [...h1.storage.keys()][0] ?? "";

  // Second job has the same storage and db but a different song identity.
  const job2 = makeJob({ recording_key: "recording-key-second", source_metadata: { title: "Second Song", artistName: "Sauti Band" } });
  const db2 = new (class extends FakeDb {
    constructor() { super(job2); }
  })();
  // Share the first run's database and storage state.
  db2.jobs = h1.db.jobs;
  db2.assets = h1.db.assets;
  db2.songs = h1.db.songs;
  db2.links = h1.db.links;
  db2.history = h1.db.history;
  db2.jobs.set(job2.id, job2);
  const provider2 = new FixtureProvider({ [job2.source_url!]: { state: "ready", bytes: sharedBytes, contentType: "audio/mpeg" } });
  const deps2: PipelineDeps = { ...h1.deps, provider: provider2, db: db2 };

  const outcome2 = await runJob(job2, deps2);
  assert.equal(outcome2, "completed");
  assert.equal(h1.storage.putCalls, 1, "no second putObject");
  assert.equal(h1.storage.keys().length, 1);
  assert.equal(storageKey.length > 0, true);
  assert.equal(h1.db.assets.size, 1, "one asset row for the checksum");
  assert.equal(h1.db.songs.size, 2);
  assert.equal([...h1.db.songs.values()].every((s) => s.published), true);
  assert.equal(h1.db.links.filter((l) => l.assetId === assetId).length, 2, "two song links to one asset");
});

test("upload failure schedules a retry that resumes without submitting again", async () => {
  const job = makeJob();
  const failing = new (class extends MemoryStorage {
    failNext = true;
    async putObject(key: string, body: ReadableStream<Uint8Array> | Uint8Array, contentType: string) {
      if (this.failNext) {
        this.failNext = false;
        throw new Error("simulated upload outage");
      }
      return await super.putObject(key, body, contentType);
    }
  })();
  const h = makeHarness(job, {
    [job.source_url!]: { state: "ready", bytes: mp3Bytes, contentType: "audio/mpeg" },
  }, failing);

  const first = await runJob(job, h.deps);
  assert.equal(first, "retry_scheduled");
  const afterFail = h.db.jobs.get(job.id);
  assert.equal(afterFail?.retry_count, 1);
  assert.equal(afterFail?.status, "processing", "left in the last successful status");
  assert.equal(afterFail?.error_code, "upload_failed");
  assert.equal(afterFail?.claimed_by, null);
  assert.equal(h.provider.calls.submit, 1);

  assert.equal(existsSync(h.tempFile(job.id)), true, "temp file is kept for the retry");

  const second = await runJob(h.db.jobs.get(job.id)!, h.deps);
  assert.equal(second, "completed");
  assert.equal(h.provider.calls.submit, 1, "retry does not submit again");
  assert.equal(h.provider.calls.download, 1, "retry does not download again");
  assert.equal(failing.putCalls, 1, "only the successful upload counts");
  assert.equal(h.db.jobs.get(job.id)?.status, "completed");
});

test("upload failure becomes terminal after max_retries", async () => {
  const job = makeJob({ max_retries: 2 });
  const failing = new (class extends MemoryStorage {
    async putObject(_key: string, _body: ReadableStream<Uint8Array> | Uint8Array, _contentType: string): Promise<PutResult> {
      throw new Error("denied for super-secret-r2");
    }
  })();
  const h = makeHarness(job, {
    [job.source_url!]: { state: "ready", bytes: mp3Bytes, contentType: "audio/mpeg" },
  }, failing);

  assert.equal(await runJob(job, h.deps), "retry_scheduled");
  assert.equal(await runJob(h.db.jobs.get(job.id)!, h.deps), "retry_scheduled");
  assert.equal(await runJob(h.db.jobs.get(job.id)!, h.deps), "failed");

  const stored = h.db.jobs.get(job.id);
  assert.equal(stored?.status, "failed");
  assert.equal(stored?.retry_count, 2);
  assert.equal(stored?.error_code, "upload_failed");
  assert.ok(!String(stored?.error_detail).includes("super-secret-r2"), "secret is redacted");
  assert.ok(String(stored?.error_detail).includes("[redacted]"));
});

test("provider failure state is terminal and records the provider code", async () => {
  const job = makeJob();
  const h = makeHarness(job, {
    [job.source_url!]: { state: "failed", code: "not_downloadable", detail: "track is not downloadable" },
  });
  assert.equal(await runJob(job, h.deps), "failed");
  const stored = h.db.jobs.get(job.id);
  assert.equal(stored?.status, "failed");
  assert.equal(stored?.error_code, "not_downloadable");
  assert.equal(stored?.retry_count, 0);
  assert.equal(h.storage.putCalls, 0);
});

test("redact removes every configured secret", () => {
  const out = redact("failed with super-secret-r2 and service-role-key", ["super-secret-r2", "service-role-key"]);
  assert.equal(out, "failed with [redacted] and [redacted]");
  assert.equal(redact("nothing secret", ["", "service-role-key"]), "nothing secret");
});

test("reaper resets stale claims and fails jobs out of retries", async () => {
  const now = Date.now();
  const old = new Date(now - 20 * 60 * 1000).toISOString();
  const fresh = new Date(now - 60 * 1000).toISOString();

  const completed = makeJob({ status: "completed", claimed_by: "w", claimed_at: old });
  const stale = makeJob({ status: "uploading", claimed_by: "w", claimed_at: old, metadata: { progress: "validated" } });
  const exhausted = makeJob({ status: "processing", claimed_by: "w", claimed_at: old, retry_count: 3, max_retries: 3 });
  const freshJob = makeJob({ status: "submitted", claimed_by: "w", claimed_at: fresh });

  const db = new FakeDb(completed);
  db.jobs.set(stale.id, stale);
  db.jobs.set(exhausted.id, exhausted);
  db.jobs.set(freshJob.id, freshJob);

  const count = await reclaimStaleJobs(db, { olderThanMs: 10 * 60 * 1000 });
  assert.equal(count, 2);

  assert.equal(db.jobs.get(completed.id)?.status, "completed");
  assert.equal(db.jobs.get(completed.id)?.claimed_by, "w");

  const reset = db.jobs.get(stale.id);
  assert.equal(reset?.claimed_by, null);
  assert.equal(reset?.claimed_at, null);
  assert.equal(reset?.retry_count, 1);
  assert.equal(reset?.status, "processing", "resumes from the last successful status");
  assert.equal(reset?.error_code, "stale_claim");

  const failed = db.jobs.get(exhausted.id);
  assert.equal(failed?.status, "failed");
  assert.equal(failed?.error_code, "stale_claim");
  assert.equal(failed?.claimed_by, null);

  assert.equal(db.jobs.get(freshJob.id)?.claimed_by, "w");
  assert.equal(db.jobs.get(freshJob.id)?.status, "submitted");
});
