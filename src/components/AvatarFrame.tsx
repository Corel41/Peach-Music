// The frame over an avatar (data/frames.ts). Put it inside the avatar's own box: it centres itself and spills outside.
//  - the base: ONE transparent picture (a 3D render), the same in every place an avatar shows
//  - animated (08/12, "the smooth version"): small effects the app runs on top of the base, on the UI thread at the
//    screen's own refresh rate — sparkles, a glow breathing on the gems, petals falling, butterflies beating their
//    wings. They cost a few tiny sprites (3 KB each, the butterfly loop ~35 KB) instead of a 300 KB animated picture
//    per frame. Only where it is asked for (Home's avatar, the profile card, the picker); lists stay still.
//    Off with Reduce Motion, and paused while the tab it sits in is hidden.
//  - premium frames (08/12) are denser and spill further (data/frames.ts frameScale); Christmas adds falling snow and
//    White rose (09/12) is drawn in layers on large avatars: leaves, flowers and buds sway, petals drift inside the avatar.
//    a reindeer sleigh galloping at the top-left, hidden on avatars under 56 pt (the Home header avatar is 44 pt: there it would be a speck and would spill over the header).
import { skinMode } from '../theme/skin';
import React from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { useAnimatedStyle, useReducedMotion, type SharedValue } from 'react-native-reanimated';
import { FRAME_FX, FRAME_SWINGS, frameImage, frameScale, FX_SPRITES, LAYERED_FRAMES, usesLargeFrame, type FrameId, type Swing } from '../data/frames';
import type { FrameLayer, LayeredFrame } from '../data/frameLayers';
import { useFxClock } from './fxClock';

const PERIOD = 4800; // one turn of the effects clock, ms; every effect is a whole number of cycles of it, so it loops cleanly
const TAU = Math.PI * 2;

// a point given as (angle in degrees, distance from the centre in avatar radii) -> offset in points from the centre
const place = (a: number, R: number, u: number) => {
  const r = (a * Math.PI) / 180;
  return { x: R * Math.cos(r) * u, y: -R * Math.sin(r) * u };
};

function Twinkle({ c, x, y, d, phase, tint }: { c: SharedValue<number>; x: number; y: number; d: number; phase: number; tint: string }) {
  const st = useAnimatedStyle(() => {
    const k = 0.5 - 0.5 * Math.cos(TAU * (2 * c.value + phase));
    return { opacity: k, transform: [{ scale: 0.35 + 0.65 * k }, { rotate: `${20 * Math.sin(TAU * (c.value + phase))}deg` }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: x - d / 2, top: y - d / 2, width: d, height: d }, st]}>
      <Image source={FX_SPRITES.star} tintColor={tint} style={{ width: d, height: d }} />
    </Animated.View>
  );
}
function Pulse({ c, x, y, d, phase, tint }: { c: SharedValue<number>; x: number; y: number; d: number; phase: number; tint: string }) {
  const st = useAnimatedStyle(() => {
    const k = 0.5 - 0.5 * Math.cos(TAU * (2 * c.value + phase));
    return { opacity: 0.1 + 0.75 * k, transform: [{ scale: 0.8 + 0.3 * k }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: x - d / 2, top: y - d / 2, width: d, height: d }, st]}>
      <Image source={FX_SPRITES.glow} tintColor={tint} style={{ width: d, height: d }} />
    </Animated.View>
  );
}
// falls through the whole frame; fades in and out at the ends, so the wrap is never seen
function Petal({ c, u, i, x0, phase, d, snow }: { c: SharedValue<number>; u: number; i: number; x0: number; phase: number; d: number; snow?: boolean }) {
  const st = useAnimatedStyle(() => {
    const t = (c.value + phase) % 1;
    const x = (x0 + 0.22 * Math.sin(TAU * (t + i * 0.3)) + 0.25 * t) * u;
    const y = (-1.6 + 3.2 * t) * u;
    return { opacity: Math.min(1, t * 8, (1 - t) * 8), transform: [{ translateX: x }, { translateY: y }, { rotate: `${360 * t * (i % 2 ? 1 : -1) + i * 50}deg` }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: -d / 2, top: -d / 2, width: d, height: d }, st]}>
      <Image source={snow ? FX_SPRITES.glow : FX_SPRITES.petal} tintColor={snow ? '#FFFFFF' : undefined} style={{ width: d, height: d }} />
    </Animated.View>
  );
}
function Butterfly({ c, x, y, d, rot, phase, live }: { c: SharedValue<number>; x: number; y: number; d: number; rot: number; phase: number; live: boolean }) {
  const st = useAnimatedStyle(() => ({ transform: [{ translateY: live ? -d * 0.04 * Math.sin(TAU * (c.value + phase)) : 0 }, { rotate: `${rot}deg` }] }));
  return (
    <Animated.View style={[{ position: 'absolute', left: x - d / 2, top: y - d / 2, width: d, height: d }, st]}>
      <Image source={FX_SPRITES.butterfly} autoplay={live} style={{ width: d, height: d }} />
    </Animated.View>
  );
}

