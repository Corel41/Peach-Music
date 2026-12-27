// "Frame" player look (22/12, Tyson; approved mock: player-khung-vuong-4, play button A). Lab only.
//  - the artist at the very top, between close and like; the cover in a rounded square with the time running round it
//    (drag the line to seek); the song's name under it
//  - below, the lyrics from the left edge on, and on the right, top to bottom, shuffle, previous, play, next, repeat, with a
//    thin volume bar at the screen's edge beside them (23/12, Tyson: it stood on the left, four times as wide). A small pill under them: lyrics (opens and closes them), audio mode, queue
//  - tapping the lyrics opens them: the cover shrinks into the top left corner with the artist and, under it, the song's name
//    beside it, the words take its place up to the header. Tapping the cover (or the two corner
//    brackets) runs the same way back. One value does it all on the UI thread: lp, 0 = player, 1 = lyrics
//  - sideways (23/12, approved mock 1): the frame on the left, then the names over the lyrics with the pill under them,
//    and the buttons and the volume at the right thumb as upright. A title too long for one line gets two smaller ones. Lyrics open the same way
//  - a song without lyrics shows the next songs in the queue in the middle instead
//  - the background is a gradient of the cover's own colours. The strongest one fills the screen and darkens downwards; the
//    others only glow from the sides, each as strongly as it is present in the picture (equal shares turned blue covers brown)
//  - buttons are see-through white. That looks the same as frosted glass here, because the background is already smooth, and
//    costs nothing to draw. Only play has a solid colour, the cover's accent, the same as the time line
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../components/T';
import { DOTS, PlayerDots } from '../components/MoreDots';
import { Tap } from '../components/Tap';
import { SmartImage } from '../components/Cover';
import { LyricsView } from '../components/LyricsView';
import { PlayPauseGlyph, SkipGlyph } from '../components/PlayerIcons';
import { QueueSheet } from '../components/QueueSheet';
import { useSoundSheet } from '../components/SoundSheet';
import { useScreenSize } from '../components/ScreenSize';
import { CloseZone, usePlayerActive } from '../components/PlayerTransition';
import { hapticTick } from '../components/haptics';
import { useFxMode, useFxSpeed, useReverb } from '../player/fxEngine';
import { usePlayerPick, useProgress } from '../player/PlayerProvider';
import { useLyrics } from '../music/lyrics';
import { audio, musicSupported } from '../music/lazy';
import { useCoverGradient, type CoverGradient } from '../theme/coverGradient';
import { useT } from '../i18n';
import { Ring, ringFraction, setScrubSec, useScrubSec, type Pal } from './HaloPlayer';

const GLASS = 'rgba(255,255,255,0.17)';
const SOFT = 'rgba(255,255,255,0.72)';
const ON = 'rgba(255,255,255,0.92)'; // shuffle / repeat switched on
const EASY = { duration: 450 };
const MOVE = { duration: 520, easing: Easing.bezier(0.32, 0.72, 0, 1) };
const SMALL = 56; // the cover in the corner
const fmt = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

