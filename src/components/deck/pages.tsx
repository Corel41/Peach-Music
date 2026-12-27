// What the tape deck's display shows for each key (Audio mode). Every page has the same height, so the sheet never
// changes size: a 44 pt top line, 184 pt of content and a 48 pt bottom line (Screen in DeckSheet.tsx draws the frame).
//   EqPage     Simple: a curve through 6 points. Advanced: 10 faders. Drag a band up or down; presets below
//   HallPage   the same curve through Music, Voice, Reverb
//   EightPage  a wave
//   SleepPage  the time left; the minutes are picked on the scale under the display
//   FadePage   this song and the next one, overlapping by the seconds picked on the scale
// Only the page that is shown is mounted, and only the pages with a clock redraw by themselves.
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedProps, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from '../T';
import { Tap } from '../Tap';
import { hapticTick } from '../haptics';
import { useT } from '../../i18n';
import { usePlayerPick, useProgress } from '../../player/PlayerProvider';
import { cancelSleepTimer, sleepAtEndOfTrack, type SleepTimer } from '../../player/sleepTimer';
import { EQ_FREQS, EQ_MAX, EQ_PRESETS, HALL_KEYS, eqGains, setEqBand, setEqPreset, setHallLevel, useEq, useHall } from '../../player/fxEngine';
import { Cassette } from './Cassette';
import type { DeckLook } from './look';

export const PAGE_H = 184;
export const FOOT_H = 48;
const H = 146; // the draggable part
const PAD = 14; // room above the highest and below the lowest value

