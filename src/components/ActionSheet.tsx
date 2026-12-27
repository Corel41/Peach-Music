import { EASE_SHEET } from '../theme/motion';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated as RNAnimated, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { Modal } from './kit/Modal';
import { afterWindow } from './touchWatch';
import { Text, TextInput } from './T';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { FadeIn, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '../theme/ThemeProvider';
import { StringKey, useT } from '../i18n';
import { getToastImpl, setToastImpl } from './toastBridge';
import { log } from '../data/applog';
import type { Track } from '../data/mock';
import { usePlayerPick } from '../player/PlayerProvider';
import { useNav } from '../nav/Nav';
import { addToPlaylist, createPlaylist, getPlaylists, getPlaylistTracks, playlistHas, removeFromPlaylist, useDbVersion } from '../data/db';
import { download, removeDownload, useDownloads } from '../data/downloads';
import { musicSupported, ytmusic } from '../music/lazy';
import { useScreenSize } from './ScreenSize';
import { Piece, PopButtons, PopCovers, PopFace, PopGrab, PopHero, PopRow, PopSwitch, PopTitle, PopWords, usePopLook, type PopLook } from './kit/Popup';
import { playerProgress } from './PlayerTransition';
const ORIENTATIONS = ['portrait', 'landscape-left', 'landscape-right'] as const;
import { openComposer } from './PostComposer';
import { Tap } from './Tap';

// Bảng thao tác của app (thay cho action sheet / hộp thoại của iOS):
//  - nút ... của bài hát: chia sẻ, thêm vào Thư viện, thêm vào playlist, phát tiếp, thêm vào hàng chờ, tải về, xem nghệ sĩ
//  - nút ... của album / playlist (trang danh sách bài)
// 23/12: drawn in the shared popup frame (kit/Popup.tsx): the cover is the header, the four things done most are a row
// of icons that stay open and show what they did, everything else is a plain row. Pull down or tap outside to close.
// "Thêm vào playlist" và "Playlist mới" mở ngay trong tấm, không bật popup khác.

type IconName = React.ComponentProps<typeof Ionicons>['name'];
export type SheetAction = {
  label: string;
  icon: IconName;
  run: () => void | Promise<void>;
  on?: boolean; // đang bật: icon màu nhấn
  busy?: boolean; // đang chạy: hiện vòng xoay thay icon
  destructive?: boolean;
  keepOpen?: boolean; // bấm xong không đóng tấm
  // Hàng nút chọn nhanh (vd tốc độ Slowed / Sped up): label là tiêu đề nhỏ phía trên, bấm chọn không đóng tấm
  chips?: { label: string; on: boolean; run: () => void }[];
  value?: string; // what the row stands at now, on its right
  toggle?: boolean; // a switch: the row stays open
  closeOnPick?: boolean; // chips only: close the sheet after a chip is picked (so the toast is not hidden behind it)
};
// Giữ tương thích với chỗ cũ truyền thêm lựa chọn riêng (ví dụ "Xoá khỏi playlist")
export type ExtraAction = { label: string; run: () => void; destructive?: boolean; icon?: IconName; on?: boolean };
// frost (11/12, Tyson): draw the panel as a light frost instead of glass (the playlist page's ··· menu)
type Header = { title: string; subtitle?: string; thumb?: string; icon?: IconName; round?: boolean; frost?: boolean };
// Free-form body for sheets that are not a list of rows (e.g. the sound sheet). Render a component that reads its own
// state with hooks: the sheet does not redraw when that state changes. colors follow the sheet (dark glass inside the player)
export type SheetColors = ReturnType<typeof useTheme>['theme']['colors'];
// A question: what it is about (covers or body) in the middle, then at most two buttons
type Confirm = { title: string; sub?: string; covers?: (string | undefined)[]; body?: (look: PopLook) => React.ReactNode; keep?: string; ok: string; danger?: boolean; onOk: () => void; onKeep?: () => void };
type Input = { title: string; initial?: string; placeholder?: string; submit?: string; onSubmit: (v: string) => void; numeric?: boolean; about?: { thumb?: string; sub?: string } };
export type CustomBody = (o: { close: () => void; colors: SheetColors; dark: boolean; look: PopLook }) => React.ReactNode;

type Content =
  | { kind: 'song'; track: Track; extra: ExtraAction[] }
  | { kind: 'actions'; header: Header; actions: SheetAction[] }
  | { kind: 'custom'; header: Header; body: CustomBody }
  | { kind: 'playlists'; track: Track }
  | ({ kind: 'confirm' } & Confirm)
  | ({ kind: 'input' } & Input);

type Ctx = {
  openSong: (track: Track, extra?: ExtraAction[]) => void;
  openActions: (header: Header, actions: SheetAction[]) => void;
  openCustom: (header: Header, body: CustomBody) => void;
  openConfirm: (o: Confirm) => void;
  openInput: (o: Input) => void;
  toast: (msg: string) => void;
};
const SheetContext = createContext<Ctx | null>(null);
// Bảng đang hiện hay không (tách riêng để các màn hình khác không phải vẽ lại mỗi lần mở / đóng bảng)
const SheetOpenContext = createContext(false);
export const useSheetOpen = () => useContext(SheetOpenContext);
export const useActionSheet = () => {
  const c = useContext(SheetContext);
  if (!c) throw new Error('useActionSheet must be used inside ActionSheetProvider');
  return c;
};

const SPRING = { damping: 30, stiffness: 260, mass: 1, overshootClamping: true };

// Tách tên nghệ sĩ chính ("A, B", "A & B", "A feat. B", "A x B" → "A")
const mainArtist = (s: string) => s.split(/,|&| feat\.? | ft\.? | x | và /i)[0].trim();

export function ActionSheetProvider({ children, closePlayer }: { children: React.ReactNode; closePlayer?: () => void }) {
  const { theme } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useScreenSize();
  // Màn hình ngang: bảng hẹp lại (nằm giữa, không phủ hết bề ngang) và phần nội dung cuộn được trong chiều cao còn lại
  const landscape = winW > winH;
  const sheetMax = winH - insets.top - Math.max(8, insets.bottom - 26) - 12;
  const { liked, toggleLike, playNext, addToQueue } = usePlayerPick('liked', 'toggleLike', 'playNext', 'addToQueue');
  const { push } = useNav();
  const dlState = useDownloads();
  useDbVersion(); // playlist đổi thì vẽ lại (dấu tích, số bài)
  // Mở từ trong player: kính mờ tối giống bảng hàng chờ (chữ trắng), thay vì màu theo theme
  const [dark, setDark] = useState(false);
  const colors = useMemo(
    () =>
      dark
        ? { ...theme.colors, text: '#FFFFFF', textSecondary: 'rgba(255,255,255,0.62)', border: 'rgba(255,255,255,0.14)', surface: 'rgba(255,255,255,0.1)', accentText: theme.colors.accent }
        : theme.colors,
    [dark, theme.colors]
  );
  const look = usePopLook(dark);

  const [content, setContent] = useState<Content | null>(null);
  const [shown, setShown] = useState(false); // đang mở (khác với content: content còn giữ trong lúc trượt xuống)
  const [did, setDid] = useState<{ next?: boolean; queue?: boolean }>({}); // song menu: what was tapped while it is open
  const [busyArtist, setBusyArtist] = useState(false);
  const cardH = useSharedValue(600);
  const y = useSharedValue(2000);

  // ---- Mở / đóng
  const mountedRef = useRef(false); // tấm đang có trên màn hình (kể cả lúc đang trượt xuống)
  mountedRef.current = !!content;
  const present = useCallback(
    (c: Content) => {
      if (!mountedRef.current) setDark(playerProgress.value > 0.5);
      setContent(c);
      if (c.kind === 'song') setDid({});
      setShown(true);
      if (mountedRef.current) y.value = withSpring(0, SPRING); // đang đóng dở mà mở lại: kéo lên luôn
      else y.value = 2000; // chưa có: chờ đo chiều cao rồi trượt lên (onCardLayout)
    },
    [y]
  );
  const unmount = useCallback(() => {
    setContent(null);
    setBusyArtist(false);
  }, []);
  // Close: from a button, a quick ease-out slide (iOS sheet curve); from a swipe, a spring that keeps the finger's speed
  const dismiss = useCallback(
    (velocity: number) => {
      setShown(false);
      const to = cardH.value + 60;
      const done = (finished?: boolean) => {
        'worklet';
        if (finished) scheduleOnRN(unmount);
      };
      y.value =
        velocity > 0
          ? withSpring(to, { duration: 300, dampingRatio: 1, velocity, overshootClamping: true }, done)
          : withTiming(to, { duration: 220, easing: EASE_SHEET }, done);
    },
    [y, cardH, unmount]
  );
  const close = useCallback(() => dismiss(0), [dismiss]);

  // Card vừa đo xong chiều cao lần đầu: trượt lên từ đáy
  const onCardLayout = (h: number) => {
    const first = y.value >= 1999;
    cardH.value = h;
    if (first) {
      y.value = h + 40;
      y.value = withSpring(0, SPRING);
    }
  };

  // ---- Thông báo nhỏ (toast)
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastA = useRef(new RNAnimated.Value(0)).current;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toast = useCallback(
    (msg: string) => {
      log('ui', `thông báo: ${msg}`); // so a log shows whether a toast was asked for (Android toasts went missing, 30/11)
      setToastMsg(msg);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      RNAnimated.timing(toastA, { toValue: 1, duration: 180, useNativeDriver: true }).start();
      toastTimer.current = setTimeout(() => {
        RNAnimated.timing(toastA, { toValue: 0, duration: 150, useNativeDriver: true }) /* out faster than in */.start(({ finished }) => finished && setToastMsg(null));
      }, 1800);
    },
    [toastA]
  );
  useEffect(() => () => void (toastTimer.current && clearTimeout(toastTimer.current)), []);
  useEffect(() => {
    // Cho PlayerProvider (nằm ngoài tấm này) hiện thông báo nhỏ
    const fn = (key: StringKey) => toast(t(key));
    setToastImpl(fn);
    return () => {
      if (getToastImpl() === fn) setToastImpl(null);
    };
  }, [toast, t]);

  // ---- Các việc của một bài hát
  const goArtist = async (track: Track) => {
    if (!musicSupported) return;
    setBusyArtist(true);
    try {
      const name = mainArtist(track.artist);
      const r = await ytmusic().searchMusic(name, 'artist');
      const list = r.artists;
      const hit = list.find((a) => a.title.toLowerCase() === name.toLowerCase()) ?? list[0];
      if (!hit) throw new Error('not found');
      close();
      closePlayer?.();
      push({ type: 'artist', id: hit.id, name: hit.title, thumb: hit.thumb });
    } catch {
      setBusyArtist(false);
      toast(t('toast.artistNotFound'));
    }
  };

  const songActions = (track: Track, extra: ExtraAction[]): SheetAction[] => {
    const lists = getPlaylists().filter((p) => playlistHas(p.id, track.id));
    return [
      {
        label: t('sheet.addPlaylist'),
        icon: 'albums-outline',
        value: lists.map((p) => p.title).join(', ') || undefined,
        keepOpen: true,
        run: () => setContent({ kind: 'playlists', track }),
      },
      {
        label: t('sheet.goArtist'),
        icon: 'person-outline',
        value: mainArtist(track.artist),
        busy: busyArtist,
        keepOpen: true,
        run: () => goArtist(track),
      },
      {
        label: t('sheet.share'),
        icon: 'share-outline',
        run: () => {
          // In the player this menu is a window of its own: the share sheet waits until it is gone (touchWatch.ts afterWindow)
          afterWindow('ActionSheet', () => void Share.share({ message: `${track.title} - ${track.artist}\nhttps://music.youtube.com/watch?v=${track.id}` }).catch(() => {}));
        },
      },
      {
        // Mở màn soạn bài, bài hát đã được đính kèm sẵn
        label: t('sheet.postToProfile'),
        icon: 'create-outline',
        run: () => {
          setTimeout(() => openComposer({ kind: 'song', id: track.id, title: track.title, subtitle: track.artist, thumb: track.thumb, source: 'yt', track }), 250);
        },
      },
      ...extra.map<SheetAction>((e) => ({ label: e.label, icon: e.icon ?? (e.destructive ? 'remove-circle-outline' : 'ellipsis-horizontal-circle-outline'), run: e.run, destructive: e.destructive, on: e.on })),
    ];
  };

  // The four things done most: they stay open and say what they did (no toast: the sheet would cover it in the player)
  const quick = (track: Track) => {
    const on = liked.has(track.id);
    const dl = dlState(track.id);
    return (
      <View style={styles.quick}>
        <Quick look={look} icon="play-forward-outline" label={t(did.next ? 'popup.upNext' : 'menu.playNext')} on={did.next} onPress={() => !did.next && (playNext(track), setDid((d) => ({ ...d, next: true })))} />
        <Quick look={look} icon="list-outline" label={t(did.queue ? 'popup.inQueue' : 'menu.addQueue')} on={did.queue} onPress={() => !did.queue && (addToQueue(track), setDid((d) => ({ ...d, queue: true })))} />
        <Quick look={look} icon={on ? 'heart' : 'heart-outline'} label={t(on ? 'popup.liked' : 'menu.like')} on={on} onPress={() => toggleLike(track.id, track)} />
        <Quick
          look={look}
          icon={dl === 'done' ? 'arrow-down-circle' : 'arrow-down-circle-outline'}
          label={t(dl === 'done' ? 'popup.downloaded' : dl === 'downloading' ? 'sheet.downloading' : 'sheet.download')}
          on={dl === 'done'}
          busy={dl === 'downloading'}
          onPress={() => {
            if (dl === 'downloading') return;
            if (dl === 'done') return removeDownload(track);
            download(track).then((ok) => toast(ok ? t('toast.downloaded', { title: track.title }) : t('toast.downloadFailed')));
          }}
        />
      </View>
    );
  };

  // ---- API cho các màn hình
  const ctx = useMemo<Ctx>(
    () => ({
      openSong: (track, extra = []) => present({ kind: 'song', track, extra }),
      openActions: (header, actions) => present({ kind: 'actions', header, actions }),
      openCustom: (header, body) => present({ kind: 'custom', header, body }),
      openConfirm: (o) => present({ kind: 'confirm', ...o }),
      openInput: (o) => present({ kind: 'input', ...o }),
      toast,
    }),
    [present, toast]
  );

  // ---- Vuốt xuống để đóng (chạy trên UI thread)
  const onUpdate = (e: { translationY: number }) => {
    'worklet';
    y.value = e.translationY < 0 ? e.translationY * 0.15 : e.translationY;
  };
  const onDeactivate = (e: { translationY: number; velocityY: number }) => {
    'worklet';
    if (e.translationY > 90 || e.velocityY > 900) scheduleOnRN(dismiss, Math.max(0, e.velocityY));
    else y.value = withSpring(0, { ...SPRING, velocity: e.velocityY });
  };
  const drag = usePanGesture({ activeOffsetY: 8, failOffsetX: [-20, 20], onUpdate, onDeactivate });

  const cardStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [0, Math.max(1, cardH.value)], [1, 0], 'clamp'),
  }));

  // ---- Vẽ
  const headerOf = (c: Content): Header | null => {
    if (c.kind === 'song') return { title: c.track.title, subtitle: c.track.artist, thumb: c.track.thumb };
    if (c.kind === 'actions' || c.kind === 'custom') return c.header;
    return null;
  };

  const renderBody = (c: Content) => {
    if (c.kind === 'custom') return c.body({ close, colors, dark, look });
    if (c.kind === 'song' || c.kind === 'actions') {
      const actions = c.kind === 'song' ? songActions(c.track, c.extra) : c.actions;
      return (
        <View style={{ paddingTop: c.kind === 'song' ? 0 : 12, paddingBottom: 16 }}>
          {c.kind === 'song' ? quick(c.track) : null}
          {actions.map((a, i) => (a.chips ? <WordsRow key={`${i}:${a.label}`} a={a} look={look} onClose={close} /> : a.toggle ? <ToggleRow key={`${i}:${a.label}`} a={a} look={look} /> : (
            <PopRow
              key={`${i}:${a.label}`}
              look={look}
              label={a.label}
              value={a.value}
              on={a.on}
              danger={a.destructive}
              busy={a.busy}
              onPress={() => {
                if (a.busy) return;
                if (!a.keepOpen) close();
                a.run();
              }}
            />
          )))}
        </View>
      );
    }
    if (c.kind === 'confirm') {
      return (
        <View style={{ paddingTop: 24 }}>
          <PopButtons
            look={look}
            danger={c.danger}
            quiet={c.keep === '' ? null : { label: c.keep ?? t('common.cancel'), onPress: () => { close(); c.onKeep?.(); } }}
            main={{ label: c.ok, onPress: () => { close(); c.onOk(); } }}
          />
        </View>
      );
    }
    if (c.kind === 'playlists') {
      const lists = getPlaylists();
      const track = c.track;
      const create = () =>
        setContent({
          kind: 'input',
          title: t('sheet.newPlaylist'),
          placeholder: t('menu.newPlaylistHint'),
          submit: t('sheet.create'),
          onSubmit: (name) => {
            const title = name.trim() || t('home.newPlaylistName', { n: getPlaylists().length + 1 });
            const id = createPlaylist(title);
            addToPlaylist(id, track);
            toast(t('toast.added', { name: title }));
          },
        });
      const cols = landscape ? 4 : 3;
      const cell = Math.floor(((landscape ? Math.min(winW - 32, 520) : winW - 16) - (look.edge ? 54 : 48) - 12 * (cols - 1)) / cols);
      return (
        <>
          <View style={[styles.grid, { paddingTop: 22 }]}>
            {lists.map((p, i) => {
              const has = playlistHas(p.id, track.id);
              return (
                <Tap
                  kind="card"
                  radius={18}
                  key={p.id}
                  haptic="select"
                  accessibilityLabel={p.title}
                  accessibilityState={{ selected: has }}
                  onPress={() => {
                    if (!has) return addToPlaylist(p.id, track);
                    const at = getPlaylistTracks(p.id).find((x) => x.id === track.id);
                    if (at) removeFromPlaylist(p.id, at.position);
                  }}
                  style={{ width: cell }}
                >
                  <View>
                    <Piece uri={p.thumb} size={cell} i={i} look={look} r={18} />
                    {has ? (
                      <View style={[StyleSheet.absoluteFill, { borderRadius: 18, borderCurve: 'continuous', backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' }]}>
                        <Ionicons name="checkmark" size={36} color="#FFFFFF" />
                      </View>
                    ) : null}
                  </View>
                  <Text numberOfLines={1} style={{ color: look.ink, fontSize: 14, fontWeight: '500', marginTop: 7 }}>{p.title}</Text>
                </Tap>
              );
            })}
          </View>
          <PopButtons look={look} quiet={{ label: t('sheet.newPlaylist'), onPress: create }} main={{ label: t('common.done'), onPress: close }} />
        </>
      );
    }
    return <InputBody key={c.title} c={c} onDone={close} look={look} cancel={t('common.cancel')} done={t('common.done')} />;
  };

  // The part above the rows, and the part that pulls the sheet down
  const renderHead = (c: Content) => {
    const head = headerOf(c);
    if (head?.thumb) {
      return head.round ? (
        <View>
          <PopHero look={look} uri={head.thumb} height={150} />
          <View style={{ alignItems: 'center', marginTop: -76 }}><PopFace uri={head.thumb} name={head.title} size={96} /></View>
          <PopTitle look={look} title={head.title} sub={head.subtitle} style={{ marginTop: 12 }} />
        </View>
      ) : (
        <View>
          <PopHero look={look} uri={head.thumb} height={landscape ? 120 : 190} />
          <PopTitle look={look} title={head.title} sub={head.subtitle} style={{ marginTop: -18 }} />
        </View>
      );
    }
    if (head && !head.title) return <View style={{ height: 40 }} />;
    if (head) return <PopTitle look={look} title={head.title} sub={head.subtitle} style={{ paddingTop: 32 }} />;
    if (c.kind === 'playlists') return <PopTitle look={look} title={t('sheet.addPlaylist')} sub={`${c.track.title}, ${c.track.artist}`} style={{ paddingTop: 34 }} />;
    if (c.kind === 'confirm') {
      const mid = c.body ? c.body(look) : c.covers?.some(Boolean) ? <PopCovers look={look} uris={c.covers} /> : null;
      return (
        <View>
          {mid}
          <PopTitle look={look} title={c.title} sub={c.sub} style={{ paddingTop: mid ? 22 : 36 }} />
        </View>
      );
    }
    return c.kind === 'input' && !c.about ? <PopTitle look={look} title={c.title} style={{ paddingTop: 32 }} /> : <View style={{ height: 36 }} />;
  };

  const sheetView = content ? (
        <View style={[StyleSheet.absoluteFill, { zIndex: 300 }]} pointerEvents={shown ? 'auto' : 'none'}>
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: look.dark ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.28)' }, backdropStyle]}>
            <Pressable style={{ flex: 1 }} onPress={close} />
          </Animated.View>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.kav} pointerEvents="box-none">
            <Animated.View
              onLayout={(e) => onCardLayout(e.nativeEvent.layout.height)}
              accessibilityViewIsModal
              style={[styles.card, { maxHeight: sheetMax, flexShrink: 1, marginBottom: Math.max(8, insets.bottom - 26), borderRadius: look.radius, backgroundColor: look.sheet }, look.frame, landscape && { width: Math.min(winW - 32, 520), alignSelf: 'center', marginHorizontal: 0 }, cardStyle]}
            >
              <View style={{ flexShrink: 1, overflow: 'hidden', borderRadius: look.radius - (look.edge ? 2 : 0), borderCurve: 'continuous' }}>
                <ScrollView bounces={false} overScrollMode="never" showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
                  <Animated.View key={content.kind} entering={FadeIn.duration(160)}>
                    {/* pull down here to close */}
                    <GestureDetector gesture={drag}>
                      <View collapsable={false}>{renderHead(content)}</View>
                    </GestureDetector>
                    {renderBody(content)}
                  </Animated.View>
                </ScrollView>
                <PopGrab look={look} over={!!headerOf(content)?.thumb} />
              </View>
            </Animated.View>
          </KeyboardAvoidingView>
        </View>
  ) : null;

  return (
    <SheetContext.Provider value={ctx}>
      <SheetOpenContext.Provider value={!!content}>{children}</SheetOpenContext.Provider>

      {/* Thông báo nhỏ ở đáy màn hình. The view stays mounted (only its text and opacity change): mounting it in the
          same moment its native-driven fade-in starts could leave it at opacity 0 on Android, so toasts never showed */}
      <RNAnimated.View
        pointerEvents="none"
        style={[
          styles.toast,
          { bottom: insets.bottom + 96, opacity: toastA, transform: [{ translateY: toastA.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] },
          !toastMsg && styles.toastIdle,
        ]}
      >
        <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '700' }}>{toastMsg ?? ''}</Text>
      </RNAnimated.View>

      {content &&
        (dark ? (
          // Mở trong player: bảng nằm trong cửa sổ riêng (Modal) luôn ở trên cùng. Nhờ vậy hai trang sách nghiêng 3D của
          // player ngang không đè lên bảng, không phải duỗi phẳng chúng ra nữa (ảnh bìa và lời đứng yên khi mở bảng)
          <Modal name="ActionSheet" visible transparent animationType="none" statusBarTranslucent supportedOrientations={ORIENTATIONS} onRequestClose={close}>
            <GestureHandlerRootView style={{ flex: 1 }}>{sheetView}</GestureHandlerRootView>
          </Modal>
        ) : (
          sheetView
        ))}
    </SheetContext.Provider>
  );
}

