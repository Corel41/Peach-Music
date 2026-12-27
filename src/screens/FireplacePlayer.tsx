// Fireplace player (22/12, Tyson's Christmas player for the Cartoon style): outside (Home) is cold, the player is a
// warm room. Built on his own picture of the room; the parts that change are drawn on top of it:
//   cover    hangs on the stone chimney wall, warmed by the fire's light
//   title    carved into the top wooden beam, seen from below (only the groove wall under the letters shows),
//            in capitals; the artist is carved in the middle of the lower beam
//   fire     flames that flicker in the firebox between the back bricks and the logs, with sparks
//   lyrics   the line being sung rises out of the fire as smoke and drifts up into the chimney; a long line is split
//            into two balanced lines
//   time     a milk-white bar lying on the hearth's top face in its perspective, a chocolate-chip cookie as the knob,
//            the time numbers at both ends of the hearth's front
//   buttons  embroidered pillows lying flat on the rug (the room picture carries them; play / pause swaps)
// Opening it from the mini player, a wooden door fills the screen and swings open into the room (Door below).
// The room is laid out on a 390 × 844 stage scaled to cover the screen. Upright only.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, StatusBar, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useDerivedValue, interpolate, useFrameCallback, useReducedMotion, useSharedValue, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import { Blur, BlurMask, Canvas, Circle, FilterMode, Group, Image as SkImage, MipmapMode, Oval, Path, RadialGradient, Rect, Skia, Text as SkText, useFont, useImage, vec } from '@shopify/react-native-skia';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { hapticSnap, hapticTick } from '../components/haptics';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../components/T';
import { PlayerDots } from '../components/MoreDots';
import { Tap } from '../components/Tap';
import { SmartImage } from '../components/Cover';
import { QueueSheet } from '../components/QueueSheet';
import { CloseZone, fireByPull, fireDoor, fireSolo, playerProgress, usePlayerTransition } from '../components/PlayerTransition';
import { useSoundSheet } from '../components/SoundSheet';
import { useScreenSize } from '../components/ScreenSize';
import { getLiveRate } from '../player/fxEngine';
import { playClock, usePlayerPick } from '../player/PlayerProvider';
import { useLyrics } from '../music/lyrics';
import { useT } from '../i18n';

const ROOM = require('../../assets/cartoon/fp-room.jpg');
const LOGS = require('../../assets/cartoon/fp-logs.png');
const PILLOWS_PLAY = require('../../assets/cartoon/fp-btns-play.png');
const PILLOWS_PAUSE = require('../../assets/cartoon/fp-btns-pause.png');
// the same pillows in gold: shuffle, repeat or like switched on (the heart is filled in red there)
const PILLOWS_ON = require('../../assets/cartoon/fp-btns-on.png');
const DOOR = require('../../assets/cartoon/door.jpg');

// ---- the stage (numbers from the approved mock, fireplace/build3.py)
const SW = 390;
const SH = 844;
const FB = { x0: 86.9, y0: 440.1, x1: 293.7, y1: 572.1, fire: 553.9 }; // the firebox; fire = the flames' foot line
// The cover sits in an opening ringed with bricks (Tyson 22/12, mock C). The ring is painted into the room picture in
// the wall's own colour, grain and mortar; only the cover and the shadow under the top bricks are drawn here
const COVER = { x: 135.5, y: 209.7, s: 112, r: 17 };
const LOGS_AT = { x: 99.67, y: 540.67, w: 181.33, h: 31.67 };
const PILLOWS_AT = { x: 66, y: 640.67, w: 258.67, h: 89 };
// each pillow's own window onto the picture of all of them: x0, y0, x1, y1 on the stage (measured on its clear gaps)
const CUT = { shuf: [64, 639, 116, 687], prev: [116, 639, 166.2, 687], play: [166.2, 639, 224.8, 687], next: [224.8, 639, 275, 687], rep: [275, 639, 327, 687], heart: [112, 687, 169, 731], phones: [169, 687, 221, 731], queue: [221, 687, 278, 731] } as const;
// tap areas of the pillows: centre x, centre y, width on screen
const PILLOW = { shuf: [89.3, 660.5, 36.5], prev: [142.4, 660.5, 38.2], play: [195.5, 660.5, 51.2], next: [248.5, 660.5, 38.2], rep: [301.6, 660.5, 36.5], heart: [141.6, 707.8, 39.4], phones: [194.8, 707.8, 39.4], queue: [248.1, 707.8, 39.4] } as const;
const BACK = [[FB.x0 + 16, 30, 62, 0], [FB.x0 + 36, 40, 88, 1.3], [FB.x0 + 58, 36, 104, 0.6], [FB.x0 + 78, 44, 118, 1.9], [FB.x1 - 58, 36, 100, 2.9], [FB.x1 - 36, 40, 90, 2.2], [FB.x1 - 16, 30, 60, 3.1]].map(([x, w, h, p]) => [x, w, h * 0.8, p]);
const FRONT = [[104.4, 30, 30, 0.5], [123.1, 34, 44, 1.7], [145.3, 40, 52, 2.6], [169.9, 42, 64, 3.5], [193.2, 46, 72, 4.4], [217.8, 42, 62, 5.1], [241.2, 40, 50, 0.9], [263.4, 34, 40, 2.2], [280.9, 28, 28, 3.3]];
const FLAME: [string, number][] = [['#E8461F', 1], ['#FF8A25', 0.78], ['#FFC53D', 0.56], ['#FFF0A8', 0.32]];
// the hearth's top face, where the time bar lies: u across (0…1), v from back to front (0…1)
const FACE = (u: number, v: number) => {
  'worklet';
  const yb = 576.82, yf = 588.937;
  const xl = 31.993 + (12.128 - 31.993) * v;
  const xr = 376.119 + (390.725 - 376.119) * v;
  return [xl + (xr - xl) * u, yb + (yf - yb) * v];
};
const TITLE_W = 250; // the beam between the close button and its mirror image on the right
const TITLE_MAX = 26;
const TITLE_MIN = 17;
// One line set in `font`: shrunk down to `min` of its size, then cut with "…". null = the font lacks some of its letters
type SkFontT = NonNullable<ReturnType<typeof useFont>>;
const lacks = (font: SkFontT, s: string) => font.getGlyphIDs(s.replace(/\s/g, '')).some((g) => g === 0);
function fitLine(font: SkFontT, text: string, max: number, min: number) {
  if (lacks(font, text)) return null;
  let s = text;
  let w = font.getTextWidth(s);
  if (w * min > max) {
    while (s.length > 1 && font.getTextWidth(`${s.trimEnd()}…`) * min > max) s = s.slice(0, -1);
    s = `${s.trimEnd()}…`;
    w = font.getTextWidth(s);
  }
  const k = Math.min(1, max / Math.max(1, w));
  return { s, k, x: SW / 2 - (w * k) / 2 };
}
const FW = 600;
const FD = 130;

