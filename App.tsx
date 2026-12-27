import React, { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { installAppLog, log, previousSession, setLogContext } from './src/data/applog';
import { reportPreviousRun } from './src/data/blackbox';
import { beginMotion, endMotion, JankMonitor, setPerfInfo, useRenderProbe, heapMB } from './src/components/JankMonitor';
import { engineName, useGlassEngine } from './src/components/glass/engine';
import { BlurTargetCtx, InsideBlurTargetCtx } from './src/components/glass/blurTarget';
import { BlurTargetView } from 'expo-blur';
import { updateCoverTint } from './src/theme/coverTint';
import { HomeEditScreen } from './src/screens/HomeEditScreen';
import { AppleDock } from './src/components/AppleDock';
import { AppleDockLand } from './src/components/AppleDockLand';
import { ZyxDock } from './src/components/ZyxDock';
import { OfflineBanner } from './src/components/OfflineBanner';
import { ActivityIndicator, Animated, AppState, BackHandler, Image, Linking, Platform, StatusBar, StyleSheet, useColorScheme, View } from 'react-native';
import { Text } from './src/components/T';
import { pageForLink } from './src/data/shareLink';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { rootTouch } from './src/components/touchWatch';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ScreenSizeProvider } from './src/components/ScreenSize';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { landDockStrip } from './src/components/layout';
import { ThemeProvider, useTheme } from './src/theme/ThemeProvider';
import { PlayerProvider, usePlayerPick } from './src/player/PlayerProvider';
import { FloatingDock, useContentInsets } from './src/components/FloatingDock';
import { MiniPlayer } from './src/components/MiniPlayer';
import { HomeScreen } from './src/screens/HomeScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { NowPlayingScreen } from './src/screens/NowPlayingScreen';
import { ActionSheetProvider } from './src/components/ActionSheet';
import { Freeze } from './src/components/Freeze';
import { setPlayerStage, useAmbientOff, usePlayerUp } from './src/components/playerStage';
import { GenreScreen } from './src/screens/GenreScreen';
import { SectionScreen } from './src/screens/SectionScreen';
import { AudioModeHost } from './src/components/AudioModeSheet';
import { QrSheetHost } from './src/components/QrSheet';
import { WrapHost } from './src/screens/WrapScreen';
import { AccountDrawer, DrawerPush } from './src/components/AccountDrawer';
import { QrScannerHost } from './src/components/QrScanner';
import { PresenceReporter } from './src/components/PresenceReporter';
import { TabId } from './src/theme/types';
import { DropPreview } from './src/components/DropPreview';
import { LibraryScreen } from './src/screens/LibraryScreen';
import { SearchScreen } from './src/screens/SearchScreen';
import * as ScreenOrientation from 'expo-screen-orientation';
import { UserScreen } from './src/screens/UserScreen';
import { FeedScreen } from './src/screens/FeedScreen';
import { ComposerHost } from './src/components/PostComposer';
import { syncSharedPlaylists } from './src/data/sharedSync';
import { startBackup } from './src/data/backup';
import { useDbVersion } from './src/data/db';
import { useSession } from './src/data/auth';
import { PlayerTransition } from './src/components/PlayerTransition';
import { BackdropBlur } from './src/components/BackdropBlur';
import { NavProvider, Page, useNav, useNavStack } from './src/nav/Nav';
import { emitHomeReselect, onTabRequest, emitTabShown } from './src/nav/homeEvents';
import { Prof } from './src/components/JankMonitor';
import { FpsMeter } from './src/debug/FpsMeter';
import { usePerfFlags } from './src/debug/perfFlags';
import { CreateRoomScreen } from './src/screens/CreateRoomScreen';
import { getActiveRoom } from './src/data/rooms';
import { CollectionScreen } from './src/screens/CollectionScreen';
import { ArtistScreen } from './src/screens/ArtistScreen';
import { useScreenSize } from './src/components/ScreenSize';
import { checkNetwork, getOffline } from './src/data/net';
import { downloadedCount } from './src/data/downloads';
import { fillKept } from './src/data/keptCollections';
import { FadeLayer, SHEET_R, SheetShade, SLIDE, SwipeBack } from './src/nav/SwipeBack';
import RAnimated, { cancelAnimation, Easing as REasing, FadeOut, makeMutable, SharedValue, useAnimatedStyle, useDerivedValue, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { GlassInside, PageBornCtx } from './src/components/Glass';
// one refraction canvas per tab / page (native only: the web build has no Skia lens)
const GlassLayer: React.ComponentType<{ children: React.ReactNode; fade?: SharedValue<number>; shift?: SharedValue<number>; awake?: boolean }> =
  Platform.OS === 'web' ? ({ children }) => <>{children}</> : require('./src/components/glass/GlassLayer').GlassLayer;
import { bumpLiquid, LiquidTabCtx, setLiquidTab } from './src/components/glass/liquidEpoch';
// Skia only on iOS / Android
const GlassBackdropProvider: typeof import('./src/components/glass/backdrop').GlassBackdropProvider =
  Platform.OS === 'web' ? ({ children }: { children: React.ReactNode }) => <>{children}</> : require('./src/components/glass/backdrop').GlassBackdropProvider;
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { wakeTimers } from './src/components/jsTimers';
import { MotionCache, setSliding } from './src/nav/motion';
import { AppBackground, PageBackdrop } from './src/components/AppBackground';
import { AmbientEffect } from './src/components/AmbientLayer';
import { musicSupported, ytmusic } from './src/music/lazy';
import { ThemeTransition } from './src/theme/ThemeTransition';
import { AppUpdater } from './src/components/AppUpdater';
import { AppGateLock } from './src/components/AppGateLock';
import { UpdateNotice } from './src/components/UpdateNotice';
import { GlassWarningHost } from './src/components/GlassWarning';
import { StatusVeil } from './src/components/TabHeader';
import { AuthGate } from './src/screens/AuthGate';
import { AdminDeviceScreen, AdminScreen } from './src/screens/AdminScreen';
import { NotificationsScreen } from './src/screens/NotificationsScreen';
import { LiveTabScreen } from './src/screens/LiveTabScreen';
import { AlexMessageHost } from './src/components/AlexMessage';
import { RoomSync } from './src/components/RoomSync';
import { loadFonts } from './src/theme/fonts';
import { installDeviceReport } from './src/data/deviceReport';

// Pop title font: start loading as soon as the bundle runs (does not block the first screen)
import { lazyScreen } from './src/nav/lazyScreen';
import { TabFadeCtx } from './src/components/tabFade';
// Pages most sessions never open: their modules load on first use, not at app start (src/nav/lazyScreen.tsx)
const LogScreen = lazyScreen(() => (require('./src/screens/LogScreen') as typeof import('./src/screens/LogScreen')).LogScreen);
const MuseumScreen = lazyScreen(() => (require('./src/screens/MuseumScreen') as typeof import('./src/screens/MuseumScreen')).MuseumScreen);
const ThemeStudioScreen = lazyScreen(() => (require('./src/screens/ThemeStudioScreen') as typeof import('./src/screens/ThemeStudioScreen')).ThemeStudioScreen);
const AppIconScreen = lazyScreen(() => (require('./src/screens/AppIconScreen') as typeof import('./src/screens/AppIconScreen')).AppIconScreen);
const SupportScreen = lazyScreen(() => (require('./src/screens/SupportScreen') as typeof import('./src/screens/SupportScreen')).SupportScreen);
const ImportScreen = lazyScreen(() => (require('./src/screens/ImportScreen') as typeof import('./src/screens/ImportScreen')).ImportScreen);
const AlexScreen = lazyScreen(() => (require('./src/screens/AlexScreen') as typeof import('./src/screens/AlexScreen')).AlexScreen);
const MyCollectionScreen = lazyScreen(() => (require('./src/screens/MyCollectionScreen') as typeof import('./src/screens/MyCollectionScreen')).MyCollectionScreen);
const BordersScreen = lazyScreen(() => (require('./src/screens/BordersScreen') as typeof import('./src/screens/BordersScreen')).BordersScreen);
const EditProfileScreen = lazyScreen(() => (require('./src/screens/EditProfileScreen') as typeof import('./src/screens/EditProfileScreen')).EditProfileScreen);
const DockSettingsScreen = lazyScreen(() => (require('./src/screens/DockSettingsScreen') as typeof import('./src/screens/DockSettingsScreen')).DockSettingsScreen);
const RoomScreen = lazyScreen(() => (require('./src/screens/RoomScreen') as typeof import('./src/screens/RoomScreen')).RoomScreen);

loadFonts();

// Các màn hình tab không nhận props: bọc memo để App vẽ lại (đổi tab, mở trang...) thì chúng không phải vẽ lại theo.
// Chúng vẫn tự cập nhật khi theme, dữ liệu, player... đổi (qua context)
const HomeTab = React.memo(HomeScreen);
// Màn player nặng (~55ms mỗi lần vẽ): trước đây mỗi lần khung app vẽ lại (đổi tab, mở / đóng player, bật tắt hiệu ứng nền)
// là player vẽ lại theo, 2–3 lần cho mỗi lần mở / đóng → luồng JS khựng ~300ms. Giờ chỉ vẽ lại khi chính nó cần
const NowPlayingMemo = React.memo(NowPlayingScreen);
const SearchTab = React.memo(SearchScreen);
const LibraryTab = React.memo(LibraryScreen);
const SettingsTab = React.memo(SettingsScreen);
const LiveTab = React.memo(LiveTabScreen); // 08/12: the rooms list; Go live opens CreateRoomScreen as a page // 07/12: Live is a tab of its own (start a room), not a popup

// Xoay theo điện thoại: dọc, ngang trái, ngang phải (không lộn ngược)
ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.DEFAULT).catch(() => {});

