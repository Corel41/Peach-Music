// POST /functions/v1/request-acquisition
// Body: { recording_key, source_url, source_metadata } ->
// 200 { job_id, status, song_id, is_new_job }.
// 401 unauthenticated, 400 bad input, 503 when no provider is enabled.

import { handleRequestAcquisition, type AcquisitionInput, type AcquisitionResult } from "./handler.ts";
import { createServiceClient, createUserClient, getUser } from "../_shared/auth.ts";

interface ProviderRow {
  slug: string;
  config?: { allowed_hosts?: unknown } | null;
}

// Reads the enabled provider configuration. The table is admin-only through RLS,
// so the short config read uses the service role.
async function getEnabledProvider() {
  const client = createServiceClient();
  const { data, error } = await client
    .from("acquisition_providers")
    .select("slug, config")
    .eq("is_enabled", true)
    .order("slug")
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;

  const row = data as unknown as ProviderRow;
  const rawHosts = row.config?.allowed_hosts;
  const allowedHosts = Array.isArray(rawHosts)
    ? rawHosts.filter((h): h is string => typeof h === "string").map((h) => h.toLowerCase())
    : [];
  return { slug: String(row.slug), allowedHosts };
}

async function requestAcquisition(jwt: string, input: AcquisitionInput): Promise<AcquisitionResult> {
  const client = createUserClient(jwt);
  const { data, error } = await client.rpc("request_acquisition", {
    p_source_url: input.source_url,
    p_source_metadata: input.source_metadata,
    p_recording_key: input.recording_key,
  });
  if (error) throw error;

  const raw = Array.isArray(data) ? data[0] : data;
  const row = raw as { job_id: string; job_status: string; song_id: string | null; is_new_job: boolean };
  return {
    job_id: row.job_id,
    job_status: row.job_status,
    song_id: row.song_id ?? null,
    is_new_job: row.is_new_job,
  };
}

if (import.meta.main) {
  Deno.serve((req) =>
    handleRequestAcquisition(req, {
      getUser,
      getEnabledProvider,
      requestAcquisition,
    })
  );
}