// a flame: a teardrop whose tip sways sideways
function tear(b: ReturnType<typeof Skia.PathBuilder.Make>, cx: number, by: number, w: number, h: number, sw: number) {
  'worklet';
  const tx = cx + sw, ty = by - h;
  b.moveTo(cx - w / 2, by);
  b.cubicTo(cx - w * 0.6, by - h * 0.45, tx - w * 0.35, by - h * 0.75, tx, ty);
  b.cubicTo(tx + w * 0.35, by - h * 0.75, cx + w * 0.6, by - h * 0.45, cx + w / 2, by);
  b.quadTo(cx, by + w * 0.35, cx - w / 2, by);
  b.close();
}
// one row of flames at time t: four nested colours (red outside, pale yellow inside) and a soft glow under them
function flames(list: number[][], t: number, base: number) {
  'worklet';
  const P = list.map(([x, w, h, p]) => [x, w, h * (1 + 0.16 * Math.sin(t * 6.3 + p * 2.3) + 0.07 * Math.sin(t * 10.7 + p * 4.1)), 5 * Math.sin(t * 3.1 + p) + 2.2 * Math.sin(t * 7.9 + p * 3)]);
  const glow = Skia.PathBuilder.Make();
  for (const [x, w, h] of P) glow.addOval(Skia.XYWHRect(x - w * 0.95, base - h * 0.35 - h * 0.6, w * 1.9, h * 1.2));
  const layers = FLAME.map(([, k]) => {
    const b = Skia.PathBuilder.Make();
    for (const [x, w, h, sw] of P) tear(b, x + sw * (1 - k) * 0.4, base + (1 - k) * -2, w * (k * 0.85 + 0.15), h * k, sw * k);
    return b.build();
  });
  return { glow: glow.build(), layers };
}
// a rounded strip in the hearth's perspective (the time bar and its parts)
function capL(x0: number, x1: number, yc: number, r: number) {
  'worklet';
  const b = Skia.PathBuilder.Make();
  const n = 10;
  const pts: number[][] = [];
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / n;
    pts.push([x1 - r + Math.cos(a) * r, yc + Math.sin(a) * r]);
  }
  for (let i = 0; i <= n; i++) {
    const a = Math.PI / 2 + (Math.PI * i) / n;
    pts.push([x0 + r + Math.cos(a) * r, yc + Math.sin(a) * r]);
  }
  pts.forEach(([x, y], i) => {
    const [sx, sy] = FACE(x / FW, y / FD);
    if (i) b.lineTo(sx, sy);
    else b.moveTo(sx, sy);
  });
  b.close();
  return b.build();
}
// the two candles on the mantel: the wick's foot x, y, the flame's width and height, the light's radius, a phase of its own
const CANDLES = [[84.6, 326.4, 11.6, 19.6, 30, 0], [109.1, 340, 9.8, 16.2, 24, 2.7]] as const;
// A candle flame at time t. It stands on its wick and only its upper part leans: slow breathing, a small quick shiver, and
// now and then a draught that bends it and makes it duck. `lit` = how bright it is, for its light on the wall
function candle([x, y, w, h, , p]: (typeof CANDLES)[number], t: number) {
  'worklet';
  const draught = Math.pow(Math.max(0, Math.sin(t * 0.53 + p * 1.9)), 8);
  const lean = 0.9 * Math.sin(t * 1.7 + p) + 0.45 * Math.sin(t * 4.3 + p * 2.1) + draught * (3.2 + 1.1 * Math.sin(t * 11 + p));
  const tall = 1 + 0.07 * Math.sin(t * 2.3 + p * 1.3) + 0.035 * Math.sin(t * 7.1 + p * 3) - 0.2 * draught;
  const drop = (kw: number, kh: number, up: number) => {
    const b = Skia.PathBuilder.Make();
    const by = y - 1.2 - up, W = (w * kw) / 2, H = h * kh * tall, tx = x + lean * kh, my = by - H * 0.36;
    b.moveTo(tx, by - H);
    b.cubicTo(x + lean * 0.45 * kh + W * 0.28, by - H * 0.74, x + W + lean * 0.1, by - H * 0.56, x + W, my);
    b.cubicTo(x + W, by - H * 0.12, x + W * 0.5, by, x, by);
    b.cubicTo(x - W * 0.5, by, x - W, by - H * 0.12, x - W, my);
    b.cubicTo(x - W + lean * 0.1, by - H * 0.56, x + lean * 0.45 * kh - W * 0.28, by - H * 0.74, tx, by - H);
    b.close();
    return b.build();
  };
  return { rim: drop(1.12, 1.07, -0.4), body: drop(0.94, 0.94, 0), core: drop(0.56, 0.56, 0.7), lit: 0.34 + 0.9 * (tall - 1) + 0.05 * Math.sin(t * 9 + p) };
}
function CandleFlame({ of, time }: { of: (typeof CANDLES)[number]; time: SharedValue<number> }) {
  const [x, y, , h, r] = of;
  const f = useDerivedValue(() => candle(of, time.value));
  const rim = useDerivedValue(() => f.value.rim);
  const body = useDerivedValue(() => f.value.body);
  const core = useDerivedValue(() => f.value.core);
  const lit = useDerivedValue(() => f.value.lit);
  const cy = y - h * 0.5;
  return (
    <>
      <Path path={rim} color="#FF9A2E" />
      <Path path={body} color="#FFE766" />
      <Path path={core} color="#FFFBD6" />
      <Oval x={x - 1.15} y={y - 5} width={2.3} height={5.6} color="#A8420F" />
      <Group blendMode="screen" opacity={lit}>
        <Circle cx={x} cy={cy} r={r}>
          <RadialGradient c={vec(x, cy)} r={r} colors={['rgba(255,211,107,0.9)', 'rgba(255,190,90,0.35)', 'rgba(255,190,90,0)']} positions={[0, 0.4, 1]} />
        </Circle>
      </Group>
    </>
  );
}
const TRACK = { x0: 80, x1: 488, yc: FD * 0.5, r: 30 };