// ---- colours
type Hsl = [number, number, number];
const toHsl = ([r, g, b]: number[]): Hsl => {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) * 60 : max === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60;
  return [h, l > 0.5 ? d / (2 - max - min) : d / (max + min), l];
};
const toRgb = ([h, s, l]: Hsl) => {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + (((h % 360) + 360) % 360) / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
};
const css = (c: Hsl) => `rgb(${toRgb(c).map((v) => Math.round(v * 255)).join(',')})`;
const lum = (c: Hsl) => {
  const [r, g, b] = toRgb(c).map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// White words lie on it: a bright yellow or mint is taken down until they read well
const tame = (c: Hsl): Hsl => {
  let [h, s, l] = c;
  while (l > 0.12 && lum([h, s, l]) > 0.24) l -= 0.02;
  return [h, s, l];
};
type Scene = { top: string; deep: string; end: string; side: string; sideA: number; third: string; thirdA: number; accent: string; ink: string };
function sceneOf(g: CoverGradient | null): Scene {
  const rgb = g?.rgb ?? [[0.2, 0.2, 0.26]];
  const share = g?.share ?? [];
  const [h, s, l] = toHsl(rgb[0]);
  const at = (i: number, turn: number, rest: number): [string, number] =>
    i < share.length ? [css(tame(toHsl(rgb[i]))), Math.min(0.92, Math.max(0.3, share[i] * 3))] : [css(tame([h + turn, s, 0.4])), rest];
  const [side, sideA] = at(1, 28, 0.55);
  const [third, thirdA] = at(2, -24, 0.45);
  const accent = g?.accent ?? 'rgb(236,234,228)';
  const ah = toHsl((accent.match(/[\d.]+/g) ?? ['236', '234', '228']).slice(0, 3).map((v) => Number(v) / 255));
  return {
    top: css(tame([h, s, Math.min(0.46, Math.max(0.3, l * 1.12))])),
    deep: css([h, Math.min(s, 0.7), 0.15]),
    end: css([h, Math.min(s, 0.7), 0.075]),
    side, sideA, third, thirdA, accent,
    ink: css([ah[0], ah[1] * 0.8, 0.13]),
  };
}

const Backdrop = React.memo(function Backdrop({ scene: c, W, H, id }: { scene: Scene; W: number; H: number; id: string }) {
  const glow = (name: string, cx: number, cy: number, color: string, a: number) => (
    <RadialGradient id={`${id}-${name}`} gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r={W * 0.88}>
      <Stop offset="0" stopColor={color} stopOpacity={a} />
      <Stop offset="0.48" stopColor={color} stopOpacity={a * 0.45} />
      <Stop offset="1" stopColor={color} stopOpacity={0} />
    </RadialGradient>
  );
  return (
    <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id={`${id}-base`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c.top} />
          <Stop offset="0.26" stopColor={c.top} />
          <Stop offset="0.72" stopColor={c.deep} />
          <Stop offset="1" stopColor={c.end} />
        </LinearGradient>
        {glow('side', W, H * 0.3, c.side, c.sideA)}
        {glow('third', 0, H * 0.58, c.third, c.thirdA)}
      </Defs>
      <Rect width={W} height={H} fill={`url(#${id}-base)`} />
      <Rect width={W} height={H} fill={`url(#${id}-third)`} />
      <Rect width={W} height={H} fill={`url(#${id}-side)`} />
    </Svg>
  );
});

// The two times under the frame. Only this reads the playing time, so the screen does not redraw with it
const Times = React.memo(function Times({ duration }: { duration: number }) {
  const playing = useProgress();
  const held = useScrubSec();
  const now = held >= 0 ? held : playing;
  return (
    <>
      <Text style={styles.time}>{fmt(duration ? Math.min(now, duration) : now)}</Text>
      <Text style={styles.time}>{fmt(duration)}</Text>
    </>
  );
});

// The standing volume bar. It moves with the finger from where it is (as in the iPhone's Control Centre): touching it low
// or high never makes the sound jump
// width = what is seen, touch = what the finger gets
function VolumeBar({ width, height, touch }: { width: number; height: number; touch: number }) {
  const [vol, setVol] = useState(() => (musicSupported ? audio().getUserVolume() : 0.64));
  const v = useSharedValue(vol);
  const from = useSharedValue(vol);
  const apply = useCallback((x: number) => {
    setVol(x);
    if (musicSupported) audio().setUserVolume(x);
  }, []);
  const step = (d: number) => {
    const x = Math.min(1, Math.max(0, vol + d));
    v.value = x;
    apply(x);
  };
  const pan = usePanGesture({
    minDistance: 3,
    onActivate: () => {
      'worklet';
      from.value = v.value;
    },
    onUpdate: (e) => {
      'worklet';
      const x = Math.min(1, Math.max(0, from.value - e.translationY / height));
      if ((x === 0 || x === 1) && x !== v.value) scheduleOnRN(hapticTick);
      v.value = x;
      scheduleOnRN(apply, x);
    },
  });
  const fill = useAnimatedStyle(() => ({ transform: [{ translateY: height * (1 - v.value) }] }));
  const left = (touch - width) / 2;
  return (
    <GestureDetector gesture={pan}>
      <View
        collapsable={false}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Volume"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(vol * 100) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 0.1 : -0.1)}
        style={{ width: touch, height: height + ICON }}
      >
        <View style={{ position: 'absolute', left, top: 0, width, height, borderRadius: width / 2, overflow: 'hidden', backgroundColor: GLASS }}>
          <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, height, backgroundColor: 'rgba(255,255,255,0.62)' }, fill]} />
        </View>
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' }}>
          <Ionicons name={vol === 0 ? 'volume-mute' : vol < 0.5 ? 'volume-low' : 'volume-high'} size={14} color={SOFT} />
        </View>
      </View>
    </GestureDetector>
  );
}
const ICON = 21; // the speaker under the bar, with its gap

