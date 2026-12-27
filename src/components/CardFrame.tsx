// The frame round the profile card that comes with a premium set (data/frames.ts CARD_FRAMES). Put it last inside the
// card, with the card's measured size: it lays three pictures over the card's edge — a top band and a bottom band that
// hold every ornament, and between them a strip with only the two plain rails, stretched to the card's height — so one
// render fits a card of any height. It spills about 25 pt sideways and 43 pt above and below the card.
// Christmas adds snow falling inside the card, a reindeer sleigh crossing over the top edge, a stocking and two bells
// that swing, and garland bulbs that glow in turn (09/12). All run on the UI
// thread from one clock, stop while the tab is hidden, and are off with Reduce Motion.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { useAnimatedStyle, useReducedMotion, type SharedValue } from 'react-native-reanimated';
import { CARD_FRAMES, FX_SPRITES, LAYERED_CARDS, type FrameId } from '../data/frames';
import type { LayeredCard } from '../data/frameLayers';
import { SwayLayer, SwingPart } from './AvatarFrame';
import RNMaskedView from '@react-native-masked-view/masked-view';
import Svg, { Path } from 'react-native-svg';
import { notchPath, type Notch } from './kit/notch';

const MaskView = RNMaskedView as unknown as React.ComponentType<{ style?: object; pointerEvents?: 'none'; maskElement: React.ReactElement; children?: React.ReactNode }>;
// What falls inside the card (snow, petals) is cut to the card's own outline: a plain rounded rectangle, or — when the
// card has a notch (09/12) — that outline, so nothing drifts over the followers / following pill in the notch
function Inside({ width, height, radius, notch, children }: { width: number; height: number; radius: number; notch?: Notch; children: React.ReactNode }) {
  if (!notch) return <View style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>{children}</View>;
  return (
    <MaskView pointerEvents="none" style={StyleSheet.absoluteFill} maskElement={<Svg width={width} height={height}><Path d={notchPath(width, height, radius, notch)} fill="#000" /></Svg>}>
      <View style={StyleSheet.absoluteFill}>{children}</View>
    </MaskView>
  );
}
import { useFxClock } from './fxClock';

const PERIOD = 12000;
const TAU = Math.PI * 2;
// x: across the card (0..1), turns: whole falls per clock turn (so the loop is clean), d: size in points
const FLAKES = [
  { x: 0.06, phase: 0.0, turns: 2, d: 4 }, { x: 0.17, phase: 0.55, turns: 1, d: 5 }, { x: 0.28, phase: 0.2, turns: 2, d: 3 }, { x: 0.39, phase: 0.8, turns: 1, d: 4 },
  { x: 0.5, phase: 0.35, turns: 2, d: 5 }, { x: 0.6, phase: 0.65, turns: 1, d: 3 }, { x: 0.71, phase: 0.1, turns: 2, d: 4 }, { x: 0.82, phase: 0.45, turns: 1, d: 5 },
  { x: 0.92, phase: 0.9, turns: 2, d: 3 }, { x: 0.45, phase: 0.05, turns: 1, d: 3 }, { x: 0.75, phase: 0.72, turns: 1, d: 4 }, { x: 0.22, phase: 0.92, turns: 2, d: 4 },
];

function Flake({ c, w, h, x, phase, turns, d, i }: { c: SharedValue<number>; w: number; h: number; x: number; phase: number; turns: number; d: number; i: number }) {
  const st = useAnimatedStyle(() => {
    const t = (c.value * turns + phase) % 1;
    return { transform: [{ translateX: x * w + 12 * Math.sin(TAU * (t * 2 + i * 0.37)) + 18 * t }, { translateY: -8 + (h + 16) * t }] };
  });
  return <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: d, height: d, borderRadius: d / 2, backgroundColor: '#FFFFFF', opacity: 0.85 }, st]} />;
}
// one bulb of the garland: a warm glow that swells and fades; each bulb a little after its neighbour, so the light runs along
function Bulb({ c, x, y, i, n }: { c: SharedValue<number>; x: number; y: number; i: number; n: number }) {
  const d = 16;
  const st = useAnimatedStyle(() => {
    const k = 0.5 - 0.5 * Math.cos(TAU * (4 * c.value - i / n));
    return { opacity: 0.1 + 0.85 * k * k, transform: [{ scale: 0.6 + 0.5 * k }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: x - d / 2, top: y - d / 2, width: d, height: d }, st]}>
      <Image source={FX_SPRITES.glow} tintColor={i % 3 ? '#FFE7A6' : '#FF8A7A'} style={{ width: d, height: d }} />
    </Animated.View>
  );
}
// right to left over the top edge, climbing a little; out of sight for the last part of the turn
function FlyingSleigh({ c, w }: { c: SharedValue<number>; w: number }) {
  const W = 130;
  const st = useAnimatedStyle(() => {
    const t = Math.min(1, c.value / 0.9);
    return { opacity: Math.min(1, t * 14, (1 - t) * 14), transform: [{ translateX: w + 42 - (w + 232) * t }, { translateY: -32 - 66 * t }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: W, height: W / 2 }, st]}>
      <Image source={FX_SPRITES.sleigh} autoplay style={{ width: W, height: W / 2 }} />
    </Animated.View>
  );
}

