// "Underwater": a sea in section. Four swells of different length, height, speed and direction roll at the surface; the
// headphones hang at the picked depth and the water gets darker the deeper they are. Drag up or down anywhere on it.
// Each swell is one drawing slid along by whole wavelengths on the UI thread, so nothing is redrawn while it moves.
import React, { memo, useEffect, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { runLoop } from '../../nav/motion';
import { EASE_OUT } from '../../theme/motion';
import { hapticTick } from '../haptics';
import { setDepth, useDepth } from '../../player/fxEngine';
import type { DeckLook } from './look';

const TOP = 118; // where the headphones hang at 0 and how much lower at 1
const RUN = 84;

// [wavelength, height of the surface, waves as [height, how many per wavelength, phase], sharp crests, seconds, bob]
type Swell = { P: number; y: number; parts: [number, number, number][]; sharp?: number; s: number; bob: number; back?: boolean };
const SWELLS: Swell[] = [
  { P: 212, y: 78, parts: [[11, 1, 0.4], [5, 2, 1.9]], s: 13, bob: 6 },
  { P: 318, y: 88, parts: [[13, 1, 2.2], [5, 3, 0.5], [2, 5, 2]], s: 17, bob: 8, back: true },
  { P: 159, y: 99, parts: [[8, 1, 1], [3, 2, 0.3]], sharp: 7, s: 8, bob: 5 },
  { P: 265, y: 112, parts: [[9, 1, 3.1], [4, 2, 1.2], [1.8, 5, 0.6]], s: 11, bob: 7, back: true },
];
function crest({ P, y, parts, sharp }: Swell, w: number) {
  let d = '';
  for (let x = 0; x <= w + P + 8; x += 6) {
    const t = (2 * Math.PI * x) / P;
    let v = 0;
    for (const [a, k, p] of parts) v += a * Math.sin(k * t + p);
    if (sharp) v -= sharp * Math.pow(Math.abs(Math.cos(t + parts[0][2])), 3);
    d += `${d ? 'L' : 'M'}${x} ${(y - v).toFixed(1)}`;
  }
  return d;
}

const Swelling = memo(function Swelling({ i, look, w, h, still }: { i: number; look: DeckLook; w: number; h: number; still: boolean }) {
  const s = SWELLS[i];
  const p = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    runLoop(p, s.s * 1000);
    return () => cancelAnimation(p);
  }, [still, p, s]);
  const d = useMemo(() => crest(s, w), [s, w]);
  const W = w + s.P + 8;
  const move = useAnimatedStyle(() => {
    const v = p.value % 1;
    return { transform: [{ translateX: s.back ? -s.P * v : -s.P * (1 - v) }, { translateY: Math.sin(v * Math.PI * 4) * (s.bob / 2) }] };
  });
  const { swells, foam, edge } = look.sea;
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: W, height: h + 12 }, move]}>
      <Svg width={W} height={h + 12}>
        <Path d={`${d}V${h + 12}H0Z`} fill={swells[i]} stroke={edge} strokeWidth={edge ? 2 : 0} />
        {!edge && i > 0 && <Path d={d} fill="none" stroke={foam} strokeWidth={look.dotted ? 4 : i === 2 ? 2.5 : 1.5} opacity={look.dotted || i === 2 ? 1 : 0.45} strokeLinecap="round" strokeDasharray={look.dotted ? [0.1, 7.5] : i === 2 ? [34, 9, 12, 26, 58, 20] : [20, 30, 44, 16]} />}
      </Svg>
    </Animated.View>
  );
});

const BUBBLES: [number, number, number][] = [[-15, 2.4, 0], [13, 3.4, 0.45], [-6, 1.6, 0.7], [18, 2, 0.2]];
function Bubble({ x, r, at, life, color }: { x: number; r: number; at: number; life: SharedValue<number>; color: string }) {
  const st = useAnimatedStyle(() => {
    const v = (life.value + at) % 1;
    return { opacity: v < 0.12 ? v * 7 : (1 - v) * 0.95, transform: [{ translateX: x + v * 7 }, { translateY: -12 - v * 86 }] };
  });
  return <Animated.View style={[{ position: 'absolute', left: -r, top: -r, width: r * 2, height: r * 2, borderRadius: r, borderWidth: 1.3, borderColor: color }, st]} />;
}

