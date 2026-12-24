// Stale claim reaper: returns jobs whose worker died to a resumable status, or
// fails them once retries are exhausted. Completed jobs are never touched.

import type { WorkerDb } from "./db.ts";
import { progressOf, resumeStatusForProgress } from "./pipeline/stages.ts";

export interface ReaperOptions {
  olderThanMs?: number;
  now?: () => number;
}

export const DEFAULT_STALE_CLAIM_MS = 10 * 60 * 1000;

export async function reclaimStaleJobs(
  db: WorkerDb,
  options: ReaperOptions = {},
): Promise<number> {
  const olderThanMs = options.olderThanMs ?? DEFAULT_STALE_CLAIM_MS;
  const nowMs = options.now ? options.now() : Date.now();
  const cutoffIso = new Date(nowMs - olderThanMs).toISOString();
  const stale = await db.findStaleClaimedJobs(cutoffIso);

  let count = 0;
  for (const job of stale) {
    if (job.status === "completed") continue;

    if (job.retry_count >= job.max_retries) {
      await db.failJob(
        job.id,
        "stale_claim",
        "worker claim timed out and retries are exhausted",
      );
    } else {
      await db.updateJob(job.id, {
        status: resumeStatusForProgress(progressOf(job)),
        retry_count: job.retry_count + 1,
        claimed_by: null,
        claimed_at: null,
        error_code: "stale_claim",
        error_detail: `worker ${job.claimed_by ?? "unknown"} did not finish within ${Math.round(olderThanMs / 1000)} s`,
      });
    }
    count++;
  }
  return count;
}
