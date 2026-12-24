import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  InvalidAudioError,
  isAllowedAudio,
  probeFile,
  sha256File,
  type ProbeResult,
} from "../src/media/probe.ts";

const STATIC_DIR = "/tmp/tools/ffmpeg-7.0.2-amd64-static";
const FFMPEG = process.env.FFMPEG_PATH || (existsSync(`${STATIC_DIR}/ffmpeg`) ? `${STATIC_DIR}/ffmpeg` : "ffmpeg");
const FFPROBE = process.env.FFPROBE_PATH || (existsSync(`${STATIC_DIR}/ffprobe`) ? `${STATIC_DIR}/ffprobe` : "ffprobe");

let dir = "";

before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "peach-probe-"));
  execFileSync(FFMPEG, [
    "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
    "-codec:a", "libmp3lame", "-b:a", "128k", path.join(dir, "tone.mp3"),
  ]);
  execFileSync(FFMPEG, [
    "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black:s=16x16:d=1",
    "-an", "-c:v", "mpeg4", path.join(dir, "video-only.mp4"),
  ]);
  writeFileSync(path.join(dir, "text-as-audio.mp3"), "this is not audio data\n");
});

after(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

test("probeFile reads a generated MP3", async () => {
  const file = path.join(dir, "tone.mp3");
  const probe = await probeFile(file, { ffprobePath: FFPROBE, ffmpegPath: FFMPEG });
  assert.equal(probe.format, "mp3");
  assert.equal(probe.codec, "mp3");
  assert.ok(Math.abs(probe.durationMs - 2000) <= 150, `durationMs was ${probe.durationMs}`);
  assert.equal(probe.isLossless, false);
  assert.ok(probe.sizeBytes > 0);
  assert.ok(probe.sampleRateHz === 44100, `sampleRateHz was ${probe.sampleRateHz}`);
  assert.equal(probe.channels, 1);
  assert.ok(probe.bitrateKbps !== null && probe.bitrateKbps > 0);
  assert.equal(isAllowedAudio(probe), true);
});

test("checksumSha256 matches sha256sum of the same file", async () => {
  const file = path.join(dir, "tone.mp3");
  const probe = await probeFile(file, { ffprobePath: FFPROBE });
  const expected = execFileSync("sha256sum", [file], { encoding: "utf8" }).split(/\s+/)[0] ?? "";
  assert.equal(probe.checksumSha256, expected);
  assert.equal(await sha256File(file), expected);
});

test("probeFile hashes a buffer of bytes", async () => {
  const file = path.join(dir, "tone.mp3");
  const expected = createHash("sha256").update(readFileSync(file)).digest("hex");
  assert.equal(await sha256File(file), expected);
});

test("probeFile rejects a text file renamed .mp3 with InvalidAudioError", async () => {
  await assert.rejects(
    () => probeFile(path.join(dir, "text-as-audio.mp3"), { ffprobePath: FFPROBE }),
    (err: unknown) => err instanceof InvalidAudioError,
  );
});

test("probeFile rejects a video-only mp4 with InvalidAudioError", async () => {
  await assert.rejects(
    () => probeFile(path.join(dir, "video-only.mp4"), { ffprobePath: FFPROBE, ffmpegPath: FFMPEG }),
    (err: unknown) => err instanceof InvalidAudioError,
  );
});

test("isAllowedAudio rejects a video-only or unknown result", () => {
  const base: ProbeResult = {
    format: "mp4", codec: "aac", durationMs: 2000, bitrateKbps: 128,
    sampleRateHz: 44100, channels: 2, sizeBytes: 1000, isLossless: false, checksumSha256: "x",
  };
  assert.equal(isAllowedAudio(base), true);
  assert.equal(isAllowedAudio({ ...base, codec: "" }), false, "no audio stream");
  assert.equal(isAllowedAudio({ ...base, durationMs: 0 }), false, "zero length");
  assert.equal(isAllowedAudio({ ...base, format: "matroska" }), false, "unknown container");
  assert.equal(isAllowedAudio({ ...base, format: "flac", codec: "flac", isLossless: true }), true);
  assert.equal(isAllowedAudio({ ...base, format: "wav", codec: "pcm_s16le", isLossless: true }), true);
  assert.equal(isAllowedAudio({ ...base, format: "ogg", codec: "opus" }), true);
  assert.equal(isAllowedAudio({ ...base, format: "mp3", codec: "mp3" }), true);
});
