// Alex without Skia (11/12, Tyson): two flat drawings of the same mascot.
//   AlexPixel  the ball built from a 13 × 13 grid of dots, for the Dot style
//   Alex2D     three flat colours, for the Material style and for phones too weak for the 3D ball
// Eyes are two dots thick everywhere: upright bars when he is calm, arches when happy, flat bars when sleepy or sad.
import React, { useContext, useEffect } from 'react';
import { View, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useFrameCallback, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { alexScroll } from '../data/alexEyes';
import { TabFadeCtx } from './tabFade';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import type { AlexMood } from '../data/alex';

const RED = '#E0342A';
const DARK = '#B92219';
const LIGHT = '#FF6A5E';
type Face = 'calm' | 'happy' | 'flat';
const faceOf = (m: AlexMood): Face => (m === 'happy' ? 'happy' : m === 'open' ? 'calm' : 'flat');

const N = 13;
const arch = (o: number) => [[4, o + 1], [4, o + 2], [5, o], [5, o + 1], [5, o + 2], [5, o + 3], [6, o], [6, o + 3]];
const bar = (o: number) => [[6, o], [6, o + 1], [6, o + 2], [6, o + 3], [7, o], [7, o + 1], [7, o + 2], [7, o + 3]];
const tall = (o: number) => [4, 5, 6, 7].flatMap((r) => [[r, o + 1], [r, o + 2]]);
const EYES: Record<Face, Set<string>> = {
  calm: new Set([...tall(2), ...tall(7)].map(([r, c]) => `${r},${c}`)),
  happy: new Set([...arch(2), ...arch(7)].map(([r, c]) => `${r},${c}`)),
  flat: new Set([...bar(2), ...bar(7)].map(([r, c]) => `${r},${c}`)),
};

// dark: on a dark page the eyes are white dots; on a light page they are ink, so they do not melt into the gaps
export const AlexPixel = React.memo(function AlexPixel({ size, mood = 'open', dark, style }: { size: number; mood?: AlexMood; dark?: boolean; style?: ViewStyle }) {
  const eyes = EYES[faceOf(mood)];
  const mid = (N - 1) / 2;
  const dots: React.ReactNode[] = [];
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const d = Math.hypot(r - mid, c - mid);
      if (d > 6.2) continue;
      const eye = eyes.has(`${r},${c}`);
      const fill = eye ? (dark ? '#FFFFFF' : '#0E0E0E') : (r - 2.4) ** 2 + (c - 3.4) ** 2 < 2.3 ? LIGHT : d > 5.3 && r + c > 13 ? DARK : RED;
      dots.push(<Circle key={`${r}-${c}`} cx={c + 0.5} cy={r + 0.5} r={0.4} fill={fill} />);
    }
  }
  return (
    <View style={[{ width: size, height: size }, style]}>
      <Svg width={size} height={size} viewBox={`0 0 ${N} ${N}`}>
        {dots}
      </Svg>
    </View>
  );
});

// Where the flat Alex looks, the same habits as the 3D ball (Alex.tsx): down while the page scrolls down, a little up
// when it scrolls back, the lower right when it stops, and a glance aside every 6 to 12 seconds. All on the UI thread;
// once his eyes are where he wants them nothing changes, so nothing is redrawn. Off while his tab is hidden.
function useFlatGaze(awake: boolean) {
  const reduced = useReducedMotion();
  const fade = useContext(TabFadeCtx);
  const gx = useSharedValue(0);
  const gy = useSharedValue(0);
  const st = useSharedValue({ on: 0, vx: 0, vy: 0, tx: 0, ty: 0, last: 0, phase: 0, still: 0, hold: 0, next: 7000, glance: 0 });
  useFrameCallback((f) => {
    'worklet';
    const s = st.value;
    const live = fade ? fade.value >= 0.99 : true;
    if (!live || reduced) {
      if (s.on) {
        s.on = 0;
        s.tx = 0;
        s.ty = 0;
        s.vx = 0;
        s.vy = 0;
        s.phase = 0;
        s.glance = 0;
        gx.value = 0;
        gy.value = 0;
      }
      return;
    }
    if (!s.on) {
      s.on = 1;
      s.last = alexScroll.value;
    }
    const dt = Math.min(50, f.timeSincePreviousFrame ?? 16);
    const pos = alexScroll.value;
    const d = pos - s.last;
    s.last = pos;
    if (!awake) {
      s.tx = 0;
      s.ty = 0;
    } else if (Math.abs(d) > 0.6) {
      s.phase = 1;
      s.still = 0;
      s.glance = 0;
      s.tx = 0;
      s.ty = d > 0 ? 1 : -0.7;
    } else if (s.phase === 1) {
      s.still += dt;
      if (s.still > 300) {
        s.phase = 2;
        s.hold = 2600;
        s.tx = 0.85;
        s.ty = 0.75;
      }
    } else if (s.phase === 2) {
      s.hold -= dt;
      if (s.hold <= 0) {
        s.phase = 0;
        s.tx = 0;
        s.ty = 0;
        s.next = 6000 + Math.random() * 6000;
      }
    } else if (s.glance > 0) {
      s.glance -= dt;
      if (s.glance <= 0) {
        s.tx = 0;
        s.ty = 0;
      }
    } else {
      s.next -= dt;
      if (s.next <= 0) {
        s.next = 6000 + Math.random() * 6000;
        s.glance = 1100;
        if (Math.random() < 0.5) {
          s.tx = 1;
          s.ty = 0;
        } else {
          s.tx = 0.85;
          s.ty = -0.75;
        }
      }
    }
    const x = gx.value;
    const y = gy.value;
    if (Math.abs(s.tx - x) < 0.002 && Math.abs(s.ty - y) < 0.002 && Math.abs(s.vx) < 0.002 && Math.abs(s.vy) < 0.002) {
      if (x !== s.tx) gx.value = s.tx;
      if (y !== s.ty) gy.value = s.ty;
      return;
    }
    const h = dt / 1000;
    s.vx += ((s.tx - x) * 170 - s.vx * 20) * h;
    s.vy += ((s.ty - y) * 170 - s.vy * 20) * h;
    gx.value = x + s.vx * h;
    gy.value = y + s.vy * h;
  });
  return { gx, gy, reduced };
}

