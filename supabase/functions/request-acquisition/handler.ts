// Handler for POST /functions/v1/request-acquisition.
// Validates the request, checks the enabled provider's host allow list, then calls
// the request_acquisition RPC with the user's JWT.

import { jsonResponse, preflight } from "../_shared/cors.ts";

export interface EnabledProvider {
  slug: string;
  allowedHosts: string[];
}

export interface AcquisitionInput {
  recording_key: string;
  source_url: string;
  source_metadata: Record<string, unknown>;
}

export interface AcquisitionResult {
  job_id: string;
  job_status: string;
  song_id: string | null;
  is_new_job: boolean;
}

export interface RequestAcquisitionDeps {
  getUser(req: Request): Promise<{ userId: string; jwt: string } | null>;
  getEnabledProvider(): Promise<EnabledProvider | null>;
  requestAcquisition(jwt: string, input: AcquisitionInput): Promise<AcquisitionResult>;
}

export async function handleRequestAcquisition(
  req: Request,
  deps: RequestAcquisitionDeps,
): Promise<Response> {
  const options = preflight(req);
  if (options) return options;
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);

  const user = await deps.getUser(req);
  if (!user) return jsonResponse({ error: "unauthenticated" }, 401);

  let body: Record<string, unknown>;
  try {
    const parsedBody = await req.json();
    if (typeof parsedBody !== "object" || parsedBody === null || Array.isArray(parsedBody)) {
      return jsonResponse({ error: "invalid_json" }, 400);
    }
    body = parsedBody as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "invalid_json" }, 400);
  }

  const recordingKey = typeof body.recording_key === "string" ? body.recording_key.trim() : "";
  if (!recordingKey) return jsonResponse({ error: "recording_key_required" }, 400);

  const sourceUrl = typeof body.source_url === "string" ? body.source_url.trim() : "";
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(sourceUrl);
  } catch {
    return jsonResponse({ error: "invalid_source_url" }, 400);
  }
  if (parsedUrl.protocol !== "https:") {
    return jsonResponse({ error: "source_url_must_be_https" }, 400);
  }

  const provider = await deps.getEnabledProvider();
  const allowedHosts = provider?.allowedHosts ?? [];
  if (!provider || allowedHosts.length === 0) {
    return jsonResponse({ error: "provider_not_configured" }, 503);
  }
  if (!allowedHosts.includes(parsedUrl.hostname.toLowerCase())) {
    return jsonResponse({ error: "unsupported_source_host" }, 400);
  }

  const rawMeta = body.source_metadata;
  const sourceMetadata =
    typeof rawMeta === "object" && rawMeta !== null && !Array.isArray(rawMeta)
      ? (rawMeta as Record<string, unknown>)
      : {};

  try {
    const result = await deps.requestAcquisition(user.jwt, {
      recording_key: recordingKey,
      source_url: parsedUrl.toString(),
      source_metadata: sourceMetadata,
    });
    return jsonResponse(
      {
        job_id: result.job_id,
        status: result.job_status,
        song_id: result.song_id ?? null,
        is_new_job: result.is_new_job,
      },
      200,
    );
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code === "42501") return jsonResponse({ error: "forbidden" }, 403);
    if (code === "22023") return jsonResponse({ error: "invalid_request" }, 400);
    return jsonResponse({ error: "acquisition_request_failed" }, 500);
  }
}
