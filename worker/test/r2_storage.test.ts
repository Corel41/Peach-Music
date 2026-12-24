import { test } from "node:test";
import assert from "node:assert/strict";

import { originalAudioKey, temporaryKey } from "../src/storage/object_storage.ts";
import { MemoryStorage } from "../src/storage/memory_storage.ts";
import { R2Storage } from "../src/storage/r2_storage.ts";

test("originalAudioKey and temporaryKey build the spec layout", () => {
  assert.equal(originalAudioKey("a1", "abc", "mp3"), "audio/original/a1/abc.mp3");
  assert.equal(originalAudioKey("a1", "abc", "flac"), "audio/original/a1/abc.flac");
  assert.equal(originalAudioKey("a1", "abc", "wav"), "audio/original/a1/abc.wav");
  assert.equal(temporaryKey("j1", "x.bin"), "temporary/j1/x.bin");
});

test("MemoryStorage put/head/delete contract", async () => {
  const storage = new MemoryStorage();
  const key = "audio/original/a1/abc.mp3";

  const put = await storage.putObject(key, new Uint8Array([1, 2, 3]), "audio/mpeg");
  assert.equal(put.sizeBytes, 3);
  assert.ok(put.etag.length > 0);
  assert.deepEqual(await storage.headObject(key), { exists: true, sizeBytes: 3 });
  const missing = await storage.headObject("missing/key");
  assert.equal(missing.exists, false);

  // Uploading the same key again overwrites (idempotent upload).
  const again = await storage.putObject(key, new Uint8Array([4, 5]), "audio/mpeg");
  assert.equal(again.sizeBytes, 2);
  assert.equal((await storage.headObject(key)).sizeBytes, 2);
  assert.equal(storage.putCalls, 2);

  await storage.deleteObject(key);
  assert.equal((await storage.headObject(key)).exists, false);
  // Deleting a missing key is a no-op.
  await storage.deleteObject("missing/key");
});

test("MemoryStorage accepts a ReadableStream body and signs get urls", async () => {
  const storage = new MemoryStorage();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array([9, 8, 7, 6]));
      controller.close();
    },
  });
  const put = await storage.putObject("temporary/j1/source", stream, "application/octet-stream");
  assert.equal(put.sizeBytes, 4);
  const url = await storage.signGetUrl("temporary/j1/source", 300);
  assert.ok(url.startsWith("memory://"));
  assert.ok(url.includes("expires=300"));
});

test("R2Storage signs GET urls with the configured endpoint and clamps expiry", async () => {
  const storage = new R2Storage({
    accountId: "acc123",
    accessKeyId: "AKIDTEST",
    secretAccessKey: "super-secret-value",
    bucketName: "peach-music-media",
    endpoint: "https://acc123.r2.cloudflarestorage.com",
    publicBaseUrl: "",
  });
  const url = await storage.signGetUrl("audio/original/a1/abc.mp3", 300);
  assert.ok(
    url.startsWith("https://acc123.r2.cloudflarestorage.com/peach-music-media/audio/original/a1/abc.mp3?"),
    `unexpected url ${url}`,
  );
  assert.ok(url.includes("X-Amz-Expires=300"), "expiry");
  assert.ok(url.includes("X-Amz-Signature="), "signature");
  assert.match(url, /response-content-type=audio(%2F|\/)mpeg/, "mp3 response content type");
  assert.ok(!url.includes("super-secret-value"), "secret never appears in the url");

  const short = await storage.signGetUrl("audio/original/a1/abc.flac", 5);
  assert.ok(short.includes("X-Amz-Expires=60"), "short expiry clamps to 60");
  const long = await storage.signGetUrl("audio/original/a1/abc.flac", 99999);
  assert.ok(long.includes("X-Amz-Expires=3600"), "long expiry clamps to 3600");
  assert.ok(!long.includes("response-content-type"), "no content type for non-mp3");
});