// Does the name fit on one line? A guess from its letters (Chinese, Japanese and Korean ones are twice as wide), so the
// size is right from the first frame
export const lineWidth = (t: string, size: number) => {
  let w = 0;
  for (const ch of t) w += ch > '\u2e7f' ? 1 : /[A-Z0-9MWmw]/.test(ch) ? 0.66 : /[ iljtfr.,:;'|()\-]/.test(ch) ? 0.32 : 0.54;
  return w * size;
};

export function FrameNowPlaying({
  onClose, lyricsIcon, queueIcon, shuffleIcon, repeatIcon,
}: {
  onClose: () => void;
  // the classic player's own glyphs, handed in by NowPlayingScreen so every player draws the same icons
  lyricsIcon: (color: string) => React.ReactNode;
  queueIcon: (color: string) => React.ReactNode;
  shuffleIcon: (color: string) => React.ReactNode;
  repeatIcon: (mode: 'off' | 'all' | 'one', color: string) => React.ReactNode;
}) {
  const t = useT();
  const { width: W, height: H } = useScreenSize();
  const insets = useSafeAreaInsets();
  const active = usePlayerActive();
  const pickFx = useSoundSheet();
  const fxMode = useFxMode();
  const fxSpeed = useFxSpeed();
  const reverb = useReverb();
  const fxOn = fxMode !== 'off' || fxSpeed !== 1 || reverb.on;
  const { track, isPlaying, duration, loading, togglePlay, next, prev, seekTo, shuffle, repeat, toggleShuffle, cycleRepeat, liked, toggleLike, queue, index, jumpTo } = usePlayerPick(
    'track', 'isPlaying', 'duration', 'loading', 'togglePlay', 'next', 'prev', 'seekTo', 'shuffle', 'repeat', 'toggleShuffle', 'cycleRepeat', 'liked', 'toggleLike', 'queue', 'index', 'jumpTo'
  );
  const idle = track.id === 'none';
  const title = idle ? t('np.idleTitle') : track.title;
  const artist = idle ? t('np.idleArtist') : track.artist;
  const isLiked = liked.has(track.id);
  const [queueOpen, setQueueOpen] = useState(false);
  const reduced = useReducedMotion();
  const [full, setFull] = useState(false); // the lyrics are open
  const [words, setWords] = useState(false); // the large lyrics exist (kept until the way back has ended)
  const lp = useSharedValue(0);
  const lyr = useLyrics(track, active, duration);

  // ---- colours: the new song's fade in over the old one's
  const grad = useCoverGradient(track.thumb?.replace(/=(w\d+-h\d+|s\d+)/, '=w120-h120'));
  const scene = useMemo(() => sceneOf(grad), [grad]);
  const [layers, setLayers] = useState([{ id: 0, scene }]);
  useEffect(() => {
    setLayers((a) => (a[a.length - 1].scene === scene ? a : [a[a.length - 1], { id: a[a.length - 1].id + 1, scene }]));
  }, [scene]);
  const pal = useMemo<Pal>(
    () => ({ bg: scene.top, fg: '#FFFFFF', soft: SOFT, track: 'rgba(255,255,255,0.24)', ring: scene.accent, tonal: GLASS, on: scene.accent, light: false, pop: false, head: scene.accent, onBg: ON, onInk: scene.deep }),
    [scene]
  );

  // ---- layout: the pill and the columns are placed from the bottom, the frame takes what is left above them
  const land = W > H;
  const IN = 18; // from the line's outer edge to the cover
  const VOL = 9;
  const COL = land ? 62 : Math.round(Math.min(68, W * 0.165));
  const EDGE = land ? Math.max(insets.left, 8) + 12 : 20; // left
  const VOLR = land ? Math.max(insets.right, 8) + 4 : 13; // the volume's distance from the right edge
  const EDGER = VOLR + VOL + 11; // the buttons'
  const TOUCH = VOL + 22;
  const PILL = land ? 46 : 52;
  // sideways: what is free between the top and the home bar
  const freeTop = Math.max(insets.top, 10);
  const freeEnd = H - Math.max(insets.bottom, 12);
  const k = land ? Math.min(1.16, Math.max(0.8, (freeEnd - freeTop - 20) / 312)) : Math.min(1.16, Math.max(0.82, (H - insets.top - insets.bottom) / 734));
  const pillTop = land ? freeEnd - PILL : H - Math.max(insets.bottom + 8, 16) - PILL;
  const colH = Math.round(272 * k);
  const colTop = land ? Math.round(freeTop + (freeEnd - freeTop - colH) / 2) : pillTop - 16 - colH;
  const headTop = land ? freeTop - 2 : insets.top + 4;
  const under = 82; // the times, the name and the gaps round them
  const room = colTop - (headTop + 44 + 8) - under;
  const S = land ? Math.round(Math.min(freeEnd - freeTop - 36, W * 0.33)) : Math.round(Math.min(W * 0.74, room));
  const stageX = land ? EDGE : (W - S) / 2;
  const stageTop = land ? Math.round(freeTop + (freeEnd - freeTop - S - 22) / 2) : headTop + 44 + 8 + Math.max(0, (room - S) / 2);
  const corner = Math.round(S * 0.17);
  // the small lyrics' box, and how far the lyrics reach to the right
  const wordsLeft = land ? stageX + S + 28 : EDGE + 4;
  const wordsRight = EDGER + COL + (land ? 18 : 14);
  const nameW = land ? W - wordsLeft - wordsRight - 88 : W - 56;
  const long = lineWidth(title, land ? 23 : 26) > nameW * 1.08;
  const twoLines = land ? 17 : 20; // the size on two lines, smaller again when even those would not hold the name
  const longSize = lineWidth(title, twoLines) > nameW * 1.85 ? twoLines - (land ? 2.5 : 4) : twoLines;
  const longBeside = lineWidth(title, 18) > W - EDGE - SMALL - 12 - (land ? wordsRight + 88 : 100);
  const wordsTop = land ? headTop + (long ? 72 : 62) : colTop;
  const wordsH = land ? pillTop - 10 - wordsTop : colH;

  // ---- seek: drag the line round the cover, or tap it
  const scrub = useSharedValue(-1);
  const sec = useSharedValue(-1);
  const BAND = 14; // the touch area reaches this far outside the line
  const commit = useCallback((f: number) => {
    seekTo(f * duration);
    setTimeout(() => setScrubSec(-1), 350); // the player's clock needs a moment; without it the number flicks back
  }, [duration, seekTo]);
  const cancel = useCallback(() => setScrubSec(-1), []);
  const seek = usePanGesture({
    enabled: !idle && duration > 0 && !full,
    minDistance: 2,
    onActivate: (e) => {
      'worklet';
      scrub.value = ringFraction(e.x - BAND, e.y - BAND, S);
      scheduleOnRN(hapticTick);
    },
    onUpdate: (e) => {
      'worklet';
      const f = ringFraction(e.x - BAND, e.y - BAND, S);
      // past the top the line would jump from the end to the start: it waits there instead
      if (Math.abs(f - scrub.value) > 0.5) return;
      scrub.value = f;
      const x = Math.floor(f * duration);
      if (x !== sec.value) {
        sec.value = x;
        scheduleOnRN(setScrubSec, x);
      }
    },
    onDeactivate: (e) => {
      'worklet';
      if (scrub.value >= 0 && !e.canceled) scheduleOnRN(commit, scrub.value);
      else scheduleOnRN(cancel);
    },
    onFinalize: () => {
      'worklet';
      scrub.value = -1;
      sec.value = -1;
    },
  });

  // ---- player ↔ lyrics
  const open = useCallback(
    (on: boolean) => {
      // the move starts before React builds the large lyrics, so it never waits for them
      lp.value = withTiming(on ? 1 : 0, reduced ? { duration: 1 } : MOVE);
      setFull(on);
      if (on) setWords(true);
    },
    [lp, reduced]
  );
  useEffect(() => {
    if (full || !words) return;
    const id = setTimeout(() => setWords(false), MOVE.duration + 60);
    return () => clearTimeout(id);
  }, [full, words]);
  // the player was closed, or the next song has no lyrics: back to the cover
  const gone = !active || (lyr.status === 'done' && !lyr.lyrics);
  useEffect(() => {
    if (gone && full) open(false);
  }, [gone, full, open]);
  const C = S - IN * 2; // the cover's side
  const cornerTop = land ? headTop : headTop + (44 - SMALL) / 2; // in line with the heart
  const coverMove = useAnimatedStyle(() => {
    const z = interpolate(lp.value, [0, 1], [1, SMALL / C]);
    return {
      borderRadius: interpolate(lp.value, [0, 1], [corner - 5, (14 * C) / SMALL]),
      transform: [
        { translateX: (EDGE + SMALL / 2 - (stageX + S / 2)) * lp.value },
        { translateY: (cornerTop + SMALL / 2 - (stageTop + S / 2)) * lp.value },
        { scale: z },
      ],
    };
  });
  const early = useAnimatedStyle(() => ({ opacity: interpolate(lp.value, [0, 0.35], [1, 0], 'clamp') })); // the line, the times, the close arrow
  const nameOut = useAnimatedStyle(() => ({ opacity: interpolate(lp.value, [0, 0.4], [1, 0], 'clamp'), transform: [{ translateX: land ? -60 * lp.value : 0 }, { translateY: land ? 0 : -70 * lp.value }, { scale: land ? 1 : 1 - 0.2 * lp.value }] }));
  const late = useAnimatedStyle(() => ({ opacity: interpolate(lp.value, [0.8, 1], [0, 1], 'clamp') })); // the brackets
  // the name rides on the cover's right edge all the way, so the two never cross
  const rideX = stageX + S / 2 + C / 2 - EDGE - SMALL;
  const rideY = stageTop + S / 2 - cornerTop - SMALL / 2;
  const nameIn = useAnimatedStyle(() => ({ opacity: interpolate(lp.value, [0.62, 0.96], [0, 1], 'clamp'), transform: [{ translateX: rideX * (1 - lp.value) }, { translateY: rideY * (1 - lp.value) }] }));
  // the small words grow towards the large ones as they fade, the large ones come from the small size
  const fullTop = cornerTop + SMALL + 12;
  const fullH = land ? wordsTop + wordsH - fullTop : colTop + colH - fullTop;
  const lift = (fullTop + fullH / 2 - (wordsTop + wordsH / 2)); // between the middles of the two lyric boxes
  const smallWords = useAnimatedStyle(() => ({ opacity: interpolate(lp.value, [0, 0.4], [1, 0], 'clamp'), transform: [{ translateX: -44 * lp.value }, { translateY: lift * lp.value }, { scale: 1 + 0.2 * lp.value }] }));
  const largeWords = useAnimatedStyle(() => ({ opacity: interpolate(lp.value, [0.35, 0.85], [0, 1], 'clamp'), transform: [{ translateX: 44 * (1 - lp.value) }, { translateY: -lift * (1 - lp.value) }, { scale: 0.82 + 0.18 * lp.value }] }));

  const bigLyrics = useMemo(() => <LyricsView status={lyr.status} lyrics={lyr.lyrics} onSeek={seekTo} scale={(land ? 0.86 : 0.8) * Math.min(1.12, k)} fadeStops={[0.12, 0.88]} />, [lyr.status, lyr.lyrics, seekTo, k]);
  const lyrics = useMemo(() => <LyricsView status={lyr.status} lyrics={lyr.lyrics} onSeek={seekTo} scale={0.63 * Math.min(1.08, k)} fadeStops={[0.2, 0.8]} />, [lyr.status, lyr.lyrics, seekTo, k]);
  const noWords = lyr.status === 'done' && !lyr.lyrics;
  const rest = useMemo(() => (noWords ? queue.slice(index + 1, index + 13) : []), [noWords, queue, index]);

  const tile = (label: string, h: number, onPress: () => void, child: React.ReactNode, on?: boolean) => (
    <Tap kind="button" radius={h * 0.36} haptic="light" onPress={onPress} hitSlop={3} accessibilityLabel={label} accessibilityState={on == null ? undefined : { selected: on }} style={[styles.mid, { width: COL, height: Math.round(h * k), borderRadius: Math.round(h * 0.36), backgroundColor: on ? ON : GLASS }]}>
      {child}
    </Tap>
  );
  const small = (label: string, onPress: () => void, child: React.ReactNode) => (
    <Tap kind="button" radius={PILL / 2} haptic="select" onPress={onPress} accessibilityLabel={label} style={[styles.mid, { width: 54, height: PILL }]}>
      {child}
    </Tap>
  );

  const arrow = (
    <Animated.View pointerEvents={full ? 'none' : 'auto'} style={early}>
      <Tap kind="button" radius={22} onPress={onClose} accessibilityLabel={t('common.close')} style={styles.corner}>
        <Ionicons name="chevron-down" size={26} color="#FFFFFF" />
      </Tap>
    </Animated.View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: scene.deep, overflow: 'hidden' }}>
      {active ? <StatusBar barStyle="light-content" /> : null}
      {layers.map((l, i) => (
        <Animated.View key={l.id} entering={i ? FadeIn.duration(EASY.duration) : undefined} pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Backdrop id={`frame${l.id}`} scene={l.scene} W={W} H={H} />
        </Animated.View>
      ))}
      {/* Pull down anywhere to close (Tyson 23/12): this zone lies under everything, and the buttons have zones of their own,
          so a pull may start on them too. Left out: the lyrics, the time line, and the volume, which is itself pulled up and down */}
      <CloseZone>
        <View collapsable={false} style={StyleSheet.absoluteFill} />
      </CloseZone>

      <CloseZone>
        <View collapsable={false} style={[styles.head, land ? { left: wordsLeft, right: wordsRight - 8, top: headTop } : { top: headTop }]}>
          {land ? null : arrow}
          <Animated.View pointerEvents="none" style={[{ flex: 1, paddingLeft: land ? 0 : DOTS }, early]}>
            {land ? null : <Text numberOfLines={1} style={styles.artist}>{artist}</Text>}
          </Animated.View>
          {land ? arrow : null}
          <Animated.View pointerEvents={full ? 'none' : 'auto'} accessibilityElementsHidden={full} style={early}>
            <PlayerDots track={track} glyph={24} />
          </Animated.View>
          <Tap kind="button" radius={22} haptic="light" onPress={() => !idle && toggleLike(track.id)} accessibilityLabel="Like" accessibilityState={{ selected: isLiked }} style={styles.corner}>
            <Ionicons name={isLiked ? 'heart' : 'heart-outline'} size={26} color={isLiked ? scene.accent : '#FFFFFF'} />
          </Tap>
        </View>
      </CloseZone>
      {/* beside the small cover: the artist, the song's name under it, and the brackets that bring the cover back */}
      <CloseZone>
        <Animated.View collapsable={false} pointerEvents={full ? 'auto' : 'none'} accessibilityElementsHidden={!full} importantForAccessibility={full ? 'auto' : 'no-hide-descendants'} style={[styles.beside, { left: EDGE + SMALL + 12, right: land ? wordsRight + 88 : 12 + 88, top: cornerTop, height: SMALL }, nameIn]}>
          <Pressable onPress={() => open(false)} style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: SOFT, fontSize: 14, fontWeight: '500' }}>{artist}</Text>
            <Text numberOfLines={longBeside ? 2 : 1} style={{ color: '#FFFFFF', fontSize: longBeside ? 14.5 : 18, lineHeight: longBeside ? 18 : undefined, fontWeight: '700', marginTop: 1 }}>{title}</Text>
          </Pressable>
        </Animated.View>
      </CloseZone>
      <Animated.View pointerEvents={full ? 'auto' : 'none'} accessibilityElementsHidden={!full} importantForAccessibility={full ? 'auto' : 'no-hide-descendants'} style={[{ position: 'absolute', right: land ? wordsRight + 36 : 12 + 44, top: headTop }, late]}>
        <Tap kind="button" radius={22} onPress={() => open(false)} accessibilityLabel={t('player.coverBack')} style={styles.corner}>
          <Ionicons name="contract" size={21} color="#FFFFFF" />
        </Tap>
      </Animated.View>

      {/* the line's touch band lies under the cover, so only the edge seeks and the cover still closes the player */}
      <GestureDetector gesture={seek}>
        <View collapsable={false} style={{ position: 'absolute', left: stageX - BAND, top: stageTop - BAND, width: S + BAND * 2, height: S + BAND * 2 }}>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: BAND, top: BAND, width: S, height: S }, early]}>
            <Ring size={S} pal={pal} duration={duration} scrub={scrub} corner={corner} />
          </Animated.View>
        </View>
      </GestureDetector>
      <CloseZone>
        <Animated.View collapsable={false} style={[{ position: 'absolute', left: stageX + IN, top: stageTop + IN, width: C, height: C, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: 'rgba(0,0,0,0.2)' }, coverMove]}>
          <Pressable disabled={!full} onPress={() => open(false)} accessibilityLabel={full ? t('player.coverBack') : undefined} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            {track.thumb ? <View pointerEvents="none" style={StyleSheet.absoluteFill}><SmartImage url={track.thumb} size={Math.round(S * 3)} style={StyleSheet.absoluteFill} /></View> : <Ionicons name="musical-notes" size={56} color={SOFT} />}
          </Pressable>
        </Animated.View>
      </CloseZone>

      <Animated.View pointerEvents="none" style={[styles.times, { left: stageX + 2, width: S - 4, top: stageTop + S + 5 }, early]}>
        <Times duration={duration} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[land ? { position: 'absolute', left: wordsLeft, right: wordsRight + 88, top: headTop + 2 } : { position: 'absolute', left: long ? 18 : 28, right: long ? 18 : 28, top: stageTop + S + (long && longSize < twoLines ? 30 : 26) }, nameOut]}>
        {land ? <Text numberOfLines={1} style={{ color: SOFT, fontSize: 15, fontWeight: '500' }}>{artist}</Text> : null}
        <Text numberOfLines={long ? 2 : 1} adjustsFontSizeToFit={!long} minimumFontScale={0.72} style={[styles.title, land && { textAlign: 'left', fontSize: 23, lineHeight: 30 }, long && { fontSize: longSize, lineHeight: Math.round(longSize * 1.26) }]}>{title}</Text>
      </Animated.View>

      <Animated.View pointerEvents={full ? 'none' : 'auto'} style={[{ position: 'absolute', left: wordsLeft, right: wordsRight, top: wordsTop, height: wordsH }, smallWords]}>
        {rest.length ? (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 11, paddingVertical: 2 }}>
            <Text style={{ color: scene.accent, fontSize: 14, fontWeight: '600' }}>{t('queue.next')}</Text>
            {rest.map((q) => (
              <Tap key={q.qid} kind="row" radius={10} onPress={() => jumpTo(q.qid)} accessibilityLabel={`${q.title}, ${q.artist}`} style={styles.song}>
                {q.thumb ? <SmartImage url={q.thumb} size={120} style={styles.thumb} /> : <View style={[styles.thumb, { backgroundColor: GLASS }]} />}
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '600' }}>{q.title}</Text>
                  <Text numberOfLines={1} style={{ color: SOFT, fontSize: 12.5, marginTop: 1 }}>{q.artist}</Text>
                </View>
              </Tap>
            ))}
          </ScrollView>
        ) : (
          <>
            {lyrics}
            {lyr.status === 'done' && lyr.lyrics ? <Pressable onPress={() => open(true)} accessibilityRole="button" accessibilityLabel={t('player.openLyrics')} style={StyleSheet.absoluteFill} /> : null}
          </>
        )}
      </Animated.View>
      {words ? (
        <Animated.View pointerEvents={full ? 'auto' : 'none'} style={[{ position: 'absolute', left: EDGE + 4, right: wordsRight, top: fullTop, height: fullH }, largeWords]}>
          {bigLyrics}
        </Animated.View>
      ) : null}

      <View style={{ position: 'absolute', right: VOLR - (TOUCH - VOL) / 2, top: colTop }}>
        <VolumeBar key={colH} width={VOL} height={colH - ICON} touch={TOUCH} />
      </View>

      <CloseZone>
        <View collapsable={false} style={{ position: 'absolute', right: EDGER, top: colTop, height: colH, justifyContent: 'space-between' }}>
          {tile('Shuffle', 40, toggleShuffle, shuffleIcon(shuffle ? scene.deep : '#FFFFFF'), shuffle)}
          {tile('Previous', 46, prev, <SkipGlyph size={24} dir="back" />)}
          <Tap kind="button" radius={22} haptic="light" onPress={togglePlay} hitSlop={3} accessibilityLabel={isPlaying ? 'Pause' : 'Play'} style={[styles.mid, { width: COL, height: Math.round(72 * k), borderRadius: 23, backgroundColor: scene.accent }]}>
            {loading ? <ActivityIndicator color={scene.ink} /> : <PlayPauseGlyph playing={isPlaying} size={28} color={scene.ink} />}
          </Tap>
          {tile('Next', 46, next, <SkipGlyph size={24} dir="forward" />)}
          {tile(repeat === 'one' ? 'Repeat one' : 'Repeat', 40, cycleRepeat, repeatIcon(repeat, repeat !== 'off' ? scene.deep : '#FFFFFF'), repeat !== 'off')}
        </View>
      </CloseZone>

      <CloseZone>
        <View collapsable={false} style={[styles.pill, { top: pillTop, height: PILL, borderRadius: PILL / 2 }, land && { alignSelf: 'auto', left: (wordsLeft + W - wordsRight) / 2 - (54 * 3 + 16) / 2 }]}>
          {small(t(full ? 'player.coverBack' : 'player.openLyrics'), () => !gone && open(!full), lyricsIcon(gone ? 'rgba(255,255,255,0.35)' : full ? scene.accent : '#FFFFFF'))}
          {small(t('fx.title'), pickFx, <Ionicons name={fxOn ? 'headset' : 'headset-outline'} size={24} color={fxOn ? scene.accent : '#FFFFFF'} />)}
          {small(t('queue.title'), () => setQueueOpen(true), queueIcon('#FFFFFF'))}
        </View>
      </CloseZone>
      <QueueSheet visible={queueOpen} onClose={() => setQueueOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  mid: { alignItems: 'center', justifyContent: 'center', borderCurve: 'continuous' },
  head: { position: 'absolute', left: 12, right: 12, height: 44, flexDirection: 'row', alignItems: 'center' },
  corner: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  artist: { textAlign: 'center', color: '#FFFFFF', fontSize: 17, fontWeight: '600' },
  times: { position: 'absolute', flexDirection: 'row', justifyContent: 'space-between' },
  time: { color: SOFT, fontSize: 13.5, fontWeight: '500', fontVariant: ['tabular-nums'] },
  beside: { position: 'absolute', flexDirection: 'row', alignItems: 'center' },
  title: { textAlign: 'center', color: '#FFFFFF', fontSize: 26, lineHeight: 33, fontWeight: '700', letterSpacing: -0.4 },
  // as wide as its three buttons and no wider (Tyson 22/12)
  pill: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', paddingHorizontal: 8, backgroundColor: GLASS },
  song: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  thumb: { width: 38, height: 38, borderRadius: 10, borderCurve: 'continuous', overflow: 'hidden' },
});