function Placeholder({ name }: { name: string }) {
  const { theme } = useTheme();
  const pad = useContentInsets();
  return (
    <View style={{ flex: 1, paddingTop: pad.top + 16, paddingLeft: pad.left + 16 }}>
      <Text style={{ color: theme.colors.text, fontSize: 26, fontWeight: '700' }}>{name}</Text>
    </View>
  );
}

// Khoá cố định cho mỗi trang trong chồng (theo vị trí + nội dung), để mở thêm trang không làm trang cũ bị dựng lại
function pageKey(pg: Page, i: number) {
  if (pg.type === 'collection') return `${i}:col:${pg.source}:${pg.id}`;
  if (pg.type === 'artist') return `${i}:artist:${pg.id}`;
  if (pg.type === 'genre') return `${i}:genre:${pg.params}`;
  if (pg.type === 'user') return `${i}:user:${pg.id}`;
  if (pg.type === 'section') return `${i}:section:${pg.section}`;
  return `${i}:${pg.type}`;
}

// ---- Changing tab on the dock (23/12, Tyson): the tabs stand side by side in the order the dock shows them, and move the
// way a page and the account panel do (nav/SwipeBack.tsx). Going to a tab on the right pushes the current one out to the
// left; coming back runs the same move the other way round.
//  - one camera (cam) moves along a row of places (slot), so every tab on screen moves as one sheet
//  - a far jump goes straight there: the new tab is put right beside the current one, the tabs in between are not shown
//  - tapping fast: a tab still on screen keeps its place and the camera turns round from where it is
// All on the UI thread. A tab that has left the screen is frozen again.
type PageTab = Exclude<TabId, 'player'>;
const TAB_ORDER: PageTab[] = ['home', 'search', 'library', 'live', 'settings'];
const TAB_IN = { duration: 180, easing: REasing.out(REasing.cubic) }; // only when a page was open on top: see TabStage

const styles = StyleSheet.create({ tabSheet: { overflow: 'hidden', borderCurve: 'continuous' } });
const PARKED = { left: 20000, right: -20000 } as const; // a hidden tab that keeps its size: far off screen
function TabPane({ id, o, x, plain, cache, visible, active, pre, keepLayout, refreeze, children }: { id: string; o: SharedValue<number>; x: SharedValue<number>; plain?: boolean; cache?: boolean; visible: boolean; active: boolean; pre?: boolean; keepLayout?: boolean; refreeze?: boolean; children: React.ReactNode }) {
  // moved to the left = the screen that is pushed aside: round right corners and a little darker, more so as it goes
  const style = useAnimatedStyle(() => {
    const r = plain ? 0 : Math.min(1, Math.max(0, -x.value) / 40) * SHEET_R;
    return { opacity: o.value, transform: [{ translateX: x.value }], borderTopRightRadius: r, borderBottomRightRadius: r };
  });
  const dim = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, -x.value) / 130) }));
  return (
    // the refraction canvas sits outside the hidden view (see GlassLayer: fade / shift / awake)
    <GlassLayer fade={o} shift={x} awake={visible || !!pre}>
      {/* keepLayout (Home), 08/12 log 17:22: coming back to Home froze the screen ~140 ms. Not the glass: expo-image
          reloads every picture whose view goes from an empty size to a real one, and both display: none and a frozen
          (suspended) subtree give every view inside an empty size — Home has ~50 covers. So Home is never display:
          none and never frozen: while hidden it is parked off screen at full size (nothing is drawn there). The 07/12
          try "kept its layout" but still froze it, and freezing hides with display: none again, so it could not help. */}
      <RAnimated.View
        pointerEvents={active ? 'auto' : 'none'}
        accessibilityElementsHidden={!active}
        importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
        style={[StyleSheet.absoluteFill, !plain && styles.tabSheet, keepLayout ? (visible ? null : PARKED) : { display: visible ? 'flex' : 'none' }, style]}
      >
        {/* Tab đang ẩn: đóng băng, không vẽ lại cho tới khi quay lại tab đó */}
        {/* Home keeps its layout while hidden (opacity 0, frozen): putting its big tree back from display none stalled the
            screen ~110 ms on every return to Home (log 07/12 20:10) */}
        {/* pre: đang được dựng sẵn lúc rảnh → cho vẽ một lần (vẫn ẩn), xong thì đóng băng như tab ẩn khác */}
        {/* Kính trong tab dùng kính tự vẽ (xem GlassInside trong Glass.tsx) */}
        <GlassInside>
          <LiquidTabCtx.Provider value={id}>
            <TabFadeCtx.Provider value={o}>
              {/* refreeze (TEST 20/12, Glass for all on iOS): log 00:02 — with no tab frozen, all five tabs re-rendered on every
                  page open / close (20–60 ms each time) and hidden tabs on every data change. The hidden tabs other
                  than Home are frozen again, still parked and first built opaque; whether Apple's glass survives
                  the freeze is what this test is for */}
              <MotionCache active={!!cache}>
                <Freeze freeze={(!keepLayout || !!refreeze) && !visible && !pre}>{children}</Freeze>
              </MotionCache>
            </TabFadeCtx.Provider>
          </LiquidTabCtx.Provider>
        </GlassInside>
        {!plain && visible && <SheetShade dim={dim} />}
      </RAnimated.View>
    </GlassLayer>
  );
}

