// Reverb (23/12, Tyson's mock A): a microphone in a room. Drag the room, it gets deeper and its ceiling turns into a
// vault, from a studio to a cathedral; four names under it for a quick pick.
// The nine walls and the microphone are drawn from one number on the UI thread, so they stay with the finger; the
// sound hears about every hundredth.
import React, { memo, useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import Animated, { useAnimatedProps, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { hapticTick } from '../haptics';
import { useT } from '../../i18n';
import { roomSeconds, setRoomSize, useReverb } from '../../player/fxEngine';
import { EASE_OUT as EASE } from '../../theme/motion';
import { FOOT_H, PAGE_H, Word } from './pages';
import type { DeckLook } from './look';

const APath = Animated.createAnimatedComponent(Path);
const AG = Animated.createAnimatedComponent(G);
const WALLS = 9;
const PICKS = [0.08, 0.36, 0.62, 0.95]; // where the four names stand
const EYE = 0.47; // the height we look at, a share of the page
export const roomName = (size: number) => (['deck.room0', 'deck.room1', 'deck.room2', 'deck.room3'] as const)[Math.min(3, Math.floor(size * 4))];

// How small the back wall looks
const back = (a: number) => {
  'worklet';
  return 1 / (1.25 + a * a * 5 + a * 2);
};
const n1 = (v: number) => {
  'worklet';
  return Math.round(v * 10) / 10;
};
// Wall i of the ones that are there: a doorway whose top bends more the bigger the room is
function wall(i: number, a: number, w: number) {
  'worklet';
  const n = 2 + a * 6;
  if (i > n + 0.999) return 'M0 0';
  const z = 1 / (1 + ((1 / back(a) - 1) * Math.min(i, n)) / n);
  const vx = w / 2;
  const vy = PAGE_H * EYE;
  const half = (w / 2 + 3) * z;
  const y1 = vy + (PAGE_H - vy + 3) * z;
  const y0 = vy - (vy + 3) * z;
  const ys = y0 + (y1 - y0) * (0.05 + 0.42 * a);
  const k = n1(y0 + (ys - y0) * 0.3);
  const x0 = n1(vx - half);
  const x1 = n1(vx + half);
  return `M${x0} ${n1(y1)}V${n1(ys)}C${x0} ${k} ${n1(vx - half * 0.55)} ${n1(y0)} ${vx} ${n1(y0)}C${n1(vx + half * 0.55)} ${n1(y0)} ${x1} ${k} ${x1} ${n1(ys)}V${n1(y1)}Z`;
}
function floor(a: number, w: number) {
  'worklet';
  const z = back(a);
  const vy = PAGE_H * EYE;
  const y = n1(vy + (PAGE_H - vy + 3) * z);
  return `M-3 ${PAGE_H + 3}H${w + 3}L${n1(w / 2 + (w / 2 + 3) * z)} ${y}H${n1(w / 2 - (w / 2 + 3) * z)}Z`;
}
const Wall = memo(function Wall({ i, w, at, fill, edge }: { i: number; w: number; at: SharedValue<number>; fill: string; edge?: string }) {
  const props = useAnimatedProps(() => ({ d: wall(i, at.value, w) }));
  return <APath animatedProps={props} fill={fill} stroke={edge} strokeWidth={edge ? 1.5 : 0} />;
});

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};
const isHex = (s: string) => /^#[0-9a-f]{6}/i.test(s);

export function RoomPage({ look, w }: { look: DeckLook; w: number }) {
  const t = useT();
  const { size } = useReverb();
  const reduced = useReducedMotion();
  const at = useSharedValue(size);
  const from = useSharedValue(0);
  const held = useSharedValue(false);
  const last = useSharedValue(size);
  useEffect(() => {
    if (!held.value) last.value = size;
  }, [size]); // eslint-disable-line react-hooks/exhaustive-deps

  const c = useMemo(() => {
    const scr = isHex(look.screenBg) ? look.screenBg : look.tape.label;
    const [r, g, b] = rgb(scr);
    const dark = r * 0.3 + g * 0.59 + b * 0.11 < 90;
    // light displays: from the display's own tone down to the dark of the tape. Dark ones: lit in front, black far away
    const near = dark ? mix(scr, look.tape.metal, 0.62) : mix(scr, look.tape.shell, 0.1);
    const far = dark ? mix(scr, '#000000', 0.6) : look.tape.pack;
    return {
      walls: Array.from({ length: WALLS }, (_, i) => mix(near, far, Math.pow(i / (WALLS - 1), 0.85))),
      floor: dark ? look.tape.label : '#FFFFFF',
      floorA: dark ? 0.14 : 0.3,
      body: dark ? look.tape.label : '#161616',
      mid: dark ? mix(look.tape.label, look.tape.shell, 0.45) : '#4A4A4A',
      pale: dark ? look.tape.metal : '#9A9A9A',
      shine: '#FFFFFF',
      lamp: look.id === 'minimal' ? (dark ? '#161616' : '#F4F4F4') : look.needle,
    };
  }, [look]);

  const hear = (v: number, tick: boolean) => {
    if (tick) hapticTick();
    setRoomSize(v);
  };
  const pan = usePanGesture({
    activeOffsetX: [-4, 4],
    activeOffsetY: [-6, 6],
    onActivate: () => {
      'worklet';
      held.value = true;
      from.value = at.value;
    },
    onUpdate: (e) => {
      'worklet';
      // right or up: into the room
      const a = Math.max(0, Math.min(1, from.value + (e.translationX - e.translationY * 1.2) / (w * 0.66)));
      at.value = a;
      const v = Math.round(a * 100) / 100;
      if (v === last.value) return;
      const tick = Math.min(3, Math.floor(v * 4)) !== Math.min(3, Math.floor(last.value * 4));
      last.value = v;
      scheduleOnRN(hear, v, tick);
    },
    onDeactivate: () => {
      'worklet';
      held.value = false;
    },
  });
  const go = (v: number) => {
    at.value = withTiming(v, { duration: reduced ? 0 : 420, easing: EASE });
    setRoomSize(v);
  };
  const ground = useAnimatedProps(() => ({ d: floor(at.value, w) }));
  // The microphone stands on the left, so the depth stays in view, and gets smaller in a bigger room
  const stand = useAnimatedProps(() => {
    const k = 1.14 - 0.36 * at.value;
    return { transform: [{ translateX: w * 0.27 }, { translateY: PAGE_H - 10 - 10 * at.value }, { scale: k }] };
  });
  const name = roomName(size);
  return (
    <>
      <GestureDetector gesture={pan}>
        <View
          collapsable={false}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t('deck.reverb')}
          accessibilityValue={{ text: `${t(name)}, ${t('deck.sec', { n: roomSeconds(size).toFixed(1) })}` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => go(Math.max(0, Math.min(1, size + (e.nativeEvent.actionName === 'increment' ? 0.1 : -0.1))))}
          style={{ height: PAGE_H, overflow: 'hidden' }}
        >
          <Svg width={w} height={PAGE_H} style={StyleSheet.absoluteFill} pointerEvents="none">
            {c.walls.map((fill, i) => <Wall key={i} i={i} w={w} at={at} fill={fill} edge={look.tape.edge} />)}
            <APath animatedProps={ground} fill={c.floor} opacity={c.floorA} />
            <AG animatedProps={stand}>
              <Mic body={c.body} mid={c.mid} pale={c.pale} shine={c.shine} lamp={c.lamp} />
            </AG>
          </Svg>
        </View>
      </GestureDetector>
      <View style={styles.foot}>
        {PICKS.map((v, i) => {
          const id = roomName(v);
          return <Word key={i} look={look} und label={t(id)} on={id === name} onPress={() => go(v)} />;
        })}
      </View>
    </>
  );
}

// A studio microphone in its yoke. Origin: the middle of the foot
const RIBS = [[-109, 6.5], [-105, 9.6], [-101, 11.2], [-97, 12], [-93, 12], [-89, 12]].map(([y, x]) => `M${-x} ${y}H${x}`).join('');
const Mic = memo(function Mic({ body, mid, pale, shine, lamp }: { body: string; mid: string; pale: string; shine: string; lamp: string }) {
  return (
    <>
      <Ellipse cx={0} cy={0} rx={30} ry={5} fill="#000000" opacity={0.16} />
      <Path d="M-20 -4a20 4.6 0 0 0 40 0v-2.5h-40z" fill={body} />
      <Ellipse cx={0} cy={-6.5} rx={20} ry={4.6} fill={mid} />
      <Ellipse cx={0} cy={-7.3} rx={6} ry={1.7} fill={body} />
      <Rect x={-1.6} y={-56} width={3.2} height={49} fill={body} />
      <Path d="M-0.7 -55V-8" stroke={pale} strokeWidth={0.8} />
      <Rect x={-3.4} y={-36} width={6.8} height={9} rx={2} fill={body} />
      <Rect x={3.4} y={-33.5} width={5} height={4} rx={1.5} fill={mid} />
      <Path d="M-18.5 -84V-75C-18.5 -63 -10 -57 0 -57S18.5 -63 18.5 -75V-84" fill="none" stroke={body} strokeWidth={3} strokeLinecap="round" />
      <Rect x={-14} y={-115} width={28} height={52} rx={14} fill={body} />
      <Path d={`${RIBS}M0 -114V-86`} stroke={mid} strokeWidth={1.6} />
      <Path d="M-10.5 -88V-101C-10.5 -107 -7 -110.5 -3 -111.5" fill="none" stroke={shine} strokeWidth={1.6} strokeLinecap="round" opacity={0.55} />
      <Rect x={-14} y={-86} width={28} height={4.5} fill={pale} />
      <Path d="M-14 -85.2H14" stroke={shine} strokeWidth={0.8} opacity={0.7} />
      <Circle cx={0} cy={-74} r={2.2} fill={lamp} />
      <Circle cx={-18.5} cy={-82} r={4} fill={mid} />
      <Circle cx={18.5} cy={-82} r={4} fill={mid} />
      <Circle cx={-18.5} cy={-82} r={1.5} fill={pale} />
      <Circle cx={18.5} cy={-82} r={1.5} fill={pale} />
    </>
  );
});
const styles = StyleSheet.create({ foot: { height: FOOT_H, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' } });