// gallops in place (the picture itself is the 8-frame loop) and rides up and down a little, nose first
function Sleigh({ c, x, y, w, live }: { c: SharedValue<number>; x: number; y: number; w: number; live: boolean }) {
  const st = useAnimatedStyle(() => {
    const k = live ? Math.sin(TAU * 2 * c.value) : 0;
    return { transform: [{ translateX: -w * 0.03 * (0.5 + 0.5 * k) }, { translateY: -w * 0.05 * (0.5 + 0.5 * k) }, { rotate: `${-2.5 * (0.5 + 0.5 * k)}deg` }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: x - w / 2, top: y - w / 4, width: w, height: w / 2 }, st]}>
      <Image source={FX_SPRITES.sleigh} autoplay={live} style={{ width: w, height: w / 2 }} />
    </Animated.View>
  );
}

function FrameFx({ id, size, live }: { id: FrameId; size: number; live: boolean }) {
  const fx = FRAME_FX[id];
  const u = size / 2; // one avatar radius, in points
  const c = useFxClock(PERIOD, live);
  return (
    // origin = the avatar's centre
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: u, top: u, width: 0, height: 0 }}>
      {fx.butterflies?.map((b, i) => {
        const p = place(b.a, b.R, u);
        return <Butterfly key={`b${i}`} c={c} x={p.x} y={p.y} d={b.s * u} rot={b.rot} phase={i * 0.4} live={live} />;
      })}
      {live &&
        fx.pulses?.map((g, i) => {
          const p = place(g.a, g.R, u);
          return <Pulse key={`g${i}`} c={c} x={p.x} y={p.y} d={g.s * u} phase={i * 0.25} tint={fx.glow ?? '#FFFFFF'} />;
        })}
      {live &&
        fx.twinkles?.map((s, i, all) => {
          const p = place(s.a, s.R, u);
          return <Twinkle key={`s${i}`} c={c} x={p.x} y={p.y} d={Math.max(7, s.s * 2.4 * u)} phase={i / all.length} tint={fx.tint ?? '#FFFFFF'} />;
        })}
      {live && fx.petals?.map((p, i) => <Petal key={`p${i}`} c={c} u={u} i={i} x0={p.x} phase={p.phase} d={Math.max(5, p.s * 2.6 * u)} />)}
      {live && fx.flakes?.map((p, i) => <Petal key={`f${i}`} snow c={c} u={u} i={i} x0={p.x} phase={p.phase} d={Math.max(5, p.s * 3.2 * u)} />)}
      {fx.sleigh && size >= 56 && (() => {
        const p = place(fx.sleigh.a, fx.sleigh.R, u);
        return <Sleigh c={c} x={p.x} y={p.y} w={fx.sleigh.s * u} live={live} />;
      })()}
    </View>
  );
}