export const clock = (s: number) => {
  const v = Math.max(0, Math.floor(s));
  const h = Math.floor(v / 3600);
  const m = Math.floor((v % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(v % 60).padStart(2, '0')}`;
};
const hz = (f: number) => (f >= 1000 ? `${f / 1000}k` : String(f));
const signed = (g: number) => (g > 0 ? `+${g}` : String(g).replace('-', '−'));

// A word on the display that can be pressed. und: a line under the picked one
export function Word({ look, label, on, und, onPress, a11y }: { look: DeckLook; label: string; on?: boolean; und?: boolean; onPress: () => void; a11y?: string }) {
  return (
    <Tap kind="row" radius={8} haptic="select" onPress={onPress} hitSlop={4} accessibilityLabel={a11y ?? label} accessibilityState={on === undefined ? undefined : { selected: on }} style={{ height: 44, justifyContent: 'center' }}>
      <Text numberOfLines={1} style={{ color: on === false ? look.soft : look.on, fontSize: 14, fontWeight: look.bold }}>{label}</Text>
      {und && <View style={{ position: 'absolute', left: 0, right: 0, bottom: 7, height: 2, borderRadius: 1, backgroundColor: on ? look.line : 'transparent' }} />}
    </Tap>
  );
}

// ---- bands: the curve or the faders, one touch column per band (easier to hit than a 16 pt dot)
type Band = { key: string; name: string; value: string; u: number; set: (u: number) => void; steps: number; hot: boolean };

function Zone({ b }: { b: Band }) {
  const { u, steps, set, name, value } = b;
  const last = useSharedValue(u);
  useEffect(() => {
    last.value = u; // a preset or Reset changed it
  }, [u]); // eslint-disable-line react-hooks/exhaustive-deps
  const put = (y: number) => {
    'worklet';
    const v = Math.round(Math.max(0, Math.min(1, (H - PAD - y) / (H - 2 * PAD))) * steps) / steps;
    if (Math.abs(v - last.value) < 1e-6) return;
    if (Math.round(v * 10) !== Math.round(last.value * 10)) scheduleOnRN(hapticTick);
    last.value = v;
    scheduleOnRN(set, v);
  };
  const pan = usePanGesture({
    activeOffsetY: [-3, 3],
    failOffsetX: [-18, 18],
    onActivate: (e) => {
      'worklet';
      put(e.y);
    },
    onUpdate: (e) => {
      'worklet';
      put(e.y);
    },
  });
  return (
    <GestureDetector gesture={pan}>
      <View
        collapsable={false}
        style={{ flex: 1 }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={name}
        accessibilityValue={{ text: value }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => set(Math.max(0, Math.min(1, u + (e.nativeEvent.actionName === 'increment' ? 2 : -2) / steps)))}
      />
    </GestureDetector>
  );
}

function Bands({ look, w, bands, faders }: { look: DeckLook; w: number; bands: Band[]; faders?: boolean }) {
  const col = w / bands.length;
  const pts = bands.map((b, i) => [col * (i + 0.5), H - PAD - b.u * (H - 2 * PAD)] as const);
  let d = `M0 ${pts[0][1]}L${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    d += `C${x0 + col / 2} ${y0} ${x1 - col / 2} ${y1} ${x1} ${y1}`;
  }
  d += `L${w} ${pts[pts.length - 1][1]}`;
  return (
    <View style={{ height: PAGE_H }}>
      <View style={{ height: H }}>
        <Svg width={w} height={H} style={StyleSheet.absoluteFill}>
          <Path d={`M0 ${PAD}H${w}M0 ${H / 2}H${w}M0 ${H - PAD}H${w}`} stroke={look.grid} strokeWidth={1} />
          {!faders && <Path d={d} fill="none" stroke={look.line} strokeWidth={look.lineW} strokeLinecap="round" strokeDasharray={look.dotted ? [0.1, 7.5] : undefined} />}
          {!faders && pts.map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={look.dot.r} fill={look.dot.fill} stroke={look.dot.stroke} strokeWidth={look.dot.sw ?? 0} />)}
          {faders &&
            pts.map(([x, y], i) => (
              <G key={i}>
                <Path d={`M${x} ${PAD}V${H - PAD}`} stroke={look.rail} strokeWidth={look.railW} strokeLinecap="round" />
                <Path d={`M${x} ${H / 2}V${y}`} stroke={look.line} strokeWidth={look.railW} strokeLinecap="round" />
                <Rect x={x - 11} y={y - 7} width={22} height={14} rx={4} fill={look.knob} stroke={look.knobEdge} strokeWidth={look.knobEdge ? 2 : 0} />
                <Path d={`M${x - 6} ${y}H${x + 6}`} stroke={look.knobInk} strokeWidth={2} />
              </G>
            ))}
        </Svg>
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
          {bands.map((b) => (
            <Zone key={b.key} b={b} />
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {bands.map((b) => (
          <View key={b.key} style={{ flex: 1, alignItems: 'center' }}>
            <Text numberOfLines={1} style={{ color: b.hot ? look.on : look.soft, fontSize: faders ? 12 : 14, lineHeight: 18, fontWeight: look.bold, fontVariant: ['tabular-nums'] }}>{b.value}</Text>
            <Text numberOfLines={1} style={{ color: look.soft, fontSize: faders ? 11 : 12, lineHeight: 15 }}>{b.name}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function EqPage({ look, w }: { look: DeckLook; w: number }) {
  const t = useT();
  const eq = useEq();
  const gains = eqGains(eq);
  const bands = EQ_FREQS[eq.kind].map((f, i): Band => ({
    key: `${eq.kind}${f}`,
    name: hz(f),
    value: signed(gains[i]),
    u: (gains[i] + EQ_MAX) / (2 * EQ_MAX),
    steps: EQ_MAX * 4, // half a dB
    hot: gains[i] !== 0,
    set: (u) => setEqBand(i, Math.round((u * 2 * EQ_MAX - EQ_MAX) * 2) / 2),
  }));
  return (
    <>
      <Bands look={look} w={w} bands={bands} faders={eq.kind === 'advanced'} />
      <View style={styles.foot}>
        {EQ_PRESETS.map((p) => (
          <Word key={p} look={look} und label={t(`eq.${p}` as const)} on={eq.preset[eq.kind] === p} onPress={() => setEqPreset(p)} />
        ))}
      </View>
    </>
  );
}

export function HallPage({ look, w }: { look: DeckLook; w: number }) {
  const t = useT();
  const hall = useHall();
  const bands = HALL_KEYS.map((k): Band => ({
    key: k,
    name: t(`hall.${k}` as const),
    value: `${Math.round(hall[k] * 100)}%`,
    u: hall[k],
    steps: 20,
    hot: true,
    set: (u) => setHallLevel(k, u),
  }));
  return <Bands look={look} w={w} bands={bands} />;
}

export function EightPage({ look, w }: { look: DeckLook; w: number }) {
  const t = useT();
  const d = useMemo(() => {
    const n = 6; // whole waves across the display
    let s = '';
    for (let i = 0; i <= n * 24; i++) s += `${s ? 'L' : 'M'}${((w * i) / (n * 24)).toFixed(1)} ${(30 - 22 * Math.sin((i / 24) * 2 * Math.PI)).toFixed(1)}`;
    return s;
  }, [w]);
  return (
    <View style={{ height: PAGE_H, paddingTop: 50 }}>
      <Svg width={w} height={60}>
        <Path d={d} fill="none" stroke={look.line} strokeWidth={look.lineW} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={look.dotted ? [0.1, 7.5] : undefined} />
      </Svg>
      <Text style={{ color: look.soft, fontSize: 14, fontWeight: look.bold, textAlign: 'center', marginTop: 20 }}>{t('deck.around')}</Text>
    </View>
  );
}

// ---- nothing on: the song as a tape. The only page that follows the song's position
export function TapePage({ look, w }: { look: DeckLook; w: number }) {
  const { track, isPlaying, duration } = usePlayerPick('track', 'isPlaying', 'duration');
  const at = useProgress();
  return (
    <View style={{ height: PAGE_H + FOOT_H, justifyContent: 'center', paddingBottom: 18 }}>
      <Cassette look={look} width={w} title={track.title} artist={track.artist} playing={isPlaying} share={duration > 0 ? at / duration : 0} />
    </View>
  );
}
// ---- crossfade
const APath = Animated.createAnimatedComponent(Path);
const FADE_H = 78;
// One of the two songs: full on its own side, leaving (or coming in) over the overlap along the curve the player uses
function ramp(sec: number, w: number, next: boolean) {
  'worklet';
  const ov = (Math.max(0, Math.min(6, sec)) / 6) * w * 0.58;
  const gap = ov < 3 ? 2 : 0; // off: the songs stand side by side
  const x = (v: number) => (next ? w - v : v);
  const from = w / 2 - ov / 2 - gap;
  let d = `M${x(0)} ${FADE_H}V0H${x(from)}`;
  for (let i = 1; i <= 24; i++) d += `L${x(from + (ov * i) / 24).toFixed(1)} ${(FADE_H * (1 - Math.cos(((i / 24) * Math.PI) / 2))).toFixed(1)}`;
  return `${d}V${FADE_H}Z`;
}
// pos: the scale's place in seconds, on the UI thread, so the shapes move with the finger. sec: the snapped value
export function FadePage({ look, w, sec, pos, waits }: { look: DeckLook; w: number; sec: number; pos: SharedValue<number>; waits: boolean }) {
  const t = useT();
  const { track, queue, index } = usePlayerPick('track', 'queue', 'index');
  const next = queue[index + 1];
  const a = useAnimatedProps(() => ({ d: ramp(pos.value, w, false) }));
  const b = useAnimatedProps(() => ({ d: ramp(pos.value, w, true) }));
  return (
    <View style={{ height: PAGE_H + FOOT_H, alignItems: 'center' }}>
      <Text style={{ color: look.on, fontSize: 48, lineHeight: 56, fontWeight: look.bold, fontVariant: ['tabular-nums'], letterSpacing: -1.5 }}>{sec ? t('deck.sec', { n: sec }) : t('am.off')}</Text>
      <Svg width={w} height={FADE_H} style={{ marginTop: 12, opacity: waits ? 0.45 : 1 }}>
        <APath animatedProps={a} fill={look.line} />
        <APath animatedProps={b} fill={look.soft} fillOpacity={0.6} />
      </Svg>
      <View style={{ alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingHorizontal: 16, marginTop: 10 }}>
        <Text numberOfLines={1} style={{ flex: 1, color: look.on, fontSize: 13, fontWeight: look.bold }}>{track.title}</Text>
        <Text numberOfLines={1} style={{ flex: 1, color: look.soft, fontSize: 13, fontWeight: look.bold, textAlign: 'right' }}>{next?.title ?? ''}</Text>
      </View>
      <Text numberOfLines={2} style={{ position: 'absolute', left: 16, right: 16, bottom: 12, color: look.soft, fontSize: 12, textAlign: 'center' }}>{t(waits ? 'deck.fadeWait' : 'deck.fadeNote')}</Text>
    </View>
  );
}

// ---- sleep timer
function Left({ sleep, render }: { sleep: SleepTimer; render: (left: number | null) => React.ReactNode }) {
  return sleep.kind === 'at' ? <LeftAt endsAt={sleep.endsAt} render={render} /> : sleep.kind === 'endOfTrack' ? <LeftSong render={render} /> : <>{render(null)}</>;
}
function LeftAt({ endsAt, render }: { endsAt: number; render: (left: number | null) => React.ReactNode }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return <>{render(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)))}</>;
}
function LeftSong({ render }: { render: (left: number | null) => React.ReactNode }) {
  const { duration } = usePlayerPick('duration');
  return <>{render(Math.max(0, duration - useProgress()))}</>;
}

// what the Sleep button shows: the time left, or Off
export function SleepValue({ sleep, style }: { sleep: SleepTimer; style: React.ComponentProps<typeof Text>['style'] }) {
  const t = useT();
  return <Left sleep={sleep} render={(left) => <Text numberOfLines={1} style={[style, { fontVariant: ['tabular-nums'] }]}>{left == null ? t('am.off') : clock(left)}</Text>} />;
}

const at = (ms: number) => {
  const d = new Date(ms);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};

// live: the minutes under the needle while the scale is being pulled
export function SleepPage({ look, sleep, live }: { look: DeckLook; sleep: SleepTimer; live: number | null }) {
  const t = useT();
  const big = (s: string) => <Text style={{ color: look.on, fontSize: 60, lineHeight: 70, fontWeight: look.bold, fontVariant: ['tabular-nums'], letterSpacing: -1.5 }}>{s}</Text>;
  const end = sleep.kind === 'endOfTrack' && live == null;
  const note = live ? t('deck.stopsAt', { time: at(Date.now() + live * 60_000) }) : live === 0 || sleep.kind === 'off' ? t('deck.pick') : sleep.kind === 'at' ? t('deck.stopsAt', { time: at(sleep.endsAt) }) : t('am.stopsEnd');
  return (
    <>
      <View style={{ height: PAGE_H, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
        {live != null ? big(live ? clock(live * 60) : t('am.off')) : <Left sleep={sleep} render={(left) => big(left == null ? t('am.off') : clock(left))} />}
        <Text style={{ color: look.soft, fontSize: 14, fontWeight: look.bold, textAlign: 'center', paddingHorizontal: 16 }}>{note}</Text>
      </View>
      <View style={[styles.foot, { justifyContent: 'center' }]}>
        <Word look={look} und label={t('deck.end')} on={end} onPress={() => (end ? cancelSleepTimer() : sleepAtEndOfTrack())} />
      </View>
    </>
  );
}
export const SleepOff = ({ look }: { look: DeckLook }) => {
  const t = useT();
  return <Word look={look} label={t('deck.turnOff')} onPress={cancelSleepTimer} />;
};

const styles = StyleSheet.create({
  foot: { height: FOOT_H, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
