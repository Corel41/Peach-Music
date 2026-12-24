// Unit tests for the request-acquisition Edge Function handler.
// They inject fake auth, provider lookup and RPC calls; no local stack is needed.
import { handleRequestAcquisition } from "../request-acquisition/handler.ts";

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}
function assertEquals<T>(got: T, want: T, msg: string): void {
  if (got !== want) throw new Error(`Assertion failed: ${msg} (got ${String(got)}, want ${String(want)})`);
}

const BODY = {
  recording_key: "abc123",
  source_url: "https://audius.co/sauti-band/tumaini",
  source_metadata: { title: "Tumaini" },
};

function request(body: unknown, headers: Record<string, string> = { Authorization: "Bearer test-jwt" }): Request {
  return new Request("http://localhost/functions/v1/request-acquisition", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function deps(overrides: Record<string, unknown> = {}) {
  return {
    getUser: async (req: Request) =>
      req.headers.get("Authorization")?.startsWith("Bearer ") ? { userId: "user-1", jwt: "test-jwt" } : null,
    getEnabledProvider: async () => ({ slug: "audius", allowedHosts: ["audius.co", "www.audius.co"] }),
    requestAcquisition: async (_jwt: string, _input: { recording_key: string; source_url: string; source_metadata: Record<string, unknown> }) => ({
      job_id: "job-1",
      job_status: "pending",
      song_id: null,
      is_new_job: true,
    }),
    ...overrides,
  };
}

Deno.test("request-acquisition: unauthenticated request returns 401", async () => {
  const res = await handleRequestAcquisition(request(BODY, {}), deps());
  assertEquals(res.status, 401, "status");
});

Deno.test("request-acquisition: non-https source_url returns 400", async () => {
  const res = await handleRequestAcquisition(request({ ...BODY, source_url: "http://x" }), deps());
  assertEquals(res.status, 400, "status");
});

Deno.test("request-acquisition: empty recording_key returns 400", async () => {
  const res = await handleRequestAcquisition(request({ ...BODY, recording_key: "  " }), deps());
  assertEquals(res.status, 400, "status");
});

Deno.test("request-acquisition: disabled provider returns 503 provider_not_configured", async () => {
  const res = await handleRequestAcquisition(request(BODY), deps({ getEnabledProvider: async () => null }));
  assertEquals(res.status, 503, "status");
  const body = await res.json();
  assertEquals(body.error, "provider_not_configured", "error code");
});

Deno.test("request-acquisition: host outside the provider allow list returns 400", async () => {
  let called = false;
  const res = await handleRequestAcquisition(
    request({ ...BODY, source_url: "https://evil.example/track" }),
    deps({ requestAcquisition: async () => { called = true; return { job_id: "x", job_status: "pending", song_id: null, is_new_job: true }; } }),
  );
  assertEquals(res.status, 400, "status");
  assert(!called, "RPC is not called for a disallowed host");
});

Deno.test("request-acquisition: valid request returns the job and passes the user JWT", async () => {
  let seenJwt = "";
  let seenInput: { recording_key?: string; source_url?: string } = {};
  const res = await handleRequestAcquisition(
    request(BODY),
    deps({
      requestAcquisition: async (jwt: string, input: { recording_key: string; source_url: string; source_metadata: Record<string, unknown> }) => {
        seenJwt = jwt;
        seenInput = input;
        return { job_id: "job-1", job_status: "pending", song_id: null, is_new_job: true };
      },
    }),
  );
  assertEquals(res.status, 200, "status");
  const body = await res.json();
  assertEquals(body.job_id, "job-1", "job_id");
  assertEquals(body.status, "pending", "status field");
  assertEquals(body.is_new_job, true, "is_new_job");
  assertEquals(body.song_id, null, "song_id");
  assertEquals(seenJwt, "test-jwt", "user JWT is passed to the RPC");
  assertEquals(seenInput.recording_key, "abc123", "recording key is forwarded");
  assertEquals(seenInput.source_url, BODY.source_url, "source url is forwarded");
});
