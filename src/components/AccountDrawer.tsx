import { ToonFill } from './kit/ToonTile';
// The account panel. 23/12 (Tyson's approved mock "Account panel A"): the arrangement of 16/12 with real things in the
// tiles instead of icons, flat surfaces, one accent colour.
//   Header: avatar, name #tag, then "View profile" with the streak beside it.
//   Two small tiles: Notifications (red dot when unread) | My QR code (opens the QR popup).
//   My Collection with one dot per place, then Theme (the app on a small screen) | History (the last covers and song),
//   Import | Edit Home. Support ZYX in the accent colour, then plain rows: Country, Language, Settings.
//   The drawings are in ./drawer/visuals.tsx. Dot keeps its wells, Pop its outlines, Cartoon its blocks with snow.
// Kept from before: swipe right or tap the page to close, sideways the panel splits in two.
// 20/12: the panel pushes the app aside instead of covering it (DrawerPush below).
// Motion: the panel slides in on a no-bounce spring (~300 ms); the tiles fade in one after another; a sheen
// passes over Support (a transform, on the UI thread). Reduce Motion: plain fades, no shimmer.
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { Modal } from './kit/Modal';
import { hapticTick } from './haptics';
import { Text } from './T';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from './kit/Blur';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, interpolate, makeMutable, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, cancelAnimation, withDelay, withRepeat, withSpring, withTiming } from 'react-native-reanimated';
import { PageBackdrop } from './AppBackground';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeProvider';
import { SPRING_SETTLE } from '../theme/motion';
import { skinMode } from '../theme/skin';
import { popMode } from '../theme/pop';
import { useT } from '../i18n';
import { useNav } from '../nav/Nav';
import { useProfile } from '../data/profile';
import { useUnreadCount } from '../data/notifications';
import { requestTab } from '../nav/homeEvents';
import { openMyQr } from './QrSheet';
import { Tap } from './Tap';
import { GlassNow, hasAppleGlass } from './Glass';
import { RingAvatar } from './StreakAvatar';
import { CountryPicker } from './CountryPicker';
import { useCountry } from '../data/country';
import { LANGUAGES } from '../i18n';
import { useStreak } from '../data/streak';
import { useFrame } from '../data/frames';
import { CAPACITY, useCollection } from '../data/collection';
import { getPlayHistory, getPlaylists } from '../data/db';
import { HistoryVisual, HomeVisual, ImportVisual, PlacesVisual, ThemeVisual, type VisualLook } from './drawer/visuals';

// open from anywhere (the avatar in TopCluster)
const subs = new Set<() => void>();
export function openAccountDrawer() {
  subs.forEach((f) => f());
}

const ROW_H = 42; // Country, Language, Settings
const SPRING = SPRING_SETTLE; // shared: comes to rest with no overshoot (theme/motion.ts)
const RED = '#FF453A';
// Dot wells in the panel. Dark: a step lighter than the panel (#0A0A0A) with a deeper inner shadow and a lit lower
// edge, so the depth reads (Tyson 16/12: the app's #030303 well was too dark to see). Light: the app's own well.
const DOT_WELL_DARK = { backgroundColor: '#151515', boxShadow: 'inset 0px 3px 7px #000000, inset 0px -1px 0px rgba(255,255,255,0.12)' };
type Icon = React.ComponentProps<typeof Ionicons>['name'];

// The light that crosses Support ZYX now and then
function Sweep({ width }: { width: number }) {
  const reduced = useReducedMotion();
  const at = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    at.set(withRepeat(withDelay(3000, withTiming(1, { duration: 1700, easing: Easing.bezier(0.45, 0, 0.55, 1) })), -1, false));
    return () => cancelAnimation(at);
  }, [reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  const shine = useAnimatedStyle(() => ({ transform: [{ translateX: -90 + at.get() * (width + 180) }, { skewX: '-18deg' }] }));
  if (reduced) return null;
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, width: 64, backgroundColor: 'rgba(255,255,255,0.3)' }, shine]} />;
}

