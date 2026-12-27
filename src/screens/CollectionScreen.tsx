import { ToonFill } from '../components/kit/ToonTile';
import { SnowLayer } from '../components/kit/ToonSnow';
import { TOON_PLAIN, useToonFace } from '../theme/toonCover';
import { skinMode, isMinimal } from '../theme/skin';
import { DotMark } from '../components/kit/DotMark';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GlassScroll } from '../components/glass/scrollContext';
import { checkNetwork, useBackOnline, useOffline } from '../data/net';
import { getKept, keep } from '../data/keptCollections';
import { batchOf, cancelBatch, downloadAll, downloadProgress, downloadState, isDownloaded, removeAll, setOnlyDownloaded, useDownloadVersion, useOnlyDownloaded, type DownloadState } from '../data/downloads';
import Svg, { Circle } from 'react-native-svg';
import { Stagger } from '../components/Stagger';
import { loadTrendingSummed, parseTrendingId } from '../data/trending';
import { FadeBottom } from '../components/FadeBottom';
import { ActivityIndicator, PixelRatio, ScrollView, Share, StyleSheet, View } from 'react-native';
import { Image } from '../components/kit/Img';
import { Text, TextInput } from '../components/T';
import { FrostFill } from '../components/kit/FrostFill';
import { GlassFill, glassShadow, squareRadius } from '../components/Glass';
import { Tap } from '../components/Tap';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../theme/ThemeProvider';
import { usePlayerPick } from '../player/PlayerProvider';
import { useContentInsets } from '../components/FloatingDock';
import { useSongMenu } from '../components/useSongMenu';
import { SheetAction, useActionSheet } from '../components/ActionSheet';
import { SmartImage } from '../components/Cover';
import { CollectionPage, useNav } from '../nav/Nav';
import { Translate, useT } from '../i18n';
import { useAnimatedBack, useEntered } from '../nav/SwipeBack';
import type { Track } from '../data/mock';
import type { Collection } from '../music/ytmusic';
import { musicSupported, toTrack, ytmusic } from '../music/lazy';
import {
  deletePlaylist, getLikedTracks, getDownloadedTracks, getPlaylist, getPlaylistTracks, isSaved, kvGet, kvSet, PlayContext, removeFromPlaylist, reorderLiked, reorderPlaylist,
  renamePlaylist, setPlaylistCover, setPlaylistDescription, setPlaylistPublic, setSaved, useDbVersion,
} from '../data/db';
import { useScreenSize } from '../components/ScreenSize';
import { Reorderable } from '../components/Reorderable';
import { ReorderableScrollView } from '../components/ReorderableScrollView';
import Animated, { type SharedValue } from 'react-native-reanimated';
import { useDockCollapse } from '../components/dockCollapse';
import { StretchyBg, useStretchScroll } from '../components/Stretchy';
import { deleteAppFile, pickSquareImage } from '../data/images';
import { openComposer } from '../components/PostComposer';
import { currentAccount } from '../data/auth';
import { fetchSharedPlaylist } from '../data/community';
import { RowDots } from '../components/MoreDots';
import { linkForMyPlaylist, sharedLink, ytLink } from '../data/shareLink';
import { popMode, popRow, popThumb, POP_ACCENTS } from '../theme/pop';

type Row = Track & { position?: number };
const DL_GREEN = '#34C759'; // xanh lá kiểu iOS: cả danh sách đã tải về máy
type Info = { title: string; subtitle: string; thumb?: string; owner?: Collection['owner']; description?: string; cover?: string };

const fmtTotal = (sec: number, t: Translate) => {
  const m = Math.round(sec / 60);
  return m >= 60 ? t('col.hours', { h: Math.floor(m / 60), m: m % 60 }) : t('col.minutes', { m });
};

