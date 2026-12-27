// Cartoon style (22/12): the snow that lies on cards, pills and the dock, and the flakes that fall behind the pages.
// snowCapPath is the card-snow shape Fable drew for the cartoon mocks, kept as it is: a cap that hugs the top edge
// and the two top corners, with soft bumps along the top and a few drips along the bottom. The snow is its own layer,
// three copies of one path (soft shadow, blue rim, white body), laid on top of whatever it covers.
import React, { memo, useEffect, useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import Animated, { useAnimatedStyle, useSharedValue, cancelAnimation, useReducedMotion } from 'react-native-reanimated';
import { runLoop } from '../../nav/motion';
import { useAmbientOff } from '../playerStage';
import { skinMode } from '../../theme/skin';

function rng(seed: number) {
  let s = Math.max(1, Math.floor(seed) % 2147483647);
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// k: how deep the snow lies (1 a full cap, above 1 heaped). The path is drawn in a box w + 8 wide, 62 high, whose
// left edge sits 4 to the left of the thing it covers and whose top sits 12 above it
export function snowCapPath(w: number, k = 1, seed = 21) {
  const rnd = rng(seed);
  const top = 11 - 5 * k, low = 14 + 5 * k, tipL = 20 + (9 + rnd() * 7) * k, tipR = 20 + (9 + rnd() * 7) * k, sL = Math.min(30, tipL - 8), sR = Math.min(30, tipR - 8);
  let d = `M4 ${tipL} C1 ${tipL} 0 ${tipL - 4} 0 ${tipL - 8} L0 ${sL} C0 ${Math.max(top, sL - 13)} 9 ${top} 22 ${top}`;
  let x = 22;
  while (x < w - 22) {
    const s = Math.min(w - 22 - x, 28 + rnd() * 34), h = (2 + rnd() * 4) * (0.4 + 0.8 * k);
    d += ` C${x + s * 0.25} ${top - h} ${x + s * 0.75} ${top - h} ${x + s} ${top}`;
    x += s;
  }
  d += ` C${w - 9} ${top} ${w} ${Math.max(top, sR - 13)} ${w} ${sR} L${w} ${tipR - 8} C${w} ${tipR - 4} ${w - 1} ${tipR} ${w - 4} ${tipR} C${w - 9} ${tipR} ${w - 9} ${low + 5} ${w - 17} ${low}`;
  x = w - 17;
  while (x > 17) {
    const s = Math.min(x - 17, 20 + rnd() * 28), drip = rnd() < 0.28, a = rnd(), b = rnd();
    const h = drip ? (5 + a * 4) * k : (1.5 + a * 2.5) * (0.4 + 0.6 * k);
    d += ` C${x - s * 0.2} ${low + h} ${x - s * 0.8} ${low + h} ${x - s} ${x - s <= 17 ? low : low - 1 + b * 2}`;
    x -= s;
  }
  return d + ` C9 ${low + 5} 9 ${tipL} 4 ${tipL} Z`;
}

const LAYERS: [string, number][] = [['rgba(40,60,90,0.14)', 3.5], ['#CFE6F7', 2], ['#FFFFFF', 0]];

// The snow on one thing, sized to it. Place it as the LAST child of the thing (after its content) so buttons and
// text sit under the snow. width: the thing's width (measured by the caller or by SnowLayer)
export const SnowCap = memo(function SnowCap({ width, depth = 1, seed }: { width: number; depth?: number; seed?: number }) {
  const w = Math.round(width) + 8;
  const d = useMemo(() => (w > 30 ? snowCapPath(w, depth, seed ?? 300 + (w % 997) * 7) : ''), [w, depth, seed]);
  if (!d) return null;
  return (
    <Svg pointerEvents="none" width={w} height={62} viewBox={`0 0 ${w} 62`} style={styles.cap}>
      {LAYERS.map(([fill, dy]) => (
        <Path key={fill} d={d} fill={fill} transform={`translate(0 ${dy})`} />
      ))}
    </Svg>
  );
});

// Measures its parent and lays the snow on it. Put it last inside a View that has the card's size.
// Draws nothing outside the Cartoon style
// minW / minH: a thing smaller than this gets no snow (round icon buttons, chips)
let born = 0;
export function SnowLayer({ depth, seed, minW = 0, minH = 0 }: { depth?: number; seed?: number; minW?: number; minH?: number }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  // each thing has its own snow line: with one seed per width, a grid of equal cards repeated the same bumps
  const [own] = useState(() => 300 + (born = (born + 1) % 997) * 97);
  if (skinMode.id !== 'cartoon') return null;
  const { w, h } = box;
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { zIndex: 5 }]}
      onLayout={(e: LayoutChangeEvent) => {
        const l = e.nativeEvent.layout;
        if (Math.abs(l.width - w) > 1 || Math.abs(l.height - h) > 1) setBox({ w: l.width, h: l.height });
      }}
    >
      {w > 0 && w >= minW && h >= minH ? <SnowCap width={w} depth={depth ?? (h < 76 ? 0.75 : h > 160 ? 1.2 : 1)} seed={seed ?? own} /> : null}
    </View>
  );
}

// ---- Falling snow: six-armed cartoon flakes drifting down behind every page (the bottom-most layer)
function Flake({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="-10 -10 20 20">
      <G stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" fill="none">
        {[0, 60, 120].map((a) => (
          <Path key={a} transform={`rotate(${a})`} d="M0 -8V8M-2.5 -5.5L0 -3.5L2.5 -5.5M-2.5 5.5L0 3.5L2.5 5.5" />
        ))}
      </G>
    </Svg>
  );
}

const FallingFlake = memo(function FallingFlake({ i, height, width, covered }: { covered: boolean; i: number; height: number; width: number }) {
  const size = 10 + ((i * 7) % 12);
  const dur = (12 + ((i * 5) % 9)) * 1000;
  const dx = ((i % 5) - 2) * 24;
  const left = ((i * 41) % 380) / 380 * width;
  const phase = ((i * 1.9) % 14) / 14;
  const p = useSharedValue(phase);
  useEffect(() => {
    // withRepeat starts each lap again from `phase`, so every flake keeps its own place in the fall
    if (covered) return; // the open player hides it: hold still, and go on from there
    runLoop(p, dur, phase);
    return () => cancelAnimation(p);
  }, [dur, p, phase, covered]);
  const st = useAnimatedStyle(() => {
    const v = p.value % 1;
    return { transform: [{ translateX: dx * v }, { translateY: -30 + v * (height + 60) }, { rotate: `${v * 360 * (dur / 7000)}deg` }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left, top: 0, opacity: 0.6 }, st]}>
      <Flake size={size} />
    </Animated.View>
  );
});

export function FallingSnow({ count = 14 }: { count?: number }) {
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const covered = useAmbientOff();
  if (reduced) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Array.from({ length: count }, (_, i) => (
        <FallingFlake key={i} covered={covered} i={i} width={width} height={height} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  cap: { position: 'absolute', left: -4, top: -12 },
});