export const Sea = memo(function Sea({ look, w, h, label }: { look: DeckLook; w: number; h: number; label: string }) {
  const reduced = useReducedMotion();
  const depth = useDepth();
  const at = useSharedValue(depth); // follows the finger here; the engine gets it in steps of 2 %
  const held = useSharedValue(false);
  const sent = useSharedValue(depth);
  const life = useSharedValue(0);
  useEffect(() => {
    sent.value = depth;
    if (!held.value) at.value = withTiming(depth, { duration: 260, easing: EASE_OUT }); // Reset, or the saved depth
  }, [depth]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (reduced) return;
    runLoop(life, 4600);
    return () => cancelAnimation(life);
  }, [reduced, life]);
  const set = (y: number) => {
    'worklet';
    const v = Math.max(0, Math.min(1, (y - TOP) / RUN));
    at.value = v;
    const step = Math.round(v * 50) / 50;
    if (step === sent.value) return;
    if (Math.floor(step * 10) !== Math.floor(sent.value * 10)) scheduleOnRN(hapticTick);
    sent.value = step;
    scheduleOnRN(setDepth, step);
  };
  const pan = usePanGesture({
    activeOffsetY: [-3, 3],
    failOffsetX: [-24, 24],
    onActivate: (e) => {
      'worklet';
      held.value = true;
      set(e.y);
    },
    onUpdate: (e) => {
      'worklet';
      set(e.y);
    },
    onFinalize: () => {
      'worklet';
      held.value = false;
    },
  });
  const dark = useAnimatedStyle(() => ({ opacity: at.value * 0.74 }));
  const hang = useAnimatedStyle(() => ({ transform: [{ translateY: TOP + at.value * RUN }] }));
  const sway = useAnimatedStyle(() => {
    const a = Math.sin((life.value % 1) * Math.PI * 2);
    return { transform: [{ translateY: a * 2 }, { rotate: `${a * 7}deg` }] };
  });
  const { deep, foam, phones, edge } = look.sea;
  return (
    <GestureDetector gesture={pan}>
      <View
        collapsable={false}
        style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, overflow: 'hidden' }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: `${Math.round(depth * 100)}%` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => setDepth(depth + (e.nativeEvent.actionName === 'increment' ? 0.1 : -0.1))}
      >
        {SWELLS.map((_, i) => (
          <Swelling key={i} i={i} look={look} w={w} h={h} still={reduced} />
        ))}
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top: 92, bottom: 0 }, dark]}>
          <Svg width={w} height={h - 92}>
            <Defs>
              <LinearGradient id="deckDeep" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={deep} stopOpacity={0} />
                <Stop offset="0.45" stopColor={deep} stopOpacity={1} />
              </LinearGradient>
            </Defs>
            <Rect width={w} height={h - 92} fill="url(#deckDeep)" />
          </Svg>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: w / 2, top: 0 }, hang]}>
          {!reduced && BUBBLES.map(([x, r, a]) => <Bubble key={x} x={x} r={r} at={a} life={life} color={foam} />)}
          <Animated.View style={[{ position: 'absolute', left: -32, top: -26 }, sway]}>
            <Svg width={64} height={52} viewBox="-32 -26 64 52">
              <Path d="M-21 4V-1a21 21 0 0 1 42 0V4" fill="none" stroke={edge ?? phones} strokeWidth={4.5} strokeLinecap="round" />
              {[-27, 14].map((x) => (
                <Rect key={x} x={x} y={0} width={13} height={21} rx={6} fill={phones} stroke={edge} strokeWidth={edge ? 2 : 0} />
              ))}
            </Svg>
          </Animated.View>
        </Animated.View>
      </View>
    </GestureDetector>
  );
});