// Trang danh sách bài (kiểu trang album của Spotify):
//  - ảnh bìa lớn tràn ngang ở trên, cạnh dưới tan dần vào nền; tên album ở giữa, nghệ sĩ (ảnh tròn nhỏ + tên), loại • năm
//  - hàng nút: trộn bài | Phát | lưu vào Thư viện
//  - danh sách bài: tên + nghệ sĩ, dấu tích xanh nếu đã thích, nút ... mở bảng thao tác
//  - cuối trang: số bài • tổng thời lượng
// Dùng cho: playlist / album trên YouTube Music, Liked Songs, playlist tự tạo
export function CollectionScreen({ page }: { page: CollectionPage }) {
  const TOP_R = squareRadius(42); // computed while rendering so Theme Studio → Button shape applies
  const ROUND_R = squareRadius(48);
  const { theme, landscape } = useTheme();
  const t = useT();
  const pad = useContentInsets();
  const { width, height } = useScreenSize();
  const { push, pop } = useNav();
  const goBack = useAnimatedBack() ?? pop; // trượt ra rồi mới đóng
  // Trượt vào xong mới dựng hết danh sách (trước đó chỉ vài bài đầu) để hiệu ứng mở trang không bị khựng
  const entered = useEntered();
  const { track, playTrack, shuffle, toggleShuffle, liked, addToQueue, toggleLike } = usePlayerPick('track', 'playTrack', 'shuffle', 'toggleShuffle', 'liked', 'addToQueue', 'toggleLike');
  const songMenu = useSongMenu();
  const sheet = useActionSheet();
  const dbv = useDbVersion();
  const { text, textSecondary, accent, accentText, surface, border, bg } = theme.colors;
  // Nút tròn (trộn bài, lưu, đổi tên, back) là tấm kính giống dock
  const gs = glassShadow(0.6, theme.colors.glassTint !== 'dark');
  const roundGlass = (p: SharedValue<number>) => <GlassFill radius={ROUND_R} solid={0.45} slab press={p} />;

  // Liked Songs and the user's own playlists are on the phone: read before the first render (23/12). They used to come from
  // an effect, so the page was built twice while it slid in: once empty, then all over again as another kind of list
  const readLocal = (): { rows: Row[]; info: Info; isPublic: boolean } | null => {
    // Opened before, or saved with its songs (data/keptCollections.ts): shown at once and when offline, then refreshed
    if (page.source === 'yt') {
      const k = getKept(page.kind, page.id);
      return k ? { rows: k.songs, info: { title: k.title || page.title, subtitle: k.subtitle, thumb: k.thumb ?? page.thumb, owner: k.owner as Info['owner'] }, isPublic: false } : null;
    }
    if (page.source === 'downloads') {
      const list = getDownloadedTracks(5000);
      return { rows: list, info: { title: t('offline.downloaded'), subtitle: t('col.songs', { n: list.length }), thumb: undefined }, isPublic: false };
    }
    if (page.source === 'liked') {
      const list = getLikedTracks();
      return { rows: list, info: { title: t('home.liked'), subtitle: t('col.songs', { n: list.length }), thumb: undefined }, isPublic: false };
    }
    if (page.source !== 'local') return null;
    const p = getPlaylist(page.id);
    if (!p) return null; // deleted: the effect below closes the page
    return { rows: getPlaylistTracks(page.id), info: { title: p.title, subtitle: t(p.isPublic ? 'col.public' : 'col.private'), thumb: p.thumb, description: p.description, cover: p.cover }, isPublic: p.isPublic };
  };
  const [first] = useState(readLocal);
  const firstRead = useRef(!!first);
  const [allRows, setRows] = useState<Row[]>(first?.rows ?? []);
  // Nút "Đã tải" ở Thư viện đang bật: chỉ hiện (và chỉ phát) các bài đã tải về máy
  // Offline: tự chỉ hiện bài đã tải (không đổi lựa chọn đã lưu của nút "Đã tải")
  const offlineNow = useOffline();
  const onlyDl = useOnlyDownloaded() || offlineNow;
  const dlVer = useDownloadVersion();
  // A–Z button: show (and play) the songs sorted by title; remembered per playlist. Off = the playlist's own order
  const sortKey = `colSortAz:${page.source}:${page.id}`;
  const [az, setAz] = useState(() => kvGet<boolean>(sortKey) === true);
  const toggleAz = () => {
    const next = !az;
    setAz(next);
    kvSet(sortKey, next);
  };
  // 20/12: the search field of the page (title or artist); what it finds is what the page shows and plays
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const dl = onlyDl ? allRows.filter((r) => isDownloaded(r.id)) : allRows;
    const needle = q.trim().toLowerCase();
    const shown = needle ? dl.filter((r) => r.title.toLowerCase().includes(needle) || r.artist.toLowerCase().includes(needle)) : dl;
    return az ? [...shown].sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true })) : shown;
  }, [allRows, onlyDl, dlVer, az, q]); // eslint-disable-line react-hooks/exhaustive-deps
  // Nút tải cả danh sách (bên phải nút Phát): xanh lá khi mọi bài đã tải; đang tải thì hiện số bài đã xong / tổng
  const dlKey = `${page.source}:${page.id}`;
  const batch = batchOf(dlKey);
  const dlCount = allRows.reduce((n, r) => n + (isDownloaded(r.id) ? 1 : 0), 0);
  const allDl = allRows.length > 0 && dlCount === allRows.length;
  const [info, setInfo] = useState<Info>(first?.info ?? { title: page.title, subtitle: '', thumb: page.thumb });
  const [status, setStatus] = useState<'loading' | 'done' | 'error'>(first ? 'done' : 'loading');
  const [isPublic, setIsPublic] = useState(first?.isPublic ?? false);
  const [retry, setRetry] = useState(0);

  // Playlist / album YouTube: tải qua mạng (một lần)
  useEffect(() => {
    if (page.source !== 'yt') return;
    const kept = getKept(page.kind, page.id);
    if (!musicSupported) return kept ? undefined : setStatus('error');
    let dead = false;
    if (!kept) setStatus('loading');
    ytmusic()
      .getCollection(page.kind, page.id)
      .then((c) => {
        const songs = c.songs.map(toTrack);
        const fresh = { title: c.title || page.title, subtitle: c.subtitle, thumb: c.thumb ?? page.thumb, owner: c.owner };
        keep(page.kind, page.id, { ...fresh, songs }, isSaved(page.kind, page.id) || songs.some((x) => isDownloaded(x.id)));
        if (dead) return;
        // the same songs as the kept list: leave the rows alone, so nothing is drawn again right after the page opened
        setRows((now) => (songs.length === 0 && now.length > 0) || (now.length === songs.length && now.every((x, i) => x.id === songs[i].id)) ? now : songs);
        setInfo(fresh);
        setStatus('done');
      })
      .catch((e) => {
        console.warn('[collection]', e);
        checkNetwork();
        if (!dead && !kept) setStatus('error');
      });
    return () => {
      dead = true;
    };
  }, [page, retry]);

  // Top Tháng / Năm cộng dồn từ bảng xếp hạng tuần (server ZYX)
  useEffect(() => {
    if (page.source !== 'trending') return;
    const p = parseTrendingId(page.id);
    if (!p) return setStatus('error');
    let dead = false;
    setStatus('loading');
    loadTrendingSummed(p.range, p.region, 100)
      .then((r) => {
        if (dead) return;
        setRows(r?.songs ?? []);
        setInfo({ title: page.title, subtitle: 'YouTube Charts', thumb: r?.songs[0]?.thumb });
        setStatus('done');
      })
      .catch(() => !dead && setStatus('error'));
    return () => {
      dead = true;
    };
  }, [page, retry]);

  // Playlist công khai của một người dùng: tải từ server ZYX
  useEffect(() => {
    if (page.source !== 'shared') return;
    let dead = false;
    setStatus('loading');
    fetchSharedPlaylist(page.id)
      .then((p) => {
        if (dead) return;
        if (!p) return setStatus('error');
        setRows(p.tracks ?? []);
        setInfo({ title: p.title, subtitle: t('community.songsCount', { n: p.count }), thumb: p.cover, description: p.description });
        setStatus('done');
      })
      .catch(() => !dead && setStatus('error'));
    return () => {
      dead = true;
    };
  }, [page, retry, t]);

  // Liked Songs / playlist tự tạo: đọc từ máy, tự cập nhật khi dữ liệu đổi
  useEffect(() => {
    if (page.source !== 'liked' && page.source !== 'local' && page.source !== 'downloads') return;
    if (firstRead.current) {
      firstRead.current = false; // just read above
      return;
    }
    const now = readLocal();
    if (!now) return pop(); // playlist đã bị xoá
    setRows(now.rows);
    setInfo(now.info);
    setIsPublic(now.isPublic);
    setStatus('done');
  }, [page, dbv, pop, t]); // eslint-disable-line react-hooks/exhaustive-deps

  const ctx = useMemo<PlayContext>(() => {
    if (page.source === 'liked') return { kind: 'liked', id: 'liked', title: t('home.liked') };
    if (page.source === 'downloads') return { kind: 'mix', id: 'downloads', title: t('offline.downloaded') };
    if (page.source === 'local') return { kind: 'local', id: page.id, title: info.title, thumb: info.thumb };
    if (page.source === 'shared') return { kind: 'shared', id: page.id, title: info.title, thumb: info.thumb };
    if (page.source === 'trending') return { kind: 'chart', id: page.id, title: info.title, thumb: info.thumb };
    return { kind: page.kind, id: page.id, title: info.title, thumb: info.thumb };
  }, [page, info.title, info.thumb, t]);

  const total = rows.reduce((s, r) => s + (r.duration || 0), 0);
  const playAll = useCallback(
    (shuffled: boolean) => {
      if (!rows.length) return;
      if (shuffled !== shuffle) toggleShuffle();
      const first = shuffled ? rows[Math.floor(Math.random() * rows.length)] : rows[0];
      playTrack(first, rows, ctx);
    },
    [rows, shuffle, toggleShuffle, playTrack, ctx]
  );

  const local = page.source === 'local';
  // pages with no picture of their own: a colour and an icon
  const tint: [string, string] | null = page.source === 'liked' || page.source === 'downloads' ? (isMinimal() ? [skinMode.look.tonal, skinMode.look.tonal] : page.source === 'liked' ? ['#5B3CC4', '#8E6CF0'] : ['#1F7A5C', '#3FA883']) : null;
  const tintIcon = page.source === 'downloads' ? 'arrow-down' : 'heart';
  const yt = page.source === 'yt';
  const isAlbum = yt && page.kind === 'album';

  // Album / playlist YouTube: lưu vào Thư viện
  const saved = useMemo(() => yt && isSaved(page.kind, page.id), [page, dbv, yt]); // eslint-disable-line react-hooks/exhaustive-deps
  // Saved in Library, or a song of it downloaded: its list of songs goes to the database, so it opens offline
  const keepIt = yt && status === 'done' && allRows.length > 0 && (saved || dlCount > 0);
  useEffect(() => {
    if (keepIt && page.source === 'yt') keep(page.kind, page.id, { title: info.title, subtitle: info.subtitle, thumb: info.thumb, owner: info.owner, songs: allRows }, true);
  }, [keepIt, allRows]); // eslint-disable-line react-hooks/exhaustive-deps
  // the network is back: a page that could not load tries again by itself
  useBackOnline(status === 'error', () => setRetry((r) => r + 1));
  const toggleSaved = () => {
    setSaved({ kind: page.kind, id: page.id, title: info.title, subtitle: info.subtitle, thumb: info.thumb }, !saved);
    sheet.toast(t(saved ? 'toast.unsaved' : 'toast.saved'));
  };

  const openOwner = () => {
    if (info.owner?.id) push({ type: 'artist', id: info.owner.id, name: info.owner.name, thumb: info.owner.thumb });
  };
  const onDownloadAll = () => {
    if (batch) {
      cancelBatch(dlKey);
      sheet.toast(t('col.dlStopped'));
      return;
    }
    if (allDl) {
      sheet.openConfirm({ title: t('col.dlRemoveTitle'), sub: t('popup.dlMsg', { n: String(dlCount) }), covers: allRows.slice(0, 40).map((r) => r.thumb), keep: t('popup.keepThem'), ok: t('popup.remove'), danger: true, onOk: () => removeAll(allRows) });
      return;
    }
    if (offlineNow) return sheet.toast(t('col.dlOffline'));
    sheet.toast(t('col.dlStarted', { n: String(allRows.length - dlCount) }));
    void downloadAll(dlKey, allRows, info.title);
  };
  const rename = () =>
    sheet.openInput({ title: t('col.renameTitle'), about: { thumb: info.thumb, sub: t('col.songs', { n: allRows.length }) }, initial: info.title, submit: t('sheet.save'), onSubmit: (v) => v.trim() && renamePlaylist(page.id, v.trim()) });
  const confirmDelete = () =>
    sheet.openConfirm({ title: t('popup.deleteQ', { title: info.title }), sub: t('popup.deleteMsg', { n: allRows.length }), covers: allRows.length ? allRows.slice(0, 40).map((r) => r.thumb) : [info.thumb], keep: t('popup.keepIt'), ok: t('common.delete'), danger: true, onOk: () => { deletePlaylist(page.id); pop(); } });

  // Playlist tự tạo: đổi ảnh bìa (chọn ảnh vuông từ thư viện ảnh), bỏ ảnh bìa, sửa mô tả
  const changeCover = async () => {
    const r = await pickSquareImage('playlists');
    if (r === 'canceled') return;
    if (r === 'denied' || r === 'failed') return sheet.toast(t('col.coverFailed'));
    deleteAppFile(info.cover);
    setPlaylistCover(page.id, r);
  };
  const removeCover = () => {
    deleteAppFile(info.cover);
    setPlaylistCover(page.id, null);
  };
  const editDescription = () =>
    sheet.openInput({ title: t('col.descTitle'), initial: info.description ?? '', submit: t('sheet.save'), onSubmit: (v) => setPlaylistDescription(page.id, v) });

  // Nút ... góc trên phải: các việc với cả album / playlist
  const openMore = () => {
    const actions: SheetAction[] = [];
    if (yt) {
      actions.push({ label: t(saved ? 'sheet.removeLibrary' : 'sheet.addLibrary'), icon: saved ? 'checkmark-circle' : 'add-circle-outline', on: saved, run: toggleSaved });
    }
    if (rows.length) {
      actions.push({
        label: t('col.addAllQueue'),
        icon: 'list-outline',
        run: () => {
          rows.forEach((r) => addToQueue(r));
          sheet.toast(t('toast.queued'));
        },
      });
    }
    // Đăng lên hồ sơ: mở màn soạn bài, playlist / album này được đính kèm sẵn
    if (page.source !== 'shared' && page.source !== 'trending' && page.source !== 'downloads') {
      actions.push({
        label: t('sheet.postToProfile'),
        icon: 'create-outline',
        run: () => {
          setTimeout(
            () =>
              openComposer({
                kind: page.kind,
                id: page.id,
                title: info.title,
                subtitle: info.owner?.name || (page.source === 'yt' ? info.subtitle : '') || '',
                thumb: info.thumb,
                source: page.source as Exclude<typeof page.source, 'trending' | 'downloads'>,
                ownerId: page.source === 'local' ? currentAccount()?.id : undefined,
              }),
            250
          );
        },
      });
    }
    if (yt) {
      const url = page.kind === 'album' ? `https://music.youtube.com/browse/${page.id}` : `https://music.youtube.com/playlist?list=${page.id}`;
      actions.push({ label: t('sheet.share'), icon: 'share-outline', run: () => void Share.share({ message: `${info.title}\n${url}\n${t('share.inZyx')} ${ytLink(page.kind, page.id)}` }).catch(() => {}) });
      if (info.owner?.id) actions.push({ label: t('sheet.goArtist'), icon: 'person-outline', run: openOwner });
    }
    if (page.source === 'shared') {
      actions.push({ label: t('sheet.share'), icon: 'share-outline', run: () => void Share.share({ message: `${info.title}\n${sharedLink(page.id)}` }).catch(() => {}) });
    }
    if (local) {
      // Share link (05/12): the receiver opens the public copy, so the playlist becomes public first (said in a toast)
      actions.push({
        label: t('sheet.share'),
        icon: 'share-outline',
        run: async () => {
          const r = await linkForMyPlaylist(page.id);
          if ('error' in r) return sheet.toast(t(r.error === 'signin' ? 'share.signin' : 'share.failed'));
          if (r.madePublic) sheet.toast(t('share.madePublic'));
          Share.share({ message: `${info.title}\n${r.url}` }).catch(() => {});
        },
      });
      actions.push({ label: t('col.rename'), icon: 'pencil-outline', keepOpen: true, run: rename });
      actions.push({ label: t('col.changeCover'), icon: 'image-outline', run: changeCover });
      if (info.cover) actions.push({ label: t('col.removeCover'), icon: 'close-circle-outline', run: removeCover });
      actions.push({ label: t(info.description ? 'col.editDesc' : 'col.addDesc'), icon: 'document-text-outline', keepOpen: true, run: editDescription });
      actions.push({
        label: t('popup.public'),
        toggle: true,
        on: isPublic,
        icon: isPublic ? 'lock-closed-outline' : 'globe-outline',
        run: () => setPlaylistPublic(page.id, !getPlaylist(page.id)?.isPublic), // read now: the switch can be tapped twice
      });
      actions.push({ label: t('col.deleteAction'), icon: 'trash-outline', destructive: true, keepOpen: true, run: confirmDelete });
    }
    sheet.openActions(
      { title: info.title, subtitle: info.owner?.name || info.subtitle, thumb: info.thumb, icon: page.source === 'liked' ? 'heart' : 'musical-notes', frost: true },
      actions
    );
  };

  // ---- Phần đầu trang
  // 10/12 redesign (Tyson picked mock "1A · Ambient"): a square cover in the middle with a deep shadow and its own
  // colours glowing softly behind it (no colour wash over the user's background any more), the title and meta under
  // it, Play and Shuffle as two equal buttons, then a row of small chips for A–Z and Download. Pop style and
  // landscape keep their own layouts.
  const lux = !popMode.on && !landscape;
  const coverSide = Math.min(Math.round(width * 0.56), 240);
  const heroH = Math.min(Math.round(width * 1.05), 480);
  const { scrollY, onScroll } = useStretchScroll(); // ảnh bìa giãn ra khi kéo quá đầu trang
  useDockCollapse(scrollY); // dock Apple Music: cuộn xuống thì thu dock
  const imgSize = Math.round(width * PixelRatio.get());
  const meta = [info.subtitle].filter(Boolean).join(' • ');

  const face = useToonFace(info.thumb, page.source === 'liked');
  const infoBlock = (
    <>
      {/* Tên, nghệ sĩ, loại • năm: nằm đè lên phần ảnh đã tan vào nền */}
      <View style={{ alignItems: 'center', marginTop: landscape ? 14 : lux ? 24 : -96, paddingHorizontal: 8 }}>
        <Text numberOfLines={2} style={[styles.title, { color: text }, lux && { fontWeight: '600', letterSpacing: -0.3 }]}>{info.title}</Text>
        {!!info.owner && (
          <Tap kind="button" radius={12} onPress={openOwner} disabled={!info.owner.id} style={styles.owner}>
            {!!info.owner.thumb && <Image source={{ uri: info.owner.thumb }} style={styles.ownerThumb} />}
            <Text numberOfLines={1} style={{ color: text, fontSize: 17, fontWeight: '600', opacity: 0.9 }}>{info.owner.name}</Text>
          </Tap>
        )}
        {!!meta && <Text numberOfLines={1} style={{ color: textSecondary, fontSize: 14, marginTop: 6 }}>{meta}</Text>}
        {/* Mô tả của playlist tự tạo (bấm để sửa) */}
        {(local || page.source === 'shared') && !!info.description && (
          <Tap kind="row" radius={12} onPress={editDescription} disabled={!local} style={{ marginTop: 8, paddingHorizontal: 12 }}>
            <Text numberOfLines={3} style={{ color: textSecondary, fontSize: 14, textAlign: 'center', lineHeight: 20 }}>{info.description}</Text>
          </Tap>
        )}
      </View>

    </>
  );
  const mat = skinMode.id === 'material';
  const toon = skinMode.id === 'cartoon';
  const flat = isMinimal(); // Minimal: grey blocks, no outlines, no glow behind the cover
  const allGlass = theme.glass.material === 'all' && theme.style === 'glass' && !skinMode.id; // Glass for all: the field is glass too
  const plainEdge = { borderWidth: 1, borderColor: textSecondary + '66' };
  // Material: a second-rank button is tonal (no outline); a chip is outlined until it is on, then tonal with a tick
  const tonal = toon ? {} : flat ? { backgroundColor: skinMode.look.tonal, borderRadius: 17 } : mat ? { backgroundColor: skinMode.look.tonal, borderRadius: 26 } : plainEdge;
  const chipSkin = (on: boolean) => (toon ? {} : flat ? { backgroundColor: on ? skinMode.look.tonal : 'transparent' } : mat ? (on ? { backgroundColor: skinMode.look.tonal, borderRadius: 10 } : { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10 }) : plainEdge);
  const chip = { height: 36, paddingHorizontal: 14, borderRadius: 18, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 6, overflow: 'hidden' } as const;
  const luxActions = (
    <>
      <View style={{ flexDirection: 'row', gap: toon ? 12 : 8, marginTop: toon ? 30 : 20 }}>
        <Tap kind="button" radius={24} haptic="light" onPress={() => playAll(false)} disabled={!rows.length} style={[styles.luxBtn, { backgroundColor: accent, opacity: rows.length ? 1 : 0.4 }, mat ? { borderRadius: 18 } : flat ? { borderRadius: 17 } : null, toon && styles.toonBtn]}>
          {toon ? <ToonFill color={accent} radius={18} snow={0.65} /> : null}
          <Ionicons name="play" size={18} color={theme.colors.onAccent} />
          <Text style={{ color: theme.colors.onAccent, fontSize: 16, fontWeight: '600' }}>{t('col.play')}</Text>
        </Tap>
        <Tap kind="button" radius={24} shadow="fill" haptic="light" onPress={() => playAll(true)} disabled={!rows.length} accessibilityLabel={t('artist.shuffle')} style={[styles.luxBtn, tonal, { opacity: rows.length ? 1 : 0.4 }, toon && styles.toonBtn]}>
          {() => (
            <>
              {toon ? <ToonFill radius={18} snow={0.65} /> : null}
              {/* 11/12 (Tyson): no glass, a thin outline */}
              <Ionicons name="shuffle" size={20} color={shuffle ? accentText : text} />
              <Text style={{ color: shuffle ? accentText : text, fontSize: 16, fontWeight: '600' }}>{t('col.shuffle')}</Text>
            </>
          )}
        </Tap>
      </View>
      {/* 20/12 (Tyson's mock): a search field on the left, then A–Z and Download as round icon buttons */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: toon ? 10 : 8, marginTop: toon ? 26 : 12, marginBottom: toon ? 18 : 12 }}>
        <View style={[styles.find, toon && { height: 46, paddingTop: 6 }, allGlass || toon ? null : flat ? { backgroundColor: skinMode.look.dn, borderRadius: 13 } : mat ? { backgroundColor: skinMode.look.tonal } : plainEdge]}>
          {toon ? <ToonFill radius={18} snow={0.55} edge={4} /> : null}
          {allGlass && <GlassFill radius={20} solid={0.5} slab />}
          <Ionicons name="search" size={17} color={textSecondary} />
          <TextInput value={q} onChangeText={setQ} placeholder={t('col.searchIn')} placeholderTextColor={textSecondary} returnKeyType="search" autoCorrect={false} style={{ flex: 1, minWidth: 0, color: text, fontSize: 15, paddingVertical: 0 }} />
          {q.length > 0 && (
            <Tap kind="row" radius={12} onPress={() => setQ('')} hitSlop={8} accessibilityLabel="clear">
              <Ionicons name="close-circle" size={18} color={textSecondary} />
            </Tap>
          )}
        </View>
        <Tap kind="button" radius={20} shadow="fill" haptic="light" onPress={toggleAz} disabled={!allRows.length} accessibilityLabel={t('col.sortAz')} accessibilityState={{ selected: az }} style={[styles.round40, chipSkin(az), { borderRadius: flat ? 13 : 20, opacity: allRows.length ? 1 : 0.4 }]}>
          {() => <>{toon ? <ToonFill radius={20} snow={0} edge={4} /> : null}<Ionicons name={mat && az ? 'checkmark' : 'swap-vertical'} size={19} color={az ? accentText : text} /></>}
        </Tap>
        {/* Download the whole list: not yet → arrow; running → spinner (tap to stop); all in → green (tap to remove) */}
        <Tap kind="button" radius={20} shadow="fill" onPress={onDownloadAll} disabled={!allRows.length} accessibilityLabel={batch ? `${t('col.dlStop')} ${batch.done + batch.failed}/${batch.total}` : t(allDl ? 'col.dlDone' : 'col.dlAll')} style={[styles.round40, chipSkin(allDl), { borderRadius: flat ? 13 : 20, opacity: allRows.length ? 1 : 0.4 }]}>
          {() => <>{toon ? <ToonFill radius={20} snow={0} edge={4} /> : null}{batch ? <ActivityIndicator size="small" color={accentText} /> : <Ionicons name={allDl ? 'arrow-down-circle' : 'arrow-down-circle-outline'} size={21} color={allDl && !flat ? DL_GREEN : text} />}</>}
        </Tap>
      </View>
    </>
  );
  // 10/12: sideways uses the same style-1 buttons (Play + Shuffle, A–Z / Downloaded chips) as upright, outside Pop
  const actionsBlock = lux || (landscape && !popMode.on) ? luxActions : (
    <>
      {/* Phát (trái) | A–Z, Tải, Trộn bài (phải). Lưu / Đổi tên nằm trong menu "…" */}
      <View style={[styles.actions, landscape && { gap: 12 }]}>
        {/* Pop: an accent block with an ink outline that sinks onto its own hard shadow, like every Pop button */}
        <Tap
          kind="button"
          radius={26}
          haptic="light"
          shadow={popMode.on ? 'self' : 'none'}
          onPress={() => playAll(false)}
          disabled={!rows.length}
          style={[
            styles.playBtn,
            popMode.on
              ? { backgroundColor: accent, borderWidth: Math.min(popMode.line, 2.5), borderColor: popMode.ink, borderCurve: 'circular' }
              : { backgroundColor: accent }, // the button colour picked in Appearance (08/12)
            { opacity: rows.length ? 1 : 0.4 },
          ]}
        >
          <Ionicons name="play" size={22} color={popMode.on ? popMode.ink : theme.colors.onAccent} />
          <Text style={{ color: popMode.on ? popMode.ink : theme.colors.onAccent, fontSize: 18, fontWeight: popMode.on ? '800' : '700' }}>{t('col.play')}</Text>
        </Tap>
        <View style={styles.actionGroup}>
        <Tap
          kind="button"
          radius={ROUND_R}
          shadow="fill"
          haptic="light"
          onPress={toggleAz}
          disabled={!allRows.length}
          accessibilityLabel={t('col.sortAz')}
          accessibilityState={{ selected: az }}
          style={[styles.roundBtn, { borderRadius: ROUND_R }, gs, { opacity: allRows.length ? 1 : 0.4 }]}
        >
          {(p) => (
            <>
              {roundGlass(p)}
              <Text style={{ color: az ? accentText : text, fontSize: 14, fontWeight: popMode.on ? '800' : '700', letterSpacing: -0.3 }}>A–Z</Text>
            </>
          )}
        </Tap>
        {/* Tải cả danh sách: chưa tải → mũi tên; đang tải → "đã xong/tổng" (chạm để dừng); tải hết → xanh lá (chạm để xoá bản tải) */}
        <Tap
          kind="button"
          radius={ROUND_R}
          shadow="fill"
          onPress={onDownloadAll}
          disabled={!allRows.length}
          accessibilityLabel={t(allDl ? 'col.dlDone' : batch ? 'col.dlStop' : 'col.dlAll')}
          style={[styles.roundBtn, { borderRadius: ROUND_R }, gs, allDl && { borderWidth: 1.5, borderColor: DL_GREEN }, { opacity: allRows.length ? 1 : 0.4 }]}
        >
          {(p) => (
          <>
          {roundGlass(p)}
          {batch ? (
            <>
              <ActivityIndicator size="small" color={accentText} style={StyleSheet.absoluteFill} />
              <Text style={{ color: text, fontSize: 11, fontWeight: '700' }}>{`${batch.done + batch.failed}/${batch.total}`}</Text>
            </>
          ) : (
            <Ionicons name={allDl ? 'arrow-down-circle' : 'arrow-down-circle-outline'} size={26} color={allDl && !flat ? DL_GREEN : text} />
          )}
          </>
          )}
        </Tap>
        <Tap kind="button" radius={ROUND_R} shadow="fill" onPress={() => playAll(true)} disabled={!rows.length} accessibilityLabel={t('artist.shuffle')} style={[styles.roundBtn, { borderRadius: ROUND_R }, gs, { opacity: rows.length ? 1 : 0.4 }]}>
          {(p) => (
            <>
              {roundGlass(p)}
              <Ionicons name="shuffle" size={24} color={shuffle ? accentText : text} />
            </>
          )}
        </Tap>
        </View>
      </View>

    </>
  );
  const statusBlock = (
    <>
      {onlyDl && allRows.length > 0 && page.source !== 'downloads' && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, alignSelf: 'center' }}>
          <Ionicons name="arrow-down-circle" size={18} color={accentText} />
          <Text style={{ color: textSecondary, fontSize: 13 }}>{t(offlineNow ? 'offline.banner' : 'col.onlyDownloaded')}</Text>
          {/* offline it is not a choice: nothing else can play */}
          {!offlineNow && (
            <Tap kind="button" radius={12} onPress={() => setOnlyDownloaded(false)} hitSlop={8}>
              <Text style={{ color: accentText, fontSize: 13, fontWeight: '700' }}>{t('col.showAll')}</Text>
            </Tap>
          )}
        </View>
      )}
      {status === 'loading' && <ActivityIndicator color={accentText} style={{ marginTop: 24 }} />}
      {status === 'error' && (
        <Tap kind="button" radius={12} onPress={() => setRetry((r) => r + 1)} style={{ marginTop: 24, alignItems: 'center' }}>
          <Text style={{ color: textSecondary }}>{t(offlineNow ? 'offline.section' : 'common.loadFailed')}</Text>
        </Tap>
      )}
      {status === 'done' && rows.length === 0 && (
        <Text style={{ color: textSecondary, marginTop: 24, textAlign: 'center' }}>
          {t(page.source === 'downloads' ? 'offline.none' : onlyDl && allRows.length > 0 ? 'col.noneDownloaded' : local ? 'col.emptyLocal' : page.source === 'liked' ? 'col.emptyLiked' : 'col.empty')}
        </Text>
      )}
    </>
  );
  const Header = (
    <View>
      {lux ? (
        <View style={{ marginHorizontal: -(pad.left + 16), paddingTop: pad.top + 64, alignItems: 'center' }}>
          {/* the cover's own colours, blurred and faded, glowing behind it */}
          {/* it starts far above the page so pulling the list down past the top never shows its upper edge (10/12) */}
          {flat ? null : <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: -600, height: 600 + pad.top + 64 + coverSide + 120, opacity: 0.5 }}>
            <FadeBottom from={0.72}>
              {info.thumb ? (
                <SmartImage url={info.thumb} size={160} blurRadius={40} style={StyleSheet.absoluteFill} />
              ) : tint ? (
                <LinearGradient colors={tint} style={StyleSheet.absoluteFill} />
              ) : null}
            </FadeBottom>
          </View>}
          <View style={[styles.luxShadow, { width: coverSide, height: coverSide }, flat && { borderRadius: 34, shadowOpacity: 0, elevation: 0 }, toon && { borderRadius: 20, shadowOpacity: 0, elevation: 0, boxShadow: `0px 7px 0px ${(face ?? TOON_PLAIN).edge}` }]}>
            {/* The hairline edge is for dark pages only. On a light page the picture sits inside the edge, so the light
                surface colour showed through it as a white line along the four sides (Tyson 20/12) */}
            <View style={[{ width: coverSide, height: coverSide, borderRadius: toon ? 20 : flat ? 34 : 14, borderCurve: toon ? 'circular' : 'continuous', overflow: 'hidden', backgroundColor: !info.thumb && tint ? tint[0] : surface }, theme.colors.glassTint === 'dark' ? { borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.14)' } : null]}>
              {info.thumb ? (
              <SmartImage url={info.thumb} size={Math.round(coverSide * PixelRatio.get())} style={StyleSheet.absoluteFill} />
            ) : tint ? (
              <LinearGradient colors={tint} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
                <Ionicons name={tintIcon} size={Math.round(coverSide * 0.46)} color={isMinimal() ? text : 'rgba(255,255,255,0.9)'} />
              </LinearGradient>
            ) : (
              <View style={[StyleSheet.absoluteFill, { backgroundColor: surface, alignItems: 'center', justifyContent: 'center' }]}>
                <Ionicons name="musical-notes" size={Math.round(coverSide * 0.4)} color={textSecondary} />
              </View>
            )}
            </View>
            <SnowLayer depth={1.3} />
          </View>
        </View>
      ) : (
      <View style={{ height: heroH, marginHorizontal: -(pad.left + 16) }}>
        <StretchyBg scrollY={scrollY} height={heroH}>
        <FadeBottom from={0.55}>
        {info.thumb ? (
          <SmartImage url={info.thumb} size={imgSize} style={StyleSheet.absoluteFill} />
        ) : tint ? (
          <LinearGradient colors={tint} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
            <Ionicons name={tintIcon} size={120} color={isMinimal() ? text : 'rgba(255,255,255,0.9)'} />
          </LinearGradient>
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: surface, alignItems: 'center', justifyContent: 'center' }]}>
            <Ionicons name="musical-notes" size={96} color={textSecondary} />
          </View>
        )}
        {/* Tối nhẹ ở đỉnh cho nút back dễ thấy, cạnh dưới tan dần vào nền */}
        <LinearGradient colors={['rgba(0,0,0,0.3)', 'rgba(0,0,0,0)']} locations={[0, 0.35]} style={StyleSheet.absoluteFill} />
        </FadeBottom>
        </StretchyBg>
      </View>
      )}
      <View style={{ position: 'absolute', left: -(pad.left + 16), right: -(pad.left + 16), top: 0, height: pad.top + 60 }} pointerEvents="box-none">
        <View style={[styles.topBar, { top: pad.top + 6, left: pad.left + 16, right: pad.right + 16 }]}>
          <Tap kind="button" radius={TOP_R} shadow="fill" onPress={goBack} hitSlop={10} style={[styles.glassBtn, { borderRadius: TOP_R }]}>
            {(p) => (
              <>
                {toon ? <ToonFill radius={21} snow={0} edge={4} /> : <FrostFill radius={TOP_R} dark={!flat} wash={0.22} />}
                <Ionicons name="chevron-back" size={24} color={toon || flat ? text : '#FFFFFF'} />
              </>
            )}
          </Tap>
          <Tap kind="button" radius={TOP_R} shadow="fill" onPress={openMore} hitSlop={10} style={[styles.glassBtn, { borderRadius: TOP_R }]}>
            {(p) => (
              <>
                {toon ? <ToonFill radius={21} snow={0} edge={4} /> : <FrostFill radius={TOP_R} dark={!flat} wash={0.22} />}
                <Ionicons name="ellipsis-horizontal" size={22} color={toon || flat ? text : '#FFFFFF'} />
              </>
            )}
          </Tap>
        </View>
      </View>

      {infoBlock}
      {actionsBlock}
      {statusBlock}
    </View>
  );

  const Footer =
    rows.length > 0 ? (
      <Text style={{ color: textSecondary, fontSize: 14, marginTop: 18 }}>
        {t('col.songs', { n: rows.length })}
        {total > 0 ? ` • ${fmtTotal(total, t)}` : ''}
      </Text>
    ) : undefined;

  const menuFor = (item: Row) =>
    songMenu(
      item,
      local && item.position != null
        ? [{ label: t('col.removeFromPlaylist'), icon: 'remove-circle-outline', destructive: true, run: () => removeFromPlaylist(page.id, item.position!) }]
        : []
    );

  // Mỗi dòng là component riêng (memo): trạng thái nhạc đổi (bấm trộn bài, phát / dừng...) thì chỉ dòng nào thật sự đổi
  // (bài đang phát, dấu tích thích) mới vẽ lại, không vẽ lại cả danh sách như trước
  const handlers = useRef({ play: (_r: Row) => {}, menu: (_r: Row) => {}, like: (_r: Row) => {} });
  handlers.current.like = (r: Row) => toggleLike(r.id, r);
  handlers.current.play = (r: Row) => playTrack(r, rows, ctx);
  handlers.current.menu = menuFor;
  const rowExtra = `${track.id}:${liked.size}:${text}:${dlVer}`;
  // One stable separator component: an inline arrow here was a new component type on every render, so every
  // separator in the list was thrown away and built again each time the screen re-rendered (polish pass)
  const Separator = useCallback(() => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: isMinimal() ? 'transparent' : border }} />, [border]);
  const renderRow = useCallback(
    ({ item, index }: { item: Row; index: number }) => (
      <Stagger i={index}>
        <SongRow item={item} playing={item.id === track.id} isLiked={liked.has(item.id)} dl={downloadState(item.id)} dlProgress={downloadProgress(item.id)} showThumb={!isAlbum} handlers={handlers} colors={theme.colors} shape={theme.buttonShape} />
      </Stagger>
    ),
    [track.id, liked, isAlbum, theme.colors, theme.buttonShape, dlVer] // eslint-disable-line react-hooks/exhaustive-deps
  );

  // ================= Màn hình ngang =================
  // Trái: ảnh bìa vuông + tên + nút Phát / Trộn / Lưu (cuộn riêng nếu dài). Phải: danh sách bài cuộn riêng
  if (landscape) {
    // a fixed left column (approved sideways mock, 10/12): the rest of the width is the song list
    const leftW = Math.round(Math.min(300, Math.max(250, width * 0.36)));
    // Ảnh vừa đủ để tên + các nút Phát / Trộn / Lưu bên dưới vẫn nằm trong màn hình
    const art = Math.max(110, Math.min(leftW - 96, 170, height - pad.top - pad.bottom - 250));
    return (
      <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
        <ScrollView style={{ width: leftW, flexGrow: 0 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: pad.top + 10, paddingBottom: pad.bottom + pad.endPadding, paddingHorizontal: 16 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Tap kind="button" radius={TOP_R} shadow="fill" onPress={goBack} hitSlop={10} style={[styles.glassBtn, { borderRadius: TOP_R }]}>
              {(p) => (
                <>
                  <FrostFill radius={TOP_R} />
                  <Ionicons name="chevron-back" size={24} color={text} />
                </>
              )}
            </Tap>
            <Tap kind="button" radius={TOP_R} shadow="fill" onPress={openMore} hitSlop={10} style={[styles.glassBtn, { borderRadius: TOP_R }]}>
              {(p) => (
                <>
                  <FrostFill radius={TOP_R} />
                  <Ionicons name="ellipsis-horizontal" size={22} color={text} />
                </>
              )}
            </Tap>
          </View>
          <View style={{ alignSelf: 'center', width: art, height: art, borderRadius: 16, borderCurve: 'continuous', overflow: 'hidden', marginTop: art > leftW - 32 - 84 - 12 ? 6 : -8 /* a wide cover would touch the two buttons */, backgroundColor: surface }}>
            {info.thumb ? (
              <SmartImage url={info.thumb} size={Math.round(art * PixelRatio.get())} style={StyleSheet.absoluteFill} />
            ) : tint ? (
              <LinearGradient colors={tint} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
                <Ionicons name={tintIcon} size={80} color={isMinimal() ? text : 'rgba(255,255,255,0.9)'} />
              </LinearGradient>
            ) : (
              <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
                <Ionicons name="musical-notes" size={64} color={textSecondary} />
              </View>
            )}
          </View>
          {infoBlock}
          {actionsBlock}
          {statusBlock}
        </ScrollView>
        <Animated.FlatList
          style={{ flex: 1 }}
          data={entered ? rows : rows.slice(0, landscape ? 6 : 5)}
          keyExtractor={(r, i) => `${r.id}:${r.position ?? i}`}
          ListFooterComponent={Footer}
          initialNumToRender={14}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingTop: pad.top + 8, paddingHorizontal: 16, paddingBottom: pad.bottom + pad.endPadding }}
          ItemSeparatorComponent={popMode.on || skinMode.id === 'material' ? undefined : Separator}
          maxToRenderPerBatch={10}
          windowSize={9}
          extraData={rowExtra}
          renderItem={renderRow}
        />
      </View>
    );
  }

  // User playlist: hold a song and drag it up/down to reorder. Only the rows near the screen are mounted
  // (Reorderable windowed, 30/11), so long playlists can be reordered too; above REORDER_MAX the plain list is kept.
  // A–Z uses this same list with dragging off (10/12): switching to another list on each press re-mounted everything,
  // which flashed and jumped back to the top; here the rows slide to their new places and the scroll stays put
  if ((local || page.source === 'liked') && rows.length > 0 && rows.length <= REORDER_MAX) {
    // ids stay the same across a reorder (track id + nth copy of it), so rows don't re-mount when the order is saved
    const seen = new Map<string, number>();
    const items = rows.map((r, i) => {
      const n = seen.get(r.id) ?? 0;
      seen.set(r.id, n + 1);
      return { id: `${r.id}#${n}`, row: r, pos: r.position ?? i };
    });
    const posOf = new Map(items.map((it) => [it.id, it.pos]));
    const trackOf = new Map(items.map((it) => [it.id, it.row.id]));
    return (
      <View style={StyleSheet.absoluteFill}>
        <ReorderableScrollView bounces scrollYOut={scrollY} contentContainerStyle={{ paddingHorizontal: pad.left + 16, paddingBottom: pad.bottom + pad.endPadding }}>
          {Header}
          <Reorderable
            key={`reorder:${Math.round(width)}`}
            data={items}
            enabled={!az}
            columns={1}
            cellWidth={width - 2 * (pad.left + 16)}
            gapX={0}
            gapY={0}
            estimatedHeight={73}
            windowed
            settled={entered}
            renderItem={(it) => (
              <View style={popMode.on || skinMode.id === 'material' || isMinimal() ? null : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: border }}>
                <SongRow item={it.row} playing={it.row.id === track.id} isLiked={liked.has(it.row.id)} dl={downloadState(it.row.id)} dlProgress={downloadProgress(it.row.id)} showThumb handlers={handlers} colors={theme.colors} shape={theme.buttonShape} longPressMenu={az} />
              </View>
            )}
            onReorder={(ids) => (local ? reorderPlaylist(page.id, ids.map((id) => posOf.get(id)!)) : reorderLiked(ids.map((id) => trackOf.get(id)!)))}
          />
          {Footer}
        </ReorderableScrollView>
      </View>
    );
  }

  return (
    <View style={StyleSheet.absoluteFill}>
      <GlassScroll y={scrollY}>
      <Animated.FlatList showsVerticalScrollIndicator={false}
        data={entered ? rows : rows.slice(0, landscape ? 6 : 5)}
        onScroll={onScroll}
        scrollEventThrottle={16}
        keyExtractor={(r, i) => `${r.id}:${r.position ?? i}`}
        ListHeaderComponent={Header}
        ListFooterComponent={Footer}
        initialNumToRender={14}
        contentContainerStyle={{ paddingHorizontal: pad.left + 16, paddingBottom: pad.bottom + pad.endPadding }}
        ItemSeparatorComponent={popMode.on || skinMode.id === 'material' ? undefined : Separator}
          maxToRenderPerBatch={10}
          windowSize={9}
        extraData={rowExtra}
        renderItem={renderRow}
      />
      </GlassScroll>
      {/* Dot / Material: no glass up here, so the title used to scroll into the clock and the battery. A fixed strip
          of the page colour under the status bar, fading out below it */}
      {!!skinMode.id && <LinearGradient pointerEvents="none" colors={[theme.colors.bg, theme.colors.bg, theme.colors.bg + '00']} locations={[0, 0.7, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: pad.top + 20 }} />}
    </View>
  );
}

