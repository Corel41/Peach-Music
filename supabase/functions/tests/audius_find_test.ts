// Unit tests for the audius-find Edge Function. They inject a fake fetch with
// Audius search JSON; no network is used.
import { handleAudiusFind, pickMatch, titleScore, type AudiusTrack } from "../audius-find/handler.ts";

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}
function assertEquals<T>(got: T, want: T, msg: string): void {
  if (got !== want) throw new Error(`Assertion failed: ${msg} (got ${String(got)}, want ${String(want)})`);
}

const TRACKS: AudiusTrack[] = [
  {
    id: "gated-1",
    title: "Tumaini",
    duration: 200,
    permalink: "/sauti-band/tumaini-gated",
    user: { name: "Sauti Band", handle: "sautiband" },
    is_available: true,
    is_streamable: true,
    is_downloadable: true,
    is_download_gated: true,
  },
  {
    id: "free-1",
    title: "Tumaini",
    duration: 201,
    permalink: "/sauti-band/tumaini",
    artwork: { "480x480": "https://art.example/480.jpg" },
    user: { name: "Sauti Band", handle: "sautiband" },
    is_available: true,
    is_streamable: true,
    is_downloadable: true,
    is_stream_gated: false,
    is_download_gated: false,
  },
  {
    id: "other-1",
    title: "Another Song",
    duration: 180,
    permalink: "/x/another",
    user: { name: "Other" },
    is_available: true,
    is_streamable: true,
    is_downloadable: true,
  },
];

function request(body: unknown, headers: Record<string, string> = { Authorization: "Bearer test-jwt" }): Request {
  return new Request("http://localhost/functions/v1/audius-find", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function deps(fetchImpl: typeof fetch, extra: Record<string, unknown> = {}) {
  return {
    getUser: async (req: Request) =>
      req.headers.get("Authorization")?.startsWith("Bearer ") ? { userId: "user-1", jwt: "test-jwt" } : null,
    getEnabledProvider: async () => ({ slug: "audius", allowedHosts: ["audius.co", "www.audius.co"] }),
    fetchImpl,
    ...extra,
  };
}

Deno.test("audius-find: scores titles and names", () => {
  assertEquals(titleScore("Tumaini", "Tumaini"), 1, "exact title");
  assert(titleScore("Tumaini", "Tumaini (Remix)") >= 0.8, "contained title");
  assert(titleScore("Tumaini", "Another Song") < 0.6, "different title");
});

Deno.test("audius-find: pickMatch skips gated tracks and builds an Audius link", () => {
  const match = pickMatch(TRACKS, { title: "Tumaini", artist: "Sauti Band", durationMs: 200000 }, "");
  assert(match !== null, "has a match");
  assertEquals(match!.audius_id, "free-1", "chose the free track");
  assertEquals(match!.source_url, "https://audius.co/sauti-band/tumaini", "source url");
  assertEquals(match!.artwork_url, "https://art.example/480.jpg", "artwork url");
});

Deno.test("audius-find: pickMatch returns null when nothing fits", () => {
  const match = pickMatch(TRACKS, { title: "Completely Different", artist: "Nobody" }, "");
  assertEquals(match, null, "no match");
});

Deno.test("audius-find: pickMatch respects allowed_api_keys", () => {
  const gatedByKey: AudiusTrack[] = [
    {
      id: "keyed-1",
      title: "Tumaini",
      permalink: "/sauti-band/tumaini",
      user: { name: "Sauti Band" },
      is_available: true,
      is_streamable: true,
      is_downloadable: true,
      allowed_api_keys: ["secret-key"],
    },
  ];
  assertEquals(pickMatch(gatedByKey, { title: "Tumaini", artist: "Sauti Band" }, ""), null, "no key, no match");
  assert(pickMatch(gatedByKey, { title: "Tumaini", artist: "Sauti Band" }, "secret-key") !== null, "allowed key matches");
});

Deno.test("audius-find: unauthenticated request returns 401", async () => {
  const res = await handleAudiusFind(request({ title: "Tumaini" }, {}), deps(fetch));
  assertEquals(res.status, 401, "status");
});

Deno.test("audius-find: missing title returns 400", async () => {
  const res = await handleAudiusFind(request({ artist: "Sauti Band" }), deps(fetch));
  assertEquals(res.status, 400, "status");
});

Deno.test("audius-find: disabled provider returns 503", async () => {
  const res = await handleAudiusFind(
    request({ title: "Tumaini" }),
    deps(fetch, { getEnabledProvider: async () => null }),
  );
  assertEquals(res.status, 503, "status");
});

Deno.test("audius-find: searches Audius and returns the match without a key header", async () => {
  let seenUrl = "";
  let seenAuth: string | null = "unset";
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    seenUrl = String(input);
    seenAuth = new Headers(init?.headers).get("Authorization");
    return new Response(JSON.stringify({ data: TRACKS }), { status: 200 });
  }) as typeof fetch;
  const res = await handleAudiusFind(request({ title: "Tumaini", artist: "Sauti Band", duration_ms: 200000 }), deps(fetchImpl));
  assertEquals(res.status, 200, "status");
  assert(seenUrl.startsWith("https://api.audius.co/v1/tracks/search?query="), "search endpoint");
  assert(seenUrl.includes("app_name=PeachMusic"), "app name sent");
  assertEquals(seenAuth, null, "no Authorization header without a key");
  const body = await res.json();
  assertEquals(body.match.source_url, "https://audius.co/sauti-band/tumaini", "match returned");
});

Deno.test("audius-find: sends the API key when one is configured", async () => {
  let seenAuth: string | null = null;
  const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    seenAuth = new Headers(init?.headers).get("Authorization");
    return new Response(JSON.stringify({ data: [] }), { status: 200 });
  }) as typeof fetch;
  await handleAudiusFind(request({ title: "Tumaini" }), deps(fetchImpl, { apiKey: "abc123" }));
  assertEquals(seenAuth, "Bearer abc123", "key header");
});

Deno.test("audius-find: Audius error returns 502", async () => {
  const fetchImpl = (async () => new Response("bad", { status: 500 })) as typeof fetch;
  const res = await handleAudiusFind(request({ title: "Tumaini" }), deps(fetchImpl));
  assertEquals(res.status, 502, "status");
});