// ---- hanging parts (09/12, Christmas): a bell, a stocking — each its own picture, swinging on the point it hangs from like
// a small pendulum, with a faster, weaker second swing on top so it never looks mechanical. k = points per pixel of the
// render, left/top = where the render's corner is. Still (but still drawn: the base picture leaves it out) when not live.
export function SwingPart({ c, s, k, left, top, still }: { c: SharedValue<number>; s: Swing; k: number; left: number; top: number; still?: boolean }) {
  const [x, y, w, h] = s.box;
  const st = useAnimatedStyle(() => {
    if (still) return {};
    const a = s.amp * (Math.sin(TAU * (s.cycles * c.value + s.phase)) + 0.25 * Math.sin(TAU * (2 * s.cycles * c.value + s.phase * 1.7)));
    return { transform: [{ rotate: `${a}deg` }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: left + x * k, top: top + y * k, width: w * k, height: h * k, transformOrigin: [(s.pivot[0] - x) * k, (s.pivot[1] - y) * k, 0] }, st]}>
      <Image source={s.src} contentFit="fill" style={{ width: w * k, height: h * k }} />
    </Animated.View>
  );
}
function FrameSwings({ id, size, live }: { id: FrameId; size: number; live: boolean }) {
  const f = FRAME_SWINGS[id]!;
  const c = useFxClock(PERIOD, live);
  const w = size * frameScale(id);
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, top: 0, width: size, height: size }}>
      {f.swings.map((s, i) => (
        <SwingPart key={i} c={c} s={s} k={w / f.size} left={(size - w) / 2} top={(size - w) / 2} still={!live} />
      ))}
    </View>
  );
}