// With windowed rows the limit is no longer about mounted rows but about the per-swap work on the UI thread while
// dragging (slot maths over the whole list), which stays small up to a few thousand songs
const REORDER_MAX = 2000;

type Handlers = React.MutableRefObject<{ play: (r: Row) => void; menu: (r: Row) => void; like: (r: Row) => void }>;

// Before the artist line: green arrow = downloaded, a small ring filling up = downloading
function DownloadMark({ state, progress, track }: { state: DownloadState; progress: number; track: string }) {
  if (state === 'done')
    return (
      <View style={[styles.dlDot, { backgroundColor: isMinimal() ? '#8C8C8C' : DL_GREEN }]}>
        <Ionicons name="arrow-down" size={10} color="#000" />
      </View>
    );
  if (state !== 'downloading') return null;
  const r = 6;
  const c = 2 * Math.PI * r;
  return (
    <Svg width={14} height={14} viewBox="0 0 14 14" style={{ transform: [{ rotate: '-90deg' }] }}>
      <Circle cx={7} cy={7} r={r} stroke={track} strokeWidth={2} fill="none" />
      <Circle cx={7} cy={7} r={r} stroke={isMinimal() ? '#8C8C8C' : DL_GREEN} strokeWidth={2} fill="none" strokeLinecap="round" strokeDasharray={`${c}`} strokeDashoffset={c * (1 - Math.max(0.04, Math.min(1, progress)))} />
    </Svg>
  );
}
const SongRow = React.memo(function SongRow({
  item, playing, isLiked, showHeart = true, dl = 'none', dlProgress = 0, showThumb, handlers, colors, longPressMenu = true,
}: {
  shape?: string; // Theme Studio → Button shape: only here so the memoised row redraws its Pop side boxes when it changes
  item: Row; playing: boolean; isLiked: boolean; showHeart?: boolean; dl?: DownloadState; dlProgress?: number; showThumb: boolean; handlers: Handlers;
  colors: { text: string; textSecondary: string; accent: string; accentText: string; onAccent?: string; surface: string; border?: string }; longPressMenu?: boolean;
}) {
  // In a user playlist, holding a row lifts it for drag-to-reorder, so the menu is only on the "…" button there
  const pop = popMode.on;
  const inner = (
    <>
      {/* Album: các bài cùng ảnh bìa nên bỏ ảnh đi (giống Spotify); playlist thì giữ ảnh từng bài */}
      {showThumb &&
        (item.thumb ? (
          <Image source={{ uri: item.thumb }} style={[styles.thumb, { backgroundColor: colors.surface }, popThumb()]} />
        ) : (
          <View style={[styles.thumb, { backgroundColor: colors.surface }, popThumb()]} />
        ))}
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: pop && playing ? colors.onAccent ?? '#111111' : playing ? colors.accentText : colors.text, fontSize: 17, fontWeight: pop ? '800' : '600' }}>{item.title}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
          <DownloadMark state={dl} progress={dlProgress} track={colors.border ?? 'rgba(255,255,255,0.2)'} />
          <Text numberOfLines={1} style={{ flex: 1, color: pop && playing ? colors.onAccent ?? '#111111' : colors.textSecondary, fontSize: 14 }}>{item.artist}</Text>
        </View>
      </View>
    </>
  );
  if (pop) {
    // Pop (Tyson 04/12, option B): three separate blocks — the song card, a heart box and a "…" box, both boxes as tall
    // as the row. Each has its own hard shadow; a pressed box drops onto its shadow
    const o = popMode.offset ? Math.max(3, Math.round(popMode.offset * 0.75)) : 0;
    // every block sinks onto its own shadow through Tap (UI thread, same spring as the rest of the app)
    const side = [styles.popSide, { borderRadius: squareRadius(46), borderWidth: Math.min(popMode.line, 2.5), borderColor: popMode.ink, backgroundColor: popMode.fill }];
    return (
      <View style={{ flexDirection: 'row', alignItems: 'stretch', gap: 8, marginVertical: 4, marginRight: o }}>
        <Tap kind="card" shadow="self" popOffset={o} onPress={() => handlers.current.play(item)} onLongPress={longPressMenu ? () => handlers.current.menu(item) : undefined} style={[styles.row, popRow(playing, colors.accent), { flex: 1, marginVertical: 0 }]}>
          {inner}
        </Tap>
        {showHeart && (
          <Tap kind="button" shadow="self" popOffset={o} onPress={() => handlers.current.like(item)} style={[side, isLiked && { backgroundColor: POP_ACCENTS.pink }]} accessibilityLabel={isLiked ? 'Unlike' : 'Like'} accessibilityState={{ selected: isLiked }}>
            <Ionicons name={isLiked ? 'heart' : 'heart-outline'} size={22} color={popMode.ink} />
          </Tap>
        )}
        <Tap kind="button" shadow="self" popOffset={o} onPress={() => handlers.current.menu(item)} style={side}>
          <Ionicons name="ellipsis-horizontal" size={20} color={popMode.ink} />
        </Tap>
      </View>
    );
  }
  return (
    <Tap kind="row" radius={12} onPress={() => handlers.current.play(item)} onLongPress={longPressMenu ? () => handlers.current.menu(item) : undefined} style={[styles.row, popRow(playing, colors.accent), skinMode.id === 'material' ? { backgroundColor: playing ? skinMode.look.tint : colors.surface, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 10, marginVertical: 1.5 } : null]}>
      <DotMark on={playing} size={6} style={{ left: -9, top: '50%', marginTop: -3 }} />
      {inner}
      {showHeart && (
        <Tap kind="button" radius={16} haptic="light" onPress={() => handlers.current.like(item)} hitSlop={10} style={styles.heart} accessibilityLabel={isLiked ? 'Unlike' : 'Like'} accessibilityState={{ selected: isLiked }}>
          <Ionicons name={isLiked ? 'heart' : 'heart-outline'} size={22} color={isLiked ? colors.accentText : colors.textSecondary} />
        </Tap>
      )}
      <RowDots width={32} color={colors.textSecondary} onPress={() => handlers.current.menu(item)} />
    </Tap>
  );
});

