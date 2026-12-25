// Reads the enabled acquisition provider. The table is admin-only through RLS,
// so the short config read uses the service role.

import { createServiceClient } from "./auth.ts";

export interface EnabledProvider {
  slug: string;
  allowedHosts: string[];
}

interface ProviderRow {
  slug: string;
  config?: { allowed_hosts?: unknown } | null;
}

export async function getEnabledProvider(): Promise<EnabledProvider | null> {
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
