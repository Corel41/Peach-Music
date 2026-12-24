// Job driver: runs the stages in order, resumes from the last completed stage,
// and schedules retries for transient failures.

import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";

import type { JobRow } from "../db.ts";
import { probeFile, type ProbeResult } from "../media/probe.ts";
import {
  buildSongPayload,
  errorCodeOf,
  failJob,
  isRetryableError,
  progressOf,
  progressRank,
  receivedFilePath,
  redact,
  registerAndPublish,
  resumeStatusForProgress,
  submitJob,
  receiveAudio,
  uploadOriginal,
  validateAudio,
  type PipelineDeps,
  type ProbeFn,
  type UploadedAsset,
} from "./stages.ts";

export type JobOutcome = "completed" | "failed" | "retry_scheduled";

function isProbeResult(value: unknown): value is ProbeResult {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.format === "string" &&
    typeof candidate.codec === "string" &&
    typeof candidate.durationMs === "number" &&
    typeof candidate.checksumSha256 === "string"
  );
}

export async function runJob(inputJob: JobRow, deps: PipelineDeps): Promise<JobOutcome> {
  const job: JobRow = { ...inputJob, metadata: { ...(inputJob.metadata ?? {}) } };
  const probeFn: ProbeFn = deps.probe ?? probeFile;
  const filePath = receivedFilePath(deps.workDir, job.id);
  const cleanupTempFile = async () => {
    await rm(filePath, { force: true }).catch(() => {});
  };

  try {
    let progress = progressOf(job);

    // 1. Submit (skip when provider_job_id/submitted_at exist).
    if (progressRank(progress) < progressRank("submitted")) {
      await submitJob(job, deps.provider, deps.db, { providerSlug: deps.providerSlug });
      progress = "submitted";
    }

    // 2. Receive audio (skip when already received and the temp file exists).
    if (!(progressRank(progress) >= progressRank("received") && existsSync(filePath))) {
      await receiveAudio(job, deps.provider, deps.workDir, deps.db, {
        pollIntervalMs: deps.pollIntervalMs,
        pollTimeoutMs: deps.pollTimeoutMs,
        sleep: deps.sleep,
      });
      progress = "received";
    }

    // 3. Validate audio (skip when the stored probe result exists).
    let probe: ProbeResult;
    if (progressRank(progress) >= progressRank("validated") && isProbeResult(job.metadata.probe)) {
      probe = job.metadata.probe;
    } else {
      probe = await validateAudio(job, filePath, probeFn, {
        db: deps.db,
        ffprobePath: deps.ffprobePath,
        ffmpegPath: deps.ffmpegPath,
      });
      progress = "validated";
    }

    // 4. Upload the original, or reuse a ready asset with the same checksum.
    let asset = job.metadata.asset as UploadedAsset | undefined;
    const assetUsable =
      progressRank(progress) >= progressRank("uploaded") &&
      asset !== undefined &&
      (asset.reusesExisting || (await deps.storage.headObject(asset.storageKey)).exists);
    if (!assetUsable) {
      asset = await uploadOriginal(job, probe, filePath, deps.storage, deps.db);
      progress = "uploaded";
    }
    if (!asset) {
      throw new Error("asset is missing after upload");
    }

    // 5. Register and publish (publish_acquired_song marks the job completed).
    await registerAndPublish(job, probe, asset, buildSongPayload(job, probe), deps.db);

    await cleanupTempFile();
    return "completed";
  } catch (error) {
    const secrets = deps.secretsToRedact ?? [];

    if (isRetryableError(error) && job.retry_count < job.max_retries) {
      // Leave the job in the last successful status; the next claim resumes there.
      const resumeStatus = resumeStatusForProgress(progressOf(job));
      const detail = redact(
        error instanceof Error ? error.message : String(error),
        secrets,
      ).slice(0, 2000);
      await deps.db.updateJob(job.id, {
        status: resumeStatus,
        retry_count: job.retry_count + 1,
        claimed_by: null,
        claimed_at: null,
        error_code: errorCodeOf(error),
        error_detail: detail,
      });
      return "retry_scheduled";
    }

    await failJob(deps.db, job, error, secrets);
    await cleanupTempFile();
    return "failed";
  }
}