// 20/12 (Tyson, "like Spotify", his sketch): the panel no longer lies over the app. The whole app (background, tabs,
// pages, dock, mini player) is pushed to the left by the panel's width and keeps a strip on screen with its two right
// corners rounded; the panel follows its edge. drawerShift = how far the app is pushed, in points (UI thread).
const drawerShift = makeMutable(0);
const drawerDim = makeMutable(0); // 0..1, how dark the pushed app is
const pushSubs = new Set<(on: boolean) => void>();
// Shape (20/12, second pass): the app (screen A) keeps its rounded right corners while pushed, and the panel (screen
// B) hugs that curve. So the panel's SURFACE is drawn here, behind the app, across the whole screen: the app's round
// corners then reveal the panel itself. The Modal above only carries the panel's content, on a clear background.
export function DrawerPush({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  const [on, setOn] = useState(false);
  useEffect(() => {
    pushSubs.add(setOn);
    return () => void pushSubs.delete(setOn);
  }, []);
  const dark = theme.colors.glassTint === 'dark';
  const flat = theme.style === 'dot' || theme.style === 'material' || theme.style === 'cartoon' || theme.style === 'pop' || theme.style === 'minimal';
  const moved = useAnimatedStyle(() => {
    const d = drawerShift.get();
    const r = interpolate(d, [0, 40], [0, 34], 'clamp');
    return { transform: [{ translateX: -d }], borderTopRightRadius: r, borderBottomRightRadius: r };
  });
  const dim = useAnimatedStyle(() => ({ opacity: drawerDim.get() }));
  return (
    <View style={{ flex: 1 }}>
      {on &&
        (flat ? (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.style === 'material' ? theme.colors.surface : theme.colors.bg }]} />
        ) : (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <PageBackdrop />
            <BlurView flat="panel" intensity={70} tint={dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: dark ? 'rgba(40,44,54,0.35)' : 'rgba(255,255,255,0.35)' }]} />
          </View>
        ))}
      <Animated.View style={[{ flex: 1, overflow: 'hidden', borderCurve: 'continuous' }, moved]}>
        {children}
        {/* the pushed app goes a little darker; inside the rounded shape, so the corners stay clean */}
        {on && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: dark ? 'rgba(0,0,0,0.28)' : 'rgba(0,0,0,0.12)' }, dim]} />}
        {/* Pop: the app's edge beside the panel is an ink line, like every Pop surface (an overlay, so nothing re-lays out) */}
        {on && theme.style === 'pop' && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRightWidth: popMode.line, borderColor: popMode.ink, borderTopRightRadius: 34, borderBottomRightRadius: 34 }]} />}
      </Animated.View>
    </View>
  );
}

