// "Space" lyrics (test, 12/12; mock zyx-lyric-space): the lyric as glowing words hanging in a starry sky. Every word
// has its own place and tilt in space, a step away from the word before it; the camera travels from word to word.
//
// Camera: it never stops and never hops. A target point runs along the words (it is on word k when word k is sung and
// eases near each word), and the camera follows that point on a critically damped spring. The target runs ahead by the
// spring's own lag, so the camera is on a word when it is sung while every start, stop and turn is rounded off.
//
// React Native has no nested 3D scene (a child's 3D transform is flattened into its parent), so nothing is nested:
// each word is a flat view in the middle of the screen and gets one 4x4 matrix per frame = camera matrix x the word's
// own placement. Only the word being sung, the next one and the last few sung words are mounted, so a long song costs
// the same as a short one. All per-frame work runs on the UI thread.
//
// Timing: lrclib gives one time per line, not per word. A line's time is shared out between its words by their length.
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from './T';
import type { Lyrics } from '../music/lyrics';
import { getLiveRate } from '../player/fxEngine';
import { playClock } from '../player/PlayerProvider';

const KEEP = 4; // sung words still shown behind the current one
const OM = 6.5; // spring stiffness of the camera (rad/s); lower = softer and later
const LAG = 2 / OM; // how far behind a critically damped spring trails a moving target
const PERSP = 620;
const NEAR = 95; // the camera stands this much closer than the CSS mock's origin
const FONT = Platform.select({ ios: 'Georgia', default: 'serif' });
const RAD = Math.PI / 180;

type Word = { text: string; s: number; m: number[] }; // m: the word's own placement (4x4)
type Data = { s: number[]; pose: number[] }; // pose: 6 numbers per word (x, y, z, ry, rz, rx in radians)