// ---- a layered card frame (09/12, White rose): two sprays hung on the top-right and bottom-left corners, drawn in
// the same swaying layers as the avatar frame, with loose petals drifting down inside the card.
const CARD_PETALS = [
  { x: 0.08, ph: 0.0, d: 15, img: 0, drift: 0.3 }, { x: 0.3, ph: 0.2, d: 11, img: 4, drift: 0.22 }, { x: 0.52, ph: 0.45, d: 13, img: 2, drift: 0.28 }, { x: 0.72, ph: 0.7, d: 10, img: 3, drift: 0.2 },
  { x: 0.18, ph: 0.55, d: 9, img: 1, drift: 0.34 }, { x: 0.62, ph: 0.1, d: 12, img: 5, drift: 0.18 }, { x: 0.42, ph: 0.82, d: 9, img: 0, drift: 0.26 }, { x: 0.86, ph: 0.35, d: 10, img: 3, drift: 0.12 },
] as const;
function CardPetal({ c, w, h, p, src }: { c: SharedValue<number>; w: number; h: number; p: (typeof CARD_PETALS)[number]; src: number }) {
  const st = useAnimatedStyle(() => {
    const t = (c.value + p.ph) % 1;
    const rock = Math.sin(TAU * (4 * c.value + p.ph * 0.7));
    return {
      transform: [
        { translateX: (p.x + p.drift * t) * w + 9 * rock },
        { translateY: -24 + (h + 44) * t },
        { rotate: `${25 * rock}deg` },
        { perspective: 300 },
        p.img % 2 ? { rotateY: `${360 * ((2 * c.value + p.ph * 1.3) % 1)}deg` } : { rotateX: `${360 * ((2 * c.value + p.ph * 1.3) % 1)}deg` },
      ],
    };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: p.d, height: p.d }, st]}>
      <Image source={src} style={{ width: p.d, height: p.d }} />
    </Animated.View>
  );
}
function LayeredCardView({ f, width, height, radius, live, notch }: { f: LayeredCard; width: number; height: number; radius: number; live: boolean; notch?: Notch }) {
  const c = useFxClock(PERIOD, live);
  const [cx, cy, cw, ch] = f.card;
  const k = width / cw; // points per pixel of the render
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      {live && (
        <Inside width={width} height={height} radius={radius} notch={notch}>
          {CARD_PETALS.map((p, i) => (
            <CardPetal key={i} c={c} w={width} h={height} p={p} src={f.petals[p.img % f.petals.length]} />
          ))}
        </Inside>
      )}
      {f.layers.map((l, i) => {
        // the top-right spray keeps its distance from the card's top and right edges, the bottom-left one from its
        // bottom and left edges — whatever the card's height
        const left = (l.box[0] - cx) * k;
        const top = l.corner === 'bl' ? height - (cy + ch - l.box[1]) * k : (l.box[1] - cy) * k;
        return <SwayLayer key={i} c={c} l={l} k={k} left={left} top={top} phase={(l.pivot[0] / cw) * 0.8 + (l.pivot[1] / ch) * 0.6} still={!live} />;
      })}
    </View>
  );
}

export function CardFrameOverlay({ id, width, height, radius, animated = true, notch }: { id: FrameId; width: number; height: number; radius: number; animated?: boolean; notch?: Notch }) {
  const f = CARD_FRAMES[id];
  const layered = LAYERED_CARDS[id];
  const reduced = useReducedMotion();
  const live = !!f && animated && !reduced && width > 0;
  const c = useFxClock(PERIOD, live);
  if (layered && width > 0 && height > 0) return <LayeredCardView f={layered} width={width} height={height} radius={radius} live={animated && !reduced} notch={notch} />;
  if (!f || width <= 0 || height <= 0) return null;
  const k = width / f.cardW; // points per pixel of the render
  const cw = f.w * k;
  const left = (width - cw) / 2;
  const padY = f.padY * k;
  const topH = f.topH * k;
  const bottomH = f.bottomH * k;
  const midH = height + 2 * padY - topH - bottomH;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      {live && f.snow && (
        <Inside width={width} height={height} radius={radius} notch={notch}>
          {FLAKES.map((s, i) => (
            <Flake key={i} c={c} w={width} h={height} i={i} {...s} />
          ))}
        </Inside>
      )}
      {/* the bands overlap the strip by half a point so no hairline shows between them */}
      {midH > 0 && <Image source={f.mid} contentFit="fill" style={{ position: 'absolute', left, top: topH - padY - 0.5, width: cw, height: midH + 1 }} />}
      <Image source={f.top} contentFit="fill" style={{ position: 'absolute', left, top: -padY, width: cw, height: topH }} />
      <Image source={f.bottom} contentFit="fill" style={{ position: 'absolute', left, bottom: -padY, width: cw, height: bottomH }} />
      {live && f.lights?.map(([x, y], i, all) => <Bulb key={`l${i}`} c={c} x={left + x * k} y={height + padY - bottomH + y * k} i={i} n={all.length} />)}
      {f.swings?.map((s, i) => <SwingPart key={`w${i}`} c={c} s={s} k={k} left={left} top={-padY} still={!live} />)}
      {live && f.sleigh && <FlyingSleigh c={c} w={width} />}
    </View>
  );
}
