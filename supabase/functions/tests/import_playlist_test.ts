// Unit tests for the import-playlist Edge Function and the YouTube page parser.
// They inject a fake fetch with saved page HTML; no network is used.
import { handleImportPlaylist } from "../import-playlist/handler.ts";
import { parseLengthMs, parseOEmbed, parsePlaylistHtml, parseYouTubeLink } from "../_shared/youtube.ts";

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}
function assertEquals<T>(got: T, want: T, msg: string): void {
  if (got !== want) throw new Error(`Assertion failed: ${msg} (got ${String(got)}, want ${String(want)})`);
}

const PAGE = `<html><body><script>var ytInitialData = ${JSON.stringify({
  metadata: { playlistMetadataRenderer: { title: "Road Trip Mix" } },
  contents: {
    twoColumnBrowseResultsRenderer: {
      tabs: [
        {
          tabRenderer: {
            content: {
              sectionListRenderer: {
                contents: [
                  {
                    itemSectionRenderer: {
                      contents: [
                        {
                          playlistVideoListRenderer: {
                            contents: [
                              {
                                playlistVideoRenderer: {
                                  videoId: "dQw4w9WgXcQ",
                                  title: { runs: [{ text: "Tumaini" }] },
                                  shortBylineText: { runs: [{ text: "Sauti Band - Topic" }] },
                                  lengthText: { simpleText: "3:45" },
                                },
                              },
                              {
                                playlistVideoRenderer: {
                                  videoId: "dQw4w9WgXcQ",
                                  title: { runs: [{ text: "Duplicate entry" }] },
                                  lengthText: { simpleText: "1:00" },
                                },
                              },
                              {
                                playlistVideoRenderer: {
                                  videoId: "9bZkp7q19f0",
                                  title: { simpleText: "Live Song" },
                                  longBylineText: { runs: [{ text: "Some Artist" }] },
                                  lengthText: { simpleText: "1:02:03" },
                                },
                              },
                            ],
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
          },
        },
      ],
    },
  },
})};</script></body></html>`;