const rnd = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// ---- 4x4 matrices in the order React Native / CSS matrix3d use (column by column, translation at 12..14)
function mul(a: number[], b: number[]): number[] {
  'worklet';
  const o = new Array<number>(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
function tr(x: number, y: number, z: number): number[] {
  'worklet';
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
}
function rx(a: number): number[] {
  'worklet';
  const c = Math.cos(a), s = Math.sin(a);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
}
function ry(a: number): number[] {
  'worklet';
  const c = Math.cos(a), s = Math.sin(a);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
}
function rz(a: number): number[] {
  'worklet';
  const c = Math.cos(a), s = Math.sin(a);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// The words of a song with their times and places. scale: the screen's width against the 390 pt the mock was drawn on
function build(lyrics: Lyrics, scale: number): { words: Word[]; data: Data } {
  const words: Word[] = [];
  const s: number[] = [];
  const pose: number[] = [];
  const lines = lyrics.lines.filter((l) => l.t != null && l.text.trim().length > 0) as { t: number; text: string }[];
  let p = [0, 0, 0];
  let ay = 0, az = 0, ax = 0;
  lines.forEach((l, li) => {
    const ws = l.text.trim().split(/\s+/);
    const next = lines[li + 1]?.t ?? l.t + 4;
    // a long gap before the next line (an instrumental break) must not stretch this line's words over it
    const dur = Math.max(0.5, Math.min(next - l.t, Math.max(1.6, ws.length * 0.6))) * 0.92;
    const tot = ws.reduce((a, w) => a + w.length + 1.5, 0);
    let acc = 0;
    ws.forEach((w, i) => {
      const n = words.length;
      if (n) {
        const first = i === 0;
        const a = n * 1.05 + rnd(n * 3) * 0.9;
        const step = ((first ? 190 : 125) + rnd(n * 3 + 1) * 40) * scale;
        // each word is a little nearer than the last, so sung words fall back behind the one being sung
        p = [p[0] + Math.cos(a) * step, p[1] + Math.sin(a) * step * 0.8, p[2] + ((first ? 260 : 60) + rnd(n * 3 + 2) * 90) * scale];
        az += (rnd(n * 5) - 0.5) * 52 * RAD;
        ay += (rnd(n * 5 + 1) - 0.5) * 60 * RAD;
        ax = (rnd(n * 5 + 2) - 0.5) * 30 * RAD;
      }
      const at = l.t + (acc / tot) * dur;
      acc += w.length + 1.5;
      s.push(at);
      pose.push(p[0], p[1], p[2], ay, az, ax);
      words.push({ text: w, s: at, m: mul(mul(mul(tr(p[0], p[1], p[2]), ry(ay)), rx(ax)), rz(az)) });
    });
  });
  return { words, data: { s, pose } };
}

// where the camera's target is at time t: on word k at s[k], easing towards word k+1
function target(d: Data, t: number, from: number): number[] {
  'worklet';
  const n = d.s.length;
  let k = Math.max(0, Math.min(n - 1, from));
  while (k > 0 && d.s[k] > t) k--;
  while (k < n - 1 && d.s[k + 1] <= t) k++;
  const a = k * 6;
  const out = [d.pose[a], d.pose[a + 1], d.pose[a + 2], d.pose[a + 3], d.pose[a + 4], d.pose[a + 5], k];
  if (k < n - 1 && t > d.s[k]) {
    let u = Math.min(1, (t - d.s[k]) / Math.max(0.05, d.s[k + 1] - d.s[k]));
    u = 0.35 * u + 0.65 * u * u * (3 - 2 * u);
    for (let j = 0; j < 6; j++) out[j] += (d.pose[a + 6 + j] - out[j]) * u;
  }
  return out;
}

export function SpaceLyrics({ lyrics, active, width, height }: { lyrics: Lyrics; active: boolean; width: number; height: number }) {
  const scale = width / 390;
  const { words, data } = useMemo(() => build(lyrics, scale), [lyrics, scale]);
  const d = useSharedValue<Data>(data);
  const base = useSharedValue({ t: 0, at: 0, playing: false, rate: 1 }); // the player's clock, copied over a few times a second
  const time = useSharedValue(0);
  const camM = useSharedValue<number[]>(IDENT);
  const camP = useSharedValue<number[]>([0, 0]); // for the sky's drift
  const cam = useSharedValue<number[]>([0, 0, 0, 0, 0, 0]);
  const vel = useSharedValue<number[]>([0, 0, 0, 0, 0, 0]);
  const cur = useSharedValue(-1);
  const [k, setK] = useState(0);

  useEffect(() => {
    d.value = data;
    cur.value = -1; // new song: the camera jumps to where the song is, it does not fly across the whole lyric
  }, [data, d, cur]);
  useEffect(() => {
    if (!active) return;
    const copy = () => (base.value = { t: playClock.t, at: playClock.at, playing: playClock.playing, rate: getLiveRate() });
    copy();
    const id = setInterval(copy, 200);
    return () => clearInterval(id);
  }, [active, base]);

  const frame = useFrameCallback((info) => {
    'worklet';
    const dd = d.value;
    if (!dd.s.length) return;
    const dt = Math.min(0.05, (info.timeSincePreviousFrame ?? 16) / 1000);
    const b = base.value;
    const real = b.at ? b.t + (b.playing ? ((Date.now() - b.at) / 1000) * b.rate : 0) : 0;
    // the player reports its time twice a second: run our own clock and pull it gently towards the report, so the
    // words do not twitch at each report; a seek (a big difference) is followed at once
    let t = time.value + (b.playing ? dt * b.rate : 0);
    const err = real - t;
    const jumped = Math.abs(err) > 0.6 || cur.value < 0;
    t = jumped ? real : t + err * 0.08;
    time.value = t;

    const tg = target(dd, t + LAG, Math.max(0, cur.value));
    let x = cam.value.slice();
    let v = vel.value.slice();
    if (jumped) {
      x = tg.slice(0, 6);
      v = [0, 0, 0, 0, 0, 0];
    } else {
      const steps = Math.max(1, Math.ceil(dt / 0.004));
      const h = dt / steps;
      for (let n = 0; n < steps; n++)
        for (let j = 0; j < 6; j++) {
          v[j] += (OM * OM * (tg[j] - x[j]) - 2 * OM * v[j]) * h;
          x[j] += v[j] * h;
        }
    }
    cam.value = x;
    vel.value = v;
    camP.value = [x[0], x[1]];
    // the camera is the inverse of where it stands, kept a little off-axis and swaying slowly so nothing sits flat
    const persp = IDENT.slice();
    persp[11] = -1 / PERSP;
    let m = mul(persp, tr(0, 0, NEAR));
    m = mul(m, rz(-x[4] + (4 + Math.sin(t * 0.7) * 2.2) * RAD));
    m = mul(m, rx(-x[5] + (-3 + Math.sin(t * 0.5 + 1) * 1.8) * RAD));
    m = mul(m, ry(-x[3] + (7 + Math.sin(t * 0.6) * 2.6) * RAD));
    camM.value = mul(m, tr(-x[0], -x[1], -x[2]));

    // which word is being sung (not the camera's look-ahead)
    const now = target(dd, t, Math.max(0, cur.value))[6];
    if (now !== cur.value) {
      cur.value = now;
      scheduleOnRN(setK, now);
    }
  }, false);
  useEffect(() => {
    frame.setActive(active);
    return () => frame.setActive(false);
  }, [active, frame]);

  const from = Math.max(0, k - KEEP);
  const to = Math.min(words.length - 1, k + 1);
  const shown: number[] = [];
  for (let i = from; i <= to; i++) shown.push(i);

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#04030A', overflow: 'hidden' }]}>
      <Sky width={width} height={height} camP={camP} time={time} />
      <View style={{ position: 'absolute', left: 0, right: 0, top: height * 0.47, height: 0, alignItems: 'center', justifyContent: 'center' }}>
        {shown.map((i) => (
          <SpaceWord key={`${i}:${words[i].s}`} index={i} word={words[i]} nextS={words[i + 1]?.s ?? words[i].s + 0.8} d={d} camM={camM} time={time} size={52 * scale} />
        ))}
      </View>
    </View>
  );
}

function SpaceWord({ index, word, nextS, d, camM, time, size }: { index: number; word: Word; nextS: number; d: SharedValue<Data>; camM: SharedValue<number[]>; time: SharedValue<number>; size: number }) {
  const letters = useMemo(() => Array.from(word.text), [word.text]);
  const m = word.m;
  const a = useAnimatedStyle(() => {
    const t = time.value;
    const s = d.value.s;
    // how far behind the word being sung (0 = current): it dims when the next word is sung and leaves after KEEP words
    let beh = 0;
    for (let j = index + 1; j < s.length && j <= index + KEEP + 1; j++) beh += Math.max(0, Math.min(1, (t - s[j]) / 0.35));
    const o = Math.max(0, 1 - 0.5 * Math.min(beh, 1) - 0.12 * Math.max(0, beh - 1)) * Math.max(0, Math.min(1, KEEP - beh));
    return { opacity: t < word.s - 0.2 ? 0 : o, transform: [{ matrix: mul(camM.value, m) }] };
  });
  // letters fade in fast enough to be complete before the next word, however fast the song is
  const gapNext = nextS - word.s;
  const fade = Math.max(0.14, Math.min(0.5, gapNext * 0.6 + 0.18));
  const born = word.s - 0.18;
  const st = (fade * 0.35) / letters.length;
  return (
    <Animated.View style={[{ position: 'absolute', flexDirection: 'row' }, a]}>
      {letters.map((c, ci) => (
        <Letter key={ci} c={c} at={born + ci * st} dur={fade * 0.65} time={time} size={size} />
      ))}
    </Animated.View>
  );
}

function Letter({ c, at, dur, time, size }: { c: string; at: number; dur: number; time: SharedValue<number>; size: number }) {
  const a = useAnimatedStyle(() => {
    let q = Math.max(0, Math.min(1, (time.value - at) / dur));
    q = q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2;
    return { opacity: q, transform: [{ translateY: (1 - q) * 9 }] };
  });
  return (
    <Animated.Text allowFontScaling={false} style={[{ fontFamily: FONT, fontStyle: 'italic', fontSize: size, lineHeight: size * 1.5, color: '#F6F0FF', textShadowColor: 'rgba(181,140,255,0.95)', textShadowRadius: 16, textShadowOffset: { width: 0, height: 0 } }, a]}>
      {c}
    </Animated.Text>
  );
}

// The sky that is always there: a far layer of stars in three groups that brighten and dim out of step, and a nearer
// layer that slides as the camera travels (it repeats, so it never runs out)
function Sky({ width, height, camP, time }: { width: number; height: number; camP: SharedValue<number[]>; time: SharedValue<number> }) {
  const far = useMemo(
    () => [0, 1, 2].map((g) => Array.from({ length: 38 }, (_, i) => ({ x: rnd(g * 100 + i + 11) * width, y: rnd(g * 100 + i + 22) * height, r: 0.6 + rnd(g * 100 + i + 33) * 1.1 }))),
    [width, height]
  );
  const near = useMemo(() => Array.from({ length: 26 }, (_, i) => ({ x: rnd(i + 511) * width, y: rnd(i + 622) * height, r: 1 + rnd(i + 733) * 1.4 })), [width, height]);
  const g0 = useAnimatedStyle(() => ({ opacity: 0.45 + 0.4 * Math.sin(time.value * 0.9) }));
  const g1 = useAnimatedStyle(() => ({ opacity: 0.45 + 0.4 * Math.sin(time.value * 0.7 + 2.1) }));
  const g2 = useAnimatedStyle(() => ({ opacity: 0.45 + 0.4 * Math.sin(time.value * 1.1 + 4.2) }));
  const slide = useAnimatedStyle(() => {
    const mod = (v: number, n: number) => ((v % n) + n) % n;
    return { transform: [{ translateX: -mod(camP.value[0] * 0.22, width) }, { translateY: -mod(camP.value[1] * 0.22, height) }] };
  });
  const dot = (s: { x: number; y: number; r: number }, key: string, dx = 0, dy = 0) => (
    <View key={key} style={{ position: 'absolute', left: s.x + dx, top: s.y + dy, width: s.r * 2, height: s.r * 2, borderRadius: s.r, backgroundColor: '#EDE6FF' }} />
  );
  return (
    <View style={StyleSheet.absoluteFill}>
      <LinearGradient colors={['rgba(70,45,140,0.34)', 'rgba(4,3,10,0)', 'rgba(30,60,130,0.26)']} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
      {[g0, g1, g2].map((g, gi) => (
        <Animated.View key={gi} style={[StyleSheet.absoluteFill, g]}>
          {far[gi].map((s, i) => dot(s, `f${i}`))}
        </Animated.View>
      ))}
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: width * 2, height: height * 2 }, slide]}>
        {[0, 1].flatMap((cx) => [0, 1].flatMap((cy) => near.map((s, i) => dot(s, `n${cx}${cy}${i}`, cx * width, cy * height))))}
      </Animated.View>
    </View>
  );
}