export function AccountDrawer() {
  const { theme, setLanguage } = useTheme();
  const country = useCountry();
  const [countryOpen, setCountryOpen] = useState(false);
  const t = useT();
  const { push } = useNav();
  const profile = useProfile();
  const unread = useUnreadCount();
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const inCollection = useCollection().filter(Boolean).length;
  const land = width > height;
  // sideways (12/12): 74% so the left column has room for its controls; upright: room for two tiles side by side
  const W = land ? Math.min(660, Math.round(width * 0.74)) : Math.min(330, Math.round(width * 0.84));
  const streak = useStreak();
  const frame = useFrame();
  const dark = theme.colors.glassTint === 'dark';
  const style = theme.style;
  const dot = style === 'dot';
  const mat = style === 'material';
  const pop = style === 'pop';
  const toon = style === 'cartoon';
  const flat = dot || mat || pop || toon || style === 'minimal'; // a solid panel; Glass keeps the frosted one
  const text = flat ? theme.colors.text : dark ? '#F2F3F5' : '#15171B';
  const soft = flat ? theme.colors.textSecondary : dark ? 'rgba(255,255,255,0.65)' : 'rgba(0,0,0,0.55)';
  const [open, setOpen] = useState(false);
  // read when the panel opens: the last songs heard and the first playlists, for the covers in the tiles
  const heard = useMemo(() => (open ? getPlayHistory(12) : []), [open]);
  const lists = useMemo(() => (open ? getPlaylists().filter((p) => p.thumb).slice(0, 3) : []), [open]);
  const x = useSharedValue(W); // panel offset: W = hidden off the right edge, 0 = open
  const shade = useSharedValue(0);
  const live = useSharedValue(0); // 1 while the panel is up: only then does the app follow it
  useAnimatedReaction(
    () => (live.get() ? Math.max(0, Math.min(W, W - x.get())) : 0),
    (d) => drawerShift.set(d),
  );
  useAnimatedReaction(
    () => (live.get() ? shade.get() : 0),
    (v) => drawerDim.set(v),
  );
  // Glass for all on iOS: the tiles are Apple's glass. It is not drawn when first built under a fade, and it waited
  // 0.38 s for its effect: here the tiles do not fade in and get their glass as they are built (20/12)
  const apple = hasAppleGlass && Platform.OS === 'ios' && theme.glass.material === 'all' && theme.style === 'glass';

  useEffect(() => {
    const f = () => setOpen(true);
    subs.add(f);
    return () => void subs.delete(f);
  }, []);
  useEffect(() => {
    if (!open) return;
    x.set(W);
    live.set(1);
    pushSubs.forEach((f) => f(true));
    if (reduced) {
      x.set(0);
      shade.set(withTiming(1, { duration: 180 }));
    } else {
      x.set(withSpring(0, SPRING));
      shade.set(withTiming(1, { duration: 260 }));
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = () => {
    live.set(0);
    pushSubs.forEach((f) => f(false));
    setOpen(false);
  };
  const close = (velocity = 0) => {
    shade.set(withTiming(0, { duration: 200 }));
    if (reduced) {
      x.set(withTiming(W, { duration: 160 }, () => scheduleOnRN(finish)));
      return;
    }
    x.set(withSpring(W, { ...SPRING, velocity, overshootClamping: true }, (done) => done && scheduleOnRN(finish)));
  };
  // run an action after the panel has started closing (pages open under it)
  const go = (fn: () => void) => () => {
    close();
    setTimeout(fn, 180);
  };

  const onUpdate = (e: { translationX: number }) => {
    'worklet';
    x.set(e.translationX < 0 ? e.translationX * 0.12 : e.translationX); // a little resistance when pulled left
    shade.set(1 - Math.max(0, e.translationX) / W);
  };
  const onDeactivate = (e: { translationX: number; velocityX: number }) => {
    'worklet';
    if (e.translationX > W * 0.3 || e.velocityX > 700) scheduleOnRN(close, Math.max(0, e.velocityX));
    else {
      x.set(withSpring(0, { ...SPRING, velocity: e.velocityX }));
      shade.set(withTiming(1, { duration: 160 }));
    }
  };
  const drag = usePanGesture({ activeOffsetX: 10, failOffsetY: [-16, 16], onUpdate, onDeactivate });

  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  // ---- the look of one tile in each style ----
  const R = mat ? 20 : pop ? 18 : 22;
  const card = (): ViewStyle =>
    toon ? {} : dot
      ? dark
        ? DOT_WELL_DARK
        : { backgroundColor: skinMode.look.dn, boxShadow: skinMode.look.dnShadow }
      : pop
        ? { backgroundColor: theme.colors.surface, borderWidth: Math.min(popMode.line, 2.5), borderColor: popMode.ink }
        : mat
          ? { backgroundColor: skinMode.look.float }
          : { backgroundColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.055)' };
  const tapShadow = pop ? ('self' as const) : ('none' as const);

  const GAP = toon ? 12 : 10;
  const small = height < (toon ? 900 : 760);
  // The two rows of tiles share what the rest leaves (header, small tiles, Collection, Support, three rows); their
  // drawings shrink with them. Cartoon also needs room for the snow above each row
  const PAD_T = toon ? 20 : 12;
  const PAD_B = toon ? 10 : 11;
  const GRID_GAP = toon ? 22 : GAP;
  const room = height - insets.top - insets.bottom;
  const colH = toon ? 108 : 100;
  const rowH = Math.max(toon ? (land ? 82 : 88) : 76, Math.min(120, Math.floor((land ? room - 26 - colH - 58 - GAP * 2 - GRID_GAP : room - (small ? 28 : 36) - 58 - 48 - colH - (toon ? 64 : 58) - 3 * ROW_H - GAP * 5 - GRID_GAP - (toon ? 34 : 12)) / 2)));
  const words = dot ? 40 : 35; // the two lines under a drawing
  const k = Math.max(0.4, Math.min(1, (rowH - PAD_T - PAD_B - words - 6) / 52));
  let order = 0;
  const fade = () => (reduced || apple ? undefined : FadeIn.duration(220).delay(90 + order++ * 35));

  // a tile: its drawing at the top left, title and second line at the bottom
  const tile = (key: string, visual: React.ReactNode, label: string, sub: string, run: () => void) => (
    <Animated.View key={key} entering={fade()} style={{ flex: 1 }}>
      <Tap kind="card" radius={R} shadow={tapShadow} onPress={go(run)} accessibilityLabel={`${label}, ${sub}`} style={[styles.tile, card(), { height: rowH, borderRadius: R, paddingTop: PAD_T, paddingBottom: PAD_B }]}>
        {toon ? <ToonFill /> : null}
        {visual}
        <View>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={{ color: text, fontSize: 15, lineHeight: dot ? 22 : 19, fontWeight: '600' }}>{label}</Text>
          <Text numberOfLines={1} style={{ color: soft, fontSize: 12, lineHeight: 16 }}>{sub}</Text>
        </View>
      </Tap>
    </Animated.View>
  );
  // a small tile: icon and label side by side
  const mini = (key: string, icon: Icon, label: string, run: () => void, alert?: boolean) => (
    <Animated.View key={key} entering={fade()} style={land ? undefined : { flex: 1 }}>
      <Tap kind="card" radius={R} shadow={tapShadow} onPress={run} accessibilityLabel={alert ? `${label}, ${t('noti.newCount', { n: unread > 99 ? '99+' : String(unread) })}` : label} style={[styles.mini, card(), { borderRadius: mat ? 24 : R }, toon && { height: 50, paddingTop: 7 }]}>
        {toon ? <ToonFill snow={0.6} /> : null}
        <Ionicons name={icon} size={18} color={text} />
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: text, fontSize: 13, fontWeight: '600', flexShrink: 1 }}>{label}</Text>
        {alert && <View style={styles.alert} />}
      </Tap>
    </Animated.View>
  );

  if (!open) return null;

  const styleName = style === 'haze' ? t('studio.kind.default') : style === 'glass' ? 'In development' : style === 'pop' ? 'Pop' : style === 'dot' ? 'Dot' : toon ? 'Cartoon' : style === 'minimal' ? t('settings.playerMinimal') : 'Material';
  const meEl = (
    <View style={styles.me}>
      <Tap kind="card" radius={30} onPress={go(() => requestTab('library'))} accessibilityLabel={profile.name}>
        {/* avatar frames are hidden in Dot and Material (11/12) */}
        <RingAvatar size={small ? 52 : 58} ring={streak.border} frame={dot || mat ? null : frame} animated uri={profile.avatar} color={profile.avatarColor} initial={profile.name.slice(0, 1).toUpperCase()} />
      </Tap>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: text, fontSize: 20, fontWeight: '700' }}>
          {profile.name}
          {profile.tag ? <Text style={{ color: soft, fontSize: 14, fontWeight: '500' }}>{` #${profile.tag}`}</Text> : null}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 3 }}>
          <Pressable onPress={go(() => requestTab('library'))} hitSlop={8} accessibilityRole="button">
            <Text numberOfLines={1} style={{ color: soft, fontSize: 14 }}>{t('drawer.viewProfile')}</Text>
          </Pressable>
          <Pressable onPress={go(() => push({ type: 'borders' }))} hitSlop={8} accessibilityRole="button" style={{ flexShrink: 1 }}>
            <Text numberOfLines={1} style={{ color: text, fontSize: 14 }}>{t('drawer.sub.streak', { n: String(streak.current) })}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );

  // sideways the left column is narrow: one above the other, so both names can be read
  const minisEl = (
    <View style={{ flexDirection: land ? 'column' : 'row', gap: land && toon ? 18 : GAP }}>
      {mini('noti', 'notifications-outline', t('noti.title'), go(() => push({ type: 'notifications' })), unread > 0)}
      {mini('qr', 'qr-code-outline', t('profile.myQr'), go(() => setTimeout(openMyQr, 100)))}
    </View>
  );

  const C = theme.colors;
  const see = (a: number) => (dark ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`);
  const look: VisualLook = {
    tile: dot ? (dark ? DOT_WELL_DARK.backgroundColor : skinMode.look.dn) : pop ? C.surface : mat ? skinMode.look.float : toon || style === 'minimal' ? skinMode.look.up : dark ? '#26272C' : '#F1F1F3',
    solid: text,
    mid: pop ? '#CFCFC9' : see(0.32),
    low: pop ? '#FFFFFF' : see(0.17),
    accent: dot ? RED : C.accent,
    bg: C.bg,
    card: style === 'minimal' ? skinMode.look.tonal : dark ? '#3A3B42' : pop ? '#111111' : '#D9DADF',
    ink: pop ? '#111111' : undefined,
  };

  // the wide Collection tile: one dot per place
  const colW = (land ? Math.round((W - 52 - insets.right) * 0.56) : W - 32) - 28 - (pop ? 5 : 0);
  const collectionEl = (
    <Animated.View entering={fade()}>
      <Tap kind="card" radius={mat ? 28 : R} shadow={tapShadow} onPress={go(() => push({ type: 'myCollection' }))} accessibilityLabel={`${t('drawer.collection')}, ${t('drawer.sub.collection', { n: String(inCollection), max: String(CAPACITY) })}`} style={[styles.tile, card(), { borderRadius: mat ? 28 : R, gap: 10, paddingTop: toon ? 20 : 13, paddingBottom: toon ? 14 : 13 }]}>
        {toon ? <ToonFill snow={0.85} /> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <Text numberOfLines={1} style={{ color: text, fontSize: 15, fontWeight: '600', flexShrink: 1 }}>{t('drawer.collection')}</Text>
          <Text numberOfLines={1} style={{ color: soft, fontSize: 13, fontVariant: ['tabular-nums'] }}>{t('drawer.sub.collection', { n: String(inCollection), max: String(CAPACITY) })}</Text>
        </View>
        <PlacesVisual look={{ ...look, low: see(0.2) }} n={inCollection} max={CAPACITY} w={colW} />
      </Tap>
    </Animated.View>
  );

  // different covers only: a playlist from one album would show the same picture three times
  const covers = Array.from(new Set(heard.map((h) => h.track.thumb).filter(Boolean))).slice(0, 3);
  const onHome = theme.home.sections.filter((s) => !theme.home.hidden.includes(s)).length;
  const gridEl = (
    <View style={{ gap: GRID_GAP }}>
      <View style={{ flexDirection: 'row', gap: GAP }}>
        {tile('theme', <ThemeVisual look={look} k={k} />, t('drawer.theme'), `${styleName}, ${(dark ? t('drawer.dark') : t('drawer.light')).toLowerCase()}`, () => push({ type: 'themeStudio' }))}
        {tile('history', <HistoryVisual look={look} k={k} w={Math.floor((colW + 28 - GAP) / 2) - 28} covers={covers} />, t('lib.history'), heard[0]?.track.title ?? t('drawer.sub.history'), () => push({ type: 'stats' }))}
      </View>
      <View style={{ flexDirection: 'row', gap: GAP }}>
        {tile('import', <ImportVisual look={look} k={k} covers={lists.map((p) => p.thumb)} />, t('drawer.import'), t('drawer.sub.import'), () => push({ type: 'import' }))}
        {tile('home', <HomeVisual look={look} k={k} />, t('home.edit.title'), t('drawer.sub.editHome', { n: String(onHome) }), () => push({ type: 'homeEdit' }))}
      </View>
    </View>
  );

  // Dot has no accent colour: black on white, white on black
  const supBg = dot ? text : C.accent;
  const supFg = dot ? C.bg : C.onAccent;
  const supR = toon ? 20 : mat ? 28 : pop ? 18 : 20;
  const supportEl = (
    <Animated.View entering={fade()}>
      <Tap kind="card" radius={supR} shadow={tapShadow} onPress={go(() => push({ type: 'support' }))} accessibilityLabel={t('drawer.supportTitle')} style={[styles.support, { borderRadius: supR }, pop && { borderWidth: Math.min(popMode.line, 2.5), borderColor: popMode.ink }, toon ? { height: 64, paddingTop: 8 } : { backgroundColor: supBg }]}>
        {toon ? <ToonFill color={C.accent} snow={0.7} /> : null}
        {/* clipped on its own layer, so the hard shadow and the snow are not cut off */}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden', borderRadius: supR - (pop ? 2 : 0), borderCurve: 'continuous' }, toon && { top: 14 }]}>
          <Sweep width={W - 32} />
        </View>
        <Ionicons name="heart-outline" size={22} color={supFg} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: supFg, fontSize: 15, fontWeight: '600' }}>{t('drawer.supportTitle')}</Text>
          <Text numberOfLines={1} style={{ color: supFg, fontSize: 12 }}>{t('drawer.sub.support')}</Text>
        </View>
      </Tap>
    </Animated.View>
  );

  const row = (key: string, label: string, value: string | null, run: () => void) => (
    <Pressable key={key} onPress={run} accessibilityRole="button" accessibilityLabel={value ? `${label}: ${value}` : label} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
      <Text numberOfLines={1} style={{ color: text, fontSize: 15, fontWeight: '500', flexShrink: 0 }}>{label}</Text>
      {value ? <Text numberOfLines={1} style={{ color: soft, fontSize: 15, flexShrink: 1 }}>{value}</Text> : <Ionicons name="chevron-forward" size={16} color={soft} />}
    </Pressable>
  );
  const listEl = (
    <Animated.View entering={fade()} style={{ paddingHorizontal: 4 }}>
      {row('country', t('country.short'), country || '—', () => setCountryOpen(true))}
{/* 23/12: no popup for two words, they stand in the row */}
      <View accessibilityRole="radiogroup" style={styles.row}>
        <Text numberOfLines={1} style={{ color: text, fontSize: 15, fontWeight: '500' }}>{t('settings.language')}</Text>
        <View style={{ flexDirection: 'row', gap: 18 }}>
          {LANGUAGES.map((l) => {
            const on = theme.language === l.id;
            return (
              <Pressable key={l.id} onPress={() => !on && (hapticTick(), setLanguage(l.id))} hitSlop={{ top: 12, bottom: 12, left: 9, right: 9 }} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={l.label}>
                <Text style={{ color: on ? text : soft, fontSize: 15, fontWeight: on ? '600' : '400' }}>{l.label}</Text>
                <View style={{ height: 2, borderRadius: 1, marginTop: 3, marginBottom: -5, backgroundColor: !on ? 'transparent' : dot || pop ? text : C.accent }} />
              </Pressable>
            );
          })}
        </View>
      </View>
      {row('settings', t('tab.settings'), null, go(() => push({ type: 'settings' })))}
    </Animated.View>
  );

  return (
    <Modal name="AccountDrawer" visible transparent animationType="none" statusBarTranslucent onRequestClose={() => close()} supportedOrientations={['portrait', 'landscape-left', 'landscape-right']}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        {/* the strip of the app left on screen: lightly dimmed, not blurred; tap to close. The swipe to the right works
            anywhere on screen, the strip and the left edge included */}
        <GestureDetector gesture={drag}>
        <View style={{ flex: 1 }}>
        {/* the dim over the app strip is drawn on the app itself (DrawerPush); here only the tap target */}
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel={t('common.cancel')} />
        <GlassNow>

          {/* content only: the panel's surface is behind the app (DrawerPush) */}
          <Animated.View style={[styles.panel, { width: W }, panelStyle]}>
            {land ? (
              // sideways: left = me, the two small tiles and the list; right = Collection, the tiles and Support
              <View style={{ flex: 1, flexDirection: 'row', paddingTop: insets.top + 14, paddingBottom: insets.bottom + 12, paddingLeft: 20, paddingRight: 16 + insets.right, gap: 16 }}>
                <View style={{ flex: 0.44, justifyContent: 'space-between', gap: GAP }}>
                  {meEl}
                  {minisEl}
                  {listEl}
                </View>
                <ScrollView bounces={false} overScrollMode="never" showsVerticalScrollIndicator={false} style={{ flex: 0.56, margin: -12 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: GAP, padding: 12 }}>
                  {collectionEl}
                  {gridEl}
                  {supportEl}
                </ScrollView>
              </View>
            ) : (
              // it fits every usual phone; a very short one can scroll to the last rows
              <ScrollView bounces={false} alwaysBounceVertical={false} overScrollMode="never" showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + (small ? 14 : 22), paddingBottom: insets.bottom + 14, paddingHorizontal: 16, gap: GAP, justifyContent: 'space-between' }}>
                <View style={{ gap: GAP + 4 }}>
                  {meEl}
                  {minisEl}
                </View>
                {collectionEl}
                {gridEl}
                {supportEl}
                {listEl}
              </ScrollView>
            )}
          </Animated.View>
        </GlassNow>
        </View>
        </GestureDetector>
        <CountryPicker visible={countryOpen} onClose={() => setCountryOpen(false)} />
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // straight left edge, no line: the rounded edge now belongs to the app strip beside it (20/12)
  panel: { position: 'absolute', top: 0, bottom: 0, right: 0, overflow: 'hidden' },
  me: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tile: { borderCurve: 'continuous', padding: 14, justifyContent: 'space-between' },
  mini: { height: 46, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12 },
  alert: { position: 'absolute', top: 9, right: 10, width: 7, height: 7, borderRadius: 4, backgroundColor: RED },
  support: { height: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, borderCurve: 'continuous' },
  row: { height: ROW_H, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
});
