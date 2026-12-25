// POST /functions/v1/import-playlist
// Reads a public YouTube or YouTube Music playlist/video link and returns its
// song list. Songs are then matched against the Peach catalogue by the app.

import { handleImportPlaylist } from "./handler.ts";
import { getUser } from "../_shared/auth.ts";

if (import.meta.main) {
  Deno.serve((req) => handleImportPlaylist(req, { getUser }));
}
