import { test } from "node:test";
import assert from "node:assert/strict";

import { ConfigError, loadConfig } from "../src/config.ts";
import { createProvider } from "../src/providers/provider.ts";

test("loadConfig({}) throws ConfigError naming SUPABASE_URL", () => {
  assert.throws(
    () => loadConfig({}),
    (err: unknown) => err instanceof ConfigError && /SUPABASE_URL/.test(err.message),
  );
});

test("loadConfig reads the full env and derives ffprobe next to ffmpeg", () => {
  const config = loadConfig({
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
    R2_ACCOUNT_ID: "acc",
    R2_ACCESS_KEY_ID: "akey",
    R2_SECRET_ACCESS_KEY: "skey",
    R2_BUCKET_NAME: "peach-music-media",
    R2_ENDPOINT: "https://acc.r2.cloudflarestorage.com",
    ACQUISITION_PROVIDER: "audius",
    FFMPEG_PATH: "/opt/bin/ffmpeg",
    POLL_INTERVAL_MS: "1500",
  });
  assert.equal(config.supabaseUrl, "https://example.supabase.co");
  assert.equal(config.providerSlug, "audius");
  assert.equal(config.pollIntervalMs, 1500);
  assert.equal(config.ffmpegPath, "/opt/bin/ffmpeg");
  assert.equal(config.ffprobePath, "/opt/bin/ffprobe");
  assert.equal(config.r2.bucketName, "peach-music-media");
  assert.equal(config.r2.publicBaseUrl, "");
  assert.ok(config.workerId.length > 0);
});

test("createProvider('fixture', ...) works only in test mode", () => {
  const provider = createProvider("fixture", { NODE_ENV: "test" });
  assert.equal(provider.slug, "fixture");

  assert.throws(() => createProvider("fixture", { NODE_ENV: "production" }));
  assert.throws(() => createProvider("fixture", {}));
});

test("createProvider('unknown') throws", () => {
  assert.throws(() => createProvider("unknown", { NODE_ENV: "test" }));
});

test("createProvider('audius') without AUDIUS_API_KEY throws ConfigError naming AUDIUS_API_KEY", () => {
  assert.throws(
    () => createProvider("audius", { NODE_ENV: "production" }),
    (err: unknown) => err instanceof ConfigError && /AUDIUS_API_KEY/.test(err.message),
  );
});

test("createProvider('audius') with a key returns the Audius provider", () => {
  const provider = createProvider("audius", { NODE_ENV: "production", AUDIUS_API_KEY: "test-key" });
  assert.equal(provider.slug, "audius");
  assert.deepEqual(provider.allowedHosts, ["audius.co", "www.audius.co"]);
});
