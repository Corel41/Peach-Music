import { skinMode } from '../theme/skin';
import React, { startTransition, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Switch, View } from 'react-native';
import { Modal } from './kit/Modal';
import { Text } from './T';
import { Ionicons } from '@expo/vector-icons';
import { FrostFill } from './kit/FrostFill';
import { popupFill } from './kit/popupFill';
import { BlurView } from './kit/Blur';
import { LinearGradient } from 'expo-linear-gradient';
import RNMaskedView from '@react-native-masked-view/masked-view';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureDetector, GestureHandlerRootView, GestureStateManager, useNativeGesture, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '../theme/ThemeProvider';
import { useT } from '../i18n';
import { QueueItem, usePlayerPickLater } from '../player/PlayerProvider';
import { Cover } from './Cover';
import { LIGHT_OPEN, useHeavyReady } from './lightOpen';
import { Reorderable } from './Reorderable';
import { ReorderableScrollView } from './ReorderableScrollView';
import { Tap } from './Tap';
import { DarkGlass } from './AudioModeSheet';
import { getPlayHistory, HeardItem, useDbVersion } from '../data/db';
import { timeAgo } from '../data/social';

const MaskedView = RNMaskedView as unknown as React.ComponentType<any>;

// Is a queue sheet open? The player's hold-to-pick gesture is off meanwhile: holding a song here is for reordering
let openCount = 0;
const openListeners = new Set<() => void>();
const subscribeOpen = (l: () => void) => {
  openListeners.add(l);
  return () => {
    openListeners.delete(l);
  };
};
export const useQueueOpen = () => useSyncExternalStore(subscribeOpen, () => openCount > 0);
const EDGE_H = 34; // how tall the blurred strip under the header is

// Colours: white on dark glass normally; in Pop the sheet is a flat outlined card in the theme's card colour,
// so text follows the theme (set on every render of the sheet)
let SOFT = 'rgba(255,255,255,0.6)';
let FG = '#FFFFFF';
let POP = false;
const PAD = 16;
const SHOW_WHY = false;
const ROW_H = 60;
const HISTORY_MAX = 50; // Queue › History shows this many songs, newest first (Tyson 20/12)
const FIRST_ROWS = 10; // Android, queue closed or just sliding up
const PAGE = 40; // số bài chờ dựng mỗi lần // mỗi bài trong hàng đợi cao đúng chừng này (ảnh 48 + đệm 6 trên dưới)

// Lò xo mềm, không nảy quá đà: mở / kéo lên xem hết / thả về đều trượt êm
const SPRING = { damping: 32, stiffness: 210, mass: 1, overshootClamping: true };