function useNow(active: boolean, duration: number) {
  const [p, setP] = useState({ t: 0, d: duration });
  useEffect(() => {
    if (!active) return;
    const tick = () => {
      const now = playClock.at ? playClock.t + (playClock.playing ? ((Date.now() - playClock.at) / 1000) * getLiveRate() : 0) : 0;
      setP({ t: now, d: duration });
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [active, duration]);
  return p;
}
const clock = (s: number) => {
  const v = Math.max(0, Math.floor(s || 0));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
};

export function FireplaceNowPlaying({ onClose }: { onClose: () => void }) {
  const t = useT();
  const win = useScreenSize();
  const reduced = useReducedMotion();
  const stage = usePlayerTransition();
  const pickFx = useSoundSheet();
  const { track, isPlaying, duration, togglePlay, next, prev, toggleShuffle, cycleRepeat, liked, toggleLike, seekTo, shuffle, repeat } = usePlayerPick(
    'track', 'isPlaying', 'duration', 'togglePlay', 'next', 'prev', 'toggleShuffle', 'cycleRepeat', 'liked', 'toggleLike', 'seekTo', 'shuffle', 'repeat'
  );
  const idle = track.id === 'none';
  const title = (idle ? t('np.idleTitle') : track.title).toLocaleUpperCase();
  const artist = idle ? t('np.idleArtist') : track.artist;
  const isLiked = liked.has(track.id);
  const [queueOpen, setQueueOpen] = useState(false);
  const lyr = useLyrics(track, stage.active, duration);

  // ---- the stage scaled to cover the screen
  const W = win.width;
  const H = win.height;
  const k = Math.max(W / SW, H / SH);
  const ox = (W - SW * k) / 2;
  const oy = (H - SH * k) / 2;
  const at = (x: number, y: number, w: number, h: number) => ({ position: 'absolute' as const, left: ox + x * k, top: oy + y * k, width: w * k, height: h * k });
  const stageTf = useMemo(() => [{ translateX: ox }, { translateY: oy }, { scale: k }], [ox, oy, k]);

  // ---- one clock for the fire
  const time = useSharedValue(0);
  const frame = useFrameCallback((info) => {
    'worklet';
    time.value = (time.value + Math.min(0.05, (info.timeSincePreviousFrame ?? 16) / 1000)) % 1000;
  }, false);
  const running = stage.active && !stage.moving && !reduced;
  useEffect(() => {
    frame.setActive(running);
  }, [running, frame]);
  const back = useDerivedValue(() => flames(BACK, time.value, FB.fire + 8));
  const front = useDerivedValue(() => flames(FRONT, time.value + 0.4, FB.fire + 12));
  const backGlow = useDerivedValue(() => back.value.glow);
  const frontGlow = useDerivedValue(() => front.value.glow);
  const b0 = useDerivedValue(() => back.value.layers[0]);
  const b1 = useDerivedValue(() => back.value.layers[1]);
  const b2 = useDerivedValue(() => back.value.layers[2]);
  const b3 = useDerivedValue(() => back.value.layers[3]);
  const f0 = useDerivedValue(() => front.value.layers[0]);
  const f1 = useDerivedValue(() => front.value.layers[1]);
  const f2 = useDerivedValue(() => front.value.layers[2]);
  const f3 = useDerivedValue(() => front.value.layers[3]);
  const bl = [b0, b1, b2, b3];
  const fl = [f0, f1, f2, f3];
  const sparks = useDerivedValue(() => {
    const b = Skia.PathBuilder.Make();
    const tt = time.value;
    for (let i = 0; i < 10; i++) {
      const s = 0.5 + ((i * 37) % 10) / 12, o = i * 0.7;
      const u = ((tt * s + o) % 2) / 2;
      b.addCircle(FB.x0 + 20 + ((i * 53) % 110) + 8 * Math.sin(tt * 4 + i), FB.fire - u * 120, 1.6 * (1 - u) + 0.3);
    }
    return b.build();
  });
  const glowOp = useDerivedValue(() => 0.85 + 0.15 * Math.sin(time.value * 6.1) + 0.06 * Math.sin(time.value * 13.7));
  const coverGlow = useAnimatedStyle(() => ({ opacity: 0.08 + 0.05 * Math.sin(time.value * 6.1) }));

  // ---- fonts: the hand face for the title and the smoke lyrics, Nunito Black for the artist. Neither has Chinese,
  // Japanese or Korean letters: a text with a letter the face lacks is written by the phone's own font instead
  const hand26 = useFont(require('../../assets/fonts/ZyxHand.ttf'), TITLE_MAX);
  const hand18 = useFont(require('../../assets/fonts/ZyxHand.ttf'), 18);
  const toon12 = useFont(require('../../assets/fonts/ZyxToon-Black.ttf'), 13);
  const titleFit = useMemo(() => (hand26 ? fitLine(hand26, title, TITLE_W, TITLE_MIN / TITLE_MAX) : null), [hand26, title]);
  const artistFit = useMemo(() => (toon12 ? fitLine(toon12, artist, 250, 0.8) : null), [toon12, artist]);
  const room = useImage(ROOM);
  const logs = useImage(LOGS);

  // ---- the time bar on the hearth
  const pos = useNow(stage.active, duration);
  const at01 = useSharedValue(0); // where the cookie is, 0…1
  const held = useSharedValue(0); // 1 = a finger has the cookie
  const [scrub, setScrub] = useState<number | null>(null); // the second under the finger, for the number on the left
  useEffect(() => {
    if (scrub == null) at01.value = pos.d > 0 ? Math.min(1, Math.max(0, pos.t / pos.d)) : 0;
  }, [pos, scrub, at01]);
  // let go: the sound jumps there; the cookie waits a moment for the player's clock, so it does not flick back
  const release = (v: number) => {
    setScrub(Math.floor(v * duration));
    seekTo(v * duration);
    setTimeout(() => setScrub(null), 700);
  };
  // the bar lies in perspective: a finger's x is read along the bar's own middle line
  const along = (px: number) => {
    'worklet';
    const l = FACE(TRACK.x0 / FW, 0.5)[0], rr = FACE(TRACK.x1 / FW, 0.5)[0];
    return Math.min(1, Math.max(0, ((px - ox) / k - l) / (rr - l)));
  };
  const seekPan = usePanGesture({
    minDistance: 0,
    enabled: duration > 0,
    onActivate: (e) => {
      'worklet';
      held.value = withTiming(1, { duration: 120 });
      at01.value = along(e.absoluteX);
      scheduleOnRN(setScrub, Math.floor(at01.value * duration));
      scheduleOnRN(hapticTick);
    },
    onUpdate: (e) => {
      'worklet';
      const was = Math.floor(at01.value * duration);
      at01.value = along(e.absoluteX);
      const now = Math.floor(at01.value * duration);
      if (now !== was) scheduleOnRN(setScrub, now);
    },
    onDeactivate: () => {
      'worklet';
      held.value = withTiming(0, { duration: 160 });
      scheduleOnRN(release, at01.value);
    },
  });
  // a plain tap on the bar (the pan needs a movement to start)
  const seekTap = useTapGesture({
    enabled: duration > 0,
    onActivate: (e) => {
      'worklet';
      at01.value = withTiming(along(e.absoluteX), { duration: 160 });
      scheduleOnRN(release, along(e.absoluteX));
    },
  });
  const seekGesture = useExclusiveGestures(seekPan, seekTap);
  const bar = useDerivedValue(() => {
    const p = at01.value;
    const big = 1 + 0.25 * held.value;
    const { x0, x1, yc, r } = TRACK;
    const xp = x0 + (x1 - x0) * p;
    const xe = Math.max(x0 + 2 * r, xp + r * 0.6);
    const [kx, ky] = FACE(xe / FW - (r * 0.6) / FW, yc / FD);
    const cookie = Skia.PathBuilder.Make();
    const edge = Skia.PathBuilder.Make();
    const n = 22;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, j = 1 + 0.07 * Math.sin(a * 5 + 1) + 0.04 * Math.sin(a * 9);
      const x = kx + Math.cos(a) * 12 * j * big, y = ky - 2.5 + Math.sin(a) * 6.6 * j * big;
      if (i) {
        cookie.lineTo(x, y);
        edge.lineTo(x, y + 2.6);
      } else {
        cookie.moveTo(x, y);
        edge.moveTo(x, y + 2.6);
      }
    }
    cookie.close();
    edge.close();
    return {
      halo: capL(x0 - 5, x1 + 5, yc, r + 5),
      groove: capL(x0, x1, yc, r),
      inner: capL(x0 + 3, x1 - 3, yc + 6, r - 6),
      fillEdge: capL(x0 + 2, xe, yc + 3, r - 3),
      fill: capL(x0 + 2, xe, yc + 1, r - 4),
      shine: capL(x0 + 10, xe - 8, yc - 4, r - 14),
      cookie: cookie.build(),
      cookieEdge: edge.build(),
      kx,
      ky: ky - 2.5,
    };
  });
  const barHalo = useDerivedValue(() => bar.value.halo);
  const barGroove = useDerivedValue(() => bar.value.groove);
  const barInner = useDerivedValue(() => bar.value.inner);
  const barFillEdge = useDerivedValue(() => bar.value.fillEdge);
  const barFill = useDerivedValue(() => bar.value.fill);
  const barShine = useDerivedValue(() => bar.value.shine);
  const cookiePath = useDerivedValue(() => bar.value.cookie);
  const cookieEdge = useDerivedValue(() => bar.value.cookieEdge);
  const chipsTf = useDerivedValue(() => [{ translateX: bar.value.kx }, { translateY: bar.value.ky }, { scale: 1 + 0.25 * held.value }]);

  // ---- the smoke lyric: the line being sung rises out of the fire and drifts into the chimney
  const lines = lyr.status === 'done' && lyr.lyrics?.synced ? lyr.lyrics.lines : null;
  const [shown, setShown] = useState<{ i: number; d: number }>({ i: -1, d: 4.2 });
  useEffect(() => {
    if (!lines || !stage.active) return;
    const tick = () => {
      const now = playClock.at ? playClock.t + (playClock.playing ? ((Date.now() - playClock.at) / 1000) * getLiveRate() : 0) : 0;
      let i = -1;
      for (let j = 0; j < lines.length; j++) {
        const lt = lines[j].t;
        if (lt != null && lt <= now + 0.15) i = j;
        else if (lt != null) break;
      }
      setShown((s) => {
        if (s.i === i) return s;
        const t0 = i >= 0 ? lines[i].t ?? 0 : 0;
        const t1 = i + 1 < lines.length ? lines[i + 1].t ?? t0 + 4.2 : t0 + 4.2;
        return { i, d: Math.min(7, Math.max(2.4, t1 - t0)) };
      });
    };
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [lines, stage.active]);
  // no timed words for this song: the fire says so once, instead of staying silent as if something were broken
  const none = !idle && lyr.status === 'done' && !lines;
  const sung = none ? t('np.noTimedLyrics') : lines && shown.i >= 0 ? (lines[shown.i]?.text ?? '').trim() : '';
  const LW = FB.x1 - FB.x0 - 22;
  const LCX = (FB.x0 + FB.x1) / 2;
  const smokeLines = useMemo(() => {
    if (!hand18 || !sung || lacks(hand18, sung)) return null;
    const tw = (s: string) => hand18.getTextWidth(s) + s.length * 0.4;
    let ls = [sung];
    if (tw(sung) > LW) {
      const w = sung.split(/\s+/);
      let best: [number, string, string] | null = null;
      for (let j = 1; j < w.length; j++) {
        const a = w.slice(0, j).join(' '), b = w.slice(j).join(' ');
        const m = Math.max(tw(a), tw(b));
        if (!best || m < best[0]) best = [m, a, b];
      }
      if (best) ls = [best[1], best[2]];
    }
    const wid = Math.max(...ls.map(tw));
    const fs = wid > LW ? LW / wid : 1;
    return { ls: ls.map((s) => ({ s, w: tw(s) })), fs };
  }, [hand18, sung, LW]);
  const rise = useSharedValue(1);
  useEffect(() => {
    rise.value = 0;
    rise.value = withTiming(1, { duration: (none ? 6 : shown.d) * 1000, easing: Easing.linear });
  }, [shown.i, shown.d, none, track.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const YBOT = FB.y1 - 40, YHOLD = FB.y0 + (FB.y1 - FB.y0) * 0.34, YTOP = FB.y0 - 38; // past the top edge of the opening: the words slip behind the stone, up the flue
  const smoke = useDerivedValue(() => {
    const u = rise.value;
    const sm = (a: number, b: number, x: number) => {
      const v = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return v * v * (3 - 2 * v);
    };
    const a = sm(0, 0.26, u), b = sm(0.72, 1, u);
    return { y: YBOT + (YHOLD - YBOT) * a + (YTOP - YHOLD) * b, op: Math.min(a * 1.2, 1) * (1 - b * 0.55), blur: 2.4 * (1 - a) + 0.55 + 2 * b, sx: 1 - 0.3 * b };
  });
  const smokeTf = useDerivedValue(() => [{ translateX: LCX }, { translateY: smoke.value.y }, { scaleX: smoke.value.sx }, { skewX: Math.sin(time.value * 1.1) * 0.05 }, { scale: smokeLines?.fs ?? 1 }]);
  const smokeOp = useDerivedValue(() => smoke.value.op);
  const smokeBlur = useDerivedValue(() => smoke.value.blur);
  const hazeOp = useDerivedValue(() => smoke.value.op * 0.5);
  const hazeTf = useDerivedValue(() => [{ translateX: LCX }, { translateY: smoke.value.y - 4 }, { scaleY: 0.42 }]);
  // a line in letters the hand face lacks: the same rise, written by the phone's own font
  const plainSmoke = !!sung && !!hand18 && !smokeLines;
  const plainStyle = useAnimatedStyle(() => ({ opacity: smoke.value.op, transform: [{ translateY: (smoke.value.y - YHOLD) * k }, { scaleX: smoke.value.sx }] }));
  const firebox = useMemo(() => Skia.XYWHRect(FB.x0 + 6, FB.y0, FB.x1 - FB.x0 - 12, FB.y1 - FB.y0), []);
  const fireClip = useMemo(() => Skia.XYWHRect(FB.x0, FB.y0, FB.x1 - FB.x0, FB.y1 - FB.y0), []);

  // ---- the pillows: a short squash on the one pressed
  const btn = (key: keyof typeof PILLOW, label: string, onPress: () => void, selected?: boolean, one?: boolean) => {
    const [cx, cy, w] = PILLOW[key];
    const h = w * 0.86;
    const [x0, y0, x1, y1] = CUT[key];
    const left = cx - w / 2, top = cy - h / 2;
    return (
      <PillowButton key={key} label={label} selected={selected} reduced={!!reduced} onPress={onPress} style={at(left, top, w, h)} pillow={{ position: 'absolute', left: (x0 - left) * k, top: (y0 - top) * k, width: (x1 - x0) * k, height: (y1 - y0) * k }}>
        {/* both pictures stay mounted, so switching never flashes an empty pillow while one is decoded */}
        {([[isPlaying ? PILLOWS_PAUSE : PILLOWS_PLAY, !selected], [PILLOWS_ON, !!selected]] as const).map(([src, show], i) =>
          i === 1 && selected == null ? null : (
            <Image key={i} source={src} fadeDuration={0} style={{ position: 'absolute', left: (PILLOWS_AT.x - x0) * k, top: (PILLOWS_AT.y - y0) * k, width: PILLOWS_AT.w * k, height: PILLOWS_AT.h * k, opacity: show ? 1 : 0 }} />
          )
        )}
        {/* repeat one song: a "1" on the corner of the lit pillow */}
        {one ? (
          <View style={{ position: 'absolute', right: 8 * k, top: 1.5 * k, width: 15 * k, height: 15 * k, borderRadius: 7.5 * k, backgroundColor: '#C8323C', borderWidth: 1.5 * k, borderColor: '#FFF4E2', alignItems: 'center', justifyContent: 'center' }}>
            <Text allowFontScaling={false} style={{ color: '#FFF4E2', fontSize: 9 * k, lineHeight: 11 * k, fontWeight: '900' }}>1</Text>
          </View>
        ) : null}
      </PillowButton>
    );
  };

  // ---- the way in and out: the door's timeline (PlayerTransition), and the pull-down that shuts it under the finger
  const door = useDerivedValue(() => (reduced ? 1 : fireSolo.value ? fireDoor.value : Math.min(fireDoor.value, fireByPull(playerProgress.value))));
  const swing = useDerivedValue(() => {
    const x = Math.min(1, Math.max(0, door.value / 0.62));
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  });
  const roomStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1.12 - 0.12 * swing.value }] }));

  const carved = (s: string, font: SkFontT, wide: boolean) => (
    <>
      {/* carved: the lit lip under the groove, the groove wall, then its floor */}
      <SkText x={0} y={wide ? 1.3 : 0.9} text={s} font={font} color="#C47A78" opacity={0.75} />
      <SkText x={0} y={0} text={s} font={font} color="#1C050C" />
      {wide ? <SkText x={0} y={0} text={s} font={font} color="#1C050C" style="stroke" strokeWidth={1.2} strokeJoin="round" /> : null}
      <SkText x={0} y={wide ? -1.1 : -0.7} text={s} font={font} color="#3D1322" />
    </>
  );
  // the same carving written by the phone's own font (Chinese, Japanese, Korean titles)
  const carvedPlain = (s: string, y: number, w: number, size: number, h: number) => (
    <View pointerEvents="none" style={at(SW / 2 - w / 2, y, w, h)}>
      {([[1.3, '#C47A78'], [0, '#1C050C'], [-1, '#3D1322']] as const).map(([dy, c]) => (
        <Text key={c} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ position: 'absolute', left: 0, right: 0, top: dy * k, textAlign: 'center', fontFamily: undefined, fontWeight: '900', fontSize: size * k, lineHeight: h * k, color: c }}>{s}</Text>
      ))}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#2A1420', overflow: 'hidden' }}>
      {/* only while open: the player stays mounted when closed, and white clock digits vanished on the pale Home */}
      {stage.active ? <StatusBar barStyle="light-content" /> : null}
      <Animated.View style={[StyleSheet.absoluteFill, roomStyle]}>
      {/* the plain picture stays underneath until the canvas has decoded its own copy */}
      <Image source={ROOM} style={at(0, 0, SW, SH)} />
      {/* One canvas for the picture and everything that glows: light is mixed with the bricks and the wood ("screen"),
          and that only works on the same canvas. On a canvas of its own it lay over the room like fog (22/12) */}
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Group transform={stageTf}>
          {room ? <SkImage image={room} x={0} y={0} width={SW} height={SH} fit="fill" /> : null}
          {hand26 && titleFit ? <Group transform={[{ translateX: titleFit.x }, { translateY: 94 }, { scale: titleFit.k }]}>{carved(titleFit.s, hand26, true)}</Group> : null}
          {toon12 && artistFit ? <Group transform={[{ translateX: artistFit.x }, { translateY: 145.6 }, { scale: artistFit.k }]}>{carved(artistFit.s, toon12, false)}</Group> : null}
          {/* the fire, between the back bricks and the logs */}
          <Group clip={fireClip}>
            <Path path={backGlow} color="#FF7A22" opacity={0.4} blendMode="screen">
              <BlurMask blur={7} style="normal" />
            </Path>
            {FLAME.map(([c], i) => (
              <Path key={`b${i}`} path={bl[i]} color={c} />
            ))}
            <Path path={frontGlow} color="#FF7A22" opacity={0.45} blendMode="screen">
              <BlurMask blur={7} style="normal" />
            </Path>
            {FLAME.map(([c], i) => (
              <Path key={`f${i}`} path={fl[i]} color={c} />
            ))}
          </Group>
          {logs ? <SkImage image={logs} x={LOGS_AT.x} y={LOGS_AT.y} width={LOGS_AT.w} height={LOGS_AT.h} fit="fill" /> : null}
          <Group clip={fireClip}>
            <Path path={sparks} color="#FFE08A" />
          </Group>
          {/* the lyric as smoke */}
          {sung ? (
            <Group clip={firebox}>
              <Group opacity={hazeOp}>
                <Group transform={hazeTf}>
                  <Circle cx={0} cy={0} r={60} color="#1A0C08">
                    <BlurMask blur={14} style="normal" />
                  </Circle>
                </Group>
              </Group>
              {smokeLines && hand18 ? (
              <Group transform={smokeTf} opacity={smokeOp}>
                {smokeLines.ls.map((l, j) => {
                  const dy = (j - (smokeLines.ls.length - 1) / 2) * 23 + 6;
                  return (
                    <Group key={`${shown.i}-${j}`}>
                      <SkText x={-l.w / 2} y={dy} text={l.s} font={hand18} color="#EFE3D8" opacity={0.55} style="stroke" strokeWidth={5} strokeJoin="round">
                        <Blur blur={7} />
                      </SkText>
                      <SkText x={-l.w / 2} y={dy} text={l.s} font={hand18} color="#F6EEE6">
                        <Blur blur={smokeBlur} />
                      </SkText>
                    </Group>
                  );
                })}
              </Group>
              ) : null}
            </Group>
          ) : null}
          {/* the fire's light over the room, and the candles */}
          <Group blendMode="screen" opacity={glowOp}>
            <Circle cx={195} cy={528.8} r={380}>
              <RadialGradient c={vec(195, 528.8)} r={380} colors={['rgba(255,179,92,0.4)', 'rgba(255,138,61,0.1)', 'rgba(255,138,61,0)']} positions={[0, 0.5, 1]} />
            </Circle>
          </Group>
          {CANDLES.map((c) => (
            <CandleFlame key={c[0]} of={c} time={time} />
          ))}
          {/* the time bar on the hearth: milk white, a cookie as the knob */}
          <Path path={barHalo} color="#7A3418" opacity={0.35} />
          <Path path={barGroove} color="#2E120C" opacity={0.8} />
          <Path path={barInner} color="#1E0A06" opacity={0.45} />
          <Path path={barFillEdge} color="#EADFCD" />
          <Path path={barFill} color="#FFFAF0" />
          <Path path={barShine} color="#FFFFFF" opacity={0.8} />
          <Group transform={chipsTf}>
            <Oval x={-13} y={0} width={26} height={9} color="#2A0C08" opacity={0.35} />
          </Group>
          <Path path={cookieEdge} color="#9A5A24" />
          <Path path={cookiePath} color="#D99A4E" />
          <Group transform={chipsTf}>
            {[[-6, -1, 1.7], [1, -3, 1.5], [5, 1, 1.8], [-1, 2.5, 1.4], [7.5, -2.5, 1.2], [-8, 2, 1.1], [2, 0, 1]].map(([cx, cy, r], i) => (
              <Circle key={i} cx={cx} cy={cy} r={r} color="#4A2414" />
            ))}
          </Group>
        </Group>
      </Canvas>
      {/* the cover on the chimney wall, warmed by the fire */}
      <View style={[at(COVER.x, COVER.y, COVER.s, COVER.s), { borderRadius: COVER.r * k, borderCurve: 'circular', overflow: 'hidden', backgroundColor: track.color ?? '#233A63' }]}>
        {track.thumb ? <SmartImage url={track.thumb} size={Math.round(COVER.s * k * 3)} style={StyleSheet.absoluteFill} /> : null}
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 7 * k, backgroundColor: 'rgba(30,12,44,0.38)' }} />
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#FF9A50' }, coverGlow]} />
      </View>
      {hand26 && !titleFit ? carvedPlain(title, 70, TITLE_W, 21, 30) : null}
      {toon12 && !artistFit ? carvedPlain(artist, 131, 250, 12.5, 20) : null}
      {plainSmoke ? (
        <View pointerEvents="none" style={[at(FB.x0 + 6, FB.y0, FB.x1 - FB.x0 - 12, FB.y1 - FB.y0), { overflow: 'hidden' }]}>
          <Animated.View style={[{ position: 'absolute', left: 4 * k, right: 4 * k, top: (YHOLD - FB.y0 - 24) * k }, plainStyle]}>
            <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6} style={{ textAlign: 'center', fontFamily: undefined, fontWeight: '700', fontSize: 16 * k, lineHeight: 23 * k, color: '#F6EEE6', textShadowColor: '#EFE3D8', textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 9 }}>{sung}</Text>
          </Animated.View>
        </View>
      ) : null}

      {/* the time at both ends of the hearth's front */}
      {([[83.4, clock(scrub ?? pos.t)], [303.1, clock(pos.d)]] as const).map(([x, s]) => (
        <Text key={x} style={[styles.time, { left: ox + (x - 30) * k, top: oy + 588 * k, width: 60 * k, fontSize: 10 * k }]}>{s}</Text>
      ))}

      {/* the pillows on the rug (drawn in the room's perspective; the play pillow shows play or pause) */}
      {btn('shuf', 'Shuffle', toggleShuffle, shuffle)}
      {btn('prev', 'Previous', prev)}
      {btn('play', isPlaying ? 'Pause' : 'Play', togglePlay)}
      {btn('next', 'Next', next)}
      {btn('rep', repeat === 'one' ? 'Repeat one' : 'Repeat', cycleRepeat, repeat !== 'off', repeat === 'one')}
      {btn('heart', 'Like', () => !idle && toggleLike(track.id), isLiked)}
      {btn('phones', t('fx.title'), pickFx)}
      {btn('queue', t('queue.title'), () => setQueueOpen(true))}

      {/* pull down over the room to close; the chevron closes too */}
      <CloseZone>
        <View collapsable={false} accessible accessibilityRole="header" accessibilityLabel={`${track.title} — ${artist}`} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: oy + 430 * k }} />
      </CloseZone>
      {/* the time bar: press or drag anywhere along the hearth's edge */}
      <GestureDetector gesture={seekGesture}>
        <View collapsable={false} accessible accessibilityRole="adjustable" accessibilityLabel={`${clock(scrub ?? pos.t)} / ${clock(pos.d)}`} style={at(56, 562, 278, 44)} />
      </GestureDetector>
      <Tap kind="button" radius={14} haptic="light" onPress={onClose} accessibilityLabel={t('common.close')} style={[at(22, 50, 40, 40), { borderRadius: 14 * k, backgroundColor: 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center' }]}>
        <Ionicons name="chevron-down" size={22 * k} color="#FFFFFF" />
      </Tap>
      <PlayerDots track={track} glyph={21 * k} style={[at(328, 50, 40, 40), { borderRadius: 14 * k, backgroundColor: 'rgba(0,0,0,0.25)' }]} />
      </Animated.View>
      <Door door={door} swing={swing} W={W} H={H} />
      <QueueSheet visible={queueOpen} onClose={() => setQueueOpen(false)} />
    </View>
  );
}

// A pillow button: pressed flat onto the rug, its foot staying where it is, then straight back up. The press runs on the
// UI thread from the finger itself: through a JS press handler the pillow stayed down for as long as JS was busy loading
// the next song (Tyson 22/12). maxDuration ends just before the 450 ms hold that opens the player picker
function PillowButton({ label, selected, reduced, onPress, style, pillow, children }: { label: string; selected?: boolean; reduced: boolean; onPress: () => void; style: object; pillow: object; children: React.ReactNode }) {
  const press = useSharedValue(0);
  const latest = useRef(onPress);
  latest.current = onPress;
  const fire = useCallback(() => {
    hapticSnap();
    latest.current();
  }, []);
  const tap = useTapGesture({
    maxDuration: 440,
    onBegin: () => {
      'worklet';
      press.value = withTiming(1, { duration: 55 });
    },
    onActivate: () => {
      'worklet';
      scheduleOnRN(fire);
    },
    onFinalize: () => {
      'worklet';
      // even the quickest tap goes all the way down first
      press.value = withSequence(withTiming(1, { duration: 45 }), withTiming(0, { duration: 130, easing: Easing.out(Easing.cubic) }));
    },
  });
  const flat = useAnimatedStyle(() => ({ transform: [{ scaleY: reduced ? 1 : 1 - 0.11 * press.value }] }));
  return (
    <GestureDetector gesture={tap}>
      <View collapsable={false} accessible accessibilityRole="button" accessibilityLabel={label} accessibilityState={selected == null ? undefined : { selected }} onAccessibilityTap={fire} style={style}>
        <Animated.View pointerEvents="none" style={[pillow, { overflow: 'hidden', transformOrigin: 'center bottom' }, flat]}>
          {children}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

// The way in: the mini player has grown into this door; it swings inward past 100° until it has left the screen, while
// the room brightens, the frost on the edges melts and a little snow blows in. Going out runs the same line backwards
const BLOWN = [...Array(9)].map((_, i) => ({ x: 40 + i * 37, y: -20 - (i % 3) * 30, s: 0.6 + (i % 4) * 0.2, ph: i * 1.3 }));
function Door({ door, swing, W, H }: { door: SharedValue<number>; swing: SharedValue<number>; W: number; H: number }) {
  const k = W / SW;
  // The door leaf is drawn by Skia, not turned as a native view: Android keeps only x and y of a view's 3D shift, so
  // there the door spun round its own middle and floated into the room (Tyson 22/12). Turned about its left edge, seen
  // from in front of the middle of the screen
  const leaf = useDerivedValue(() => [
    { translateX: W / 2 }, { translateY: H / 2 }, { perspective: 760 },
    { translateX: -W / 2 }, { rotateY: (118 * swing.value * Math.PI) / 180 }, { translateY: -H / 2 },
  ]);
  const leafOp = useDerivedValue(() => (swing.value > 0.995 ? 0 : 1));
  const shade = useDerivedValue(() => 0.55 * swing.value);
  const shape = useMemo(() => Skia.RRectXY(Skia.XYWHRect(0, 0, W, H), 45 * k, 45 * k), [W, H, k]);
  const wood = useImage(DOOR);
  const dim = useAnimatedStyle(() => ({ opacity: 0.6 * (1 - swing.value) }));
  const frost = useDerivedValue(() => 1 - interpolate(door.value, [0.55, 1], [0, 1], 'clamp'));
  const flakes = useDerivedValue(() => {
    const b = Skia.PathBuilder.Make();
    const u = (door.value - 0.3) / 0.7;
    if (u > 0 && u < 1) for (const f of BLOWN) b.addCircle((f.x + u * 60 * f.s + 8 * Math.sin(u * 4 + f.ph)) * k, (f.y + u * 460 * f.s) * k, 4.5 * f.s * k * (1 - 0.6 * u));
    return b.build();
  });
  const flakeOp = useDerivedValue(() => interpolate(door.value, [0.3, 0.7, 1], [0.9, 0.9, 0], 'clamp'));
  const hide = useAnimatedStyle(() => ({ display: door.value >= 1 ? 'none' : 'flex' }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, hide]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#0B0610' }, dim]} />
      <Canvas style={StyleSheet.absoluteFill}>
        <Group opacity={frost}>
          <Rect x={0} y={0} width={W} height={H}>
            <RadialGradient c={vec(W / 2, H / 2)} r={H * 0.62} colors={['rgba(255,255,255,0)', 'rgba(235,245,255,0.5)', 'rgba(255,255,255,0.85)']} positions={[0.5, 0.82, 1]} />
          </Rect>
        </Group>
        <Path path={flakes} color="#FFFFFF" opacity={flakeOp} />
        {wood ? (
          <Group transform={leaf} opacity={leafOp}>
            <Group clip={shape}>
              <SkImage image={wood} x={0} y={0} width={W} height={H} fit="cover" sampling={{ filter: FilterMode.Linear, mipmap: MipmapMode.Linear }} />
              <Rect x={0} y={0} width={W} height={H} color="#1A0703" opacity={shade} />
            </Group>
          </Group>
        ) : null}
      </Canvas>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  time: { position: 'absolute', textAlign: 'center', color: '#5A1E12', fontWeight: '800', textShadowColor: 'rgba(255,210,168,0.55)', textShadowOffset: { width: 0, height: 1.1 }, textShadowRadius: 0 },
});