// Trang mở chồng (playlist, album...): kính bên trong dùng kính tự vẽ như trong tab (xem GlassInside trong Glass.tsx)
function PageGlass({ children }: { children: React.ReactNode }) {
  const born = useRef({ t: Date.now() }).current; // see useGlassArmed in Glass.tsx
  return (
    <PageBornCtx.Provider value={born}>
      <GlassInside>
        <GlassLayer>{children}</GlassLayer>
      </GlassInside>
    </PageBornCtx.Provider>
  );
}

// A tab's place in the row, and how far that is from where the camera looks
function useTabPlace(on: boolean, cam: SharedValue<number>, W: SharedValue<number>) {
  const o = useSharedValue(on ? 1 : 0);
  const slot = useSharedValue(0);
  const x = useDerivedValue(() => (slot.value - cam.value) * W.value);
  return { o, slot, x };
}

function TabStage({ shown, paged, render, pre }: { shown: PageTab; paged: boolean; render: (id: PageTab) => React.ReactNode; pre?: PageTab | null }) {
  // Glass for all on iOS (19/12, found with numbered glass probes over nine test builds): iOS never draws Apple's glass
  // for a view inside a scroll view if that view was FIRST built under something see-through, and nothing done later
  // brings it back (taking the effect off and on, re-creating the view). Home was fine because it is built at launch,
  // on screen and opaque; every other tab was built at opacity 0 and faded in, so all glass in its lists was missing
  // (Library: tiles, switch, search field, buttons). So in this mode every tab is treated as Home is: never
  // display: none, never frozen, parked off screen while hidden (keepLayout), and it starts at opacity 1 while parked,
  // so its first build has nothing see-through above it. Its first showing therefore has no fade-in; later ones do.
  // Not yet tested apart: whether "never frozen" is needed. Cost: hidden tabs stay live in this mode
  const { theme } = useTheme();
  const keepAll = Platform.OS === 'ios' && theme.glass.material === 'all' && theme.style === 'glass';
  const { width } = useScreenSize();
  const W = useSharedValue(width);
  useLayoutEffect(() => {
    W.value = width;
  }, [width, W]);
  const cam = useSharedValue(0);
  const sv = {
    home: useTabPlace(shown === 'home', cam, W),
    search: useTabPlace(shown === 'search' || keepAll, cam, W),
    library: useTabPlace(shown === 'library' || keepAll, cam, W),
    settings: useTabPlace(shown === 'settings' || keepAll, cam, W),
    live: useTabPlace(shown === 'live' || keepAll, cam, W),
  };
  const slots = useRef<Record<PageTab, number>>({ home: 0, search: 0, library: 0, live: 0, settings: 0 }).current;
  const turn = useRef(0);
  const aim = useSharedValue(0); // the newest switch, so an older one does not start any more
  const jump = useRef(false); // this switch closed an open page: no slide (see the switch below)
  // Các tab đang hiện trên màn hình (tab đích + các tab đang mờ dần)
  const [visible, setVisible] = useState<Set<PageTab>>(() => new Set([shown]));
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const fadeInFor = useRef<PageTab | null>(shown);
  // Glass for all on iOS: the fade between tabs is done by a copy of the app background laid OVER the tabs (a sibling
  // above them, not a parent): at a switch it is put fully on, which hides the tab that has just come on screen, and
  // fades out, so the new tab appears to fade in. The tabs themselves stay fully opaque, which Apple's glass needs.
  // The copy is always mounted (at opacity 0) so its picture is already loaded when a switch happens
  const veil = useSharedValue(0);
  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.value }));
  const shownOnce = useRef(new Set<PageTab>([shown])); // tabs that have been on screen (Glass for all: see the tab switch) // the tab whose fade-in has been started (once per switch)
  // the tab is fully opaque again: now (not on a fixed timer from the tap) its Liquid Glass can be re-created
  const settled = useCallback((id: PageTab) => {
    if (id !== shownRef.current) return;
    for (const t of TAB_ORDER) if (t !== id) sv[t].o.value = 0;
    setVisible((v) => (v.size === 1 && v.has(id) ? v : new Set([id])));
    bumpLiquid('tab', 60, 'screen');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const startFadeIn = (id: PageTab) => {
    if (keepAll) return; // Glass for all on iOS: tabs never fade (see the tab switch below)
    if (fadeInFor.current === id) return;
    fadeInFor.current = id;
    if (jump.current) {
      aim.value = ++turn.current; // a slide still waiting to start must not run over this
      sv[id].o.value = withTiming(1, TAB_IN, (done) => {
        if (done) scheduleOnRN(settled, id);
      });
      return;
    }
    const to = slots[id];
    // Two frames later: the tab has just been put back on screen, and that work would swallow the start of the slide.
    // The two frames are counted on the UI thread: the JavaScript timers can sleep (components/jsTimers.ts), and the way
    // back to Home then stood still for up to 0.9 s before it moved (log 23/12 05:24)
    const token = ++turn.current;
    scheduleOnUI(() => {
      'worklet';
      aim.value = token;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (aim.value !== token) return; // another tab was picked meanwhile
          cam.value = withSpring(to, SLIDE, (done) => {
            if (done) scheduleOnRN(settled, id);
          });
          scheduleOnRN(wakeTimers, Date.now());
        });
      });
    });
  };
  const shownRef = useRef(shown);
  const prev = useRef(shown);
  useLayoutEffect(() => setSliding('tab', visible.size > 1), [visible]);
  // Glass for all on iOS: put the new tab on screen under the background copy (see the tab switch below)
  const reveal = useRef(false);
  const swapTo = useCallback((id: PageTab) => {
    if (id !== shownRef.current) return; // another tab was picked meanwhile: its own fade will swap
    for (const t of TAB_ORDER) sv[t].o.value = 1;
    reveal.current = true;
    setVisible((v) => (v.size === 1 && v.has(id) ? new Set(v) : new Set([id])));
    if (!shownOnce.current.has(id)) {
      shownOnce.current.add(id);
      bumpLiquid('tab', 60, 'screen');
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The order of the dock in use: the Apple and ZYX docks keep Search apart, at the far end
  const row = (theme.dock.mode === 'apple' || theme.dock.mode === 'zyx' ? [...theme.dock.items.filter((t) => t !== 'search'), 'search'] : theme.dock.items) as PageTab[];
  const at = (t: PageTab) => (row.includes(t) ? row.indexOf(t) : 99); // Settings is not on the dock: it comes from the right
  const pagedWas = useRef(paged);

  useLayoutEffect(() => {
    shownRef.current = shown;
    const from = prev.current;
    prev.current = shown;
    const hadPage = pagedWas.current;
    pagedWas.current = paged;
    if (from === shown) return;
    // Glass for all on iOS (19/12): tabs switch at once, with no cross-fade. Apple's glass does not survive its tab going
    // see-through: after each fade the effect had to be taken off and put back, which the owner saw as one blink of all
    // the glass on every return to Home or Library; leaving the effect on lost the glass (Library, 21:44). With no fade
    // nothing is ever see-through above the glass, so a tab switch sends no rebuild signal at all — except the first
    // time a tab is shown, when its glass (given its effect while parked off screen) is refreshed once on screen
    if (keepAll) {
      // 20/12 (Tyson: the fade must go both ways): the background copy first fades IN over the tab being left, the
      // tabs are swapped while it is fully on, and it fades out over the new tab once that tab is on screen
      cancelAnimation(veil);
      const to = shown;
      veil.value = withTiming(1, { duration: 150, easing: REasing.in(REasing.quad) }, (done) => {
        if (done) scheduleOnRN(swapTo, to);
      });
      return;
    }
    // A page was open over the old tab: the page closes with the switch, so the old tab would flash up only to slide away.
    // The new tab simply appears in its place instead
    jump.current = hadPage;
    fadeInFor.current = null;
    if (hadPage) {
      cancelAnimation(cam);
      for (const id of TAB_ORDER) if (id !== shown) sv[id].o.value = 0;
      cam.value = slots[from];
      slots[shown] = slots[from];
      sv[shown].slot.value = slots[from];
      sv[shown].o.value = 0;
    } else if (!visibleRef.current.has(shown)) {
      const s = slots[from] + (at(shown) >= at(from) ? 1 : -1);
      // another tab may still be leaving through that place
      for (const id of TAB_ORDER) if (id !== from && id !== shown && slots[id] === s) sv[id].o.value = 0;
      slots[shown] = s;
      sv[shown].slot.value = s;
      sv[shown].o.value = 1;
    }
    // The move starts in the effect below, once the tab is really back on screen (display none -> flex, unfreeze): that
    // work stalls the screen and used to swallow the start of it. A tab still on screen turns round at once
    if (visibleRef.current.has(shown)) startFadeIn(shown);
    setVisible((v) => {
      const n = new Set(v);
      n.add(shown);
      return n;
    });
  }, [shown, paged]); // eslint-disable-line react-hooks/exhaustive-deps
  // the shown tab has been put on screen (this render committed display: flex): now fade it in
  useLayoutEffect(() => {
    if (visible.has(shown)) startFadeIn(shown);
    if (keepAll && reveal.current && visible.has(shown)) {
      reveal.current = false;
      // two frames later, so putting the tab back (unfreeze, layout) does not swallow the start of the fade
      scheduleOnUI(() => {
        'worklet';
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            veil.value = withTiming(0, { duration: 240, easing: REasing.out(REasing.quad) });
            scheduleOnRN(wakeTimers, Date.now());
          });
        });
      });
    }
  }, [visible, shown]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {TAB_ORDER.map((id) => {
        const el = render(id);
        if (!el) return null;
        return (
          <TabPane key={id} id={id} o={sv[id].o} x={sv[id].x} plain={keepAll} cache={visible.size > 1 && visible.has(id) && theme.style !== 'glass'} visible={visible.has(id)} active={id === shown} pre={pre === id} keepLayout={id === 'home' || keepAll} refreeze={keepAll && id !== 'home'}>
            <Prof id={`tab ${id}`}>{el}</Prof>
          </TabPane>
        );
      })}
      {keepAll && (
        <RAnimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, veilStyle]}>
          <PageBackdrop />
        </RAnimated.View>
      )}
    </>
  );
}