const styles = StyleSheet.create({
  kav: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end' },
  card: { marginHorizontal: 8, borderCurve: 'continuous' },
  quick: { flexDirection: 'row', paddingHorizontal: 14, paddingTop: 24, paddingBottom: 16 },
  quickItem: { flex: 1, alignItems: 'center', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 16, paddingHorizontal: 24, paddingBottom: 24 },
  input: { height: 52, paddingHorizontal: 22, fontSize: 17, fontWeight: '600', borderCurve: 'continuous' },
  toast: {
    position: 'absolute', alignSelf: 'center', zIndex: 400, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 22,
    backgroundColor: 'rgba(30,30,30,0.92)',
  },
  // no message: nothing to show, and no padding box left on screen
  toastIdle: { paddingHorizontal: 0, paddingVertical: 0, backgroundColor: 'transparent' },
});


function Quick({ look, icon, label, on, busy, onPress }: { look: PopLook; icon: IconName; label: string; on?: boolean; busy?: boolean; onPress: () => void }) {
  return (
    <Tap kind="button" radius={16} haptic="light" onPress={onPress} accessibilityLabel={label} accessibilityState={{ selected: on, busy }} style={styles.quickItem}>
      <View style={{ height: 28, justifyContent: 'center' }}>{busy ? <ActivityIndicator color={look.ink} /> : <Ionicons name={icon} size={26} color={on && !look.edge ? look.accent : look.ink} />}</View>
      <Text numberOfLines={2} style={{ color: on && !look.edge ? look.accent : look.ink, fontSize: 12, fontWeight: on ? '600' : '500', textAlign: 'center' }}>{label}</Text>
    </Tap>
  );
}

