import { test } from "node:test";
import assert from "node:assert/strict";

import { AudiusProvider, mapAudiusError } from "../src/providers/audius.ts";
import { ProviderError } from "../src/providers/provider.ts";

interface Call {
  url: string;
  init: RequestInit | undefined;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function redirect(location: string, status = 302): Response {
  return new Response(null, { status, headers: { Location: location } });
}

function track(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      id: "t1",
      title: "Tumaini",
      duration: 200,
      is_available: true,
      is_streamable: true,
      is_stream_gated: false,
      is_downloadable: true,
      is_download_gated: false,
      allowed_api_keys: null,
      ...overrides,
    },
  };
}

function makeProvider(handler: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const provider = new AudiusProvider({
    apiKey: "test-key",
    fetchImpl: async (input, init) => {
      const call = { url: String(input), init };
      calls.push(call);
      return await handler(call);
    },
    sleep: async () => {},
  });
  return { provider, calls };
}

const SOURCE = "https://audius.co/sauti-band/tumaini";

test("submit rejects a track that is not downloadable", async () => {
  const { provider } = makeProvider((call) => {
    if (call.url.includes("/resolve")) return redirect("/v1/tracks/t1");
    return jsonResponse(track({ is_downloadable: false }));
  });
  await assert.rejects(
    () => provider.submit({ sourceUrl: SOURCE, recordingKey: "k", metadata: {} }),
    (err: unknown) => err instanceof ProviderError && err.code === "not_downloadable",
  );
});

test("poll reports a gated track as not_streamable", async () => {
  const { provider } = makeProvider(() => jsonResponse(track({ is_stream_gated: true })));
  const state = await provider.poll("t1");
  assert.deepEqual(state.state, "failed");
  assert.equal(state.state === "failed" ? state.code : "", "not_streamable");
});

test("submit rejects a resolve redirect to a user profile", async () => {
  const { provider } = makeProvider(() => redirect("/v1/users/u1"));
  await assert.rejects(
    () => provider.submit({ sourceUrl: SOURCE, recordingKey: "k", metadata: {} }),
    (err: unknown) => err instanceof ProviderError && err.code === "unsupported_source",
  );
});

test("submit rejects a source URL outside the allowed hosts", async () => {
  const { provider, calls } = makeProvider(() => redirect("/v1/tracks/t1"));
  await assert.rejects(
    () => provider.submit({ sourceUrl: "https://evil.example/track", recordingKey: "k", metadata: {} }),
    (err: unknown) => err instanceof ProviderError && err.code === "unsupported_source",
  );
  assert.equal(calls.length, 0);
});

test("submit resolves a download-only track and poll returns the download endpoint", async () => {
  const { provider, calls } = makeProvider((call) => {
    if (call.url.includes("/resolve")) return redirect("https://api.audius.co/v1/tracks/t1");
    return jsonResponse(track());
  });
  const { providerJobId } = await provider.submit({ sourceUrl: SOURCE, recordingKey: "k", metadata: {} });
  assert.equal(providerJobId, "t1");
  assert.match(calls[0]?.url ?? "", /\/v1\/resolve\?url=https%3A%2F%2Faudius\.co%2Fsauti-band%2Ftumaini/);

  const state = await provider.poll("t1");
  assert.equal(state.state, "ready");
  assert.equal(state.state === "ready" ? state.downloadUrl : "", "https://api.audius.co/v1/tracks/t1/download");
});

test("poll reports a gated track that is downloadable but not streamable as failed", async () => {
  const { provider } = makeProvider(() => jsonResponse(track({ is_streamable: false })));
  const state = await provider.poll("t1");
  assert.equal(state.state === "failed" ? state.code : "", "not_streamable");
});

test("poll reports an unavailable track as unavailable", async () => {
  const { provider } = makeProvider(() => jsonResponse(track({ is_available: false })));
  const state = await provider.poll("t1");
  assert.equal(state.state === "failed" ? state.code : "", "unavailable");
});

test("poll reports api_key_not_allowed when the key is not in allowed_api_keys", async () => {
  const { provider } = makeProvider(() => jsonResponse(track({ allowed_api_keys: ["other-key"] })));
  const state = await provider.poll("t1");
  assert.equal(state.state === "failed" ? state.code : "", "api_key_not_allowed");
});

test("download rejects a download URL on another host and a stream URL", async () => {
  const { provider, calls } = makeProvider(() => jsonResponse({}));
  await assert.rejects(
    () => provider.download("https://evil.example/v1/tracks/t1/download"),
    (err: unknown) => err instanceof ProviderError && err.code === "invalid_download_url",
  );
  await assert.rejects(
    () => provider.download("https://api.audius.co/v1/tracks/t1/stream"),
    (err: unknown) => err instanceof ProviderError && err.code === "invalid_download_url",
  );
  await assert.rejects(
    () => provider.download("http://api.audius.co/v1/tracks/t1/download"),
    (err: unknown) => err instanceof ProviderError && err.code === "invalid_download_url",
  );
  assert.equal(calls.length, 0);
});

test("download streams bytes from the Audius download endpoint", async () => {
  const bytes = new Uint8Array([1, 2, 3, 4]);
  const { provider, calls } = makeProvider(
    () => new Response(bytes, { status: 200, headers: { "Content-Type": "audio/mpeg" } }),
  );
  const result = await provider.download("https://api.audius.co/v1/tracks/t1/download");
  assert.equal(result.contentType, "audio/mpeg");
  const text = new Uint8Array(await new Response(result.stream).arrayBuffer());
  assert.deepEqual(Array.from(text), [1, 2, 3, 4]);
  assert.equal(calls[0]?.init?.redirect, "follow");
  const headers = calls[0]?.init?.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer test-key");
});

test("download maps a non-downloadable API error to ProviderError", async () => {
  const { provider } = makeProvider(
    () => jsonResponse({ code: 404, error: "track is not downloadable" }, 404),
  );
  await assert.rejects(
    () => provider.download("https://api.audius.co/v1/tracks/t1/download"),
    (err: unknown) => err instanceof ProviderError && err.code === "not_downloadable",
  );
});

test("getTrack retries a 429 and then succeeds", async () => {
  let trackCalls = 0;
  const { provider } = makeProvider((call) => {
    if (call.url.includes("/resolve")) return redirect("/v1/tracks/t1");
    trackCalls++;
    if (trackCalls === 1) return jsonResponse({ code: 429, error: "rate limited" }, 429);
    return jsonResponse(track());
  });
  const { providerJobId } = await provider.submit({ sourceUrl: SOURCE, recordingKey: "k", metadata: {} });
  assert.equal(providerJobId, "t1");
  assert.equal(trackCalls, 2);
});

test("persistent 5xx becomes provider_unavailable", async () => {
  const { provider } = makeProvider(() => jsonResponse({ code: 500, error: "boom" }, 500));
  const state = await provider.poll("t1");
  assert.equal(state.state === "failed" ? state.code : "", "provider_unavailable");
});

test("mapAudiusError maps observed responses", () => {
  assert.equal(mapAudiusError(400, '{"code":400,"error":"invalid trackId"}').code, "not_found");
  assert.equal(mapAudiusError(404, '{"code":404,"error":"track is not downloadable"}').code, "not_downloadable");
  assert.equal(mapAudiusError(403, '{"code":403,"error":"track not streamable"}').code, "not_streamable");
  assert.equal(mapAudiusError(429, "{}").code, "provider_unavailable");
  assert.equal(mapAudiusError(503, "{}").code, "provider_unavailable");
});