// Bộ màu "Theo ảnh bìa": mỗi lần đổi bài thì lấy màu từ ảnh bìa mới
function CoverTintSync() {
  const { theme } = useTheme();
  const { track } = usePlayerPick('track');
  // also for the Pop player, whose background is a pastel of the cover colour, and for smoke with the "cover" tone
  // (that one never got a colour before: it was missing here)
  const on = theme.preset === 'cover' || theme.style === 'pop' || theme.effects.smokeTone === 'cover';
  // A short wait, so tapping Next many times in a row reads the cover colour once, for the song the user stops on
  useEffect(() => {
    if (!on || track.id === 'none') return;
    const id = setTimeout(() => updateCoverTint(track.thumb), 400);
    return () => clearTimeout(id);
  }, [on, track.id, track.thumb]);
  return null;
}

const stageClosed = () => setPlayerStage({ up: false, ambientOff: false });
const stageOpened = () => setPlayerStage({ ambientOff: true });

// What goes with every performance line of the log. A piece of its own, so the effect behind the player stopping or
// starting does not redraw the app frame
function PerfInfo() {
  const { theme, landscape } = useTheme();
  const ambientOff = useAmbientOff();
  // Thông tin kèm theo mỗi dòng "Hiệu năng" trong Nhật ký: theme, hiệu ứng nền, kính, kiểu player, hướng màn hình
  const glassEngine = useGlassEngine();
  useEffect(() => {
    const fx = theme.background.type !== 'preset' ? `background ${theme.background.type}` : (theme.effects.ambient as Record<string, boolean>)[theme.preset] ? 'effects on' : 'effects off';
    // English since 16/12, and the glass part now says what is really drawn: the material, the look on cards when the
    // material is Liquid, whether refraction is on, and the test engine (glass/engine.ts)
    const glass = `glass ${theme.glass.material ?? 'liquid'}${(theme.glass.material ?? 'liquid') === 'liquid' ? `/cards ${theme.glass.cardLook ?? 'ios'}` : ''} (refraction ${theme.glass.lens !== false ? 'on' : 'off'}, engine ${engineName(glassEngine)})`;
    setPerfInfo(
      `style ${theme.style} · theme ${theme.preset}${theme.preset === 'smoke' ? `/${theme.effects.smokeTone}` : ''} (${fx}${ambientOff ? ', paused' : ''}) · ${glass} · player ${theme.player.look ?? 'classic'} · ${landscape ? 'landscape' : 'portrait'}`
    );
  }, [theme, ambientOff, landscape, glassEngine]);
  return null;
}

// The background effect rests while the player covers it
function RestingAmbient() {
  return <AmbientEffect paused={useAmbientOff()} />;
}

// One page of the stack. Memo: the pages do not depend on the app frame, so they are not drawn again each time the tab,
// the player or another page changes (an open playlist used to be redrawn on every open and close of the player)
const PageBody = React.memo(function PageBody({ pg }: { pg: Page }) {
  return (
    <>
      {pg.type === 'collection' ? (
        <CollectionScreen page={pg} />
      ) : pg.type === 'artist' ? (
        <ArtistScreen page={pg} />
      ) : pg.type === 'genre' ? (
        <GenreScreen page={pg} />
      ) : pg.type === 'section' ? (
        <SectionScreen page={pg} />
      ) : pg.type === 'user' ? (
        <UserScreen page={pg} />
      ) : pg.type === 'feed' ? (
        <FeedScreen />
      ) : pg.type === 'log' ? (
        <LogScreen day={pg.day} />
      ) : pg.type === 'stats' ? (
        // Your Museum replaces the listening stats page (redesign 07/12); StatsScreen stays in the repo
        <MuseumScreen />
      ) : pg.type === 'homeEdit' ? (
        <HomeEditScreen />
      ) : pg.type === 'dock' ? (
        <DockSettingsScreen />
      ) : pg.type === 'appIcon' ? (
        <AppIconScreen />
      ) : pg.type === 'support' ? (
        <SupportScreen />
      ) : pg.type === 'notifications' ? (
        <NotificationsScreen />
      ) : pg.type === 'alex' ? (
        <AlexScreen />
      ) : pg.type === 'editProfile' ? (
        <EditProfileScreen />
      ) : pg.type === 'borders' ? (
        <BordersScreen />
      ) : pg.type === 'myCollection' ? (
        <MyCollectionScreen />
      ) : pg.type === 'goLive' ? (
        <CreateRoomScreen asPage />
      ) : pg.type === 'settings' ? (
        <SettingsScreen asPage />
      ) : pg.type === 'room' ? (
        <RoomScreen id={pg.id} />
      ) : pg.type === 'import' ? (
        <ImportScreen />
      ) : pg.type === 'admin' ? (
        <AdminScreen />
      ) : pg.type === 'adminDevice' ? (
        <AdminDeviceScreen id={pg.id} />
      ) : (
        <ThemeStudioScreen />
      )}
      {pg.type === 'collection' || pg.type === 'artist' || pg.type === 'user' || pg.type === 'myCollection' ? null : <StatusVeil />}
    </>
  );
});

