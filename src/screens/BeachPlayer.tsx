// Beach player (20/12, Tyson's idea; drawn flat since 21/12): the song's cover lies half buried in the sand at the
// top left, the sea, in the cover's colour, runs up to it from the bottom right.
//   sand    lobed drifts over the cover's four edges; the song's name is drawn into the top one with a fingertip
//   sea     flat layers that each move on their own (beachFlat.ts): the foam front changes shape in a loop and
//           runs up the sand and back, two tone edges roll further out
//   lyric   the line being sung lies on a patch of fizzing foam; the next lines wait below it, dim, and their
//           letters lean as a swell passes; the artist is one centred line above the bottom pill
//   buttons right column: shuffle, previous, play / pause, next, repeat, with the volume standing beside it;
//           bottom: one pill with like, audio mode and queue
// Upright only, Lab only (NowPlayingScreen offers it). No time bar yet, and a song without synced lyrics shows no
// lyric block: both are still to be designed.
// Motion: everything runs on the UI thread from one clock. It stops while the player is closed or moving and with
// Reduce Motion on, and slows while the song is paused.
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StatusBar, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useDerivedValue, useFrameCallback, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { Canvas, Group, Path, Skia, useFont, usePathInterpolation, type SkPath } from '@shopify/react-native-skia';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../components/T';
import { Tap } from '../components/Tap';
import { Slider } from '../components/Slider';
import { SmartImage } from '../components/Cover';
import { QueueSheet } from '../components/QueueSheet';
import { CloseZone, usePlayerTransition } from '../components/PlayerTransition';
import { useSoundSheet } from '../components/SoundSheet';
import { useScreenSize } from '../components/ScreenSize';
import { getLiveRate, useFxMode, useFxSpeed, useReverb } from '../player/fxEngine';
import { playClock, usePlayerPick } from '../player/PlayerProvider';
import { audio, musicSupported } from '../music/lazy';
import { useLyrics } from '../music/lyrics';
import { useCoverTint } from '../theme/coverTint';
import { HAND_FONT, useFontsReady } from '../theme/fonts';
import { useT } from '../i18n';
import { SURGE, buildBeach, sandTitle, shoreOf, starPath, swellPhase } from './beachFlat';