function WordsRow({ a, look, onClose }: { a: SheetAction; look: PopLook; onClose: () => void }) {
  const chips = a.chips ?? [];
  const [sel, setSel] = useState(() => chips.findIndex((c) => c.on));
  return (
    <PopWords
      look={look}
      items={chips.map((c, i) => ({ id: String(i), label: c.label }))}
      value={String(sel)}
      onChange={(id) => {
        setSel(Number(id));
        chips[Number(id)].run();
        if (a.closeOnPick) onClose();
      }}
      style={{ paddingHorizontal: 14 }}
    />
  );
}

function ToggleRow({ a, look }: { a: SheetAction; look: PopLook }) {
  const [v, setV] = useState(!!a.on);
  return <PopSwitch look={look} label={a.label} value={v} onChange={(x) => (setV(x), a.run())} />;
}

// A text field in the sheet; the keyboard lifts the sheet. about: the playlist it is for, renamed as you type
function InputBody({ c, onDone, look, cancel, done }: { c: Extract<Content, { kind: 'input' }>; onDone: () => void; look: PopLook; cancel: string; done: string }) {
  const [v, setV] = useState(c.initial ?? '');
  const submit = () => {
    onDone();
    c.onSubmit(v);
  };
  return (
    <View style={{ gap: 14 }}>
      {c.about ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 26, paddingBottom: 10, paddingTop: 6 }}>
          <Piece uri={c.about.thumb} size={92} i={0} look={look} r={20} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={2} style={{ color: look.ink, fontSize: 22, lineHeight: 27, fontWeight: '600' }}>{v || c.title}</Text>
            {c.about.sub ? <Text numberOfLines={1} style={{ color: look.soft, fontSize: 15, marginTop: 4 }}>{c.about.sub}</Text> : null}
          </View>
        </View>
      ) : null}
      <View style={{ paddingHorizontal: 20, paddingTop: c.about ? 0 : 20 }}>
        <TextInput
          value={v}
          onChangeText={setV}
          autoFocus
          accessibilityLabel={c.title}
          placeholder={c.placeholder}
          placeholderTextColor={look.soft}
          onSubmitEditing={submit}
          // a number pad with a return key type makes iOS add its own "Done" bar over the keyboard; the sheet
          // already has a Done button, so the number pad gets none (10/12)
          returnKeyType={c.numeric ? undefined : 'done'}
          keyboardType={c.numeric ? 'number-pad' : 'default'}
          keyboardAppearance={look.dark ? 'dark' : 'light'}
          selectionColor={look.accent}
          style={[styles.input, { color: look.ink, backgroundColor: look.fill, borderRadius: look.btnR }, look.edge]}
        />
      </View>
      <PopButtons look={look} quiet={{ label: cancel, onPress: onDone }} main={{ label: c.submit ?? done, onPress: submit }} />
    </View>
  );
}