// Memo: `up` changing while the dock is hidden anyway must not redraw it in the middle of the player's opening
const AppleDockMemo = React.memo(AppleDock);
const AppleDockLandMemo = React.memo(AppleDockLand);
const ZyxDockMemo = React.memo(ZyxDock);
const FloatingDockMemo = React.memo(FloatingDock);
const MiniPlayerMemo = React.memo(MiniPlayer);
// The dock in use and, for the bar dock, the mini player
type DockProps = { tab: TabId; noDock: boolean; onChange: (t: TabId) => void; onOpenPlayer: () => void };
const Docks = React.memo(function Docks({ tab, noDock, onChange, onOpenPlayer }: DockProps) {
  const { theme, landscape } = useTheme();
  const playerUp = usePlayerUp();
  const hidden = tab === 'player' || playerUp || noDock;
  const mode = theme.dock.mode;
  return (
    <>
      {/* Dock Apple Music có mini player riêng (viên thuốc) → không dựng bong bóng mini player */}
      {!(mode === 'apple' || mode === 'zyx') && <MiniPlayerMemo hidden={hidden} onOpen={onOpenPlayer} />}
      {/* Dock: kiểu Apple Music hoặc dạng thanh (kéo đổi chỗ được) — Cài đặt → Kiểu dock */}
      {mode === 'apple' && !landscape ? (
        <AppleDockMemo active={tab} onChange={onChange} onOpenPlayer={onOpenPlayer} hidden={hidden} />
      ) : mode === 'apple' ? (
        // xoay ngang: dock dọc bên phải, nút tìm kiếm góc dưới phải, mini player viên thuốc giữa đáy
        <AppleDockLandMemo active={tab} onChange={onChange} onOpenPlayer={onOpenPlayer} hidden={hidden} />
      ) : mode === 'zyx' && !landscape ? (
        <ZyxDockMemo active={tab} onChange={onChange} onOpenPlayer={onOpenPlayer} hidden={hidden} />
      ) : mode === 'zyx' ? (
        // xoay ngang: cùng bố cục với Apple Music, góc vuông vức của ZYX
        <AppleDockLandMemo square active={tab} onChange={onChange} onOpenPlayer={onOpenPlayer} hidden={hidden} />
      ) : (
        <FloatingDockMemo active={tab} onChange={onChange} hidden={tab === 'player' || noDock} />
      )}
    </>
  );
});

// Parts of the frame that take nothing from it. They used to be drawn again on every page open, page close and tab change
// (the closed account panel alone is a whole screen), in the very moment between the tap and the slide (23/12)
const StillHosts = React.memo(function StillHosts() {
  return (
    <>
      <CoverTintSync />
      <PerfInfo />
      <RoomSync />
      <UpdateNotice />
      <GlassWarningHost />
      <AudioModeHost />
      <AccountDrawer />
      <AlexMessageHost />
      <QrScannerHost />
      <PresenceReporter />
    </>
  );
});
const StillContentHosts = React.memo(function StillContentHosts() {
  return (
    <>
      <DropPreview />
      <ComposerHost />
      <DeepLinks />
      <SharedSyncer />
    </>
  );
});
const QrSheetMemo = React.memo(QrSheetHost);
const WrapMemo = React.memo(WrapHost);
const PlayerTransitionMemo = React.memo(PlayerTransition);