function request(body: unknown, headers: Record<string, string> = { Authorization: "Bearer test-jwt" }): Request {
  return new Request("http://localhost/functions/v1/import-playlist", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function deps(fetchImpl: typeof fetch) {
  return {
    getUser: async (req: Request) =>
      req.headers.get("Authorization")?.startsWith("Bearer ") ? { userId: "user-1", jwt: "test-jwt" } : null,
    fetchImpl,
  };
}

Deno.test("youtube: link parser accepts playlist, music, youtu.be and watch links", () => {
  assertEquals(parseYouTubeLink("https://www.youtube.com/playlist?list=PL1234567890abcdef")?.id, "PL1234567890abcdef", "playlist");
  assertEquals(parseYouTubeLink("https://music.youtube.com/playlist?list=OLAK5uy_abcdefghij")?.kind, "playlist", "music playlist");
  assertEquals(parseYouTubeLink("https://youtu.be/dQw4w9WgXcQ")?.id, "dQw4w9WgXcQ", "youtu.be");
  assertEquals(parseYouTubeLink("https://www.youtube.com/watch?v=dQw4w9WgXcQ")?.id, "dQw4w9WgXcQ", "watch");
  assertEquals(parseYouTubeLink("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1234567890abcdef")?.kind, "playlist", "watch inside playlist");
  assertEquals(parseYouTubeLink("https://example.com/playlist?list=PL1234567890abcdef"), null, "other host rejected");
  assertEquals(parseYouTubeLink("not a link"), null, "garbage rejected");
  assertEquals(parseYouTubeLink("https://www.youtube.com/playlist?list=short"), null, "short list id rejected");
});

Deno.test("youtube: length parser reads mm:ss and hh:mm:ss", () => {
  assertEquals(parseLengthMs("3:45"), 225000, "3:45");
  assertEquals(parseLengthMs("1:02:03"), 3723000, "1:02:03");
  assertEquals(parseLengthMs("abc"), null, "bad text");
  assertEquals(parseLengthMs(""), null, "empty");
});

Deno.test("youtube: playlist page parser reads title, tracks and drops duplicates", () => {
  const parsed = parsePlaylistHtml(PAGE);
  assertEquals(parsed.title, "Road Trip Mix", "playlist title");
  assertEquals(parsed.tracks.length, 2, "duplicate video id dropped");
  assertEquals(parsed.tracks[0].title, "Tumaini", "first title");
  assertEquals(parsed.tracks[0].artist, "Sauti Band", "Topic suffix removed");
  assertEquals(parsed.tracks[0].duration_ms, 225000, "first duration");
  assertEquals(parsed.tracks[1].duration_ms, 3723000, "long duration");
});

Deno.test("import-playlist: unauthenticated request returns 401", async () => {
  const res = await handleImportPlaylist(request({ url: "https://youtu.be/dQw4w9WgXcQ" }, {}), deps(fetch));
  assertEquals(res.status, 401, "status");
});

Deno.test("import-playlist: non-YouTube link returns 400 and never fetches", async () => {
  let called = false;
  const fetchImpl = (async () => {
    called = true;
    return new Response("", { status: 200 });
  }) as typeof fetch;
  const res = await handleImportPlaylist(request({ url: "https://example.com/playlist?list=PL1234567890abcdef" }), deps(fetchImpl));
  assertEquals(res.status, 400, "status");
  assert(!called, "fetch is not called for a disallowed host");
});

Deno.test("import-playlist: playlist link returns tracks from the page", async () => {
  let seenUrl = "";
  const fetchImpl = (async (input: RequestInfo | URL) => {
    seenUrl = String(input);
    return new Response(PAGE, { status: 200 });
  }) as typeof fetch;
  const res = await handleImportPlaylist(request({ url: "https://music.youtube.com/playlist?list=PL1234567890abcdef" }), deps(fetchImpl));
  assertEquals(res.status, 200, "status");
  assert(seenUrl.startsWith("https://www.youtube.com/playlist?list=PL1234567890abcdef"), "fetches the playlist id only");
  const body = await res.json();
  assertEquals(body.source.title, "Road Trip Mix", "source title");
  assertEquals(body.tracks.length, 2, "track count");
});

Deno.test("import-playlist: limit caps the number of tracks", async () => {
  const fetchImpl = (async () => new Response(PAGE, { status: 200 })) as typeof fetch;
  const res = await handleImportPlaylist(request({ url: "https://www.youtube.com/playlist?list=PL1234567890abcdef", limit: 1 }), deps(fetchImpl));
  const body = await res.json();
  assertEquals(body.tracks.length, 1, "capped to one");
});

Deno.test("import-playlist: empty or changed page returns 422 playlist_empty", async () => {
  const fetchImpl = (async () => new Response("<html>consent</html>", { status: 200 })) as typeof fetch;
  const res = await handleImportPlaylist(request({ url: "https://www.youtube.com/playlist?list=PL1234567890abcdef" }), deps(fetchImpl));
  assertEquals(res.status, 422, "status");
  const body = await res.json();
  assertEquals(body.error, "playlist_empty", "error code");
});

Deno.test("import-playlist: a blocked or failing page returns 502", async () => {
  const res = await handleImportPlaylist(
    request({ url: "https://www.youtube.com/playlist?list=PL1234567890abcdef" }),
    deps((async () => new Response("nope", { status: 403 })) as typeof fetch),
  );
  assertEquals(res.status, 502, "status");
});

Deno.test("import-playlist: a video link returns one track from oEmbed", async () => {
  let seenUrl = "";
  const fetchImpl = (async (input: RequestInfo | URL) => {
    seenUrl = String(input);
    return new Response(JSON.stringify({ title: "Tumaini (Official Audio)", author_name: "Sauti Band - Topic" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  const res = await handleImportPlaylist(request({ url: "https://youtu.be/dQw4w9WgXcQ" }), deps(fetchImpl));
  assertEquals(res.status, 200, "status");
  assert(seenUrl.startsWith("https://www.youtube.com/oembed?url="), "uses oEmbed");
  const body = await res.json();
  assertEquals(body.source.kind, "video", "kind");
  assertEquals(body.tracks.length, 1, "one track");
  assertEquals(body.tracks[0].artist, "Sauti Band", "Topic suffix removed");
});

Deno.test("youtube: oEmbed parser rejects a response without a title", () => {
  assertEquals(parseOEmbed({ author_name: "x" }), null, "missing title");
  assertEquals(parseOEmbed({ title: "Song", author_name: "Artist" })?.artist, "Artist", "artist read");
});
