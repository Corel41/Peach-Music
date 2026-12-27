// "Halo" player look (12/12, Tyson). Settings → Player → Halo. Upright only; sideways falls back to the classic player.
//  - the song title sits at the top centre; the cover is smaller than in the classic player and the time runs as a ring
//    around it (no time bar). Hold the ring and drag to seek
//  - no previous / play / next buttons: tap the cover to pause or play, the empty strip left of it for the previous song,
//    right of it for the next one
//  - one row under the cover: shuffle and repeat on the left, the artist in the middle, like and more on the right
//  - the lyrics fill the space below; volume sits at dock height with three buttons under it: lyrics, listening mode, queue
//  - the lyrics button slides the cover up beside the title, the lyrics take the whole middle, the volume and the three
//    buttons leave, and a minimise button appears bottom right. No previous / next in that state.
// Everything moves with one value lp (0 = player, 1 = lyrics) on the UI thread.
// Backgrounds the user picks (··· → Player background): the cover's colours, Dot, Material, Pop, black, white.
import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Image, Pressable, StatusBar, StyleSheet, View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Svg, { Circle, Defs, Path, Pattern, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '../components/vibrate';
import RNMaskedView from '@react-native-masked-view/masked-view';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '../components/T';
import { Tap } from '../components/Tap';
import { Slider } from '../components/Slider';
import { SmartImage } from '../components/Cover';
import { LyricsView } from '../components/LyricsView';
import { SpaceLyrics } from '../components/SpaceLyrics';
import { QueueSheet } from '../components/QueueSheet';
import { CloseZone, usePlayerActive } from '../components/PlayerTransition';
import { useSongMenu } from '../components/useSongMenu';
import { useActionSheet } from '../components/ActionSheet';
import { useSoundSheet } from '../components/SoundSheet';
import { useScreenSize } from '../components/ScreenSize';
import { useFxMode, useFxSpeed, useReverb } from '../player/fxEngine';
import { usePlayerPick, useProgress } from '../player/PlayerProvider';
import { useLyrics } from '../music/lyrics';
import { audio, musicSupported } from '../music/lazy';
import { useTheme } from '../theme/ThemeProvider';
import { useCoverTint } from '../theme/coverTint';
import { skinPalette } from '../theme/skin';
import { ACCENTS } from '../theme/accents';
import { useT } from '../i18n';
import type { HaloBg } from '../theme/types';

// The library's types do not match React 19 yet (same cast as in NowPlayingScreen)
const MaskedView = RNMaskedView as unknown as React.ComponentType<any>;

export const HALO_BGS: HaloBg[] = ['album', 'dot', 'material', 'pop', 'black', 'white'];

const MOVE = { duration: 520, easing: Easing.bezier(0.32, 0.72, 0, 1) };
const DOT_RED = '#D71921';
const POP_LIME = '#D4F25A';
const fmt = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

// ---- colours of one background
export type Pal = {
  bg: string;
  fg: string; // text and icons
  soft: string; // quieter text
  track: string; // the unplayed part of the ring and of the volume line
  ring: string; // the played part
  tonal: string; // round buttons
  on: string; // a control that is switched on
  light: boolean; // the background is light (dark status bar text, dark lyric ink)
  pop: boolean; // ink outlines and hard shadows
  head: string | null; // a knob at the end of the ring (Dot: red, Pop: lime)
  onBg: string; // a round button that is switched on
  onInk: string; // its glyph
  raise?: string; // Dot: buttons are raised off the page (the style's own shadow)
};
function usePal(kind: HaloBg, trackColor: string | undefined): Pal {
  const { theme } = useTheme();
  const tint = useCoverTint();
  return useMemo(() => {
    const darkBase = (bg: string): Pal => ({ bg, fg: '#FFFFFF', soft: 'rgba(255,255,255,0.66)', track: 'rgba(255,255,255,0.22)', ring: '#FFFFFF', tonal: 'rgba(255,255,255,0.14)', on: theme.style === 'minimal' ? '#FFFFFF' : theme.colors.accent, light: false, pop: false, head: null, onBg: '#FFFFFF', onInk: '#111111' });
    if (kind === 'black') return darkBase('#000000');
    if (kind === 'white') return { bg: '#FFFFFF', fg: '#111111', soft: 'rgba(17,17,17,0.6)', track: 'rgba(17,17,17,0.14)', ring: '#111111', tonal: 'rgba(17,17,17,0.07)', on: theme.colors.accentText, light: true, pop: false, head: null, onBg: '#111111', onInk: '#FFFFFF' };
    if (kind === 'dot') {
      const d = skinPalette('dot', theme.dot.dark, '');
      return { bg: d.colors.bg, fg: d.colors.text, soft: d.colors.textSecondary, track: d.look.dn, ring: d.colors.text, tonal: d.look.up, on: DOT_RED, light: !theme.dot.dark, pop: false, head: DOT_RED, onBg: d.look.up, onInk: DOT_RED, raise: d.look.upShadow };
    }
    if (kind === 'material') {
      const d = skinPalette('material', theme.material.dark, ACCENTS[theme.material.accent].dark.accent);
      return { bg: d.colors.bg, fg: d.colors.text, soft: d.colors.textSecondary, track: d.look.dn, ring: d.colors.accent, tonal: d.look.tonal, on: d.colors.accent, light: !theme.material.dark, pop: false, head: null, onBg: d.colors.accent, onInk: d.colors.onAccent };
    }
    if (kind === 'pop') {
      const dark = tint ? tint.pop.dark : false;
      const ink = dark ? '#FFFFFF' : '#111111';
      return { bg: tint?.pop.bg ?? '#A98BF5', fg: ink, soft: dark ? 'rgba(255,255,255,0.7)' : 'rgba(17,17,17,0.62)', track: '#FFFFFF', ring: '#111111', tonal: '#FFFFFF', on: POP_LIME, light: !dark, pop: true, head: POP_LIME, onBg: POP_LIME, onInk: '#111111' };
    }
    return darkBase(trackColor || '#1A1626');
  }, [kind, trackColor, theme.colors.accent, theme.colors.accentText, theme.dot.dark, theme.material.dark, theme.material.accent, tint]);
}

// ---- the ring: a rounded square of side s, inset o, corner radius r, drawn from the top centre, clockwise
function ringPath(s: number, o: number, r: number) {
  const a = o;
  const b = s - o;
  const m = s / 2;
  return `M${m} ${a}H${b - r}A${r} ${r} 0 0 1 ${b} ${a + r}V${b - r}A${r} ${r} 0 0 1 ${b - r} ${b}H${a + r}A${r} ${r} 0 0 1 ${a} ${b - r}V${a + r}A${r} ${r} 0 0 1 ${a + r} ${a}Z`;
}
const ringLength = (s: number, o: number, r: number) => 4 * (s - 2 * o - 2 * r) + 2 * Math.PI * r;
// The point at fraction f (0..1) of the ring
function ringPoint(f: number, s: number, o: number, r: number) {
  'worklet';
  const side = s - 2 * o - 2 * r; // a straight side
  const arc = (Math.PI * r) / 2;
  const total = 4 * side + 4 * arc;
  let d = Math.max(0, Math.min(1, f)) * total;
  const a = o;
  const b = s - o;
  // top, right half
  if (d <= side / 2) return { x: s / 2 + d, y: a };
  d -= side / 2;
  const corner = (cx: number, cy: number, from: number) => {
    const t = from + (d / arc) * (Math.PI / 2);
    return { x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) };
  };
  if (d <= arc) return corner(b - r, a + r, -Math.PI / 2);
  d -= arc;
  if (d <= side) return { x: b, y: a + r + d };
  d -= side;
  if (d <= arc) return corner(b - r, b - r, 0);
  d -= arc;
  if (d <= side) return { x: b - r - d, y: b };
  d -= side;
  if (d <= arc) return corner(a + r, b - r, Math.PI / 2);
  d -= arc;
  if (d <= side) return { x: a, y: b - r - d };
  d -= side;
  if (d <= arc) return corner(a + r, a + r, Math.PI);
  d -= arc;
  return { x: a + r + d, y: a };
}
// The fraction of the ring nearest to a touch at (x, y) inside the square of side s (corners treated as square)
export function ringFraction(x: number, y: number, s: number) {
  'worklet';
  const dx = x - s / 2;
  const dy = y - s / 2;
  const m = Math.max(Math.abs(dx), Math.abs(dy)) || 1;
  const px = dx / m;
  const py = dy / m;
  let d: number;
  if (py <= -0.999 && px >= 0) d = px;
  else if (px >= 0.999) d = 1 + (py + 1);
  else if (py >= 0.999) d = 3 + (1 - px);
  else if (px <= -0.999) d = 5 + (1 - py);
  else d = 7 + (px + 1);
  return Math.max(0, Math.min(1, d / 8));
}