function Root() {
  const { theme, landscape } = useTheme();
  const [tab, setTab] = useState<TabId>('home');
  const perf = usePerfFlags(); // Lab-only fps hunt switches (src/debug/perfFlags.ts)
  useEffect(() => emitTabShown(tab), [tab]);
  const [lastTab, setLastTab] = useState<TabId>('home');
  // Player đang hiện (kể cả lúc đang thu nhỏ về bong bóng): components/playerStage.ts
  useEffect(() => {
    if (tab === 'player') {
      setPlayerStage({ up: true });
      return;
    }
    // The background effect starts again once the player has finished closing (onClosed below), not at the start of
    // the close: running the Skia particles while the GPU animates the closing player dropped frames on Android
    // (user feedback 30/11). Fallback in case the close animation never reports back.
    const id = setTimeout(() => setPlayerStage({ ambientOff: false }), 1500);
    return () => clearTimeout(id);
  }, [tab]);
  const navActions = useNav();
  const stack = useNavStack();
  const nav = { ...navActions, stack };
  // Độ hiện của tab phía dưới các trang mở chồng (1 = hiện rõ, 0 = ẩn). SwipeBack điều khiển giá trị này trên UI thread
  const tabFade = useSharedValue(1);
  const depth = nav.stack.length;
  // Edit profile (20/12): a form page, so the dock and mini player stay out of the way while it is the top page
  const noDock = nav.stack[nav.stack.length - 1]?.type === 'editProfile';
  // Liquid (iOS) glass: re-create every glass view once things above it are fully opaque again (liquidEpoch.ts).
  // Delays = the transition length + a margin: tab fade 180ms, page slide 350ms, player close ~500ms, rotation ~800ms
  const liquidPrevTab = useRef(tab);
  useEffect(() => {
    if (tab === 'player') bumpLiquid('player opened', 550);
    else if (liquidPrevTab.current === 'player') bumpLiquid('player closed', 650);
    else {
      // the dock stays put on a tab switch: only the new tab's glass is rebuilt, and only once its fade-in has ended
      // (TabStage calls bumpLiquid('tab', 60) then, replacing this timer). This long delay is only a safety net
      setLiquidTab(tab);
      // Glass for all on iOS: tabs do not fade, so a tab switch needs no rebuild (TabStage sends one the first time a tab is shown)
      if (!(Platform.OS === 'ios' && theme.glass.material === 'all' && theme.style === 'glass')) bumpLiquid('tab', 900, 'screen');
    }
    liquidPrevTab.current = tab;
  }, [tab]);
  useEffect(() => {
    // Glass for all on iOS: the layer under a page slides away and is never see-through (nav/SwipeBack.tsx FadeLayer),
    // so opening or closing a page needs no glass rebuild
    if (!(Platform.OS === 'ios' && theme.glass.material === 'all' && theme.style === 'glass')) bumpLiquid('page', 450, 'screen');
  }, [depth]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    bumpLiquid('rotate', 900);
  }, [landscape]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        bumpLiquid('app active', 300);
        bumpLiquid('app active (late)', 1200);
      }
    });
    // App start (06/12 00:50: every glass came up solid dark after opening the app): the first re-create at 260ms ran while
    // the launch screen was still fading out, so the glass was made under a see-through parent again. Re-create a few more
    // times once the launch has surely finished
    bumpLiquid('launch 1', 900);
    bumpLiquid('launch 2', 2000);
    bumpLiquid('launch 3', 4000);
    return () => sub.remove();
  }, []);
  // Độ hiện của từng trang trong chồng (trang phía trên điều khiển độ hiện của trang ngay dưới nó)
  const pageFades = useRef(new Map<string, SharedValue<number>>()).current;
  const fadeOf = (k: string) => {
    let v = pageFades.get(k);
    if (!v) {
      v = makeMutable(1);
      pageFades.set(k, v);
    }
    return v;
  };
  // Trang đã đóng thì bỏ giá trị của nó (mở lại sẽ hiện đầy đủ từ đầu)
  useEffect(() => {
    const alive = new Set(nav.stack.map((pg, i) => pageKey(pg, i)));
    for (const k of [...pageFades.keys()]) if (!alive.has(k)) pageFades.delete(k);
  }, [nav.stack, pageFades]);
  const depthWas = useRef(depth);
  useLayoutEffect(() => {
    // Đóng hết trang (đổi tab trên dock, hoặc quay lại tới tab): tab hiện rõ ngay
    if (depth === 0) {
      cancelAnimation(tabFade);
      tabFade.value = 1;
    } else if (depth < depthWas.current) {
      // A page closed without its slide (Android's Back button, a deleted playlist): the page below was still standing
      // aside, so the screen came up empty (found 23/12)
      const below = fadeOf(pageKey(nav.stack[depth - 1], depth - 1));
      cancelAnimation(below);
      below.value = 1;
    }
    depthWas.current = depth;
  }, [depth, tabFade]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (t: TabId) => {
    if (t === 'live') {
      // already in a live room (one per person): the dock's red button goes back to it; otherwise start one
      // already in a live room (one per person): the dock's live button goes back to it; otherwise the Live tab
      const room = getActiveRoom();
      if (room) {
        nav.push({ type: 'room', id: room.id });
        return;
      }
    }
    // Home pressed while Home is already showing (no page open on top): Home scrolls itself to the top
    if (t === 'home' && tab === 'home' && depth === 0) emitHomeReselect();
    if (t !== 'player') {
      setLastTab(t);
      nav.reset(); // đổi tab thì đóng các trang đang mở (playlist, album...)
    }
    setTab(t);
  };
  // Screens can ask for a dock tab (Library's avatar menu → Settings); the ref keeps the latest go()
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => onTabRequest((t) => goRef.current(t)), []);
  // Android back button, one step at a time: close the player, then the top page, then go back to Home; on Home the
  // system default runs (leave the app). It used to handle only open pages, so Back on the player or on a tab left
  // the app (user report 30/11). The single handler lives here because the player and the tabs are state of Root.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (tab === 'player') {
        setTab(lastTab);
        return true;
      }
      if (depth > 0) {
        nav.pop();
        return true;
      }
      if (tab !== 'home') {
        go('home');
        return true;
      }
      return false;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, lastTab, depth]);
  const page = nav.stack[nav.stack.length - 1];
  // Ghi vào nhật ký đang ở tab / trang nào (để biết chỗ khựng, chỗ lỗi)
  useEffect(() => {
    setLogContext(tab === 'player' ? 'player' : page ? `${tab} › ${page.type}${'title' in page ? ` "${page.title}"` : 'name' in page ? ` "${page.name}"` : ''}` : tab);
  }, [tab, page]);
  // Đổi tab trên dock (không tính mở player — đã có đo riêng): đo như một chuyển động (tab mờ dần, trượt vào)
  const prevTab = useRef(tab);
  useEffect(() => {
    const from = prevTab.current;
    prevTab.current = tab;
    if (from === tab || tab === 'player' || from === 'player') return;
    beginMotion('đổi tab', `${from} → ${tab}`);
    const id = setTimeout(() => endMotion(), 600);
    return () => clearTimeout(id);
  }, [tab]);
  const glassEngine = useGlassEngine();
  const shown = tab === 'player' ? lastTab : tab; // đang mở player thì vẫn vẽ tab phía sau
  // Hàm đóng player cố định (không tạo mới mỗi lần vẽ) để màn player không phải vẽ lại theo khung app
  const lastTabRef = useRef(lastTab);
  lastTabRef.current = lastTab;
  const closePlayer = useCallback(() => setTab(lastTabRef.current), []);
  const openPlayer = useCallback(() => setTab('player'), []);
  const playerEl = useMemo(() => <NowPlayingMemo onClose={closePlayer} />, [closePlayer]);
  const dockGo = useCallback((t: TabId) => goRef.current(t), []);
  useRenderProbe('khung app', { tab, lastTab, stack: nav.stack, theme, landscape });
  // Tab đã mở thì giữ lại (chỉ ẩn đi), không dựng lại từ đầu mỗi lần bấm dock.
  // Trước đây mỗi lần đổi tab là dựng lại cả màn hình (Home, Thư viện...), luồng JS bận một lúc nên bấm dock tiếp bị "đơ"
  const visited = useRef(new Set<TabId>()).current;
  visited.add(shown);
  // Dựng sẵn các tab chưa mở lúc app rảnh (từ ~4 giây sau khi mở app, mỗi tab cách nhau ~1 giây), để lần đầu bấm dock
  // sang Thư viện / Tìm kiếm / Cài đặt không phải đợi dựng cả trang (Thư viện lần đầu từng mất ~1,1 giây).
  // startTransition: React dựng từng chút một, nhường máy khi cậu đang chạm / cuộn → không gây khựng
  const [preTab, setPreTab] = useState<PageTab | null>(null);
  useEffect(() => {
    let off = false;
    let timer: ReturnType<typeof setTimeout>;
    // Chờ lúc rảnh, nhưng tối đa 1,5 giây: requestIdleCallback có thể KHÔNG BAO GIỜ chạy khi màn hình luôn có chuyển động
    // (hiệu ứng nền, đĩa xoay...) → trước đây tab dựng sẵn cuối cùng (Tìm kiếm) bị kẹt ở trạng thái "đang dựng sẵn", không được
    // đóng băng, nên bị vẽ lại 3 lần mỗi lần xoay máy / đổi theme dù không ai thấy (log 20/11 12:29: 60–80ms mỗi lần)
    const ric = (cb: () => void) => {
      let done = false;
      const once = () => {
        if (done) return;
        done = true;
        cb();
      };
      const r = (globalThis as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
      if (r) r(once);
      setTimeout(once, r ? 1500 : 0);
    };
    const step = () => {
      if (off) return;
      const id = TAB_ORDER.find((t) => !visited.has(t));
      if (!id) {
        log('ui', 'dựng sẵn tab: xong, đóng băng lại');
        setPreTab(null);
        return;
      }
      visited.add(id);
      log('ui', `dựng sẵn tab: ${id}`);
      startTransition(() => setPreTab(id));
      timer = setTimeout(() => ric(step), 1000);
    };
    timer = setTimeout(() => ric(step), 4000);
    return () => {
      off = true;
      clearTimeout(timer);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const tabEl = (id: PageTab) =>
    !visited.has(id) ? null : id === 'home' ? <HomeTab /> : id === 'search' ? <SearchTab /> : id === 'library' ? <LibraryTab /> : id === 'live' ? <LiveTab /> : <SettingsTab />;

  // Test glass "see-through dock" (Android 12+, glass/blurTarget.ts): the background and the pages go inside one blur
  // target, and the dock and mini player outside it blur what is behind them. Off (the default) = the tree is as before
  const seeDock = Platform.OS === 'android' && Number(Platform.Version) >= 31 && (glassEngine.dockBlur || theme.style === 'haze'); // Haze: its dock blurs what is behind it
  const blurRef = useRef<React.ComponentRef<typeof View>>(null);
  const bgEl = (
    <>
      {/* Nền chung: màu của bộ màu, ảnh/GIF hoặc video người dùng chọn */}
      <AppBackground />
      {/* Hiệu ứng nền (tuyết, lá, cá, hạt cà phê): chạy liên tục sau mọi trang, chỉ dừng khi mở Player */}
      {perf.ambient && <RestingAmbient />}
    </>
  );
  const contentEl = (
        <ContentArea>
        {/* Tab hiện tại. Có trang mở chồng thì tab mờ dần đi theo vị trí trang (vuốt quay lại thì hiện lại dần),
            để trang trong suốt phía trên chỉ thấy nền chung, không thấy chữ của tab chồng lên */}
        <FadeLayer value={tabFade} pointerEvents={page ? 'none' : 'auto'} style={{ flex: 1 }}>
          <TabStage shown={shown as PageTab} paged={depth > 0} render={tabEl} pre={preTab} />
        </FadeLayer>
        {/* Các trang mở chồng lên tab (playlist, album, nghệ sĩ, thể loại...). Dock và mini player vẫn nằm trên.
            Mọi trang trong chồng đều được giữ lại (không dựng lại khi quay về), nhưng chỉ trang trên cùng hiện rõ:
            trang bên dưới mờ hẳn đi, và hiện lại dần theo ngón tay khi vuốt trang trên cùng để quay lại.
            (Trước đây chỉ vẽ trang trên cùng: vuốt quay lại thì phía dưới trống trơn, thả tay ra trang cũ mới dựng lại → giật) */}
        {nav.stack.map((pg, i) => {
          const k = pageKey(pg, i);
          const top = i === nav.stack.length - 1;
          return (
            <FadeLayer key={k} value={fadeOf(k)} pointerEvents={top ? 'box-none' : 'none'} style={StyleSheet.absoluteFill}>
              {/* Trang nằm sâu hơn trang ngay dưới trang trên cùng thì không nhìn thấy được: đóng băng */}
              <PageGlass>
              <Freeze freeze={i < nav.stack.length - 2}>
              <SwipeBack onBack={nav.pop} fade={i === 0 ? tabFade : fadeOf(pageKey(nav.stack[i - 1], i - 1))}>
                <PageBody pg={pg} />
              </SwipeBack>
              </Freeze>
              </PageGlass>
            </FadeLayer>
          );
        })}
        </ContentArea>
  );
  return (
    // Bảng thao tác (nút ... của bài hát / album) nằm trên cùng, kể cả trên Player
    // Glass refraction: one off-screen copy of the app background that every glass samples (components/glass/backdrop.tsx)
    <BlurTargetCtx.Provider value={seeDock ? blurRef : null}>
    <GlassBackdropProvider>
    <ActionSheetProvider closePlayer={() => tab === 'player' && setTab(lastTab)}>
    <View style={{ flex: 1, backgroundColor: theme.background.color }}>
      <StatusBar barStyle={theme.colors.statusBar} />
      {/* App background and ambient effect (bgEl above). With the see-through dock they are drawn inside the blur target instead */}
      {/* everything from here to </DrawerPush> is pushed aside by the account panel (20/12) */}
      <DrawerPush>
      {!seeDock && bgEl}
      {Platform.OS !== 'web' && <JankMonitor />}
      <StillHosts />
      <View style={{ flex: 1 }}>
        {seeDock ? (
          <BlurTargetView ref={blurRef} style={StyleSheet.absoluteFill} collapsable={false}>
            {bgEl}
            <InsideBlurTargetCtx.Provider value>{contentEl}</InsideBlurTargetCtx.Provider>
          </BlurTargetView>
        ) : (
          contentEl
        )}
        <StillContentHosts />
        {/* Bong bóng ẩn từ lúc bấm mở player tới khi player thu hẳn về (playerUp), để không thấy hai ảnh cùng lúc */}
        {/* Bấm mở player: nền phía sau (tab + hiệu ứng) mờ dần theo độ mở; đóng thì từ mờ trở lại rõ dần */}
        {/* Luôn nằm sẵn (trong suốt khi player đóng): không phải dựng / gỡ lớp kính mờ mỗi lần mở, đóng player */}
        <BackdropBlur />
        <OfflineBanner />
        <Docks tab={tab} noDock={noDock} onChange={dockGo} onOpenPlayer={openPlayer} />
          <PlayerTransitionMemo open={tab === 'player'} onReopen={openPlayer} onClose={closePlayer} onClosed={stageClosed} onOpened={stageOpened}>
          {playerEl}
        </PlayerTransitionMemo>
      </View>
      </DrawerPush>
      {/* My QR code: last, so it sits over the docks and the player */}
      <QrSheetMemo />
      {/* Wrap (the year in listening): opened from the foil bar on Home, covers everything */}
      <WrapMemo />
      {/* Lab-only fps meter (Log → fps hunt) */}
      {Platform.OS !== 'web' && <FpsMeter />}
    </View>
    </ActionSheetProvider>
    </GlassBackdropProvider>
    </BlurTargetCtx.Provider>
  );
}

// Vùng nội dung (tab + các trang mở chồng). Màn hình ngang: chừa tai thỏ bên trái và chỗ của dock dọc bên phải,

// zyx:// links (shared playlists, 05/12): open the page they point to, when the app starts from a link and while it runs
function DeepLinks() {
  const { push } = useNav();
  const pushRef = React.useRef(push);
  pushRef.current = push;
  React.useEffect(() => {
    const open = (url?: string | null) => {
      if (!url) return;
      const page = pageForLink(url);
      if (!page) return;
      log('ui', `mở link: ${url}`);
      pushRef.current(page);
    };
    Linking.getInitialURL().then(open).catch(() => {});
    const sub = Linking.addEventListener('url', (e) => open(e.url));
    return () => sub.remove();
  }, []);
  return null;
}

// rồi đo lại kích thước vùng còn lại (ScreenSizeProvider lồng bên trong) → mọi màn hình bên trong tự xếp theo đúng bề rộng
// còn lại, nội dung nằm giữa, không bị dock che
function ContentArea({ children }: { children: React.ReactNode }) {
  const { theme, landscape } = useTheme();
  const insets = useSafeAreaInsets();
  const side = landscape;
  const padL = landscape ? insets.left : 0;
  const padR = landscape ? insets.right + (side ? landDockStrip(theme.dock.mode) + theme.dock.style.margin * 2 : 0) : 0;
  return (
    <View style={{ flex: 1, paddingLeft: padL, paddingRight: padR }}>
      <ScreenSizeProvider>{children}</ScreenSizeProvider>
    </View>
  );
}

// Playlist công khai: dữ liệu trong máy đổi (thêm bài, đổi tên, bật Công khai...) → vài giây sau đồng bộ lên server.
// Tách thành thành phần riêng để mỗi lần dữ liệu đổi chỉ chỗ này chạy lại, không vẽ lại cả app
function SharedSyncer() {
  const dbv = useDbVersion();
  const session = useSession();
  const acc = session?.mode === 'account' ? session.id : undefined;
  // Sao lưu / khôi phục thư viện theo tài khoản (src/data/backup.ts)
  useEffect(() => {
    startBackup(acc ?? null);
  }, [acc]);
  useEffect(() => {
    if (!acc) return;
    const id = setTimeout(syncSharedPlaylists, 2500);
    return () => clearTimeout(id);
  }, [dbv, acc]);
  return null;
}

// Màn hình chờ lúc mở app: chuẩn bị sẵn mọi thứ của YouTube Music trước khi hiện giao diện.
//  - nạp thư viện youtubei.js (nặng)
//  - tạo phiên duyệt (tìm kiếm, Home...) và phiên phát nhạc (tải + phân tích player của YouTube để giải mã link)
// Nhờ vậy khi giao diện hiện ra: bấm dock không đơ, bấm bài là phát ngay.
// Player đã phân tích được lưu vào file, nên từ lần mở app thứ hai thường nhanh hơn hẳn.
// Chờ tối đa BOOT_MAX_MS (mạng chậm): quá thì vẫn vào app, phần còn lại chạy tiếp phía sau.
// Mở app nhanh hơn: chỉ chờ phần CẦN để hiện Home (thư viện youtubei.js + phiên duyệt), tối đa BOOT_MAX_MS.
// Phiên phát nhạc (tải + phân tích player của YouTube, nặng nhất) chạy SAU khi giao diện đã hiện và đứng yên một chút,
// nên màn chờ ngắn hơn hẳn; bấm bài sớm quá thì phiên phát tự được tạo lúc đó như bình thường.
// Thời gian từng phần được ghi vào Nhật ký ("khởi động: ...") để biết phần nào chậm.
// 12/12: the launch screen of the installed app (same logo, same background) stays up until the opening screen below has
// its logo decoded. Without this the launch screen left first, the opening screen showed its background with no logo for
// a few frames, then the logo popped in: one logo, a blink, the logo again. Builds from before the launch screen was
// configured have no such module: the calls are skipped there.
let Splash: { preventAutoHideAsync: () => Promise<unknown>; hide?: () => void; hideAsync: () => Promise<unknown> } | null = null;
try {
  Splash = require('expo-splash-screen');
  Splash?.preventAutoHideAsync().catch(() => {});
} catch {
  Splash = null;
}
let splashGone = false;
function dropSplash() {
  if (splashGone) return;
  splashGone = true;
  try {
    if (Splash?.hide) Splash.hide();
    else Splash?.hideAsync().catch(() => {});
  } catch {}
}
const BOOT_MAX_MS = 2500;
const OPEN_MIN_MS = 1000; // the opening screen is seen for at least this long
function Boot({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(!musicSupported);
  useEffect(() => {
    if (ready) return;
    let done = false;
    const t0 = Date.now();
    const parts: string[] = [];
    const finish = (why: string) => {
      if (done) return;
      done = true;
      setReady(true);
      const shownAt = Date.now() - t0;
      // opened without a network: say so at once, so Library shows what is on the phone (23/12)
      setTimeout(checkNetwork, 800);
      setTimeout(() => {
        if (!getOffline() && downloadedCount() > 0) fillKept().catch(() => {});
      }, 20000);
      // phiên phát nhạc: đợi giao diện vẽ xong và đứng yên rồi mới tạo
      setTimeout(() => {
        const idle: (cb: () => void) => void = (globalThis as any).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 0));
        idle(() => {
          const s0 = Date.now();
          const h0 = heapMB();
          // Only when the YouTube player is already analysed (on the phone or by the GitHub Action); otherwise the
          // analysis waits for the first song instead of freezing the app for 10-15 s right after it opens (30/11)
          try {
            let how = 'skipped';
            ytmusic()
              .warmSessionIfReady()
              .then((h) => (how = h))
              .catch((e) => (how = `failed: ${String(e?.message ?? e).slice(0, 80)}`))
              .finally(() => log('ui', `khởi động: ${parts.join(', ')}; vào app sau ${shownAt}ms (${why}); phiên phát nhạc ${how} ${Date.now() - s0}ms (chạy nền sau khi vào app) · bộ nhớ JS ${h0 || '?'} → ${heapMB() || '?'}`));
          } catch {}
        });
      }, 1200);
    };
    const cap = setTimeout(() => finish('hết giờ chờ'), BOOT_MAX_MS);
    // Chờ một khung hình để màn hình chờ hiện ra trước, rồi mới nạp
    const id = setTimeout(() => {
      try {
        const r0 = Date.now();
        const yt = ytmusic();
        parts.push(`nạp youtubei ${Date.now() - r0}ms`);
        const b0 = Date.now();
        yt.getBrowseSession()
          .then(() => parts.push(`phiên duyệt ${Date.now() - b0}ms`))
          .catch(() => parts.push('phiên duyệt lỗi'))
          .finally(() => finish('đủ để hiện Home'));
      } catch (e) {
        console.warn('[boot] preload', e);
        finish('lỗi nạp');
      }
    }, 16);
    return () => {
      clearTimeout(id);
      clearTimeout(cap);
    };
  }, [ready]);
  // 12/12 (Tyson): the opening screen. The default ZX AL icon, 200 pt, on the icon's own background fills the screen
  // (cream by day, near-black when the phone is in dark mode, the same pair iOS uses for the icon). It stays at least
  // OPEN_MIN_MS and until the app is ready to show Home (never past BOOT_MAX_MS), then fades softly into the app.
  const [minOk, setMinOk] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setMinOk(true), OPEN_MIN_MS);
    const safety = setTimeout(dropSplash, 1500); // never keep the launch screen if the logo fails to load
    return () => {
      clearTimeout(id);
      clearTimeout(safety);
    };
  }, []);
  const night = useColorScheme() === 'dark';
  return (
    <>
      {ready && children}
      {(!ready || !minOk) && (
        <RAnimated.View exiting={FadeOut.duration(360)} style={[StyleSheet.absoluteFill, { zIndex: 2000, elevation: 2000, backgroundColor: night ? '#0B0B0F' : '#F2E7C9', alignItems: 'center', justifyContent: 'center' }]} accessibilityLabel="ZYX">
          <Image source={night ? require('./assets/app-icons/zxal-teal-dark.png') : require('./assets/icon.png')} fadeDuration={0} onLoadEnd={dropSplash} style={{ width: 200, height: 200 }} />
        </RAnimated.View>
      )}
    </>
  );
}

// Nhật ký dò lỗi: bật sớm nhất có thể để bắt cả lỗi lúc khởi động
installAppLog();
// Daily device health for the admin dashboard (only with "Send diagnostics" on)
installDeviceReport();
// Black box: if the previous run crashed or was killed in the foreground, send its log (after startup settles)
setTimeout(() => void reportPreviousRun(previousSession), 4000);

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }} {...rootTouch}>
      <SafeAreaProvider>
        <ScreenSizeProvider>
        <ThemeProvider>
          <PlayerProvider>
            <NavProvider>
              {/* Đổi bộ màu mượt cho cả app (chụp màn hình rồi tan dần) */}
              <Boot>
                {/* Tự kiểm tra và tải bản cập nhật (không cần cài lại app) */}
                <AppUpdater />
                {/* Chưa đăng nhập: màn đăng nhập (Khách / Tài khoản ZYX / Google) */}
                <AuthGate>
                  <ThemeTransition>
                    <Root />
                  </ThemeTransition>
                </AuthGate>
                {/* Remote lock switch: covers everything when this build is below the minimum in Supabase (app_gate) */}
                <AppGateLock />
              </Boot>
            </NavProvider>
          </PlayerProvider>
        </ThemeProvider>
        </ScreenSizeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}