// '#RRGGBB' or 'rgb(r,g,b)' → [r, g, b]
function rgbOf(c?: string): [number, number, number] | null {
  if (!c) return null;
  const h = /^#([0-9a-fA-F]{6})/.exec(c);
  if (h) {
    const n = parseInt(h[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
// a colour mixed towards black (k < 0) or white (k > 0)
function shade(c: [number, number, number], k: number) {
  const to = k < 0 ? 0 : 255;
  const a = Math.abs(k);
  return `rgb(${c.map((v) => Math.round(v + (to - v) * a)).join(',')})`;
}

// The body is one still drawing; the eyes are a layer of their own that slides over it (he looks about like the 3D
// ball: the eyes move towards where he looks and squeeze a little as they near the edge) and shuts for a blink.
// `color`: the ball's colour when the user wears the flat Alex outside Material (their own Alex colour); red otherwise.
export const Alex2D = React.memo(function Alex2D({ size, mood = 'open', color, style }: { size: number; mood?: AlexMood; color?: string; style?: ViewStyle }) {
  const f = faceOf(mood);
  const c = rgbOf(color);
  const base = c ? shade(c, 0) : RED;
  const dark = c ? shade(c, -0.22) : DARK;
  const light = c ? shade(c, 0.3) : LIGHT;
  const { gx, gy, reduced } = useFlatGaze(mood !== 'asleep' && mood !== 'sleepy');
  const blink = useSharedValue(0);
  useEffect(() => {
    if (reduced || f !== 'calm') return;
    blink.value = withRepeat(withSequence(withDelay(4300, withTiming(1, { duration: 70 })), withDelay(70, withTiming(0, { duration: 90 }))), -1);
    return () => {
      cancelAnimation(blink);
      blink.value = 0;
    };
  }, [reduced, f, blink]);
  const eyes = useAnimatedStyle(() => ({
    transform: [{ translateX: gx.value * size * 0.13 }, { translateY: gy.value * size * 0.11 }, { scaleX: 1 - 0.14 * Math.abs(gx.value) }, { scaleY: (1 - 0.1 * Math.abs(gy.value)) * (1 - 0.88 * blink.value) }],
  }));
  const stroke = { fill: 'none', stroke: '#FFFFFF', strokeWidth: 4.5, strokeLinecap: 'round' as const };
  return (
    <View style={[{ width: size, height: size }, style]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Circle cx={50} cy={50} r={46} fill={base} />
        <Path d="M50 96a46 46 0 0 0 44-59A52 52 0 0 1 22 86a46 46 0 0 0 28 10z" fill={dark} />
        <Ellipse cx={34} cy={27} rx={13} ry={8} fill={light} transform="rotate(-28 34 27)" />
      </Svg>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size }, eyes]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          {f === 'calm' && (
            <>
              <Rect x={34} y={41} width={8} height={18} rx={4} fill="#FFFFFF" />
              <Rect x={58} y={41} width={8} height={18} rx={4} fill="#FFFFFF" />
            </>
          )}
          {f === 'happy' && (
            <>
              <Path d="M31 54 Q38 42 45 54" {...stroke} />
              <Path d="M55 54 Q62 42 69 54" {...stroke} />
            </>
          )}
          {f === 'flat' && (
            <>
              <Path d="M31 54 H45" {...stroke} />
              <Path d="M55 54 H69" {...stroke} />
            </>
          )}
        </Svg>
      </Animated.View>
    </View>
  );
});
