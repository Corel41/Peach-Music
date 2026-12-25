// POST /functions/v1/audius-find
// Finds a public, downloadable Audius track for a title and artist so the app
// can request it through request-acquisition. No audio passes through here.

import { handleAudiusFind } from "./handler.ts";
import { getUser } from "../_shared/auth.ts";
import { getEnabledProvider } from "../_shared/provider.ts";

if (import.meta.main) {
  Deno.serve((req) =>
    handleAudiusFind(req, {
      getUser,
      getEnabledProvider,
      apiKey: Deno.env.get("AUDIUS_API_KEY") ?? null,
    })
  );
}
