// ffprobe-based audio validation and SHA-256 checksums.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export class InvalidAudioError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidAudioError";
  }
}

export interface ProbeResult {
  format: string;
  codec: string;
  durationMs: number;
  bitrateKbps: number | null;
  sampleRateHz: number | null;
  channels: number | null;
  sizeBytes: number;
  isLossless: boolean;
  checksumSha256: string;
}

export interface ProbeOptions {
  ffprobePath: string;
  ffmpegPath?: string;
}

export const ALLOWED_FORMATS = new Set(["mp3", "m4a", "mp4", "flac", "ogg", "opus", "wav"]);

const LOSSLESS_CODEC = /^(flac|alac|wavpack|ape|pcm_|truehd|mlp)/i;

interface FfprobeStream {
  codec_type?: string;
  codec_name?: string;
  duration?: string;
  bit_rate?: string;
  sample_rate?: string;
  channels?: number;
}

interface FfprobeOutput {
  format?: {
    format_name?: string;
    duration?: string;
    bit_rate?: string;
  };
  streams?: FfprobeStream[];
}

function normalizeFormat(formatName: string): string {
  const first = (formatName.split(",")[0] ?? "").trim().toLowerCase();
  switch (first) {
    // ffprobe reports m4a/mp4 files as "mov,mp4,m4a,3gp,3g2,mj2".
    case "mov":
      return "mp4";
    case "mp3":
      return "mp3";
    default:
      return first;
  }
}

export function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", (error) => reject(error));
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

export function isAllowedAudio(probe: ProbeResult): boolean {
  return (
    ALLOWED_FORMATS.has(probe.format.toLowerCase()) &&
    probe.durationMs > 0 &&
    probe.codec.length > 0
  );
}

export async function probeFile(filePath: string, opts: ProbeOptions): Promise<ProbeResult> {
  let stdout = "";
  try {
    const result = await execFileAsync(
      opts.ffprobePath,
      ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", filePath],
      { maxBuffer: 16 * 1024 * 1024, encoding: "utf8" },
    );
    stdout = typeof result.stdout === "string" ? result.stdout : String(result.stdout);
  } catch (error) {
    const message = error instanceof Error ? error.message.split("\n")[0] : "ffprobe failed";
    throw new InvalidAudioError(`ffprobe could not read the file: ${message}`);
  }

  let parsed: FfprobeOutput;
  try {
    parsed = JSON.parse(stdout) as FfprobeOutput;
  } catch {
    throw new InvalidAudioError("ffprobe returned invalid JSON");
  }

  const streams = parsed.streams ?? [];
  const audio = streams.find((stream) => stream.codec_type === "audio");
  if (!audio) {
    throw new InvalidAudioError("file has no audio stream");
  }

  const format = normalizeFormat(parsed.format?.format_name ?? "");
  const codec = (audio.codec_name ?? "").toLowerCase();
  if (!codec) {
    throw new InvalidAudioError("audio stream has no codec");
  }

  const durationSeconds = Number(parsed.format?.duration ?? audio.duration ?? "NaN");
  const durationMs =
    Number.isFinite(durationSeconds) && durationSeconds > 0
      ? Math.round(durationSeconds * 1000)
      : 0;

  const bitrateRaw = Number(parsed.format?.bit_rate ?? audio.bit_rate ?? "NaN");
  const bitrateKbps = Number.isFinite(bitrateRaw) && bitrateRaw > 0 ? Math.round(bitrateRaw / 1000) : null;

  const sampleRateRaw = Number(audio.sample_rate ?? "NaN");
  const sampleRateHz = Number.isFinite(sampleRateRaw) && sampleRateRaw > 0 ? Math.round(sampleRateRaw) : null;

  const channels = typeof audio.channels === "number" && audio.channels > 0 ? audio.channels : null;

  const fileStat = await stat(filePath);
  const checksumSha256 = await sha256File(filePath);

  return {
    format,
    codec,
    durationMs,
    bitrateKbps,
    sampleRateHz,
    channels,
    sizeBytes: fileStat.size,
    isLossless: LOSSLESS_CODEC.test(codec),
    checksumSha256,
  };
}