// The drawing is larger than the ring by this much on every side: the knob at the ring's end reaches past the ring, and
// was cut off where it met the edge of the drawing (12/12)
const RING_PAD = 16;
const APath = Animated.createAnimatedComponent(Path);
const ACircle = Animated.createAnimatedComponent(Circle);

// The ring and the time under it. Only this part reads the playing time, so the screen itself does not redraw with it.
// corner: the ring's corner radius, when the look has its own (FramePlayer)
export const Ring = React.memo(function Ring({ size, pal, duration, scrub, corner }: { size: number; pal: Pal; duration: number; scrub: { value: number }; corner?: number }) {
  const progress = useProgress();
  const k = size / 236;
  const o = pal.pop ? 7 : 5;
  const r = corner ?? 34 * k;
  const w = pal.pop ? 8 : 4.5;
  const len = ringLength(size, o, r);
  const d = useMemo(() => ringPath(size, o, r), [size, o, r]);
  const pv = useSharedValue(duration > 0 ? Math.min(1, progress / duration) : 0);
  useEffect(() => {
    const v = duration > 0 ? Math.min(1, progress / duration) : 0;
    // a jump (new song, a seek) lands at once; normal playback glides to the next reading
    pv.value = Math.abs(v - pv.value) > 0.03 ? v : withTiming(v, { duration: 400, easing: Easing.linear });
  }, [progress, duration, pv]);
  const shown = (p: number, s: number) => {
    'worklet';
    return s >= 0 ? s : p;
  };
  const lineProps = useAnimatedProps(() => ({ strokeDashoffset: len * (1 - shown(pv.value, scrub.value)), strokeWidth: scrub.value >= 0 ? w + 3 : w }));
  const headProps = useAnimatedProps(() => {
    const p = ringPoint(shown(pv.value, scrub.value), size, o, r);
    return { cx: p.x, cy: p.y, r: scrub.value >= 0 ? (pal.pop ? 12 : 9) : pal.pop ? 10 : pal.head ? 6.5 : 0 };
  });
  return (
    <Svg width={size + 2 * RING_PAD} height={size + 2 * RING_PAD} viewBox={`${-RING_PAD} ${-RING_PAD} ${size + 2 * RING_PAD} ${size + 2 * RING_PAD}`} style={{ position: 'absolute', left: -RING_PAD, top: -RING_PAD }} pointerEvents="none">
      {pal.pop && <Path d={d} fill="none" stroke="#111111" strokeWidth={w + 5} />}
      <Path d={d} fill="none" stroke={pal.track} strokeWidth={w} />
      <APath d={d} fill="none" stroke={pal.ring} strokeLinecap={pal.pop ? 'butt' : 'round'} strokeDasharray={`${len} ${len}`} animatedProps={lineProps} />
      <ACircle fill={pal.head ?? pal.ring} stroke={pal.pop ? '#111111' : 'none'} strokeWidth={pal.pop ? 2.5 : 0} animatedProps={headProps} />
    </Svg>
  );
});
// While the ring is held, the time shows where the finger is (whole seconds; -1 = not seeking)
let scrubSec = -1;
const scrubSubs = new Set<() => void>();
export function setScrubSec(s: number) {
  if (s === scrubSec) return;
  scrubSec = s;
  scrubSubs.forEach((f) => f());
}
export const useScrubSec = () =>
  useSyncExternalStore(
    (f) => (scrubSubs.add(f), () => void scrubSubs.delete(f)),
    () => scrubSec
  );