const SAND = '#EAD2A6';
const LIP = 'rgba(40,22,6,0.3)';
const FOAM = '#FDFDF6';
const rgb = (hex: string | undefined, fallback: number[]) => {
  const m = hex && /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return fallback;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const tone = (c: number[], to: number, k: number) => `rgb(${c.map((v) => Math.round(v + (to - v) * k)).join(',')})`;

// One letter of a waiting line. It keeps its place and its baseline: the row stays a straight, level line. When a
// swell reaches it, it leans over with the push of the water (turning about its foot) and stands up again once the
// crest has passed, so the lean runs along the row with the wave (Tyson 20/12: level rows, no bobbing)
const LEAN = 0.24; // radians at the crest, about 14°
function Letter({ ch, dim, hand, time, lift, ox, oy, rowY, wx, wy, toX, toY }: { ch: string; dim: boolean; hand: boolean; time: SharedValue<number>; lift: SharedValue<number>; ox: number; oy: number; rowY: SharedValue<number>; wx: SharedValue<number>; wy: SharedValue<number>; toX: number; toY: number }) {
  const cx = useSharedValue(0);
  const st = useAnimatedStyle(() => {
    const ph = swellPhase(ox + wx.value + cx.value, oy + rowY.value + wy.value, time.value, toX, toY);
    const crest = Math.max(0, Math.sin(ph));
    // the water moves towards the sand (up and to the left): the letter's head goes that way
    return { transform: [{ rotate: `${(toX < 0 ? -1 : 1) * LEAN * lift.value * crest * crest}rad` }] };
  });
  return (
    <Animated.View
      onLayout={(e) => {
        const l = e.nativeEvent.layout;
        cx.value = l.x + l.width / 2;
      }}
      style={[{ transformOrigin: '50% 100%' }, st]}
    >
      <Text style={[styles.wait, hand && styles.hand, dim && styles.dim]}>{ch}</Text>
    </Animated.View>
  );
}

// A word: its letters side by side, kept together when the row wraps
function Word({ text, dim, hand, time, lift, ox, oy, rowY, toX, toY }: { text: string; dim: boolean; hand: boolean; time: SharedValue<number>; lift: SharedValue<number>; ox: number; oy: number; rowY: SharedValue<number>; toX: number; toY: number }) {
  const wx = useSharedValue(0);
  const wy = useSharedValue(0);
  const letters = useMemo(() => Array.from(text.normalize('NFC')), [text]);
  return (
    <View
      onLayout={(e) => {
        const l = e.nativeEvent.layout;
        wx.value = l.x;
        wy.value = l.y + l.height / 2;
      }}
      style={{ flexDirection: 'row' }}
    >
      {letters.map((ch, i) => (
        <Letter key={`${i}${ch}`} ch={ch} dim={dim} hand={hand} time={time} lift={lift} ox={ox} oy={oy} rowY={rowY} wx={wx} wy={wy} toX={toX} toY={toY} />
      ))}
    </View>
  );
}

function Row({ text, dim, hand, time, lift, ox, oy, toX, toY }: { text: string; dim: boolean; hand: boolean; time: SharedValue<number>; lift: SharedValue<number>; ox: number; oy: number; toX: number; toY: number }) {
  const rowY = useSharedValue(0);
  const words = useMemo(() => text.split(/\s+/).filter(Boolean), [text]);
  return (
    <Animated.View
      entering={FadeIn.duration(220)}
      onLayout={(e) => {
        rowY.value = e.nativeEvent.layout.y;
      }}
      accessible
      accessibilityLabel={text}
      style={styles.row}
    >
      {words.map((w, i) => (
        <Word key={`${i}${w}`} text={w} dim={dim} hand={hand} time={time} lift={lift} ox={ox} oy={oy} rowY={rowY} toX={toX} toY={toY} />
      ))}
    </Animated.View>
  );
}

// A sun star on the water: it grows, turns an eighth and fades, each at its own pace
function Star({ x, y, r, at, every, time }: { x: number; y: number; r: number; at: number; every: number; time: SharedValue<number> }) {
  const path = useMemo(() => starPath(r), [r]);
  const k = useDerivedValue(() => Math.sin(Math.PI * (((time.value + at) / every) % 1)));
  const tf = useDerivedValue(() => [{ translateX: x }, { translateY: y }, { rotate: k.value * 0.785 }, { scale: 0.2 + 0.8 * k.value }]);
  return <Path path={path} color="#FFF6CF" opacity={k} transform={tf} />;
}

// a moving shape: Skia blends between its poses; the position runs 0…n and eases into each pose when `ease` is set
function usePoses(time: SharedValue<number>, paths: SkPath[], seconds: number, ease: boolean) {
  const n = paths.length - 1;
  const input = useMemo(() => paths.map((_, i) => i), [paths]);
  const p = useDerivedValue(() => {
    const v = ((time.value / seconds) * n) % n;
    if (!ease) return v;
    const i = Math.floor(v);
    const f = v - i;
    return i + f * f * (3 - 2 * f);
  });
  return usePathInterpolation(p, input, paths);
}

export function BeachNowPlaying({
  onClose, queueIcon, shuffleIcon, repeatIcon,
}: {
  onClose: () => void;
  // the classic player's own glyphs, handed in by NowPlayingScreen so every player draws the same icons
  queueIcon: (color: string) => React.ReactNode;
  shuffleIcon: (color: string) => React.ReactNode;
  repeatIcon: (mode: 'off' | 'all' | 'one', color: string) => React.ReactNode;
}) {
  const t = useT();
  const win = useScreenSize();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const stage = usePlayerTransition();
  const pickFx = useSoundSheet();
  const fxMode = useFxMode();
  const fxSpeed = useFxSpeed();
  const reverb = useReverb();
  const fxOn = fxMode !== 'off' || fxSpeed !== 1 || reverb.on;
  const tint = useCoverTint();
  const hand = useFontsReady();
  const { track, isPlaying, duration, loading, togglePlay, next, prev, shuffle, repeat, toggleShuffle, cycleRepeat, liked, toggleLike } = usePlayerPick(
    'track', 'isPlaying', 'duration', 'loading', 'togglePlay', 'next', 'prev', 'shuffle', 'repeat', 'toggleShuffle', 'cycleRepeat', 'liked', 'toggleLike'
  );
  const idle = track.id === 'none';
  const title = idle ? t('np.idleTitle') : track.title;
  const artist = idle ? t('np.idleArtist') : track.artist;
  const isLiked = liked.has(track.id);
  const [queueOpen, setQueueOpen] = useState(false);
  const lyr = useLyrics(track, stage.active, duration);
  void onClose;

  const W = win.width;
  const H = win.height;
  const shore = useMemo(() => shoreOf(W, H), [W, H]);
  const topBand = insets.top + 60; // the sand at the top: room for the song's name under the status bar
  const scene = useMemo(() => buildBeach(W, H, topBand), [W, H, topBand]);

  // ---- the sea's colours, all shades of the cover's accent
  const sea = useMemo(() => {
    const acc = rgb(tint?.accent, [92, 199, 196]);
    return { deep: tone(acc, 0, 0.7), mid: tone(acc, 0, 0.45), light: tone(acc, 0, 0.15), pale: tone(acc, 255, 0.5), shade: tone(acc, 0, 0.58) };
  }, [tint?.accent]);

  // ---- one clock for the whole scene
  const time = useSharedValue(0);
  const calm = useSharedValue(isPlaying ? 1 : 0.35);
  const lift = useSharedValue(reduced ? 0 : 1); // 0…1: how much of the full lean the letters take
  useEffect(() => {
    calm.value = withTiming(isPlaying ? 1 : 0.35, { duration: 900 });
    lift.value = withTiming(reduced ? 0 : isPlaying ? 1 : 0.4, { duration: 900 });
  }, [isPlaying, reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  const frame = useFrameCallback((info) => {
    'worklet';
    const dt = Math.min(0.05, (info.timeSincePreviousFrame ?? 16) / 1000);
    time.value = (time.value + dt * (0.3 + 0.7 * calm.value)) % 3465; // 11 × 15 × 21: the three shape loops all restart here
  }, false);
  const running = stage.active && !stage.moving && !reduced;
  useEffect(() => {
    frame.setActive(running);
  }, [running, frame]);

  const shallow = usePoses(time, scene.shallow, 11, true);
  const lip = usePoses(time, scene.lip, 11, true);
  const foam = usePoses(time, scene.foam, 11, true);
  const mid = usePoses(time, scene.mid, 15, false);
  const deep = usePoses(time, scene.deep, 21, false);
  const axes = useMemo(() => [{ translateX: shore.ax }, { translateY: shore.ay }, { rotate: shore.angle }], [shore]);
  // the foam, its shade and the shallow water run up the sand together and slide back
  const surge = useDerivedValue(() => {
    const u = (time.value % SURGE) / SURGE;
    const a = u < 0.46 ? u / 0.46 : 1 - (u - 0.46) / 0.54;
    return [{ translateY: 12 - 34 * a * a * (3 - 2 * a) }];
  });
  const midMove = useDerivedValue(() => [{ translateY: -1 - 15 * Math.cos((6.283 * time.value) / 7.4) }]);
  const deepMove = useDerivedValue(() => [{ translateY: 1 + 11 * Math.cos((6.283 * time.value) / 9.2) }]);

  // ---- the song's name in the sand
  const font = useFont(require('../../assets/fonts/ZyxHand.ttf'), 30);
  const name = useMemo(() => (font ? sandTitle(font, title, W / 2, insets.top + 44, W - 72) : null), [font, title, W, insets.top]);

  // ---- the lyric: the line being sung, and the two after it
  const lines = lyr.status === 'done' && lyr.lyrics?.synced ? lyr.lyrics.lines : null;
  const [at, setAt] = useState(-1);
  useEffect(() => {
    if (!lines || !stage.active) return;
    const tick = () => {
      const now = playClock.at ? playClock.t + (playClock.playing ? ((Date.now() - playClock.at) / 1000) * getLiveRate() : 0) : 0;
      let k = -1;
      for (let i = 0; i < lines.length; i++) {
        const lt = lines[i].t;
        if (lt != null && lt <= now + 0.15) k = i;
        else if (lt != null) break;
      }
      setAt(k);
    };
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [lines, stage.active]);
  // the foam closes over the old line, then opens on the new one
  const [shown, setShown] = useState(at);
  const open = useSharedValue(1);
  useEffect(() => {
    if (at === shown) return;
    open.value = withTiming(0, { duration: 180 });
    const id = setTimeout(() => {
      setShown(at);
      open.value = withTiming(1, { duration: 220 });
    }, 180);
    return () => clearTimeout(id);
  }, [at, shown]); // eslint-disable-line react-hooks/exhaustive-deps
  const line = (i: number) => (lines && i >= 0 && i < lines.length ? lines[i].text : '');
  const cur = lines ? (shown >= 0 ? line(shown) || '♪' : '♪') : '';
  const next1 = line(shown + 1);
  const next2 = line(shown + 2);

  // ---- layout: the bottom pill, the column above it, the lyric beside the column
  const pillTop = H - insets.bottom - 12 - 44;
  const colH = 4 * 52 + 68 + 4 * 10;
  const colTop = pillTop - 16 - colH;
  const lyLeft = 34;
  const lyTop = colTop + 162;
  const lyW = W - lyLeft - 136;

  // ---- the foam under the line being sung: a soft white body with a rim of round puffs that swell and shrink out
  // of step (the fizz), and small bubbles that pop just outside it
  const box = useSharedValue({ w: 0, h: 0 });
  const [tall, setTall] = useState(false);
  const patch = useDerivedValue(() => {
    const p = Skia.PathBuilder.Make();
    const b = box.value;
    if (b.w < 2) return p.build();
    const tt = time.value;
    const x0 = lyLeft - 12;
    const y0 = lyTop - 7;
    const x1 = lyLeft + b.w + 12;
    const y1 = lyTop + b.h + 7;
    const r = Math.min(24, (y1 - y0) / 2);
    p.addRRect(Skia.RRectXY(Skia.XYWHRect(x0, y0, x1 - x0, y1 - y0), r, r));
    let i = 0;
    const puff = (x: number, y: number, nx: number, ny: number) => {
      const s = Math.sin(i * 12.9898 + 4.1) * 43758.5453;
      const h = s - Math.floor(s);
      const h2 = (h * 57.3) % 1;
      p.addCircle(x + nx * 2, y + ny * 2, (8 + h * 7) * (0.98 + 0.18 * Math.sin((tt * 6.283) / (0.9 + h2 * 1.3) + h * 40)));
      i += 1;
    };
    const corner = (cx: number, cy: number, a0: number) => {
      for (let a = a0; a < a0 + 1.5708; a += 0.5) puff(cx + r * Math.cos(a), cy + r * Math.sin(a), Math.cos(a), Math.sin(a));
    };
    for (let x = x0 + r; x < x1 - r; x += 13) puff(x, y0, 0, -1);
    corner(x1 - r, y0 + r, -1.5708);
    for (let y = y0 + r; y < y1 - r; y += 13) puff(x1, y, 1, 0);
    corner(x1 - r, y1 - r, 0);
    for (let x = x1 - r; x > x0 + r; x -= 13) puff(x, y1, 0, 1);
    corner(x0 + r, y1 - r, 1.5708);
    for (let y = y1 - r; y > y0 + r; y -= 13) puff(x0, y, -1, 0);
    corner(x0 + r, y0 + r, 3.1416);
    // bubbles around it: each grows, holds and pops on its own clock
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    const hw = (x1 - x0) / 2;
    const hh = (y1 - y0) / 2;
    for (let j = 0; j < 14; j++) {
      const s = Math.sin(j * 78.233 + 1.7) * 43758.5453;
      const h = s - Math.floor(s);
      const h2 = (h * 31.7) % 1;
      const h3 = (h * 91.3) % 1;
      const a = h * 6.283;
      const reach = 1 / Math.max(Math.abs(Math.cos(a)) / hw, Math.abs(Math.sin(a)) / hh) + 15 + h2 * 13;
      const u = (tt / (1.3 + h3 * 1.7) + h2) % 1;
      const k = u < 0.45 ? (u / 0.45) * 1.15 : u < 0.7 ? 1.15 - ((u - 0.45) / 0.25) * 0.15 : u < 0.88 ? 1 - (u - 0.7) / 0.18 : 0;
      if (k > 0.02) p.addCircle(mx + Math.cos(a) * reach, my + Math.sin(a) * reach, (2 + h3 * 3.6) * k);
    }
    return p.build();
  });
  const fizz = useDerivedValue(() => {
    const p = Skia.PathBuilder.Make();
    const b = box.value;
    if (b.w < 2) return p.build();
    const tt = time.value;
    for (let j = 0; j < 7; j++) {
      const s = Math.sin(j * 45.164 + 9.2) * 43758.5453;
      const h = s - Math.floor(s);
      const h2 = (h * 31.7) % 1;
      const u = (tt / (1.2 + h2 * 1.4) + h) % 1;
      p.addCircle(lyLeft - 4 + h * (b.w + 8), lyTop + b.h + 4 - h2 * 5, (1.6 + h2 * 2.2) * Math.sin(Math.PI * u));
    }
    return p.build();
  });
  const patchDown = useMemo(() => [{ translateY: 5 }], []);
  const curStyle = useAnimatedStyle(() => ({ opacity: open.value, transform: [{ scale: 0.92 + 0.08 * open.value }] }));

  // ---- volume: its own value, so dragging redraws only the bar
  const [vol, setVol] = useState(() => (musicSupported ? audio().getUserVolume() : 1));
  const onVolume = (v: number) => {
    setVol(v);
    if (musicSupported) audio().setUserVolume(v);
  };

  const btn = (label: string, onPress: () => void, child: React.ReactNode, selected?: boolean) => (
    <Tap kind="row" radius={18} haptic="light" onPress={onPress} hitSlop={4} accessibilityLabel={label} accessibilityState={selected == null ? undefined : { selected }} style={styles.btn}>
      {child}
    </Tap>
  );
  const soft = 'rgba(255,255,255,0.55)';

  return (
    <View style={{ flex: 1, backgroundColor: sea.deep }}>
      <StatusBar barStyle="dark-content" />
      {/* the cover, under the sand */}
      {track.thumb ? (
        <SmartImage url={track.thumb} size={Math.round(W * 2)} style={{ position: 'absolute', left: 0, top: topBand - 20, width: W, height: Math.round(H * 0.7) }} />
      ) : (
        <View style={{ position: 'absolute', left: 0, top: topBand - 20, width: W, height: Math.round(H * 0.7), backgroundColor: '#27364F' }} />
      )}

      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        {/* sand: every darker edge first, then every drift, so the drifts join without a seam */}
        {scene.lips.map((l, i) => (
          <Group key={i} transform={l.shore ? axes : undefined}>
            <Path path={l.path} color={LIP} transform={[{ translateX: l.dx }, { translateY: l.dy }]} />
          </Group>
        ))}
        {scene.sands.map((s, i) => (
          <Group key={i} transform={s.shore ? axes : undefined}>
            <Path path={s.path} color={SAND} />
          </Group>
        ))}
        <Path path={scene.grains} color={SAND} />
        {/* the sea, in the shore's own axes */}
        <Group transform={axes}>
          <Path path={scene.shoreGrains} color={SAND} />
          <Path path={scene.wet} color="rgba(70,38,10,0.2)" />
          <Group transform={surge}>
            <Path path={shallow} color={sea.light} />
          </Group>
          <Group transform={midMove}>
            <Path path={mid} color={sea.mid} />
          </Group>
          <Group transform={deepMove}>
            <Path path={deep} color={sea.deep} />
          </Group>
          <Group transform={surge}>
            <Path path={lip} color={sea.shade} opacity={0.5} />
            <Path path={foam} color={FOAM} />
          </Group>
          {scene.stars.map((s, i) => (
            <Star key={i} {...s} time={time} />
          ))}
        </Group>
        {/* the song's name: the crumbs the finger pushed up (shade, light rim, body), then the groove */}
        {name && (
          <Group>
            <Path path={name.crumbs} color="rgba(156,122,69,0.6)" transform={[{ translateX: 1.1 }, { translateY: 1.6 }]} />
            <Path path={name.crumbs} color="#FBF0D6" transform={[{ translateX: -0.7 }, { translateY: -0.9 }]} />
            <Path path={name.crumbs} color="#CDAA72" />
            {[
              { c: '#FBF0D6', x: 1, y: 1.7 },
              { c: '#8A6A3C', x: -0.7, y: -1.1 },
              { c: '#B9955C', x: 0, y: 0 },
            ].map((g) => (
              <Group key={g.c} transform={[{ translateX: g.x }, { translateY: g.y }]}>
                <Path path={name.title} color={g.c} />
                <Path path={name.title} color={g.c} style="stroke" strokeWidth={1.7} strokeJoin="round" strokeCap="round" />
              </Group>
            ))}
          </Group>
        )}
        {/* the foam under the line being sung */}
        {!!lines && (
          <Group opacity={open}>
            <Path path={patch} color={sea.shade} transform={patchDown} />
            <Path path={patch} color={FOAM} />
            <Path path={fizz} color={sea.pale} />
          </Group>
        )}
      </Canvas>

      {/* pull down anywhere over the picture to close */}
      <CloseZone>
        <View collapsable={false} accessible accessibilityRole="header" accessibilityLabel={title} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: colTop - 8 }} />
      </CloseZone>

      {/* the lyric */}
      {!!lines && (
        <View pointerEvents="none" style={{ position: 'absolute', left: lyLeft, top: lyTop, width: lyW }}>
          <Animated.View style={[{ alignSelf: 'flex-start', marginBottom: 30 }, curStyle]}>
            <Text
              style={[styles.cur, hand && styles.hand, { color: sea.deep }]}
              onTextLayout={(e) => {
                const ls = e.nativeEvent.lines;
                if (!ls.length) return;
                box.value = { w: Math.max(...ls.map((l) => l.width)), h: ls.reduce((s, l) => s + l.height, 0) };
                setTall(ls.length > 1);
              }}
            >
              {cur}
            </Text>
          </Animated.View>
          {!!next1 && <Row key={`a${shown}`} text={next1} dim={false} hand={hand} time={time} lift={lift} ox={lyLeft} oy={lyTop} toX={shore.toX} toY={shore.toY} />}
          {!!next2 && !tall && <Row key={`b${shown}`} text={next2} dim hand={hand} time={time} lift={lift} ox={lyLeft} oy={lyTop} toX={shore.toX} toY={shore.toY} />}
        </View>
      )}

      {/* right column: shuffle, previous, play / pause, next, repeat; the volume stands beside it */}
      <View style={{ position: 'absolute', right: 46, top: colTop, gap: 10 }}>
        {btn('Shuffle', toggleShuffle, shuffleIcon(shuffle ? '#FFFFFF' : soft), shuffle)}
        {btn('Previous', prev, <Ionicons name="play-skip-back" size={22} color="#FFFFFF" />)}
        <Tap kind="row" radius={22} haptic="light" onPress={togglePlay} hitSlop={4} accessibilityLabel={isPlaying ? 'Pause' : 'Play'} style={styles.play}>
          {loading ? <ActivityIndicator color={sea.deep} /> : <Ionicons name={isPlaying ? 'pause' : 'play'} size={24} color={sea.deep} />}
        </Tap>
        {btn('Next', next, <Ionicons name="play-skip-forward" size={22} color="#FFFFFF" />)}
        {btn('Repeat', cycleRepeat, repeatIcon(repeat, repeat !== 'off' ? '#FFFFFF' : soft), repeat !== 'off')}
      </View>
      <View accessibilityLabel="Volume" style={{ position: 'absolute', right: 10, top: colTop + colH * 0.1, width: 30, height: colH * 0.8, alignItems: 'center' }}>
        <View style={{ flex: 1, width: 30 }}>
          <Slider vertical value={vol} thickness={6} onChange={onVolume} fill={FOAM} track="rgba(255,255,255,0.22)" />
        </View>
        <Ionicons name="volume-low" size={18} color="rgba(255,255,255,0.8)" style={{ marginTop: 8 }} />
      </View>

      {/* the artist, then one pill: like, audio mode, queue */}
      <Text numberOfLines={1} style={[styles.artist, hand && styles.hand, { top: pillTop - 30 }]}>
        {artist}
      </Text>
      <View style={[styles.pill, { top: pillTop, left: (W - 168) / 2 }]}>
        <Tap kind="row" radius={22} haptic="light" onPress={() => !idle && toggleLike(track.id)} accessibilityLabel="Like" accessibilityState={{ selected: isLiked }} style={styles.pillBtn}>
          <Ionicons name={isLiked ? 'heart' : 'heart-outline'} size={22} color="#FFFFFF" />
        </Tap>
        <View style={styles.rule} />
        <Tap kind="row" radius={22} onPress={pickFx} accessibilityLabel={t('fx.title')} style={styles.pillBtn}>
          <Ionicons name={fxOn ? 'headset' : 'headset-outline'} size={22} color={fxOn ? '#FFFFFF' : 'rgba(255,255,255,0.8)'} />
        </Tap>
        <View style={styles.rule} />
        <Tap kind="row" radius={22} onPress={() => setQueueOpen(true)} accessibilityLabel={t('queue.title')} style={styles.pillBtn}>
          {queueIcon('#FFFFFF')}
        </Tap>
      </View>
      <QueueSheet visible={queueOpen} onClose={() => setQueueOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  // the hand-drawn face (a custom family with a weight falls back to the system font on Android, so the weight is reset)
  hand: { fontFamily: HAND_FONT, fontWeight: 'normal' },
  cur: { fontSize: 25, lineHeight: 31, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 6, rowGap: 2, marginBottom: 9 },
  wait: { color: 'rgba(255,255,255,0.5)', fontSize: 17, lineHeight: 22, fontWeight: '600' },
  dim: { color: 'rgba(255,255,255,0.32)' },
  btn: { width: 52, height: 52, borderRadius: 18, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)' },
  play: { width: 52, height: 68, borderRadius: 22, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  artist: { position: 'absolute', left: 40, right: 40, textAlign: 'center', color: 'rgba(255,255,255,0.78)', fontSize: 16, lineHeight: 22 },
  pill: { position: 'absolute', width: 168, height: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.16)' },
  pillBtn: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  rule: { width: StyleSheet.hairlineWidth * 2, height: 20, backgroundColor: 'rgba(255,255,255,0.28)' },
});
