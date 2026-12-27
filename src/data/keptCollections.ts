// Albums and playlists from YouTube, kept on the phone with their list of songs (23/12).
// Report (1.4.0): songs were downloaded, but with Wi-Fi off Library showed nothing and an album would not open. The list
// of songs only ever came from the network, so offline the app could not tell which saved albums had downloaded songs and
// hid them all. Everything opened stays in memory for the run; what is saved in Library or has a downloaded song is also
// written to the database. src/screens/CollectionScreen.tsx fills it, src/screens/LibraryScreen.tsx asks it.
import type { Track } from './mock';
import { cacheGet, cacheSet, getSaved } from './db';
import { isDownloaded } from './downloads';
import { log } from './applog';
import { musicSupported, toTrack, ytmusic } from '../music/lazy';

export type KeptKind = 'album' | 'playlist';
export interface KeptCollection {
  title: string;
  subtitle: string;
  thumb?: string;
  owner?: { id?: string; name: string; thumb?: string };
  songs: Track[];
}

const MEM_MAX = 24;
const mem = new Map<string, KeptCollection>();
const ids = new Map<string, string[] | null>(); // song ids only, for Library's filter; null = looked, not on the phone
const onDisk = new Set<string>();
const keyOf = (kind: KeptKind, id: string) => `colKeep:${kind}:${id}`;

export function getKept(kind: KeptKind, id: string): KeptCollection | null {
  const key = keyOf(kind, id);
  const hit = mem.get(key);
  if (hit) return hit;
  const row = cacheGet<KeptCollection>(key)?.value;
  if (!row?.songs?.length) return null;
  onDisk.add(key);
  remember(key, row);
  return row;
}
function remember(key: string, c: KeptCollection) {
  mem.delete(key);
  mem.set(key, c);
  if (mem.size > MEM_MAX) mem.delete(mem.keys().next().value as string);
}

export function keep(kind: KeptKind, id: string, c: KeptCollection, disk: boolean) {
  if (!c.songs.length) return; // an empty answer never replaces a good list
  const key = keyOf(kind, id);
  const old = mem.get(key);
  const list = c.songs.map((s) => s.id);
  const same = onDisk.has(key) && old?.title === c.title && old.thumb === c.thumb && old.songs.length === list.length && old.songs.every((s, i) => s.id === list[i]);
  remember(key, c);
  if (!disk || same) return;
  cacheSet(key, c);
  onDisk.add(key);
  ids.set(key, list);
}

// Does this saved album or playlist have a song on the phone?
export function keptHasDownloads(kind: KeptKind, id: string): boolean {
  const key = keyOf(kind, id);
  let list = ids.get(key);
  if (list === undefined) {
    list = cacheGet<KeptCollection>(key)?.value?.songs?.map((s) => s.id) ?? null;
    ids.set(key, list);
  }
  return !!list?.some(isDownloaded);
}

// Saved before this existed: fetch their lists quietly, a few on each start, one at a time
let filling = false;
export async function fillKept(max = 8) {
  if (filling || !musicSupported) return;
  filling = true;
  let done = 0;
  try {
    for (const s of getSaved()) {
      if (done >= max) break;
      if (s.kind !== 'album' && s.kind !== 'playlist') continue;
      if (getKept(s.kind, s.id)) continue;
      try {
        const c = await ytmusic().getCollection(s.kind, s.id);
        keep(s.kind, s.id, { title: c.title || s.title, subtitle: c.subtitle, thumb: c.thumb ?? s.thumb, owner: c.owner, songs: c.songs.map(toTrack) }, true);
      } catch {}
      done++;
      await new Promise((r) => setTimeout(r, 1500));
    }
    if (done) log('music', `kept the song lists of ${done} saved albums / playlists for offline · src/data/keptCollections.ts`);
  } finally {
    filling = false;
  }
}
