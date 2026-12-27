// Alex on screen: the pre-rendered layers (data/alex.ts) stacked in one square frame, plus what is done in code:
// the coloured halo, the gentle float and the blink (both on the UI thread). `size` is the orb's diameter in points.
// 09/12: the eyes are no longer a flat picture laid on the orb. They are painted ON the ball: a small Skia shader wraps
// the eye picture round a sphere and turns that sphere by two angles, so when Alex looks aside the far eye narrows and
// bends round the edge like a real mark on a ball. Where he looks (a glance now and then, down while the page scrolls,
// the lower right when it stops) and what his eyes turn into (heart, repost, note, happy, sad — data/alexEyes.ts) is
// worked out here on the UI thread. With Reduce Motion, or until the pictures are decoded, the flat pictures are used.
import { usePerfFlags } from '../debug/perfFlags';
import React, { useContext, useEffect, useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import Animated, { cancelAnimation, Easing, useAnimatedReaction, useAnimatedStyle, useDerivedValue, useFrameCallback, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { Canvas, Fill, ImageShader, Shader, Skia, useImage } from '@shopify/react-native-skia';
import { scheduleOnRN } from 'react-native-worklets';
import { skinMode } from '../theme/skin';
import { Alex2D, AlexPixel } from './AlexFlat';
import { alexScroll, useAlexReaction, type AlexReaction } from '../data/alexEyes';
import { TabFadeCtx } from './tabFade';
import { alexGlow, alexLayers, effectiveLook, useAlexLook, type AlexLook, type AlexMood } from '../data/alex';

const FRAME = 1 / 0.5556; // frame size / orb diameter
const ORB_INSET = 0.19565; // the smoke loop covers the middle 60.87 % of the frame

// The eye picture as a decal on the front of a ball of radius R in the middle of a W-wide square, the ball turned by
// yaw (to the right) and pitch (down), seen straight on. a = eyes, b = eyes shut (blink), c = what they turn into for a
// reaction; ra = how much of the reaction shows (0..1), pop = its size as it springs out. The mark fades as it goes
// round the edge of the ball.
const EYES_FX = Skia.RuntimeEffect.Make(`
uniform shader a;
uniform shader b;
uniform shader c;
uniform float W;
uniform float R;
uniform float yaw;
uniform float pitch;
uniform float blink;
uniform float ra;
uniform float pop;
uniform float wake;
half4 main(float2 xy) {
  float2 mid = float2(W * 0.5);
  float2 p = (xy - mid) / R;
  float rr = dot(p, p);
  if (rr >= 0.999) { return half4(0.0); }
  float z = sqrt(1.0 - rr);
  float cp = cos(pitch); float sp = sin(pitch); float cy = cos(yaw); float sy = sin(yaw);
  float y1 = p.y * cp - z * sp;
  float z1 = p.y * sp + z * cp;
  float x0 = p.x * cy - z1 * sy;
  float z0 = p.x * sy + z1 * cy;
  if (z0 <= 0.02) { return half4(0.0); }
  float2 q = float2(x0, y1) * R;
  float sb = max(0.3, 1.0 - 0.6 * ra);
  half4 base = mix(a.eval(q / sb + mid), b.eval(q / sb + mid), half(blink));
  half4 re = c.eval(q / max(pop, 0.3) + mid);
  return (base * half(1.0 - ra) + re * half(ra)) * half(clamp(z0 * 3.2, 0.0, 1.0) + wake * 0.0);
}`);
const YAW = 0.66; // 38°: as far as he turns his eyes sideways
const PITCH = 0.52; // 30°: up and down
const HOLD: Record<AlexReaction, number> = { heart: 1500, repost: 1500, note: 1500, happy: 1200, sad: 1600 };

// Lab fps hunt (src/debug/perfFlags.ts): with "Alex" switched off he is a still dot — no Skia, no float, no eyes
export function Alex(props: Parameters<typeof AlexLive>[0]) {
  const perf = usePerfFlags();
  if (!perf.alex) return <View style={[{ width: props.size, height: props.size, borderRadius: props.size / 2, backgroundColor: '#C8352E' }, props.style]} />;
  // Dot: the dot-grid Alex. Material: the flat one, which looks about like the 3D ball. Neither uses Skia
  if (skinMode.id === 'dot') return <AlexPixel size={props.size} mood={props.mood} dark={skinMode.dark} style={props.style} />;
  if (skinMode.id === 'material') return <Alex2D size={props.size} mood={props.mood} style={props.style} />;
  return <AlexChoice {...props} />;
}

// the user's own choice (Alex page): the flat 2D Alex in their Alex colour, or the 3D ball
function AlexChoice(props: Parameters<typeof AlexLive>[0]) {
  const saved = useAlexLook();
  const look = props.look ?? saved;
  if (look.flat) return <Alex2D size={props.size} mood={props.mood} color={alexGlow(effectiveLook(look))} style={props.style} />;
  return <AlexLive {...props} />;
}

function AlexLive({
  size,
  mood = 'open',
  look: forced,
  float = true,
  halo = true,
  style,
}: {
  size: number;
  mood?: AlexMood;
  look?: AlexLook; // preview a look that is not saved yet (customizer)
  float?: boolean;
  halo?: boolean;
  style?: ViewStyle;
}) {
  const saved = useAlexLook();
  const look = forced ?? effectiveLook(saved);
  const L = alexLayers(look, size);
  const W = size * FRAME;
  const reduced = useReducedMotion();

  // ---- eyes on the ball
  const awake = mood !== 'asleep' && mood !== 'sleepy'; // asleep or drowsy: he neither follows nor reacts
  const reaction = useAlexReaction();
  const [rk, setRk] = useState<AlexReaction | null>(null);
  const imgA = useImage(L.eyes(mood));
  const imgB = useImage(L.eyes(mood === 'open' ? 'blink' : mood));
  const imgHeart = useImage(L.eyes('heart'));
  const imgRepost = useImage(L.eyes('repost'));
  const imgNote = useImage(L.eyes('note'));
  const imgHappy = useImage(L.eyes('happy'));
  const imgSad = useImage(L.eyes('sad'));
  const imgC = rk === 'heart' ? imgHeart : rk === 'repost' ? imgRepost : rk === 'note' ? imgNote : rk === 'happy' ? imgHappy : rk === 'sad' ? imgSad : null;
  const sphere = !reduced && !!EYES_FX && !!imgA && !!imgB;
  const gx = useSharedValue(0); // where he looks: -1 left … 1 right
  const gy = useSharedValue(0); // -1 up … 1 down
  const ra = useSharedValue(0);
  const pop = useSharedValue(1);
  const hop = useSharedValue(0);
  const live = useSharedValue(0); // 1 while his tab is on screen
  // 09/12 fix (Alex had no eyes in Library after switching tabs): a Skia canvas that comes back from a hidden tab shows
  // nothing until it is drawn again, and still eyes are never redrawn. `wake` changes on the first frames after his tab
  // shows, only to make the canvas draw.
  const wake = useSharedValue(0);
  // the watching itself: plain numbers kept between frames (one object, changed in place)
  const st = useSharedValue({ wakeLeft: 0, on: 0, vx: 0, vy: 0, tx: 0, ty: 0, last: 0, phase: 0, still: 0, hold: 0, next: 7000, glance: 0, keep: 0 });
  useFrameCallback((f) => {
    'worklet';
    const s = st.value;
    if (!live.value || !sphere) {
      s.on = 0;
      return;
    }
    if (!s.on) {
      s.on = 1;
      s.last = alexScroll.value; // whatever was scrolled while he was away is not his business
      s.wakeLeft = 12;
    }
    if (s.wakeLeft > 0) {
      s.wakeLeft -= 1;
      wake.value = wake.value + 1;
    }
    const dt = Math.min(50, f.timeSincePreviousFrame ?? 16);
    const pos = alexScroll.value;
    const d = pos - s.last;
    s.last = pos;
    if (!awake) {
      s.tx = 0;
      s.ty = 0;
    } else if (Math.abs(d) > 0.6) {
      // the page is moving: he watches it go — down when the user scrolls down, a little up when they scroll back
      s.phase = 1;
      s.still = 0;
      s.glance = 0;
      s.tx = 0;
      s.ty = d > 0 ? 1 : -0.7;
    } else if (s.phase === 1) {
      s.still += dt;
      if (s.still > 300) {
        // it stopped: he looks at the lower right, at what the user is reading, for a while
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
      // nothing going on: every 6 to 12 seconds a glance to the right, or up to the top right, and back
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
    // a spring towards where he wants to look; once there the values stop changing, so nothing is redrawn
    const x = gx.value;
    const yv = gy.value;
    if (Math.abs(s.tx - x) < 0.002 && Math.abs(s.ty - yv) < 0.002 && Math.abs(s.vx) < 0.002 && Math.abs(s.vy) < 0.002) {
      if (x !== s.tx) gx.value = s.tx;
      if (yv !== s.ty) gy.value = s.ty;
      // 11/12 fix (Tyson: his face is gone at times): while he holds a look aside the canvas is the layer on show, but
      // nothing changes, so it is never drawn again — and a Skia canvas that lost its picture (tab switch, a page
      // opened over it) then stays empty: no eyes until the next blink or glance. While the canvas is on show and
      // still, draw it again every 6th frame; facing straight ahead the plain pictures are on show and nothing runs
      if (Math.abs(s.tx) > 0.002 || Math.abs(s.ty) > 0.002) {
        s.keep = (s.keep + 1) % 6;
        if (s.keep === 0) wake.value = wake.value + 1;
      }
      return;
    }
    const h = dt / 1000;
    s.vx += ((s.tx - x) * 170 - s.vx * 20) * h;
    s.vy += ((s.ty - yv) * 170 - s.vy * 20) * h;
    gx.value = x + s.vx * h;
    gy.value = yv + s.vy * h;
  });
  // a reaction: the eyes shrink away, the new ones spring out, hold, and the eyes come back
  const seen = React.useRef(reaction?.id ?? 0);
  useEffect(() => {
    if (!reaction || reaction.id === seen.current) return;
    seen.current = reaction.id;
    if (!awake || !live.value) return;
    setRk(reaction.kind);
    const hold = HOLD[reaction.kind];
    ra.value = withSequence(withTiming(1, { duration: 150, easing: Easing.out(Easing.quad) }), withDelay(hold, withTiming(0, { duration: 220, easing: Easing.out(Easing.quad) })));
    pop.value = 0.35;
    pop.value = withSpring(1, { duration: 420, dampingRatio: 0.55 });
    if (reaction.kind === 'happy' && !reduced) hop.value = withSequence(withTiming(-size * 0.2, { duration: 150, easing: Easing.out(Easing.quad) }), withSpring(0, { duration: 420, dampingRatio: 0.6 }));
  }, [reaction]); // eslint-disable-line react-hooks/exhaustive-deps

  const y = useSharedValue(0);
  const blink = useSharedValue(0);
  const dy = -size * 0.06;
  const canFloat = float && !reduced;
  const canBlink = mood === 'open' && !reduced;
  // start / stop the two loops (UI thread). Stopping parks Alex where he rests, eyes open
  const run = (on: boolean) => {
    'worklet';
    cancelAnimation(y);
    cancelAnimation(blink);
    y.value = 0;
    blink.value = 0;
    live.value = on ? 1 : 0;
    // 11/12, third report of "no eyes after coming back to Library": he used to keep the look he had when his tab was
    // left (aside, after a scroll), so on the way back the layer on show was the Skia canvas — the one a hidden tab can
    // blank. Now he always leaves and comes back facing straight ahead: the layer on show is then the plain pictures,
    // which nothing blanks, and the canvas is built anew when his tab is back (eyeEpoch) before he next uses it
    cancelAnimation(ra);
    ra.value = 0;
    gx.value = 0;
    gy.value = 0;
    const s = st.value;
    s.tx = 0;
    s.ty = 0;
    s.vx = 0;
    s.vy = 0;
    s.phase = 0;
    s.glance = 0;
    if (!on) return;
    if (canFloat) y.value = withRepeat(withTiming(dy, { duration: 1600, easing: Easing.inOut(Easing.sin) }), -1, true);
    if (canBlink) blink.value = withRepeat(withSequence(withDelay(4300, withTiming(1, { duration: 0 })), withDelay(140, withTiming(0, { duration: 0 }))), -1);
  };
  // Alex sits in the header of four tabs that stay mounted. While his tab is hidden the float / blink loops are
  // stopped. They start again only once the tab has fully faded in, and nothing is done on the frame a switch starts
  // (08/12: the first version also stopped / restarted the smoke image right at the switch, on the path of the tab fade)
  const fade = useContext(TabFadeCtx);
  const [eyeEpoch, setEyeEpoch] = useState(0);
  const newEyes = () => setEyeEpoch((n) => n + 1);
  useAnimatedReaction(
    () => (fade ? (fade.value >= 0.99 ? 1 : fade.value <= 0.01 ? 0 : -1) : 1),
    (state, was) => {
      if (was === null || state === was || state === -1) return;
      run(state === 1);
      if (state === 1) scheduleOnRN(newEyes);
    }
  );
  useEffect(() => {
    run(fade ? fade.value >= 0.99 : true);
    return () => run(false);
  }, [canFloat, canBlink, dy]); // eslint-disable-line react-hooks/exhaustive-deps
  const floatStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value + hop.value }] }));
  const W_ = size * FRAME;
  const uniforms = useDerivedValue(() => ({ W: W_, R: size / 2, yaw: gx.value * YAW, pitch: gy.value * PITCH, blink: blink.value, ra: ra.value, pop: pop.value, wake: wake.value }));
  const openStyle = useAnimatedStyle(() => ({ opacity: 1 - blink.value }));
  const blinkStyle = useAnimatedStyle(() => ({ opacity: blink.value }));
  // 1 while he looks somewhere other than straight ahead, or shows a reaction: the canvas takes over from the pictures
  const moving = useDerivedValue(() => (sphere && (Math.abs(gx.value) > 0.002 || Math.abs(gy.value) > 0.002 || ra.value > 0.002) ? 1 : 0));
  const restStyle = useAnimatedStyle(() => ({ opacity: 1 - moving.value }));
  const moveStyle = useAnimatedStyle(() => ({ opacity: moving.value }));

  const fill = StyleSheet.absoluteFill;
  const glow = alexGlow(look);
  return (
    <View pointerEvents="none" style={[{ width: size, height: size }, style]}>
      <Animated.View style={[{ position: 'absolute', left: (size - W) / 2, top: (size - W) / 2, width: W, height: W }, floatStyle]}>
        {halo && (
          <View
            style={{
              position: 'absolute',
              left: W * 0.26,
              top: W * 0.26,
              width: W * 0.48,
              height: W * 0.48,
              borderRadius: W,
              backgroundColor: glow,
              opacity: 0.55,
              shadowColor: glow,
              shadowOpacity: 1,
              shadowRadius: size * 0.32,
              shadowOffset: { width: 0, height: 0 },
            }}
          />
        )}
        <Image source={L.orb} style={{ position: 'absolute', left: W * ORB_INSET, top: W * ORB_INSET, width: W * (1 - 2 * ORB_INSET), height: W * (1 - 2 * ORB_INSET) }} autoplay contentFit="fill" />
        {L.shadow && <Image source={L.shadow} style={fill} contentFit="fill" />}
        {/* 09/12, second fix (Alex still had no eyes in Library): the eyes at rest are plain pictures again, which a
            tab switch cannot blank. The canvas only shows while he looks somewhere or reacts — then it is drawn every
            frame anyway — and facing straight ahead it draws exactly these pictures, so the hand-over is not seen. */}
        <Animated.View style={[fill, restStyle]}>
          {mood === 'open' ? (
            <>
              <Animated.View style={[fill, openStyle]}>
                <Image source={L.eyes('open')} style={fill} contentFit="fill" />
              </Animated.View>
              <Animated.View style={[fill, blinkStyle]}>
                <Image source={L.eyes('blink')} style={fill} contentFit="fill" />
              </Animated.View>
            </>
          ) : (
            <Image source={L.eyes(mood)} style={fill} contentFit="fill" />
          )}
        </Animated.View>
        {sphere && EYES_FX && (
          <Animated.View style={[fill, moveStyle]}>
            <Canvas key={eyeEpoch} style={fill}>
              <Fill>
                <Shader source={EYES_FX} uniforms={uniforms}>
                  <ImageShader image={imgA} fit="fill" rect={{ x: 0, y: 0, width: W, height: W }} />
                  <ImageShader image={imgB} fit="fill" rect={{ x: 0, y: 0, width: W, height: W }} />
                  <ImageShader image={imgC ?? imgA} fit="fill" rect={{ x: 0, y: 0, width: W, height: W }} />
                </Shader>
              </Fill>
            </Canvas>
          </Animated.View>
        )}
        {L.acc && <Image source={L.acc} style={fill} contentFit="fill" />}
      </Animated.View>
    </View>
  );
}
