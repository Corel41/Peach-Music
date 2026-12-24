import { test } from "node:test";
import assert from "node:assert/strict";

import type { JobRow, WorkerDb } from "../src/db.ts";
import { runOnce, startLoop } from "../src/index.ts";
import type { JobOutcome } from "../src/pipeline/run_job.ts";

const job: JobRow = {
  id: "00000000-0000-4000-8000-0000000000aa",
  recording_key: "loop-key",
  status: "pending",
  provider_slug: null,
  source_url: "https://fixture.local/track/loop",
  source_metadata: {},
  song_id: null,
  audio_asset_id: null,
  metadata: {},
  provider_job_id: null,
  retry_count: 0,
  max_retries: 3,
  error_code: null,
  error_detail: null,
  claimed_by: "w1",
  claimed_at: new Date().toISOString(),
  submitted_at: null,
  completed_at: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

test("runOnce returns idle when there is no job", async () => {
  const logs: unknown[] = [];
  const outcome = await runOnce({
    db: { claimJob: async () => null } as unknown as WorkerDb,
    workerId: "w1",
    runJob: async () => "completed",
    log: (entry) => logs.push(entry),
  });
  assert.equal(outcome, "idle");
  assert.equal(logs.length, 0);
});

test("runOnce returns failed and logs JSON with job id and code when runJob throws", async () => {
  const logs: Record<string, unknown>[] = [];
  const outcome = await runOnce({
    db: { claimJob: async () => job } as unknown as WorkerDb,
    workerId: "w1",
    runJob: async () => {
      throw new Error("boom with super-secret-value");
    },
    secretsToRedact: ["super-secret-value"],
    log: (entry) => logs.push(entry),
  });
  assert.equal(outcome, "failed");
  assert.equal(logs.length, 1);
  const line = JSON.stringify(logs[0]);
  assert.ok(line.includes(job.id), "log has the job id");
  assert.ok(line.includes("worker_error"), "log has the error code");
  assert.ok(line.includes(job.status), "log has the job status");
  assert.ok(!line.includes("super-secret-value"), "log has no secret");
});

test("runOnce returns idle and logs when claimJob throws", async () => {
  const logs: Record<string, unknown>[] = [];
  const outcome = await runOnce({
    db: {
      claimJob: async () => {
        throw new Error("database offline");
      },
    } as unknown as WorkerDb,
    workerId: "w1",
    runJob: async () => "completed",
    log: (entry) => logs.push(entry),
  });
  assert.equal(outcome, "idle");
  assert.equal(logs.length, 1);
  assert.equal(logs[0]?.event, "claim_failed");
});

test("startLoop().stop() resolves after the in-flight runOnce and claims no more jobs", async () => {
  let claims = 0;
  let runs = 0;
  let release: (() => void) | null = null;
  let finished = false;

  const loop = startLoop({
    db: {
      claimJob: async () => {
        claims++;
        return claims === 1 ? job : null;
      },
    } as unknown as WorkerDb,
    workerId: "w1",
    pollIntervalMs: 50,
    runJob: () => {
      runs++;
      return new Promise<JobOutcome>((resolve) => {
        release = () => {
          finished = true;
          resolve("completed");
        };
      });
    },
    reclaim: async () => 0,
    log: () => {},
  });

  // Wait until the first job is in flight.
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(runs, 1);
  assert.equal(claims, 1);

  let stopped = false;
  const stopping = loop.stop().then(() => {
    stopped = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(stopped, false, "stop() waits for the in-flight job");
  assert.equal(finished, false);

  release!();
  await stopping;
  assert.equal(finished, true);
  assert.equal(claims, 1, "no new claim after stop");
  assert.equal(runs, 1);
});

test("startLoop reclaims stale jobs at the reaper interval", async () => {
  let reclaimed = 0;
  const loop = startLoop({
    db: { claimJob: async () => null } as unknown as WorkerDb,
    workerId: "w1",
    pollIntervalMs: 5,
    reaperIntervalMs: 10,
    runJob: async () => "completed",
    reclaim: async () => {
      reclaimed++;
      return 0;
    },
    log: () => {},
  });
  await new Promise((resolve) => setTimeout(resolve, 70));
  await loop.stop();
  assert.ok(reclaimed >= 1, `reaper ran ${reclaimed} times`);
});
