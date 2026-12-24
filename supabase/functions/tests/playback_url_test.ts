// Unit tests for the playback-url Edge Function handler.
// They inject fake auth and catalogue lookups; no local stack is needed.
import { handlePlaybackUrl } from "../playback-url/handler.ts";
import { createR2Signer } from "../_shared/r2.ts";

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}
function assertEquals<T>(got: T, want: T, msg: string): void {
  if (got !== want) throw new Error(`Assertion failed: ${msg} (got ${String(got)}, want ${String(want)})`);
}

function request(body: unknown, headers: Record<string, string> = { Authorization: "Bearer test-jwt" }): Request {
  return new Request("http://localhost/functions/v1/playback-url", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const PUBLISHED_SONG = "11111111-1111-1111-1111-111111111111";
const UNPUBLISHED_SONG = "22222222-2222-2222-2222-222222222222";

const signer = createR2Signer({
  endpoint: "https://acc123.r2.cloudflarestorage.com",
  bucket: "peach-music-media",
  accessKeyId: "AKIDTEST",
  secretAccessKey: "secret-test-value",
  now: () => new Date("2026-12-24T10:00:00Z"),
});

function deps(overrides: Record<string, unknown> = {}) {
  return {
    getUser: async (req: Request) =>
      req.headers.get("Authorization")?.startsWith("Bearer ") ? { userId: "user-1", jwt: "test-jwt" } : null,
    findPlayableAsset: async (songId: string) =>
      songId === PUBLISHED_SONG
        ? { storageKey: "audio/original/asset-1/checksum-1.mp3", format: "mp3" }
        : null,
    signGetUrl: signer.signGetUrl,
    ...overrides,
  };
}

Deno.test("playback-url: no Authorization header returns 401", async () => {
  const res = await handlePlaybackUrl(request({ song_id: PUBLISHED_SONG }, {}), deps());
  assertEquals(res.status, 401, "status");
  const body = await res.json();
  assert(!("url" in body), "no url on 401");
});

Deno.test("playback-url: published song with ready asset returns a 300 second signed url", async () => {
  const res = await handlePlaybackUrl(request({ song_id: PUBLISHED_SONG }), deps());
  assertEquals(res.status, 200, "status");
  const body = await res.json();
  assert(typeof body.url === "string", "url is a string");
  assert(body.url.startsWith("https://"), "url is https");
  assert(body.url.includes("X-Amz-Expires=300"), "url carries the 300 second expiry");
  assert(body.url.includes("X-Amz-Signature="), "url is signed");
  assert(body.url.includes("audio/original/asset-1/checksum-1.mp3"), "url points at the stored key");
  assertEquals(body.expires_in_seconds, 300, "expires_in_seconds");
});

Deno.test("playback-url: unpublished song returns 404 and no url", async () => {
  const res = await handlePlaybackUrl(request({ song_id: UNPUBLISHED_SONG }), deps());
  assertEquals(res.status, 404, "status");
  const body = await res.json();
  assert(!("url" in body), "no url on 404");
});

Deno.test("playback-url: unknown song id returns 404", async () => {
  const res = await handlePlaybackUrl(request({ song_id: "33333333-3333-3333-3333-333333333333" }), deps());
  assertEquals(res.status, 404, "status");
  const body = await res.json();
  assert(!("url" in body), "no url on 404");
});

Deno.test("playback-url: non-uuid song_id returns 400", async () => {
  const res = await handlePlaybackUrl(request({ song_id: "not-a-uuid" }), deps());
  assertEquals(res.status, 400, "status");
});

Deno.test("r2 signer: rejects keys with path traversal and clamps expiry", async () => {
  let threw = false;
  try {
    await signer.signGetUrl("../secret", 300);
  } catch {
    threw = true;
  }
  assert(threw, "path traversal key is rejected");
  const shortUrl = await signer.signGetUrl("audio/original/a/b.mp3", 5);
  assert(shortUrl.includes("X-Amz-Expires=60"), "short expiry is clamped to 60");
  const longUrl = await signer.signGetUrl("audio/original/a/b.mp3", 99999);
  assert(longUrl.includes("X-Amz-Expires=3600"), "long expiry is clamped to 3600");
});
