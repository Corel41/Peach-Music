// Playlist share links (feedback from snow_cloud, 05/12). For now plain zyx:// links (the scheme is already in the
// build): pasted in Safari / Notes they open ZYX on the right page. Chat apps (Discord, Messenger) don't make zyx://
// tappable; an https redirect page can come later.
//   zyx://s/<id>              someone's public playlist on the ZYX server (shared_playlists.id)
//   zyx://yt/playlist/<id>    a YouTube Music playlist
//   zyx://yt/album/<id>       a YouTube Music album
//   zyx://u/<id>              a user's profile (profile card Share button and the profile QR code, 07/12)
import type { Page } from '../nav/Nav';
import { currentAccount } from './auth';
import { findSharedPlaylist } from './community';
import { getPlaylist, setPlaylistPublic } from './db';
import { syncSharedPlaylists } from './sharedSync';

export const sharedLink = (serverId: string) => `zyx://s/${serverId}`;
export const ytLink = (kind: 'playlist' | 'album', id: string) => `zyx://yt/${kind}/${id}`;
export const userLink = (userId: string) => `zyx://u/${userId}`;

// A local playlist of mine: make it public if needed, push it to the server, then return its link.
// null + reason when it can't be shared (not signed in, upload failed)
export async function linkForMyPlaylist(localId: string): Promise<{ url: string; madePublic: boolean } | { error: 'signin' | 'failed' }> {
  const uid = currentAccount()?.id;
  if (!uid) return { error: 'signin' };
  const p = getPlaylist(localId);
  if (!p) return { error: 'failed' };
  const madePublic = !p.isPublic;
  if (madePublic) setPlaylistPublic(localId, true);
  try {
    await syncSharedPlaylists();
    const id = await findSharedPlaylist(uid, localId);
    return id ? { url: sharedLink(id), madePublic } : { error: 'failed' };
  } catch {
    return { error: 'failed' };
  }
}

// zyx://… → the page to open, or null when it isn't one of ours
export function pageForLink(url: string): Page | null {
  const m = url.match(/^zyx:\/\/([^?#]*)/i);
  if (!m) return null;
  const parts = m[1].split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'u' && parts[1] && /^[0-9a-f-]{36}$/i.test(parts[1])) return { type: 'user', id: parts[1] };
  if (parts[0] === 's' && parts[1]) return { type: 'collection', source: 'shared', kind: 'playlist', id: parts[1], title: '' };
  if (parts[0] === 'yt' && (parts[1] === 'playlist' || parts[1] === 'album') && parts[2])
    return { type: 'collection', source: 'yt', kind: parts[1], id: parts[2], title: '' };
  return null;
}

// A ZYX playlist or album link anywhere in a pasted text (the Share message is the title, then the link), for Import.
// Profile links have no songs: null
export type ZyxList = { source: 'shared'; id: string } | { source: 'yt'; kind: 'playlist' | 'album'; id: string };
export function zyxListIn(text: string): ZyxList | null {
  for (const m of text.matchAll(/zyx:\/\/[^\s"'<>]+/gi)) {
    let page: Page | null = null;
    try {
      page = pageForLink(m[0].replace(/[.,;:!)\]]+$/, ''));
    } catch {} // a broken %-code in the link
    if (page?.type !== 'collection') continue;
    if (page.source === 'shared' && /^[0-9a-f-]{36}$/i.test(page.id)) return { source: 'shared', id: page.id };
    if (page.source === 'yt' && (page.kind === 'playlist' || page.kind === 'album')) return { source: 'yt', kind: page.kind, id: page.id };
  }
  return null;
}