// ---- layered frames (09/12, White rose): the leaves, flowers and buds sway as in a light wind, the vine stays still.
const SWAY_PERIOD = 12000; // one turn of this clock; every motion below is a whole number of cycles of it
// one part of the frame, swinging on its own point. k = points per pixel of the render, ox/oy = the canvas's corner
// left/top: where the part's box goes, in points; phase: its place in the gust (0..1); still: no motion at all
export function SwayLayer({ c, l, k, left, top, phase, still }: { c: SharedValue<number>; l: FrameLayer; k: number; left: number; top: number; phase: number; still?: boolean }) {
  const [x, y, w, h] = l.box;
  const flower = l.kind === 'rose' || l.kind === 'bud' || l.kind === 'hero';
  // A flower whose picture is itself a loop (frameLayers.ts `anim`: every petal moves on its own) only leans a little
  // on its stalk as a whole. The small flowers of a card frame have no loop, so they lean a bit more — slowly, with a
  // sideways nod, so they read as flowers on a stem and not as stickers rocking.
  const amp = still ? 0 : l.kind === 'leaf' ? 3.2 * (0.8 + 0.5 * Math.min(1.5, w / 160)) : l.kind === 'bud' ? (l.anim ? 3.5 : 4) : l.kind === 'rose' ? (l.anim ? 2 : 2.6) : l.kind === 'hero' ? 1.6 : 0;
  const nod = flower ? w * k * 0.018 : 0;
  const cycles = l.kind === 'leaf' || l.kind === 'bud' ? 4 : 2; // leaves and buds flick (3 s), open flowers lean slowly (6 s)
  const st = useAnimatedStyle(() => {
    if (!amp) return {};
    const s = Math.sin(TAU * (cycles * c.value + phase));
    return { transform: [{ translateX: nod * s }, { translateY: nod * 0.25 * (1 + s) }, { rotate: `${amp * s}deg` }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left, top, width: w * k, height: h * k, transformOrigin: [(l.pivot[0] - x) * k, (l.pivot[1] - y) * k, 0] }, st]}>
      <Image source={l.src} autoplay={!!l.anim && !still} contentFit="fill" style={{ width: w * k, height: h * k }} />
    </Animated.View>
  );
}
// loose petals drifting down INSIDE the avatar (clipped to its circle, under the frame): each slides down on a slant,
// rocks from side to side, tilts with the rocking and turns over as it falls.
// x: start across the avatar (0..1), ph: phase, d: size (of a 100 pt avatar), img: which sprite, drift: slant, turns: falls per clock turn
const INNER_PETALS = [
  { x: 0.06, ph: 0.0, d: 15, img: 0, drift: 0.34, turns: 2, axis: 'x' }, { x: 0.38, ph: 0.37, d: 11, img: 4, drift: 0.26, turns: 2, axis: 'y' }, { x: 0.62, ph: 0.68, d: 13, img: 2, drift: 0.3, turns: 2, axis: 'x' },
  { x: 0.2, ph: 0.28, d: 9, img: 3, drift: 0.4, turns: 1, axis: 'y' }, { x: 0.74, ph: 0.08, d: 10, img: 1, drift: 0.18, turns: 1, axis: 'x' }, { x: 0.5, ph: 0.62, d: 8, img: 5, drift: 0.3, turns: 1, axis: 'y' },
] as const;
function InnerPetal({ c, size, p, src }: { c: SharedValue<number>; size: number; p: (typeof INNER_PETALS)[number]; src: number }) {
  const d = Math.max(5, (p.d * size) / 100) * 1.25;
  const st = useAnimatedStyle(() => {
    const t = (c.value * p.turns + p.ph) % 1;
    const rock = Math.sin(TAU * (4 * c.value + p.ph * 0.7));
    const flip = `${360 * ((2 * c.value + p.ph * 1.3) % 1)}deg`;
    return {
      transform: [
        { translateX: p.x * size + p.drift * size * t + size * 0.07 * rock },
        { translateY: -0.16 * size + 1.3 * size * t },
        { rotate: `${25 * rock}deg` },
        { perspective: 300 },
        p.axis === 'x' ? { rotateX: flip } : { rotateY: flip },
      ],
    };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: d, height: d }, st]}>
      <Image source={src} style={{ width: d, height: d }} />
    </Animated.View>
  );
}
function LayeredFrameView({ frame, size, scale }: { frame: LayeredFrame; size: number; scale: number }) {
  const c = useFxClock(SWAY_PERIOD, true);
  const w = size * scale;
  const k = w / frame.size;
  const o = (size - w) / 2;
  const petals = size >= 90 ? INNER_PETALS : INNER_PETALS.slice(0, 4);
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, top: 0, width: size, height: size }}>
      <View style={{ position: 'absolute', left: 0, top: 0, width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }}>
        {petals.map((p, i) => (
          <InnerPetal key={i} c={c} size={size} p={p} src={frame.petals[p.img % frame.petals.length]} />
        ))}
      </View>
      {frame.layers.map((l, i) => (
        // where the part sits round the avatar sets its phase, so the gust travels round the frame
        <SwayLayer key={i} c={c} l={l} k={k} left={o + l.box[0] * k} top={o + l.box[1] * k} phase={Math.atan2(frame.size / 2 - l.pivot[1], l.pivot[0] - frame.size / 2) / TAU} />
      ))}
    </View>
  );
}

// Dot / Material (11/12, Tyson): no avatar frames — they were drawn for glass and sit wrong on these shapes. The frame
// the user owns is kept; it shows again in Glass and Pop
export function AvatarFrame(props: { id: FrameId; size: number; animated?: boolean }) {
  if (skinMode.id) return null;
  return <AvatarFrameDrawn {...props} />;
}
function AvatarFrameDrawn({ id, size, animated }: { id: FrameId; size: number; animated?: boolean }) {
  const reduced = useReducedMotion();
  const w = size * frameScale(id);
  const live = !!animated && !reduced;
  const layered = LAYERED_FRAMES[id];
  // a frame with swaying parts: its layers replace the still picture where there is room to see them move
  if (layered && live && size >= 60) return <LayeredFrameView frame={layered} size={size} scale={frameScale(id)} />;
  return (
    <>
      <Image
        source={frameImage(id, size)}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no"
        contentFit="fill"
        style={{ position: 'absolute', left: (size - w) / 2, top: (size - w) / 2, width: w, height: w }}
      />
      {FRAME_SWINGS[id] && usesLargeFrame(size) && <FrameSwings id={id} size={size} live={live} />}
      <FrameFx id={id} size={size} live={live} />
    </>
  );
}