const TimeText = React.memo(function TimeText({ duration, pal, style }: { duration: number; pal: Pal; style?: object }) {
  const playing = useProgress();
  const held = useScrubSec();
  const progress = held >= 0 ? held : playing;
  return (
    <Text style={[{ color: pal.soft, fontSize: 12.5, fontWeight: '600', fontVariant: ['tabular-nums'] }, style]}>
      {fmt(Math.min(progress, duration || progress))} / {fmt(duration)}
    </Text>
  );
});

const Volume = React.memo(function Volume({ pal }: { pal: Pal }) {
  const [vol, setVol] = useState(() => (musicSupported ? audio().getUserVolume() : 1));
  const onVolume = (v: number) => {
    setVol(v);
    if (musicSupported) audio().setUserVolume(v);
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Ionicons name="volume-low" size={18} color={pal.soft} />
      <View style={{ flex: 1 }}>
        <Slider value={vol} thickness={pal.pop ? 10 : 6} onChange={onVolume} fill={pal.ring} track={pal.track} />
      </View>
      <Ionicons name="volume-high" size={18} color={pal.soft} />
    </View>
  );
});

// A dot grid for the Dot background
function DotGrid({ color }: { color: string }) {
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <Pattern id="halo-dots" width={13} height={13} patternUnits="userSpaceOnUse">
          <Circle cx={2} cy={2} r={1.1} fill={color} />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#halo-dots)" />
    </Svg>
  );
}

