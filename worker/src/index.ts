// Worker entry point and polling loop.
//
// runOnce claims one job and runs it without throwing. startLoop polls at
// pollIntervalMs, reclaims stale claims every 60 s, and stops gracefully by
// finishing the in-flight job before exit.

import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { loadConfig } from "./config.ts";
import { SupabaseDb, type JobRow, type WorkerDb } from "./db.ts";
import { runJob, type JobOutcome } from "./pipeline/run_job.ts";
import { redact } from "./pipeline/stages.ts";
import { createProvider } from "./providers/provider.ts";
import { reclaimStaleJobs } from "./reaper.ts";
import { R2Storage } from "./storage/r2_storage.ts";

export type RunOutcome = "idle" | JobOutcome;

export interface RunOnceDeps {
  db: Pick<WorkerDb, "claimJob">;
  workerId: string;
  runJob: (job: JobRow) => Promise<JobOutcome>;
  secretsToRedact?: string[];
  log?: (entry: Record<string, unknown>) => void;
}

export interface LoopDeps extends RunOnceDeps {
  pollIntervalMs: number;
  reaperIntervalMs?: number;
  reclaim?: () => Promise<number>;
  onSignal?: (handler: () => void) => () => void;
}

function defaultLog(entry: Record<string, unknown>): void {
  console.log(JSON.stringify({ time: new Date().toISOString(), ...entry }));
}

function errorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : "worker_error";
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Claims one job and runs it. Never throws: failures are logged as JSON.
export async function runOnce(deps: RunOnceDeps): Promise<RunOutcome> {
  const log = deps.log ?? defaultLog;
  const secrets = deps.secretsToRedact ?? [];

  let job: JobRow | null;
  try {
    job = await deps.db.claimJob(deps.workerId);
  } catch (error) {
    log({
      level: "error",
      event: "claim_failed",
      code: errorCode(error),
      message: redact(errorMessage(error), secrets),
    });
    return "idle";
  }

  if (!job) return "idle";

  try {
    return await deps.runJob(job);
  } catch (error) {
    log({
      level: "error",
      event: "job_failed",
      job_id: job.id,
      status: job.status,
      code: errorCode(error),
      message: redact(errorMessage(error), secrets),
    });
    return "failed";
  }
}

export function startLoop(deps: LoopDeps): { stop(): Promise<void> } {
  const log = deps.log ?? defaultLog;
  const reaperEveryMs = deps.reaperIntervalMs ?? 60_000;
  const reclaim = deps.reclaim ?? (async () => 0);

  let stopped = false;
  let wake: (() => void) | null = null;
  let lastReapAt = Date.now();

  const waitForDelay = (ms: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        wake = null;
        resolve();
      }, ms);
      wake = () => {
        clearTimeout(timer);
        wake = null;
        resolve();
      };
    });

  const loop = (async () => {
    while (!stopped) {
      const now = Date.now();
      if (now - lastReapAt >= reaperEveryMs) {
        lastReapAt = now;
        try {
          const count = await reclaim();
          if (count > 0) {
            log({ level: "info", event: "stale_jobs_reclaimed", count });
          }
        } catch (error) {
          log({
            level: "error",
            event: "reaper_failed",
            code: errorCode(error),
            message: redact(errorMessage(error), deps.secretsToRedact ?? []),
          });
        }
      }

      if (stopped) break;

      const outcome = await runOnce({ ...deps, log });
      if (outcome === "idle") {
        if (stopped) break;
        await waitForDelay(deps.pollIntervalMs);
      }
    }
  })();

  const requestStop = () => {
    stopped = true;
    wake?.();
  };
  const unregister = deps.onSignal ? deps.onSignal(requestStop) : undefined;

  const stop = async (): Promise<void> => {
    stopped = true;
    wake?.();
    await loop.catch(() => {});
    unregister?.();
  };

  return { stop };
}

function main(): void {
  const env = loadConfig(process.env);
  const db = new SupabaseDb(env.supabaseUrl, env.serviceRoleKey);
  const provider = createProvider(env.providerSlug, process.env);
  const storage = new R2Storage(env.r2);
  const workDir =
    process.env.WORKER_WORK_DIR?.trim() || path.join(os.tmpdir(), "peach-music-worker");
  const secretsToRedact = [env.serviceRoleKey, env.r2.secretAccessKey, process.env.AUDIUS_API_KEY ?? ""]
    .filter((secret) => secret.length > 0);

  let loopRef: { stop(): Promise<void> } | null = null;

  const loop = startLoop({
    db,
    workerId: env.workerId,
    pollIntervalMs: env.pollIntervalMs,
    secretsToRedact,
    runJob: (job) =>
      runJob(job, {
        provider,
        storage,
        db,
        workDir,
        ffmpegPath: env.ffmpegPath,
        ffprobePath: env.ffprobePath,
        pollIntervalMs: env.pollIntervalMs,
        pollTimeoutMs: env.pollTimeoutMs,
        providerSlug: env.providerSlug,
        secretsToRedact,
      }),
    reclaim: () => reclaimStaleJobs(db),
    onSignal: (requestStop) => {
      const finish = () => {
        requestStop();
        void (loopRef ? loopRef.stop() : Promise.resolve()).then(() => process.exit(0));
      };
      process.once("SIGTERM", finish);
      process.once("SIGINT", finish);
      return () => {
        process.removeListener("SIGTERM", finish);
        process.removeListener("SIGINT", finish);
      };
    },
  });
  loopRef = loop;

  defaultLog({
    level: "info",
    event: "worker_started",
    worker_id: env.workerId,
    provider: env.providerSlug,
    poll_interval_ms: env.pollIntervalMs,
  });
}

const isDirectRun = process.argv[1]
  ? import.meta.url === pathToFileURL(process.argv[1]).href
  : false;
if (isDirectRun) main();