// Tấm "Hàng đợi" trượt lên từ dưới trong màn hình player (giống Spotify).
//  - Mở ra: chỉ cao nửa màn hình. Vuốt lên để xem hết, vuốt xuống để thu lại / đóng
//  - Nền kính trong suốt hơi mờ, vẫn nhìn thấy player phía sau
//  - Bấm một bài: phát bài đó. Nhấn giữ rồi kéo: đổi thứ tự. Nút ✕: bỏ khỏi hàng đợi. Bấm ra ngoài: đóng
// Toàn bộ chuyển động chạy trên UI thread (Reanimated + Gesture Handler) nên ngón tay kéo tới đâu tấm theo tới đó, không khựng.
// Tấm được dựng sẵn ngay từ đầu (nằm dưới đáy, ẩn) nên bấm mở là danh sách đã có, không bị hiện khung trống rồi mới hiện bài.
// inModal: hiện trong cửa sổ riêng (Modal) luôn nằm trên cùng. Dùng ở player ngang: hai trang sách nghiêng 3D không đè lên
// được nên khỏi phải duỗi phẳng chúng khi mở hàng chờ (ảnh bìa và lời đứng yên)
type SheetProps = { visible: boolean; onClose: () => void; inModal?: boolean };
// Closed and still closed: nothing on screen can change, so the player redrawing does not redraw the sheet (23/12)
export const QueueSheet = React.memo(Sheet, (a, b) => !a.visible && !b.visible && a.inModal === b.inModal);
function Sheet({ visible, onClose, inModal }: SheetProps) {
  const { theme } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  // Tấm đang mở (hoặc đang trượt): danh sách chờ chỉ cập nhật khi tấm mở
  const [glass, setGlass] = useState(visible);
  const { queue, index, jumpTo, removeFromQueue, reorderUpNext, autoplay, setAutoplay, radioLoading, loadMoreSuggestions, playNow } = usePlayerPickLater(visible || glass, 'queue', 'index', 'jumpTo', 'removeFromQueue', 'reorderUpNext', 'autoplay', 'setAutoplay', 'radioLoading', 'loadMoreSuggestions', 'playNow');
  const accent = theme.colors.accent;
  POP = theme.style === 'pop';
  FG = POP ? theme.colors.text : '#FFFFFF';
  SOFT = POP ? theme.colors.textSecondary : 'rgba(255,255,255,0.6)';

  const [box, setBox] = useState({ width: 0, height: 0 });
  // Tấm luôn cao gần hết màn hình, chỉ trượt lên xuống:
  //  y = 0 → mở hết, y = HALF → mở một nửa, y = CLOSED → đóng (nằm dưới đáy)
  const sheetH = Math.max(0, box.height - insets.top - 12);
  const CLOSED = sheetH + 40;
  // sideways half a screen is one song: the sheet opens to its full height there
  const LYING = box.width > box.height;
  const HALF = LYING ? 0 : Math.max(0, sheetH - Math.round(box.height * 0.5));

  const y = useSharedValue(100000);
  const half = useSharedValue(HALF);
  const closed = useSharedValue(CLOSED);
  const isFull = useSharedValue(false);
  const [full, setFull] = useState(false); // chỉ dùng để bật cuộn danh sách khi đã mở hết
  const listY = useSharedValue(0); // vị trí cuộn của danh sách (0 = đang ở trên cùng)
  // Dựng sẵn tấm sau khi player đã mở xong (dựng ngay lúc mở player sẽ làm hiệu ứng phóng to bị khựng).
  // Bấm Queue trước lúc đó thì dựng luôn
  const [armed, setArmed] = useState(visible);
  const heavy = useHeavyReady(); // Android: not while the player is growing (lightOpen.ts)
  useEffect(() => {
    if (visible) return setArmed(true);
    if (!heavy) return;
    const id = setTimeout(() => (LIGHT_OPEN ? startTransition(() => setArmed(true)) : setArmed(true)), 900);
    return () => clearTimeout(id);
  }, [visible, heavy]);
  // Android: a closed queue keeps only the rows seen when it slides up; the rest are added once it is up
  const [wide, setWide] = useState(!LIGHT_OPEN);
  useEffect(() => {
    if (!LIGHT_OPEN) return;
    if (!visible && !glass) return setWide(false);
    if (!visible) return;
    const id = setTimeout(() => startTransition(() => setWide(true)), 420);
    return () => clearTimeout(id);
  }, [visible, glass]);
  // Queue › History (20/12): the songs heard, newest on top, read from the play history only while that tab is open
  const [tab, setTab] = useState<'next' | 'history'>('next');
  const dbVersion = useDbVersion(glass && tab === 'history');
  const heard = useMemo<HeardItem[]>(() => (glass && tab === 'history' ? getPlayHistory(HISTORY_MAX + 1) : []), [glass, tab, dbVersion]);
  useEffect(() => {
    if (!visible) setTab('next');
  }, [visible]);

  useEffect(() => {
    half.value = HALF;
    closed.value = CLOSED;
  }, [HALF, CLOSED]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!visible) return;
    openCount++;
    openListeners.forEach((l) => l());
    return () => {
      openCount--;
      openListeners.forEach((l) => l());
    };
  }, [visible]);
  // Mở: từ đáy trượt lên nửa màn hình. Đóng: trượt hẳn xuống
  useEffect(() => {
    if (!sheetH) return;
    if (visible) {
      isFull.value = LYING;
      setFull(LYING);
      setGlass(true);
      y.value = CLOSED;
      y.value = withSpring(HALF, SPRING);
    } else {
      isFull.value = false;
      setFull(false);
      y.value = withTiming(CLOSED, { duration: 260, easing: Easing.out(Easing.cubic) }, (done) => {
        if (done) {
          scheduleOnRN(setGlass, false);
          scheduleOnRN(setLimit, PAGE);
        }
      });
    }
  }, [visible, sheetH]); // eslint-disable-line react-hooks/exhaustive-deps

  const enableScrollLater = () => setTimeout(() => setFull(true), 280);

  // Kéo tấm (chạy trên UI thread). Thả ra: dạt về vị trí gần nhất, tính cả đà vuốt
  const start = useSharedValue(0);
  const onBegin = () => {
    'worklet';
    start.value = y.value;
  };
  const onUpdate = (e: { translationY: number }) => {
    'worklet';
    const v = start.value + e.translationY;
    // Kéo quá mức mở hết thì chỉ nhích nhẹ (cảm giác dây chun)
    y.value = v < 0 ? v * 0.2 : v;
  };
  const onDeactivate = (e: { translationY: number; velocityY: number }) => {
    'worklet';
    const h = half.value;
    const c = closed.value;
    const p = start.value + e.translationY + e.velocityY * 0.12;
    if (p > (h + c) / 2) {
      scheduleOnRN(onClose);
      return;
    }
    const toFull = p < h / 2;
    isFull.value = toFull;
    y.value = withSpring(toFull ? 0 : h, { ...SPRING, velocity: e.velocityY });
    // Mở hết rồi mới cho cuộn danh sách (bật giữa chừng làm danh sách vẽ lại khi đang trượt → khựng)
    if (!toFull) scheduleOnRN(setFull, false);
    else scheduleOnRN(enableScrollLater);
  };

  // Thanh trên cùng: lúc nào cũng kéo được
  const headerPan = usePanGesture({ activeOffsetY: [-6, 6], onBegin, onUpdate, onDeactivate });
  // Cả tấm:
  //  - đang mở một nửa: vuốt dọc ở đâu cũng là kéo tấm
  //  - đang mở hết: danh sách đang ở trên cùng mà vuốt xuống → kéo tấm xuống (thu lại / đóng),
  //    còn lại (vuốt lên, hoặc danh sách đang cuộn giữa chừng) là cuộn danh sách như thường
  //  - giữ lâu một bài (đổi thứ tự) hoặc vuốt ngang thì tấm đứng yên
  const sx = useSharedValue(0);
  const sy = useSharedValue(0);
  const reordering = useSharedValue(false);
  // Cử chỉ cuộn của danh sách: cho chạy song song với việc kéo tấm. Trước đây việc cuộn (của iOS) hay giành mất cử chỉ
  // khi đang mở hết mà vuốt xuống ở đầu danh sách → tấm không chịu đi xuống
  const listNative = useNativeGesture({ delaysChildPressedState: false });
  const bodyPan = usePanGesture({
    manualActivation: true,
    simultaneousWith: listNative,
    onTouchesDown: (e) => {
      const tt = e.changedTouches[0];
      if (!tt) return;
      sx.value = tt.absoluteX;
      sy.value = tt.absoluteY;
    },
    onTouchesMove: (e) => {
      const tt = e.allTouches[0];
      if (!tt) return;
      const dx = tt.absoluteX - sx.value;
      const dy = tt.absoluteY - sy.value;
      if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy)) return GestureStateManager.fail(e.handlerTag);
      // Đang nhấc một bài lên để đổi thứ tự: để yên cho việc kéo bài
      if (reordering.value) return GestureStateManager.fail(e.handlerTag);
      const atTop = isFull.value && listY.value <= 1;
      if (Math.abs(dy) < (atTop ? 5 : 8)) return;
      if (!isFull.value || (dy > 0 && atTop)) GestureStateManager.activate(e.handlerTag);
      else GestureStateManager.fail(e.handlerTag);
    },
    onBegin,
    onUpdate,
    onDeactivate,
  });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [0, Math.max(1, half.value), closed.value], [0.35, 0.18, 0], 'clamp'),
  }));
  // Chỉ dựng một phần danh sách chờ (mỗi bài là một ô kéo thả, khá nặng): phát cả playlist 200 bài
  // mà dựng hết thì luồng JS bận vài giây, làm khựng cả hiệu ứng đóng / mở player.
  // Bài phía sau vẫn nằm trong hàng chờ, bấm "Hiện thêm" để xem tiếp
  const [limit, setLimit] = useState(PAGE);
  const allNext = queue.length - index - 1;
  const upNext = useMemo(() => queue.slice(index + 1, index + 1 + (wide ? limit : FIRST_ROWS)).map((q) => ({ id: q.qid, item: q })), [queue, index, limit, wide]);
  // sheet width minus the list's side padding (10) and the Next up tile's padding (8): the × no longer runs off the edge
  const listW = Math.max(0, Math.min(box.width - 16, 520) - 10 * 2 - 8 * 2);
  // 08/12 (Tyson): rows scrolled up under the header blur out instead of being cut by a hard line. The strip is a static
  // BlurView faded in by the scroll position (opacity only; animating blur intensity re-renders the blur each frame)
  const edgeStyle = useAnimatedStyle(() => ({ opacity: interpolate(listY.value, [0, 24], [0, 1], 'clamp') }));

  // Queue redesign 07/12 (same logic, new look): the song playing sits in its own tile, the songs after it in one
  // tile under it; rounder covers, the "why" of a suggested song as a pill, × as a small round button
  const row = (q: QueueItem, current: boolean) => (
    <View style={[styles.row, current && { paddingVertical: 0 }, skinMode.id === 'material' && !current ? { backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 14, paddingHorizontal: 8, marginVertical: 1.5 } : null]}>
      <Cover track={q} style={[{ width: current ? 58 : 46, height: current ? 58 : 46, borderRadius: current ? 18 : 12 }, POP && { borderWidth: 2, borderColor: theme.colors.border }]}>
        <Ionicons name="musical-notes" size={18} color="rgba(255,255,255,0.8)" />
      </Cover>
      <View style={{ flex: 1 }}>
        {current && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="stats-chart" size={10} color={SOFT} />
            <Text style={{ color: SOFT, fontSize: 11, fontWeight: '800', letterSpacing: 0.4 }}>{t('queue.nowPlaying')}</Text>
          </View>
        )}
        <Text numberOfLines={1} style={{ color: FG, fontSize: current ? 16 : 14.5, fontWeight: current ? '800' : '700', marginTop: current ? 2 : 0 }}>
          {q.title}
        </Text>
        <Text numberOfLines={1} style={{ color: SOFT, fontSize: current ? 12.5 : 12, marginTop: 1 }}>
          {q.auto ? '✦ ' : ''}
          {q.artist}
        </Text>
      </View>
      {/* Suggested songs: why this one (an artist you listen to a lot, or similar to what's playing) */}
      {/* hidden (Tyson 07/12): the reason stays on the queue item, not on screen */}
      {SHOW_WHY && q.auto && q.why && !current && (
        <View style={[styles.why, POP ? { backgroundColor: '#D4F25A', borderWidth: 1.5, borderColor: theme.colors.border } : { backgroundColor: accent }]}>
          <Text style={{ color: POP ? '#111111' : theme.colors.onAccent, fontSize: 11, fontWeight: '700' }}>{t(q.why === 'artist' ? 'queue.why.artist' : q.why === 'genre' ? 'queue.why.genre' : 'queue.why.similar')}</Text>
        </View>
      )}
    </View>
  );

  const current = queue[index] as QueueItem | undefined;
  // the song playing is already in its own tile: its fresh entry is not repeated at the top of History
  const heardRows = (heard[0] && current && heard[0].track.id === current.id ? heard.slice(1) : heard).slice(0, HISTORY_MAX);
  const dayOf = (at: number) => {
    const d = new Date(at);
    const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86400000);
    return days <= 0 ? t('queue.today') : days === 1 ? t('queue.yesterday') : `${d.getDate()}/${d.getMonth() + 1}`;
  };
  const seg = (id: 'next' | 'history', label: string) => {
    const on = tab === id;
    return (
      <Tap kind="row" radius={17} onPress={() => setTab(id)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[styles.seg, on && (POP ? { backgroundColor: accent, borderWidth: 2, borderColor: theme.colors.border } : { backgroundColor: 'rgba(255,255,255,0.22)' })]}>
        <Text style={{ color: on ? (POP ? theme.colors.onAccent : FG) : SOFT, fontSize: 13, fontWeight: '700' }}>{label}</Text>
      </Tap>
    );
  };
  const tileSkin = POP ? { backgroundColor: theme.colors.surface, borderWidth: 2.5, borderColor: theme.colors.border } : { backgroundColor: popupFill(false) };
  if (!armed && !inModal) return <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={(e) => setBox(e.nativeEvent.layout)} />;
  if (inModal && !visible && !glass) return null;

  const body = (
    // zIndex cao: màn player ngang có hai "trang sách" nghiêng 3D chồm ra phía trước, không nâng lên thì chúng đè lên hàng chờ
    <View style={[StyleSheet.absoluteFill, { zIndex: 500, elevation: 50 }]} pointerEvents={visible ? 'auto' : 'none'} onLayout={(e) => setBox(e.nativeEvent.layout)}>
      {/* Phủ tối rất nhẹ phía sau, bấm vào để đóng */}
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, backdropStyle]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
      </Animated.View>

      <GestureDetector gesture={bodyPan}>
      <Animated.View style={[styles.sheet, { height: sheetH, width: Math.min(box.width - 16, 520) }, sheetStyle]}>
        {/* Kính trong suốt, mờ nhẹ phần player phía sau */}
        {/* 20/12 (Tyson): in Glass the sheet was too see-through (the player's buttons showed between the songs): it gets
            the Audio mode sheet's dark glass panel. Pop, Dot and Material keep their own fill */}
        {POP || skinMode.id ? <FrostFill radius={32} wash={0.72} dark={!POP} /> : <DarkGlass radius={32} />}
        {/* Thanh trên: kéo lên / xuống */}
        <GestureDetector gesture={headerPan}>
        <View collapsable={false} style={{ paddingHorizontal: PAD, paddingBottom: 8 }}>
          <View style={[styles.grab, POP && { backgroundColor: SOFT }]} />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ flex: 1, color: FG, fontSize: 26, fontWeight: '800', letterSpacing: -0.5 }}>{t('queue.title')}</Text>
            <Text style={{ color: SOFT, fontSize: 14, fontWeight: '700', marginRight: 10 }}>{t('queue.autoplay')}</Text>
            <Switch value={autoplay} onValueChange={setAutoplay} trackColor={{ true: accent, false: POP ? theme.colors.switchOff : '#3A3A3A' }} />
          </View>
          <View style={[styles.segs, POP ? { borderWidth: 2, borderColor: theme.colors.border } : { backgroundColor: 'rgba(0,0,0,0.28)' }]}>
            {seg('next', t('queue.next'))}
            {seg('history', t('queue.tab.history'))}
          </View>
        </View>
        </GestureDetector>

        <View style={{ flex: 1 }}>
        <ReorderableScrollView
          scrollEnabled={full}
          scrollYOut={listY}
          reorderingOut={reordering}
          nativeGesture={listNative}
          // Scrolled to the bottom: show the next page of the queue, or (at the very end) load more suggestions
          onNearEnd={() => (tab === 'history' ? undefined : allNext > upNext.length ? setLimit((l) => l + PAGE) : loadMoreSuggestions())} contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: insets.bottom + 32 }}>
          <View style={[styles.tile, tileSkin, { paddingVertical: 10, paddingLeft: 10 }]}>
            {current ? row(current, true) : <Text style={{ color: SOFT, padding: 6 }}>{t('queue.nothing')}</Text>}
          </View>

          {tab === 'history' && (
            <View style={[styles.tile, tileSkin, { marginTop: 10, paddingHorizontal: 8 }]}>
              {heardRows.length === 0 && <Text style={{ color: SOFT, fontSize: 14, padding: 8 }}>{t('queue.history.empty')}</Text>}
              {heardRows.map((h, i) => {
                const day = dayOf(h.playedAt);
                const head = i === 0 || dayOf(heardRows[i - 1].playedAt) !== day;
                return (
                  <View key={`${h.playedAt}-${h.track.id}`}>
                    {head && <Text style={[styles.section, { color: SOFT, marginTop: i === 0 ? 0 : 10 }]}>{day}</Text>}
                    <Tap kind="row" radius={12} onPress={() => playNow(h.track, h.ctx)}>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <View style={{ flex: 1 }}>{row(h.track as QueueItem, false)}</View>
                        <Text style={{ color: SOFT, fontSize: 12, marginLeft: 8, marginRight: 6, fontVariant: ['tabular-nums'] }}>{timeAgo(h.playedAt, theme.language)}</Text>
                      </View>
                    </Tap>
                  </View>
                );
              })}
              {heard.length > HISTORY_MAX && (
                <Text style={{ color: SOFT, fontSize: 11.5, lineHeight: 16, paddingHorizontal: 8, paddingTop: 12, paddingBottom: 2, textAlign: 'center' }}>{t('queue.history.older')}</Text>
              )}
            </View>
          )}
          <View style={[styles.tile, tileSkin, { marginTop: 10, paddingHorizontal: 8 }, tab === 'history' && { display: 'none' }]}>
          <Text style={[styles.section, { color: SOFT }]}>{t('queue.next')}</Text>
          {upNext.length === 0 && !radioLoading && (
            <Text style={{ color: SOFT, fontSize: 14 }}>
              {t(autoplay ? 'queue.endAuto' : 'queue.end')}
            </Text>
          )}
          {/* Danh sách dựng sẵn từ trước (lúc tấm còn ẩn) và luôn giữ nguyên: mở tấm chỉ việc trượt lên,
              không phải dựng hay hiện lại danh sách giữa lúc đang trượt → hết giật */}
          {listW > 0 && upNext.length > 0 && (
            <Reorderable
              key={`${Math.round(listW)}`}
              data={upNext}
              enabled
              columns={1}
              cellWidth={listW}
              gapX={0}
              gapY={2}
              onReorder={reorderUpNext}
              estimatedHeight={ROW_H}
              renderItem={({ item }) => (
                <View style={{ flexDirection: 'row', alignItems: 'stretch' }}>
                  <Tap kind="row" radius={12} style={{ flex: 1 }} onPress={() => jumpTo(item.qid)}>
                    {row(item, false)}
                  </Tap>
                  <Tap kind="button" radius={14} onPress={() => removeFromQueue(item.qid)} hitSlop={8} accessibilityLabel={t('queue.remove')} style={[styles.x, POP ? { borderWidth: 2, borderColor: theme.colors.border } : { backgroundColor: 'rgba(255,255,255,0.2)' }]}>
                    <Ionicons name="close" size={14} color={FG} />
                  </Tap>
                </View>
              )}
            />
          )}
          {glass && allNext > upNext.length && (
            <Tap kind="row" radius={12} onPress={() => setLimit((l) => l + PAGE)} style={{ paddingVertical: 12, alignItems: 'center' }}>
              <Text style={{ color: SOFT, fontSize: 14, fontWeight: '700' }}>{t('queue.more', { n: allNext - upNext.length })}</Text>
            </Tap>
          )}
          {radioLoading && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 }}>
              <ActivityIndicator color={SOFT} />
              <Text style={{ color: SOFT, fontSize: 13 }}>{t('queue.finding')}</Text>
            </View>
          )}
          {upNext.some((x) => x.item.auto) && (
            <Text style={{ color: SOFT, fontSize: 11.5, lineHeight: 16, paddingHorizontal: 8, paddingTop: 8 }}>{t('queue.note')}</Text>
          )}
          </View>
        </ReorderableScrollView>
        {Platform.OS !== 'web' && (
          <Animated.View pointerEvents="none" style={[styles.edgeBlur, edgeStyle]}>
            <MaskedView style={StyleSheet.absoluteFill} maskElement={<LinearGradient colors={['#000', '#000', 'transparent']} locations={[0, 0.45, 1]} style={{ flex: 1 }} />}>
              <BlurView flat="none" intensity={28} tint={POP ? 'light' : 'dark'} style={StyleSheet.absoluteFill} />
            </MaskedView>
          </Animated.View>
        )}
        </View>
      </Animated.View>
      </GestureDetector>
    </View>
  );
  if (!inModal) return body;
  return (
    <Modal name="QueueSheet" visible transparent animationType="none" statusBarTranslucent supportedOrientations={['portrait', 'landscape-left', 'landscape-right']} onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>{body}</GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // a floating card 8 pt off the edges, all four corners round (redesign 07/12)
  sheet: {
    position: 'absolute',
    bottom: 8,
    alignSelf: 'center',
    borderRadius: 32,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  edgeBlur: { position: 'absolute', top: 0, left: 0, right: 0, height: EDGE_H },
  tile: { borderRadius: 26, borderCurve: 'continuous', paddingVertical: 10 },
  segs: { flexDirection: 'row', padding: 3, borderRadius: 20, marginTop: 12 },
  seg: { flex: 1, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  // 20/12 (Tyson): a rounded square as tall as the song's row, not a small circle
  x: { width: 46, borderRadius: 14, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', marginLeft: 6, marginVertical: 1.5 },
  edge: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  grab: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.3)', marginTop: 8, marginBottom: 12 },
  section: { color: SOFT, fontSize: 12, fontWeight: '600', marginBottom: 6, paddingHorizontal: 8, paddingTop: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  why: { height: 24, paddingHorizontal: 8, borderRadius: 12, justifyContent: 'center' },
});