export function HaloNowPlaying({
  onClose, lyricsIcon, queueIcon, shuffleIcon, repeatIcon,
}: {
  onClose: () => void;
  // the classic player's own glyphs, handed in by NowPlayingScreen so both players draw the same icons
  lyricsIcon: (color: string) => React.ReactNode;
  queueIcon: (color: string) => React.ReactNode;
  shuffleIcon: (color: string) => React.ReactNode;
  repeatIcon: (mode: 'off' | 'all' | 'one', color: string) => React.ReactNode;
}) {
  const { theme, setHaloBg, setLyricLook } = useTheme();
  const t = useT();
  const win = useScreenSize();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const active = usePlayerActive();
  const songMenu = useSongMenu();
  const sheet = useActionSheet();
  const pickFx = useSoundSheet();
  const fxMode = useFxMode();
  const fxSpeed = useFxSpeed();
  const reverb = useReverb();
  const fxOn = fxMode !== 'off' || fxSpeed !== 1 || reverb.on;
  const {
    track, isPlaying, duration, loading, togglePlay, next, prev, seekTo, shuffle, repeat, toggleShuffle, cycleRepeat, liked, toggleLike,
  } = usePlayerPick('track', 'isPlaying', 'duration', 'loading', 'togglePlay', 'next', 'prev', 'seekTo', 'shuffle', 'repeat', 'toggleShuffle', 'cycleRepeat', 'liked', 'toggleLike');
  const idle = track.id === 'none';
  const title = idle ? t('np.idleTitle') : track.title;
  const artist = idle ? t('np.idleArtist') : track.artist;
  const isLiked = liked.has(track.id);
  const kind: HaloBg = theme.player.haloBg ?? 'album';
  const [full, setFull] = useState(false);
  const lyr = useLyrics(track, active, duration);
  // Space lyrics (test): a starry sky with the words in it replaces the lyric list while the lyrics are full screen.
  // Needs timed lyrics; with reduced motion the normal list stays. The sky is dark, so the screen takes the black
  // background's colours while it shows
  const space = theme.player.lyricLook === 'space' && !reduced && lyr.status === 'done' && !!lyr.lyrics?.synced;
  const pal = usePal(space && full ? 'black' : kind, track.color);

  // ---- layout (all in points of this screen)
  const W = win.width;
  const H = win.height;
  const top = insets.top + 6;
  const HEAD = 44;
  const STAGE = Math.round(Math.min(W * 0.605, H * 0.3));
  const stageLeft = (W - STAGE) / 2;
  const stageTop = top + HEAD + 16;
  const timeTop = stageTop + STAGE + 8;
  const rowTop = timeTop + 30;
  const ROW = 44;
  const btnBottom = insets.bottom + 16;
  const BTN = 46;
  const volBottom = btnBottom + BTN + 18;
  const lyrTop0 = rowTop + ROW + 12; // lyrics as a preview
  const lyrBottom0 = H - (volBottom + 24 + 12);
  const SMALL = 54; // the cover beside the title
  const smallLeft = 16 + 40 + 8;
  const lyrTop1 = top + HEAD + 22; // lyrics full screen
  const lyrBottom1 = H - (btnBottom + BTN + 8);
  const lyrH = lyrBottom1 - lyrTop1;

  // ---- player ↔ lyrics
  const lp = useSharedValue(0);
  const setLyrics = useCallback(
    (on: boolean) => {
      setFull(on);
      lp.value = withTiming(on ? 1 : 0, reduced ? { duration: 1 } : MOVE);
    },
    [lp, reduced]
  );
  const [queueOpen, setQueueOpen] = useState(false);

  // ---- seek: hold the ring, then drag
  const scrub = useSharedValue(-1);
  const shownSec = useSharedValue(-1);
  const commitSeek = useCallback((v: number) => duration > 0 && seekTo(v * duration), [duration, seekTo]);
  const endScrub = useCallback(() => void setTimeout(() => setScrubSec(-1), 350), []);
  const buzz = useCallback(() => void Haptics.selectionAsync().catch(() => {}), []);
  const pan = usePanGesture({
    enabled: !full && !idle,
    activateAfterLongPress: 180,
    onActivate: (e) => {
      'worklet';
      scrub.value = ringFraction(e.x, e.y, STAGE);
      shownSec.value = Math.floor(scrub.value * duration);
      scheduleOnRN(setScrubSec, shownSec.value);
      scheduleOnRN(buzz);
    },
    onUpdate: (e) => {
      'worklet';
      if (scrub.value < 0) return;
      scrub.value = ringFraction(e.x, e.y, STAGE);
      const sec = Math.floor(scrub.value * duration);
      if (sec !== shownSec.value) {
        shownSec.value = sec;
        scheduleOnRN(setScrubSec, sec);
      }
    },
    onDeactivate: (e) => {
      'worklet';
      const v = scrub.value;
      if (v >= 0 && !e.canceled) scheduleOnRN(commitSeek, v);
    },
    onFinalize: () => {
      'worklet';
      scrub.value = -1;
      shownSec.value = -1;
      // a moment later, so the time does not flick back to the old spot before the seek lands
      scheduleOnRN(endScrub);
    },
  });
  const tap = useTapGesture({
    onDeactivate: (e) => {
      'worklet';
      if (!e.canceled) scheduleOnRN(togglePlay);
    },
  });
  const stageGesture = useCompetingGestures(pan, tap);

  // ---- what moves with lp
  const stageStyle = useAnimatedStyle(() => {
    const sc = interpolate(lp.value, [0, 1], [1, SMALL / STAGE]);
    return {
      transform: [
        { translateX: interpolate(lp.value, [0, 1], [0, smallLeft + SMALL / 2 - W / 2]) },
        { translateY: interpolate(lp.value, [0, 1], [0, top + HEAD / 2 - (stageTop + STAGE / 2)]) },
        { scale: sc },
      ],
    };
  });
  const out = useAnimatedStyle(() => ({ opacity: interpolate(lp.value, [0, 0.5], [1, 0], 'clamp'), transform: [{ translateY: -36 * lp.value }] }));
  const spaceA = useAnimatedStyle(() => ({ opacity: interpolate(lp.value, [0.2, 1], [0, 1], 'clamp') }));
  const listOut = useAnimatedStyle(() => ({ opacity: interpolate(lp.value, [0, 0.6], [1, 0], 'clamp') }));
  const titleA = useAnimatedStyle(() => ({ opacity: interpolate(lp.value, [0, 0.4], [1, 0], 'clamp') }));
  const titleB = useAnimatedStyle(() => ({ opacity: interpolate(lp.value, [0.5, 1], [0, 1], 'clamp'), transform: [{ translateX: (1 - lp.value) * 28 }] }));
  const down = useAnimatedStyle(() => ({ opacity: interpolate(lp.value, [0, 0.6], [1, 0], 'clamp'), transform: [{ translateY: 70 * lp.value }] }));
  const up = useAnimatedStyle(() => ({ opacity: interpolate(lp.value, [0.4, 1], [0, 1], 'clamp'), transform: [{ translateY: (1 - lp.value) * 28 }] }));
  // The lyrics box always has the full-screen size; a window over it grows from the preview area to the whole middle, and
  // the box slides so the line being sung stays in the middle of whatever is visible
  const lyrWindow = useAnimatedStyle(() => ({
    top: interpolate(lp.value, [0, 1], [lyrTop0, lyrTop1]),
    height: interpolate(lp.value, [0, 1], [Math.max(60, lyrBottom0 - lyrTop0), lyrH]),
  }));
  const lyrBox = useAnimatedStyle(() => {
    const winH = interpolate(lp.value, [0, 1], [Math.max(60, lyrBottom0 - lyrTop0), lyrH]);
    return { transform: [{ translateY: winH / 2 - lyrH / 2 }] };
  });

  // ---- pieces
  const edge = pal.pop ? { borderWidth: 2.5, borderColor: '#111111', boxShadow: '3px 3px 0px #111111' } : null;
  const iconInk = pal.pop ? '#111111' : pal.fg;
  // Dot: round buttons and tiles stand off the page with the style's own shadow
  const raised = pal.raise ? { boxShadow: pal.raise } : null;
  const tileBg = pal.pop ? { backgroundColor: '#FFFFFF' } : pal.raise ? { backgroundColor: pal.tonal } : null;
  const round = (child: React.ReactNode, onPress: () => void, label: string, on?: boolean) => (
    <Tap kind="button" radius={20} haptic="select" onPress={onPress} hitSlop={6} accessibilityLabel={label} style={[styles.round, { backgroundColor: on ? pal.onBg : pal.tonal }, raised, edge]}>
      {child}
    </Tap>
  );
  const onInk = (on: boolean) => (pal.pop ? '#111111' : on ? pal.onInk : pal.fg);
  const openBg = useCallback(() => {
    setTimeout(
      () =>
        sheet.openActions(
          { title: t('halo.bg'), icon: 'color-palette-outline' },
          HALO_BGS.map((b) => ({ label: t(`halo.bg.${b}` as never), icon: b === kind ? 'checkmark-circle' : 'ellipse-outline', on: b === kind, run: () => setHaloBg(b) }))
        ),
      260
    );
  }, [sheet, t, kind, setHaloBg]);
  const lyricsNode = useMemo(
    () => <LyricsView status={lyr.status} lyrics={lyr.lyrics} onSeek={seekTo} fade={false} ink={pal.light ? pal.fg : undefined} mark={pal.pop ? POP_LIME : undefined} />,
    [lyr.status, lyr.lyrics, seekTo, pal.light, pal.fg, pal.pop]
  );
  const smallThumb = track.thumb?.replace(/=(w\d+-h\d+|s\d+)/, '=w120-h120');

  return (
    <View style={{ flex: 1, backgroundColor: pal.bg }}>
      <StatusBar barStyle={pal.light ? 'dark-content' : 'light-content'} />
      {/* background */}
      {kind === 'album' && smallThumb ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Image source={{ uri: smallThumb }} blurRadius={70} resizeMode="cover" style={[StyleSheet.absoluteFill, { transform: [{ scale: 1.6 }] }]} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.38)' }]} />
        </View>
      ) : kind === 'dot' ? (
        <DotGrid color={pal.light ? 'rgba(0,0,0,0.13)' : 'rgba(255,255,255,0.13)'} />
      ) : null}

      {/* space lyrics: fades in over the background as the lyrics open */}
      {space && lyr.lyrics ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, spaceA]}>
          <SpaceLyrics lyrics={lyr.lyrics} active={full} width={W} height={H} />
        </Animated.View>
      ) : null}

      {/* top: close, the title (centred, or beside the small cover when the lyrics are open) */}
      <CloseZone>
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: top + HEAD + 8 }} />
      </CloseZone>
      <Tap kind="button" radius={20} onPress={onClose} hitSlop={10} accessibilityLabel={t('common.close')} style={[styles.close, { top: top + 2, backgroundColor: pal.pop ? '#FFFFFF' : pal.raise ? pal.tonal : 'transparent' }, raised, edge]}>
        <Ionicons name="chevron-down" size={24} color={iconInk} />
      </Tap>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 64, right: 64, top, height: HEAD, justifyContent: 'center' }, titleA]}>
        <Text numberOfLines={1} style={{ color: pal.fg, fontSize: 18, fontWeight: '700', textAlign: 'center' }}>{title}</Text>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: smallLeft + SMALL + 10, right: 16, top, height: HEAD, justifyContent: 'center' }, titleB]}>
        <Text numberOfLines={1} style={{ color: pal.fg, fontSize: 17, fontWeight: '700' }}>{title}</Text>
        <Text numberOfLines={1} style={{ color: pal.soft, fontSize: 13, fontWeight: '600', marginTop: 1 }}>{artist}</Text>
      </Animated.View>

      {/* previous / next: the empty strips beside the cover (not while the lyrics are open) */}
      {!full && (
        <>
          <Pressable onPress={prev} accessibilityLabel={t('halo.prev')} style={{ position: 'absolute', left: 0, top: stageTop, width: stageLeft - 4, height: STAGE }} />
          <Pressable onPress={next} accessibilityLabel={t('halo.next')} style={{ position: 'absolute', right: 0, top: stageTop, width: stageLeft - 4, height: STAGE }} />
        </>
      )}

      {/* the cover and its ring */}
      <GestureDetector gesture={stageGesture}>
        <Animated.View collapsable={false} accessibilityRole="button" accessibilityLabel={isPlaying ? t('halo.pause') : t('halo.play')} style={[{ position: 'absolute', left: stageLeft, top: stageTop, width: STAGE, height: STAGE }, stageStyle]}>
          <View style={[{ position: 'absolute', left: STAGE * 0.06, top: STAGE * 0.06, right: STAGE * 0.06, bottom: STAGE * 0.06, borderRadius: STAGE * (pal.pop ? 0.07 : 0.1), borderCurve: 'continuous', overflow: 'hidden', backgroundColor: track.color || '#333' }, pal.pop && { borderWidth: 3, borderColor: '#111111' }]}>
            {!!track.thumb && <SmartImage url={track.thumb} size={600} style={StyleSheet.absoluteFill} />}
            {(!isPlaying || loading) && !idle && (
              <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.28)' }]}>
                {loading ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="play" size={STAGE * 0.24} color="#FFFFFF" />}
              </View>
            )}
          </View>
          <Ring size={STAGE} pal={pal} duration={duration} scrub={scrub} />
        </Animated.View>
      </GestureDetector>

      {/* time, then the row: shuffle + repeat · artist · like + more */}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top: timeTop, alignItems: 'center' }, out]}>
        <TimeText duration={duration} pal={pal} />
      </Animated.View>
      <Animated.View pointerEvents={full ? 'none' : 'auto'} style={[{ position: 'absolute', left: 22, right: 22, top: rowTop, height: ROW, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, out]}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {round(shuffleIcon(onInk(shuffle)), toggleShuffle, t('halo.shuffle'), shuffle)}
          {round(repeatIcon(repeat, onInk(repeat !== 'off')), cycleRepeat, t('halo.repeat'), repeat !== 'off')}
        </View>
        <Text numberOfLines={1} style={{ position: 'absolute', left: 104, right: 104, textAlign: 'center', color: pal.fg, fontSize: 16, fontWeight: '600', opacity: 0.9 }}>{artist}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {round(<Ionicons name={isLiked ? 'heart' : 'heart-outline'} size={20} color={onInk(isLiked)} />, () => !idle && toggleLike(track.id), t('halo.like'), isLiked)}
          {round(<Ionicons name="ellipsis-horizontal" size={20} color={iconInk} />, () => !idle && songMenu(track, [{ label: t('halo.bg'), icon: 'color-palette-outline', run: openBg }, { label: t(theme.player.lyricLook === 'space' ? 'halo.spaceOff' : 'halo.space'), icon: 'planet-outline', run: () => setLyricLook(theme.player.lyricLook === 'space' ? 'glow' : 'space') }]), t('halo.more'))}
        </View>
      </Animated.View>

      {/* lyrics: a window that grows from the preview to the whole middle */}
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, overflow: 'hidden' }, lyrWindow]}>
        {/* the top and bottom edges of the window fade out, whatever its size is at the moment */}
        <MaskedView style={{ flex: 1 }} maskElement={<LinearGradient colors={['transparent', '#000000', '#000000', 'transparent']} locations={[0, 0.16, 0.84, 1]} style={{ flex: 1 }} />}>
          <Animated.View style={[{ position: 'absolute', left: 14, right: 14, top: 0, height: lyrH }, lyrBox, space ? listOut : null]}>{lyricsNode}</Animated.View>
        </MaskedView>
      </Animated.View>

      {/* bottom: volume at dock height, then lyrics · listening mode · queue */}
      <Animated.View pointerEvents={full ? 'none' : 'auto'} style={[{ position: 'absolute', left: 26, right: 26, bottom: volBottom }, down]}>
        <Volume pal={pal} />
      </Animated.View>
      <Animated.View pointerEvents={full ? 'none' : 'auto'} style={[{ position: 'absolute', left: 44, right: 44, bottom: btnBottom, height: BTN, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, down]}>
        <Tap kind="button" radius={16} haptic="select" onPress={() => setLyrics(true)} hitSlop={8} accessibilityLabel={t('halo.lyrics')} style={[styles.tile, tileBg, raised, edge]}>
          {lyricsIcon(iconInk)}
        </Tap>
        <Tap kind="button" radius={16} onPress={pickFx} hitSlop={8} accessibilityLabel={t('halo.sound')} style={[styles.tile, tileBg, pal.pop && fxOn && { backgroundColor: POP_LIME }, raised, edge]}>
          <Ionicons name={fxOn ? 'headset' : 'headset-outline'} size={23} color={pal.pop ? '#111111' : fxOn ? pal.on : pal.fg} />
        </Tap>
        <Tap kind="button" radius={16} onPress={() => setQueueOpen(true)} hitSlop={8} accessibilityLabel={t('halo.queue')} style={[styles.tile, tileBg, raised, edge]}>
          {queueIcon(iconInk)}
        </Tap>
      </Animated.View>

      {/* lyrics full screen: the time bottom left, minimise bottom right */}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 26, bottom: btnBottom + 14 }, up]}>
        <TimeText duration={duration} pal={pal} style={{ fontSize: 13.5 }} />
      </Animated.View>
      <Animated.View pointerEvents={full ? 'auto' : 'none'} style={[{ position: 'absolute', right: 22, bottom: btnBottom }, up]}>
        <Tap kind="button" radius={16} haptic="select" onPress={() => setLyrics(false)} hitSlop={10} accessibilityLabel={t('halo.minimise')} style={[styles.tile, tileBg, raised, edge]}>
          <Svg width={26} height={26} viewBox="0 0 24 24">
            <Path d="M10 4v6H4M14 20v-6h6" fill="none" stroke={iconInk} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </Tap>
      </Animated.View>

      <QueueSheet visible={queueOpen} onClose={() => setQueueOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  close: { position: 'absolute', left: 16, width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  tile: { width: 54, height: 46, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
