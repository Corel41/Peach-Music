// Worker configuration loaded from environment variables.

import os from "node:os";
import path from "node:path";

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  endpoint: string;
  // Optional. Empty means private storage with signed URLs only.
  publicBaseUrl: string;
}

export interface WorkerConfig {
  supabaseUrl: string;
  serviceRoleKey: string;
  workerId: string;
  pollIntervalMs: number;
  ffmpegPath: string;
  ffprobePath: string;
  providerSlug: string;
  pollTimeoutMs: number;
  r2: R2Config;
}

function requireEnv(env: Record<string, string | undefined>, name: string): string {
  const value = env[name]?.trim();
  if (!value) {
    throw new ConfigError(`Missing required environment variable: ${name}`);
  }
  return value;
}

function positiveInt(
  env: Record<string, string | undefined>,
  name: string,
  fallback: number,
): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new ConfigError(`Environment variable ${name} must be a positive number`);
  }
  return Math.floor(parsed);
}

function deriveFfprobePath(ffmpegPath: string, env: Record<string, string | undefined>): string {
  const override = env.FFPROBE_PATH?.trim();
  if (override) return override;
  const base = path.basename(ffmpegPath);
  if (base === "ffmpeg" || base === "ffmpeg.exe") {
    return path.join(path.dirname(ffmpegPath), base.replace("ffmpeg", "ffprobe"));
  }
  return "ffprobe";
}

export function loadConfig(env: Record<string, string | undefined>): WorkerConfig {
  const supabaseUrl = requireEnv(env, "SUPABASE_URL").replace(/\/+$/, "");
  const serviceRoleKey = requireEnv(env, "SUPABASE_SERVICE_ROLE_KEY");

  const r2: R2Config = {
    accountId: requireEnv(env, "R2_ACCOUNT_ID"),
    accessKeyId: requireEnv(env, "R2_ACCESS_KEY_ID"),
    secretAccessKey: requireEnv(env, "R2_SECRET_ACCESS_KEY"),
    bucketName: requireEnv(env, "R2_BUCKET_NAME"),
    endpoint: requireEnv(env, "R2_ENDPOINT"),
    publicBaseUrl: (env.R2_PUBLIC_BASE_URL ?? "").trim(),
  };

  const providerSlug = requireEnv(env, "ACQUISITION_PROVIDER");
  const pollIntervalMs = positiveInt(env, "POLL_INTERVAL_MS", 2000);
  const pollTimeoutMs = positiveInt(env, "ACQUISITION_POLL_TIMEOUT_MS", 120_000);
  const ffmpegPath = env.FFMPEG_PATH?.trim() || "ffmpeg";
  const ffprobePath = deriveFfprobePath(ffmpegPath, env);
  const workerId = env.WORKER_ID?.trim() || `${os.hostname()}-${process.pid}`;

  return {
    supabaseUrl,
    serviceRoleKey,
    workerId,
    pollIntervalMs,
    ffmpegPath,
    ffprobePath,
    providerSlug,
    pollTimeoutMs,
    r2,
  };
}