// Square buttons (rounded squares, 04/12)

const styles = StyleSheet.create({
  topBar: { position: 'absolute', flexDirection: 'row', justifyContent: 'space-between' },
  glassBtn: {
    width: 42, height: 42, alignItems: 'center', justifyContent: 'center',
  },
  title: { fontSize: 28, fontWeight: '700', textAlign: 'center' },
  find: { flex: 1, minWidth: 0, height: 40, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 },
  round40: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  luxBtn: { flex: 1, height: 48, borderRadius: 24, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, overflow: 'hidden' },
  toonBtn: { height: 54, paddingTop: 6, borderRadius: 18, overflow: 'visible' },
  luxShadow: { borderRadius: 14, shadowColor: '#000000', shadowOpacity: 0.5, shadowRadius: 28, shadowOffset: { width: 0, height: 20 }, elevation: 16 },
  owner: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  ownerThumb: { width: 26, height: 26, borderRadius: 13 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginTop: 20, marginBottom: 14 },
  actionGroup: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  roundBtn: { width: 48, height: 48, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  playBtn: { flex: 1, maxWidth: 180, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 52, borderRadius: 26 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  thumb: { width: 48, height: 48, borderRadius: 10 },
  heart: { width: 32, height: 44, alignItems: 'center', justifyContent: 'center' },
  popSide: { width: 46, borderCurve: 'circular', alignItems: 'center', justifyContent: 'center' },
  dlDot: { width: 14, height: 14, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
});
