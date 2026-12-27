// Wrap (15/12): the year in listening, told as a flight in seven story screens. Always drawn in Dot, whatever style
// the app is in; opened from the foil bar on Home (components/WrapPill.tsx), which floods the screen with its own
// foil before the first screen shows. Numbers come from the play history on this phone (data/db.ts getWrapData).
//   1 Boarding pass   2 Your route   3 Top destinations   4 Most flown route   5 Window seat   6 Flight over the playlists   7 Landed
// Tap the right side for the next screen, the left third to go back. Screens 1–4 move on by themselves.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { BackHandler, Image, Pressable, StatusBar, StyleSheet, Text as RNText, View, useWindowDimensions, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient as SvgGradient, Path, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';
import { skinPalette } from '../theme/skin';
import { fontsLoaded } from '../theme/fonts';
import { SmartImage } from '../components/Cover';
import { hapticSnap, hapticTick } from '../components/haptics';
import { getWrapData, type WrapData } from '../data/db';
import { useProfile } from '../data/profile';
import { currentAccount } from '../data/auth';
import { log as appLog } from '../data/applog';

// the foil of the Home bar and of the flood: four colours, repeated, so a slide by two thirds of it has no seam
export const FOIL = ['#B9C7FF', '#E6B8FF', '#FFD9A8', '#B4F3E6', '#B9C7FF', '#E6B8FF', '#FFD9A8'] as const;

// Which year's Wrap is open for viewing: December shows this year, January last year, other months none
export function wrapYear(now = new Date()): number | null {
  const m = now.getMonth();
  return m === 11 ? now.getFullYear() : m === 0 ? now.getFullYear() - 1 : null;
}

// ---------- open / close (a tiny store, like the QR sheet) ----------
type Origin = { x: number; y: number };
let state: { open: boolean; origin: Origin } = { open: false, origin: { x: 0, y: 0 } };
const subs = new Set<() => void>();
const setState = (next: typeof state) => {
  state = next;
  subs.forEach((f) => f());
};
export const openWrap = (origin: Origin) => setState({ open: true, origin });
export const closeWrap = () => state.open && setState({ ...state, open: false });
const useWrapState = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state);

// ---------- Dot look ----------
type Pal = { bg: string; ink: string; up: string; dn: string; t2: string; red: string; well?: string; raise?: string; dark: boolean };
const PalCtx = createContext<Pal>(null as unknown as Pal);
const usePal = () => useContext(PalCtx);
function makePal(dark: boolean): Pal {
  const { colors, look } = skinPalette('dot', dark, '');
  return { bg: colors.bg, ink: colors.text, up: look.up, dn: look.dn, t2: colors.textSecondary, red: colors.accentText, well: look.dnShadow, raise: look.upShadow, dark };
}
const EASE = Easing.bezier(0.23, 1, 0.32, 1);
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const num = (n: number) => Math.round(n).toLocaleString('en-US');

// Dot text: Handjet in its two weights. b = the heavy weight. Sizes are the design's own; the system text size may
// only grow them a little, because every screen is laid out to fit one phone screen
function D({ b, size, color, style, lines, fit, minScale = 0.55, children }: { b?: boolean; size: number; color?: string; style?: TextStyle; lines?: number; fit?: boolean; minScale?: number; children: React.ReactNode }) {
  const p = usePal();
  const custom = fontsLoaded();
  return (
    <RNText
      numberOfLines={lines}
      adjustsFontSizeToFit={fit}
      minimumFontScale={fit ? minScale : undefined}
      maxFontSizeMultiplier={1.1}
      style={[{ color: color ?? p.ink, fontSize: size }, custom ? { fontFamily: b ? 'ZyxDot-Bold' : 'ZyxDot-Regular' } : { fontWeight: b ? '800' : '500' }, style]}
    >
      {children}
    </RNText>
  );
}
const Lab = ({ children, style, lines = 1 }: { children: React.ReactNode; style?: TextStyle; lines?: number }) => {
  const p = usePal();
  return (
    <D b size={19} color={p.t2} lines={lines} style={style}>
      {children}
    </D>
  );
};
// a surface pressed into the page
function Well({ r = 20, style, children }: { r?: number; style?: ViewStyle; children?: React.ReactNode }) {
  const p = usePal();
  return <View style={[{ backgroundColor: p.dn, borderRadius: r, borderCurve: 'circular', boxShadow: p.well }, style]}>{children}</View>;
}
// one block of a screen, rising in after `i` steps
const In = ({ i = 0, style, children, touch }: { i?: number; style?: ViewStyle; children: React.ReactNode; touch?: boolean }) => (
  <Animated.View pointerEvents={touch ? 'box-none' : 'none'} entering={FadeInDown.delay(60 * i).duration(450).easing(EASE)} style={style}>
    {children}
  </Animated.View>
);
// the stretch between the top and the bottom blocks of a screen. Like every block it takes no touches, so a tap
// anywhere on a screen reaches the page-turning layer underneath
const Gap = () => <View pointerEvents="none" style={{ flex: 1, minHeight: 8 }} />;
// a cover. Under the picture sits the name's first letter (or an icon): a song saved with no cover, a cover that
// fails to load and Liked Songs all show that instead of a blank tile
function Pic({ url, size, r, style, name, icon }: { url?: string; size: number; r: number; style?: ViewStyle; name?: string; icon?: React.ComponentProps<typeof Ionicons>['name'] }) {
  const p = usePal();
  const letter = [...(name ?? '').trim()][0]?.toUpperCase();
  return (
    <View style={[{ width: size, height: size, borderRadius: r, borderCurve: 'circular', overflow: 'hidden', backgroundColor: p.up, alignItems: 'center', justifyContent: 'center' }, style]}>
      {icon ? (
        <Ionicons name={icon} size={size * 0.46} color={p.t2} />
      ) : letter ? (
        <D b size={size * 0.56} color={p.t2} style={{ lineHeight: size * 0.62 }}>
          {letter}
        </D>
      ) : null}
      {!!url && <SmartImage url={url} size={Math.max(240, size * 3)} style={StyleSheet.absoluteFill} />}
    </View>
  );
}
function Avatar({ size }: { size: number }) {
  const p = usePal();
  const profile = useProfile();
  return (
    <View style={{ width: size + 6, height: size + 6, borderRadius: (size + 6) / 2, backgroundColor: p.up, boxShadow: p.raise, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: profile.avatarColor, alignItems: 'center', justifyContent: 'center' }}>
        {profile.avatar ? (
          <Image source={{ uri: profile.avatar }} style={StyleSheet.absoluteFill} />
        ) : (
          <RNText style={{ color: '#FFFFFF', fontWeight: '800', fontSize: size * 0.42 }}>{profile.name.slice(0, 1).toUpperCase()}</RNText>
        )}
      </View>
    </View>
  );
}
const handle = () => {
  const a = currentAccount();
  return `@${a?.username || 'you'}`;
};
// a number that counts up once
function CountUp({ to, size, style }: { to: number; size: number; style?: TextStyle }) {
  const reduced = useReducedMotion();
  const [n, setN] = useState(reduced ? to : 0);
  useEffect(() => {
    if (reduced) return setN(to);
    let raf = 0;
    const t0 = Date.now();
    const tick = () => {
      const k = Math.min(1, (Date.now() - t0) / 1300);
      setN(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, reduced]);
  return (
    <D b size={size} lines={1} fit style={{ lineHeight: size * 0.92, ...style }}>
      {num(n)}
    </D>
  );
}
// barcode: the same bars every time for one seed
function Bars({ seed, height = 38 }: { seed: number; height?: number }) {
  const p = usePal();
  const bars = useMemo(() => {
    let s = seed * 9301 + 49297;
    return Array.from({ length: 44 }, () => {
      s = (s * 9301 + 49297) % 233280;
      const a = s / 233280;
      s = (s * 9301 + 49297) % 233280;
      return { h: 0.35 + 0.65 * a, dim: s / 233280 < 0.22 };
    });
  }, [seed]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height }}>
      {bars.map((b, i) => (
        <View key={i} style={{ flex: 1, height: `${Math.round(b.h * 100)}%`, borderRadius: 1, backgroundColor: p.ink, opacity: b.dim ? 0.35 : 1 }} />
      ))}
    </View>
  );
}
// a row of round dots across the width (the dotted flight line, the ticket's perforation)
function DotLine({ size, gap, color, style }: { size: number; gap: number; color: string; style?: ViewStyle }) {
  const [w, setW] = useState(0);
  const n = w ? Math.max(1, Math.floor((w + gap) / (size + gap))) : 0;
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={[{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: size }, style]}>
      {Array.from({ length: n }, (_, i) => (
        <View key={i} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
      ))}
    </View>
  );
}
// three letters for an artist, like an airport code
export function artistCode(name: string): string {
  const plain = name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd');
  const words = plain.split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (!words.length) return [...name.replace(/\s+/g, '')].slice(0, 2).join('').toUpperCase();
  let code: string;
  if (words.length >= 3) code = words.slice(0, 3).map((w) => w[0]).join('');
  else if (words.length === 2) {
    const a = words[0];
    const mid = [...a.slice(1)].reverse().find((c) => !/[aeiou]/i.test(c)) ?? a[1] ?? '';
    code = a[0] + mid + words[1][0];
  } else {
    const a = words[0];
    const cons = [...a.slice(1)].filter((c) => !/[aeiou]/i.test(c));
    code = (a[0] + (cons.length >= 2 ? cons[0] + cons[cons.length - 1] : a.slice(1, 3))).slice(0, 3);
  }
  return code.toUpperCase();
}
const dur = (s: number) => (s >= 3600 ? `${Math.round(s / 3600)}H` : `${Math.max(1, Math.round(s / 60))}M`);
const durWords = (s: number) => (s >= 3600 ? `${Math.round(s / 3600)} hours` : `${Math.max(1, Math.round(s / 60))} minutes`);
const peakOf = (hours: number[]) => hours.indexOf(Math.max(...hours));
const partOfDay = (h: number) => (h >= 22 || h < 5 ? 'night' : h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening');
const classOf = (h: number) => ({ night: 'Night owl class', morning: 'Early bird class', afternoon: 'Daylight class', evening: 'Sunset class' })[partOfDay(h)];

// ---------- a screen that takes the page turns itself ----------
// The window seat holds three songs and the flight three playlists: a tap on the right shows the next one before the
// story moves on, a tap on the left the one before. The screen puts its handler in `step`; it returns true when it
// used the tap.
// after: what comes after the window seat, for its hint line ('bags' = the flight over the playlists).
// advance: the screen calls it to move the story on by itself (the plane has left)
type Turns = { step: { current: ((dir: 1 | -1) => boolean) | null }; advance: { current: () => void }; after: 'bags' | 'land' };
const TurnCtx = createContext<Turns>({ step: { current: null }, advance: { current: () => {} }, after: 'land' });

// ---------- portrait and landscape ----------
// Upright, a screen is one column. Sideways there is half the height and twice the width, so every screen splits
// into two columns: the headline and the main piece on the left, the detail on the right.
const LandCtx = createContext(false);
const useLand = () => useContext(LandCtx);
// two columns that let touches through (see Gap)
const Split = ({ left, right, ratio = 1 }: { left: React.ReactNode; right: React.ReactNode; ratio?: number }) => (
  <View pointerEvents="box-none" style={{ flex: 1, flexDirection: 'row', gap: 22 }}>
    <View pointerEvents="box-none" style={{ flex: ratio, minWidth: 0 }}>
      {left}
    </View>
    <View pointerEvents="box-none" style={{ flex: 1, minWidth: 0 }}>
      {right}
    </View>
  </View>
);

// a small field of the ticket: a label over a value
function Field({ label, value, name }: { label: string; value: string; name?: boolean }) {
  const p = usePal();
  return (
    <Well r={16} style={{ flex: 1, minWidth: 0, paddingVertical: 7, paddingHorizontal: 12 }}>
      <D size={16} color={p.t2} lines={1}>
        {label}
      </D>
      <D b size={name ? 20 : 24} lines={1} fit={!name} style={{ lineHeight: 26 }}>
        {value}
      </D>
    </Well>
  );
}
// The extras that fill a screen's empty stretch need the height of a tall phone; a short one keeps the plain screen
const useRoomy = () => {
  const land = useLand();
  const { height } = useWindowDimensions();
  return land || height >= 780;
};
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const shortDate = (t: number) => `${MONTHS[new Date(t).getMonth()]} ${String(new Date(t).getDate()).padStart(2, '0')}`;

// ---------- 1 Boarding pass ----------
function Boarding({ d }: { d: WrapData }) {
  const p = usePal();
  const land = useLand();
  const reduced = useReducedMotion();
  const first = d.months[0].month;
  const last = d.months[d.months.length - 1].month;
  const [lineW, setLineW] = useState(0);
  const fly = useSharedValue(0);
  useEffect(() => {
    if (!lineW) return;
    fly.value = reduced ? 1 : withTiming(1, { duration: 4600, easing: Easing.bezier(0.77, 0, 0.175, 1) });
  }, [lineW, reduced, fly]);
  const plane = useAnimatedStyle(() => ({ transform: [{ translateX: (lineW - 14) * fly.value }] }));
  const legs = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <D b size={54} style={{ lineHeight: 52 }}>
        {MONTHS[first]}
      </D>
      <View style={{ flex: 1, height: 14, justifyContent: 'center' }} onLayout={(e) => setLineW(e.nativeEvent.layout.width)}>
        <DotLine size={4} gap={8} color={p.ink} />
        <Animated.View style={[{ position: 'absolute', left: 0, width: 14, height: 14, borderRadius: 7, backgroundColor: p.red }, plane]} />
      </View>
      <D b size={54} style={{ lineHeight: 52 }}>
        {MONTHS[last]}
      </D>
    </View>
  );
  // avatar, then two lines of the ticket: passenger + seat, and the top artist on a line of its own, so the handle
  // and the artist's name both show in full (a very long name takes a second line, then shrinks)
  const who = (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: 14 }}>
      <Avatar size={56} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <D size={17} color={p.t2} lines={1}>
              Passenger
            </D>
            <D b size={24} lines={1} fit style={{ lineHeight: 26 }}>
              {handle()}
            </D>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <D size={17} color={p.t2} lines={1}>
              Seat
            </D>
            <D b size={24} lines={1} style={{ lineHeight: 26 }}>
              1A
            </D>
          </View>
        </View>
        <View style={{ marginTop: 8 }}>
          <D size={17} color={p.t2} lines={1}>
            Top artist
          </D>
          <D b size={24} lines={2} fit style={{ lineHeight: 26 }}>
            {d.artists[0]?.artist ?? '—'}
          </D>
        </View>
      </View>
    </View>
  );
  const time = (
    <>
      <Lab>Time in the air</Lab>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 2 }}>
        <CountUp to={d.seconds / 60} size={92} style={{ flexShrink: 1 }} />
        <D b size={19} color={p.t2} style={{ marginBottom: 10 }}>
          MIN
        </D>
      </View>
    </>
  );
  const bag = (
    <Well style={{ padding: 12, paddingHorizontal: 14 }}>
      <Lab>{`In your bag · ${num(d.songs)} songs`}</Lab>
      {d.bag.length > 0 && (
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
          {d.bag.map((u, i) => (
            <View key={i} style={{ flex: 1, maxWidth: land ? 46 : 64, aspectRatio: 1 }}>
              <View style={[StyleSheet.absoluteFill, { borderRadius: 12, overflow: 'hidden', backgroundColor: p.up }]}>
                <SmartImage url={u} size={160} style={StyleSheet.absoluteFill} />
              </View>
            </View>
          ))}
        </View>
      )}
      <View style={{ marginTop: land ? 10 : 12 }}>
        <Bars seed={11} height={land ? 26 : 38} />
      </View>
    </Well>
  );
  const roomy = useRoomy();
  const fields = (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Field label="Flights" value={num(d.plays)} />
      <Field label="Days flown" value={num(d.daysFlown)} />
      <Field label="Gate" value={`${String(peakOf(d.byHour)).padStart(2, '0')}:00`} />
    </View>
  );
  if (land)
    return (
      <Split
        left={
          <>
            <In>
              <Lab>Boarding pass</Lab>
            </In>
            <In i={1} style={{ marginTop: 6 }}>
              <Well r={22} style={{ padding: 16, paddingBottom: 14 }}>
                {legs}
                {who}
              </Well>
            </In>
            <Gap />
            <In i={2}>{fields}</In>
          </>
        }
        right={
          <>
            <In i={2}>{time}</In>
            <Gap />
            <In i={3}>{bag}</In>
          </>
        }
      />
    );
  return (
    <>
      <In>
        <Lab>Boarding pass</Lab>
      </In>
      <In i={1} style={{ marginTop: 8 }}>
        <Well r={22} style={{ paddingTop: 16, paddingBottom: 14, overflow: 'hidden' }}>
          <View style={{ paddingHorizontal: 16 }}>
            {legs}
            {who}
          </View>
          <DotLine size={6} gap={8} color={p.bg} style={{ marginVertical: 12, marginHorizontal: -3 }} />
          <View style={{ paddingHorizontal: 16 }}>{time}</View>
        </Well>
      </In>
      {roomy && (
        <In i={2} style={{ marginTop: 10 }}>
          {fields}
        </In>
      )}
      <Gap />
      <In i={3}>{bag}</In>
    </>
  );
}

// ---------- 2 Your route ----------
// The legs are months for a long year; a year that began a few weeks ago is told by week, or by day (data/db.ts)
function Route({ d }: { d: WrapData }) {
  const p = usePal();
  const land = useLand();
  const legs = d.legs;
  const n = legs.length;
  const byMonth = d.legKind === 'month';
  const max = Math.max(1, ...legs.map((m) => m.seconds));
  const busy = d.busiest >= 0 ? legs[d.busiest] : null;
  const date = (t: number) => new Date(t);
  const longDay = (t: number) => (byMonth ? MONTH_NAMES[date(t).getMonth()] : `${MONTH_NAMES[date(t).getMonth()]} ${date(t).getDate()}`);
  const code = (t: number) => (byMonth ? MONTHS[date(t).getMonth()] : `${MONTHS[date(t).getMonth()]} ${String(date(t).getDate()).padStart(2, '0')}`);
  const title = byMonth && n === 12 ? '12 legs,\none year' : n === 1 ? `One leg,\n${longDay(legs[0].start)}` : `${n} legs since\n${longDay(legs[0].start)}`;
  // sideways twelve rows have to fit half the height
  const rowH = land ? (n > 10 ? 22 : 24) : 26;
  const fs = land && n > 10 ? 18 : 20;
  const head = (
    <>
      <In>
        <Lab>{byMonth ? 'Your route' : d.legKind === 'week' ? 'Your route · week by week' : 'Your route · day by day'}</Lab>
      </In>
      <In i={1} style={{ marginTop: 4 }}>
        <D b size={50} style={{ lineHeight: 44 }} lines={2} fit>
          {title}
        </D>
      </In>
    </>
  );
  const list = (
    <Well style={{ paddingVertical: land ? 8 : 10, paddingHorizontal: 14 }}>
      {legs.map((m, i) => (
        <Animated.View key={m.start} entering={FadeInDown.delay(260 + 70 * i).duration(250)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: rowH }}>
          <D b size={fs} lines={1} style={{ width: byMonth ? 44 : 74 }}>
            {code(m.start)}
          </D>
          {m.seconds > 0 ? <Pic url={m.thumb} name={m.artist} size={rowH - 4} r={6} /> : <View style={{ width: rowH - 4, height: rowH - 4, borderRadius: 6, borderWidth: 1.5, borderColor: p.t2, borderStyle: 'dotted' }} />}
          <D size={fs} lines={1} color={m.seconds > 0 ? p.ink : p.t2} style={{ flex: 1 }}>
            {m.seconds > 0 ? (m.artist ?? '—').toUpperCase() : 'LAYOVER'}
          </D>
          {i === d.busiest && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.red }} />}
          <D b size={fs} color={m.seconds > 0 ? p.ink : p.t2}>
            {m.seconds > 0 ? dur(m.seconds) : '—'}
          </D>
        </Animated.View>
      ))}
    </Well>
  );
  const dots = (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: n > 1 ? 'space-between' : 'flex-start', height: 34 }}>
      {legs.map((m, i) => {
        const s = m.seconds > 0 ? 8 + 18 * (m.seconds / max) : 5;
        return <View key={m.start} style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: i === d.busiest ? p.red : m.seconds > 0 ? p.ink : p.t2 }} />;
      })}
    </View>
  );
  const foot = busy && n > 1 && <Lab lines={2}>{`Busiest leg: ${d.legKind === 'week' ? 'the week of ' : ''}${longDay(busy.start)}, ${durWords(busy.seconds)}`}</Lab>;
  // which days of the week the flying happens on: shown where a short route leaves the room
  const roomy = useRoomy();
  const wMax = Math.max(1, ...d.byWeekday);
  const wTop = d.byWeekday.indexOf(Math.max(...d.byWeekday));
  const week = (
    <Well style={{ paddingVertical: 10, paddingHorizontal: 14 }}>
      <Lab>Your flying days</Lab>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 46, marginTop: 6 }}>
        {d.byWeekday.map((v, i) => (
          <View key={i} style={{ flex: 1, height: Math.max(4, 46 * (v / wMax)), borderRadius: 5, backgroundColor: i === wTop ? p.red : p.ink, opacity: v > 0 ? 1 : 0.3 }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 3 }}>
        {WEEKDAYS.map((w, i) => (
          <View key={w} style={{ flex: 1, alignItems: 'center' }}>
            <D size={15} color={i === wTop ? p.ink : p.t2} b={i === wTop}>
              {w.slice(0, 2).toUpperCase()}
            </D>
          </View>
        ))}
      </View>
      <D b size={20} lines={1} style={{ marginTop: 4 }}>{`Mostly a ${WEEKDAYS[wTop]} flyer`}</D>
    </Well>
  );
  const showWeek = land ? n <= 6 : roomy && n <= 8;
  if (land)
    return (
      <Split
        left={
          <>
            {head}
            <In i={2} style={{ marginTop: 14 }}>
              {dots}
            </In>
            <Gap />
            <In i={3}>{foot}</In>
          </>
        }
        right={
          <>
            <In i={2}>{list}</In>
            {showWeek && (
              <>
                <Gap />
                <In i={4}>{week}</In>
              </>
            )}
          </>
        }
      />
    );
  return (
    <>
      {head}
      <In i={2} style={{ marginTop: 12 }}>
        {list}
      </In>
      <In i={3} style={{ marginTop: 12 }}>
        {dots}
      </In>
      {showWeek && (
        <In i={4} style={{ marginTop: 12 }}>
          {week}
        </In>
      )}
      <Gap />
      <In i={4}>{foot}</In>
    </>
  );
}

// ---------- 3 Top destinations ----------
function Destinations({ d }: { d: WrapData }) {
  const p = usePal();
  const land = useLand();
  const top = d.artists[0]?.seconds || 1;
  const words = ['One artist', 'Two artists', 'Three artists', 'Four artists', 'Five artists'];
  const DOTS = 12;
  const roomy = useRoomy();
  const head = (
    <>
      <In>
        <Lab>Top destinations</Lab>
      </In>
      <In i={1} style={{ marginTop: 4 }}>
        <D b size={50} style={{ lineHeight: 44 }}>
          {'Where you kept\nlanding'}
        </D>
      </In>
    </>
  );
  // sideways five rows share half the height: a smaller picture and a tighter row
  const pic = land ? 38 : 50;
  const rows = (
    <View pointerEvents="none" style={{ marginTop: land ? -6 : 5 }}>
      {d.artists.map((a, i) => {
        const f = Math.max(1, Math.round((a.seconds / top) * DOTS));
        return (
          <In key={a.artist} i={2 + i} style={{ marginTop: land ? 6 : 9 }}>
            <Well r={18} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: land ? 6 : 9, paddingHorizontal: 12 }}>
              <Pic url={a.thumb} name={a.artist} size={pic} r={pic / 2} />
              <D b size={land ? 26 : 32} style={{ width: land ? 50 : 58, lineHeight: land ? 28 : 32 }} lines={1} fit>
                {artistCode(a.artist)}
              </D>
              <View style={{ flex: 1, minWidth: 0 }}>
                {/* the name has the whole line (it shrinks a little before it is cut); the minutes sit beside the dots */}
                <D b size={land ? 20 : 22} lines={1} fit minScale={0.75} style={{ lineHeight: land ? 22 : 24 }}>
                  {a.artist}
                </D>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: land ? 1 : 3 }}>
                  <View style={{ flex: 1, flexDirection: 'row', gap: 3, overflow: 'hidden' }}>
                    {Array.from({ length: DOTS }, (_, j) => (
                      <View key={j} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: j < f ? (i === 0 ? p.red : p.ink) : p.up }} />
                    ))}
                  </View>
                  <D size={18} color={p.t2} style={{ lineHeight: 20 }}>{`${num(a.seconds / 60)} min`}</D>
                </View>
              </View>
            </Well>
          </In>
        );
      })}
    </View>
  );
  const foot = <Lab lines={2}>{`${words[d.artists.length - 1] ?? 'Your artists'}, ${Math.round(d.artistShare * 100)}% of your air time`}</Lab>;
  // the artists ranked 6 to 10, and how many there were in all
  const also = roomy && d.moreArtists.length > 0 && (
    <Well r={18} style={{ paddingVertical: 9, paddingHorizontal: 14 }}>
      <Lab>{`Also on the route · ${num(d.artistCount)} artists in all`}</Lab>
      <D b size={20} lines={2} style={{ lineHeight: 23, marginTop: 2 }}>
        {d.moreArtists.join('  ·  ')}
      </D>
    </Well>
  );
  if (land)
    return (
      <Split
        ratio={0.8}
        left={
          <>
            {head}
            <Gap />
            {also && <In i={7}>{also}</In>}
            <In i={8} style={{ marginTop: 8 }}>
              {foot}
            </In>
          </>
        }
        right={rows}
      />
    );
  return (
    <>
      {head}
      {rows}
      {also && (
        <In i={7} style={{ marginTop: 10 }}>
          {also}
        </In>
      )}
      <Gap />
      <In i={8}>{foot}</In>
    </>
  );
}

// ---------- 4 Most flown route ----------
function MostFlown({ d }: { d: WrapData }) {
  const p = usePal();
  const land = useLand();
  const roomy = useRoomy();
  const song = d.topSongs[0];
  if (!song) return null;
  const hours = d.topSongHours;
  const max = Math.max(1, ...hours);
  const peak = peakOf(hours);
  const clockRow = (from: number) => (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', height: 24 }}>
        {hours.slice(from, from + 12).map((h, i) => {
          const s = 5 + 15 * (h / max);
          return (
            <View key={i} style={{ flex: 1, alignItems: 'center' }}>
              <View style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: from + i === peak && h > 0 ? p.red : p.ink, opacity: h > 0 ? 1 : 0.3 }} />
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {Array.from({ length: 12 }, (_, i) => (
          <View key={i} style={{ flex: 1, alignItems: 'center' }}>
            <D size={14} color={p.t2}>
              {i % 2 === 0 ? String(from + i).padStart(2, '0') : ' '}
            </D>
          </View>
        ))}
      </View>
    </>
  );
  const lists = d.topSongLists;
  const count = ['', 'one', 'two', 'three'][lists.length];
  const when = partOfDay(peak);
  const songRow = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={{ borderRadius: 20, boxShadow: p.raise }}>
        <Pic url={song.track.thumb} name={song.track.title} size={96} r={20} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        {!!song.track.artist && <Lab>{song.track.artist}</Lab>}
        <D b size={46} lines={2} fit style={{ lineHeight: 42 }}>
          {song.track.title}
        </D>
      </View>
    </View>
  );
  const flights = (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
      <CountUp to={song.plays} size={92} />
      <D b size={19} color={p.t2} style={{ marginBottom: 10 }}>
        {song.plays === 1 ? 'FLIGHT' : 'FLIGHTS'}
      </D>
    </View>
  );
  // sideways the playlists are a row of small covers with their names beside the clock's column; a single playlist
  // shows its name beside the cover, large and bold like the song's
  const onBoard = lists.length > 0 && (
    <>
      <Lab>{lists.length === 1 ? 'On board in one of your playlists' : `On board in ${count} of your playlists`}</Lab>
      {lists.length === 1 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 8 }}>
          <View style={{ width: land ? 78 : 96, height: land ? 78 : 96, borderRadius: 16, boxShadow: p.raise }}>
            <View style={[StyleSheet.absoluteFill, { borderRadius: 16, overflow: 'hidden', backgroundColor: p.up }]}>{!!lists[0].thumb && <SmartImage url={lists[0].thumb} size={260} style={StyleSheet.absoluteFill} />}</View>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <D b size={land ? 40 : 46} lines={2} fit style={{ lineHeight: land ? 38 : 42 }}>
              {lists[0].title}
            </D>
          </View>
        </View>
      ) : (
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
        {lists.map((l, i) => (
          <View key={i} style={{ flex: 1, maxWidth: land ? 78 : 124 }}>
            <View style={{ width: '100%', aspectRatio: 1, borderRadius: 14, boxShadow: p.raise }}>
              <View style={[StyleSheet.absoluteFill, { borderRadius: 14, overflow: 'hidden', backgroundColor: p.up }]}>{!!l.thumb && <SmartImage url={l.thumb} size={260} style={StyleSheet.absoluteFill} />}</View>
            </View>
            <D size={17} lines={1} style={{ marginTop: 5 }}>
              {l.title}
            </D>
          </View>
        ))}
      </View>
      )}
    </>
  );
  const clock = (
    <Well style={{ padding: land ? 10 : 12, paddingHorizontal: 14 }}>
      <Lab>When you played it · 24 hours</Lab>
      <View style={{ marginTop: land ? 2 : 6 }}>{clockRow(0)}</View>
      <View style={{ marginTop: land ? 0 : 4 }}>{clockRow(12)}</View>
      <D b size={land ? 20 : 22} style={{ marginTop: land ? 4 : 8 }} lines={2}>
        {`Mostly ${when === 'night' ? 'a night' : when === 'morning' ? 'a morning' : when === 'afternoon' ? 'an afternoon' : 'an evening'} flight: peak at ${String(peak).padStart(2, '0')}:00`}
      </D>
    </Well>
  );
  const span = d.topSongSpan;
  const log = roomy && span && (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Field label="First flight" value={shortDate(span.first)} />
      <Field label="Latest" value={shortDate(span.last)} />
      <Field label="In the air" value={`${num(Math.max(1, span.seconds / 60))} min`} />
    </View>
  );
  if (land)
    return (
      <Split
        left={
          <>
            <In>
              <Lab>Most flown route</Lab>
            </In>
            <In i={1} style={{ marginTop: 8 }}>
              {songRow}
            </In>
            {log && (
              <In i={2} style={{ marginTop: 10 }}>
                {log}
              </In>
            )}
            <Gap />
            <In i={2}>{flights}</In>
          </>
        }
        right={
          <>
            {onBoard && <In i={3}>{onBoard}</In>}
            <Gap />
            <In i={4}>{clock}</In>
          </>
        }
      />
    );
  return (
    <>
      <In>
        <Lab>Most flown route</Lab>
      </In>
      <In i={1} style={{ marginTop: 8 }}>
        {songRow}
      </In>
      <In i={2} style={{ marginTop: 10 }}>
        {flights}
      </In>
      {onBoard && (
        <In i={3} style={{ marginTop: 8 }}>
          {onBoard}
        </In>
      )}
      {log && (
        <In i={4} style={{ marginTop: 10 }}>
          {log}
        </In>
      )}
      <Gap />
      <In i={4}>{clock}</In>
    </>
  );
}

// ---------- the plane of the window seat ----------
// One flat drawing, 520 x 244 units. Its middle window is the window of the window seat: the screen zooms out of it
// to the whole craft, which then flies over the most played playlists. Shades are down on the other four windows.
// eases and clamps used on the UI thread
function seg(v: number, a: number, b: number) {
  'worklet';
  return Math.min(1, Math.max(0, (v - a) / (b - a)));
}
function io3(x: number) {
  'worklet';
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}
function out3(x: number) {
  'worklet';
  return 1 - Math.pow(1 - x, 3);
}
const rankColors = (p: Pal) => [p.red, p.dark ? '#FFB627' : '#E39A12', p.dark ? '#5B93FF' : '#2F6BDE'];

const P_HULL = 'M26 86 C60 70 100 58 150 56 H380 C440 56 500 72 502 104 C504 134 450 152 390 152 H190 C120 152 60 120 30 100 C24 96 22 90 26 86 Z';
const P_WING = 'M224 137.4 C277.4 136.1 331.4 132.3 382 125.8 Q398.9 123.6 383.2 139.1 C346 176 222 226 134 239 C118 241 112 229 122 219 C150 193 182 164 204 148 C211 143 217 138.5 224 137.4 Z';
const P_TAIL = 'M97 102 C93 96 70 94 50 96 C28 99 10 107 6 113 C3 119 10 122 18 120 C46 116 78 112 93 108 C98 107 99 104 97 102 Z';
const P_VISOR = 'M415 90 C421 79 437 67 452 58 L524 58 L524 76 C496 84 452 94 428 98 C421 99 414 96 415 90 Z';
const P_WELL = 'M107 67 C118 64 130 64 141 67 C144.5 68 146 70 146 73 V103 C146 106 144.5 108 141 109 C130 112 118 112 107 109 C103.5 108 102 106 102 103 V73 C102 70 103.5 68 107 67 Z';
const P_W = 520;
const P_H = 244;
// the windows: x of each glass, and the glass they share (the middle one, x 270, carries the cover)
const P_WINS = [174, 222, 270, 318, 366];
const P_GLASS = { x: 270, y: 67, w: 26, h: 34.711, r: 10.722, frame: 1.742, fr: 12.33 };
const P_TAIL_END = { x: 10, y: 115 }; // where the smoke leaves
// the app's dot-matrix ZX / AL (rows of an 11-wide grid), pressed into the body between the fin and the first window
const P_LOGO = [[0, 1, 2, 3, 4, 6, 10], [4, 6, 10], [3, 7, 9], [2, 8], [1, 7, 9], [0, 6, 10], [0, 1, 2, 3, 4, 6, 10], [], [1, 2, 3, 6], [0, 4, 6], [0, 4, 6], [0, 1, 2, 3, 4, 6], [0, 4, 6], [0, 4, 6], [0, 4, 6, 7, 8, 9, 10]];
const P_DOTS = (() => {
  const out: { x: number; y: number; ry: number }[] = [];
  const wrap = (34 * Math.PI) / 180; // the rows close up toward the top and the bottom, as on a round body
  P_LOGO.forEach((cols, r) => {
    const th = ((r - 7) / 7) * wrap;
    cols.forEach((c) => out.push({ x: 124 + (c - 5) * 2.55, y: 88 + (15.2 * Math.sin(th)) / Math.sin(wrap), ry: 1.08 * Math.cos(th) }));
  });
  return out;
})();
const PlaneArt = React.memo(function PlaneArt({ width, dark, red, frame }: { width: number; dark: boolean; red: string; frame: string }) {
  const c = dark
    ? { body: '#F2F2EE', shade: '#DADAD4', slat: '#BDBDB7', belly: '#BDBDB7', liv: '#7A8490', liv2: '#667079', red2: '#C9342B' }
    : { body: '#FBFBFA', shade: '#E6E6E2', slat: '#CFCFCA', belly: '#D5D5D1', liv: '#6B7480', liv2: '#59616C', red2: '#A8231B' };
  const g = P_GLASS;
  return (
    <Svg width={width} height={(width * P_H) / P_W} viewBox={`0 0 ${P_W} ${P_H}`}>
      <Defs>
        <SvgGradient id="zpBody" x1="0" y1="56" x2="0" y2="130" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={c.body} />
          <Stop offset="0.55" stopColor={c.body} />
          <Stop offset="1" stopColor={c.shade} />
        </SvgGradient>
        <SvgGradient id="zpWingFill" x1="380" y1="130" x2="130" y2="240" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={c.body} />
          <Stop offset="1" stopColor={c.shade} />
        </SvgGradient>
        <ClipPath id="zpHull">
          <Path d={P_HULL} />
        </ClipPath>
        <ClipPath id="zpWing">
          <Path d={P_WING} />
        </ClipPath>
        <ClipPath id="zpTail">
          <Path d={P_TAIL} />
        </ClipPath>
        <ClipPath id="zpWell">
          <Path d={P_WELL} />
        </ClipPath>
      </Defs>
      {/* fin */}
      <Path d="M50 82 C38 60 30 32 34 15 C36 6 48 3 55 10 C78 30 98 52 112 66 Z" fill={red} />
      <Path d="M50 82 C38 60 30 32 34 15 C35 10 39 7 43 7 C40 30 50 58 66 78 Z" fill={c.red2} />
      <Path d="M49 17 C53 14 58 16 61 21 C69 35 79 49 90 61 C76 54 60 40 49 17 Z" fill="#FFFFFF" opacity={0.2} />
      <Path d="M50 82 L112 66 C106 60 100 54 96 50 C82 60 64 68 46 73 Z" fill={c.red2} opacity={0.35} />
      {/* body: a slate belly that wraps up to the nose, the red line above it */}
      <Path d={P_HULL} fill="url(#zpBody)" />
      <G clipPath="url(#zpHull)">
        <Path d="M120 63 C210 59 330 59 404 63 C330 66 210 66 120 63 Z" fill="#FFFFFF" />
        <Path d="M0 126 C150 148 380 140 520 98 V230 H0 Z" fill={c.liv} />
        <Path d="M0 141 C150 163 380 155 520 113 V230 H0 Z" fill={c.liv2} />
        <Path d="M0 119 C150 141 380 133 520 91" fill="none" stroke={red} strokeWidth={8} />
        <Path d="M0 123.6 C150 145.6 380 137.6 520 95.6" fill="none" stroke={c.red2} strokeWidth={2} />
        {/* cockpit: glass that wraps over the nose; its lower edge follows the red line at a steady gap */}
        <Path d={P_VISOR} fill={frame} stroke={frame} strokeWidth={3.5} strokeLinejoin="round" />
        <Path d={P_VISOR} fill="#2F343B" />
        <Ellipse cx={444} cy={84} rx={11} ry={3} transform="rotate(-12 444 84)" fill="#FFFFFF" opacity={0.9} />
      </G>
      {/* windows: each in the window seat's frame, with a soft shadow drawn as shapes */}
      {[
        [0.5, 0.35, 0.06],
        [1, 0.75, 0.05],
        [1.5, 1.15, 0.04],
        [2, 1.6, 0.03],
      ].map(([dy, e, o], j) => P_WINS.map((x) => <Rect key={`s${j}${x}`} x={x - g.frame - e} y={g.y - g.frame - e + dy} width={g.w + 2 * (g.frame + e)} height={g.h + 2 * (g.frame + e)} rx={g.fr + e} fill="#000000" opacity={o} />))}
      {P_WINS.map((x) => (
        <Rect key={`f${x}`} x={x - g.frame} y={g.y - g.frame} width={g.w + 2 * g.frame} height={g.h + 2 * g.frame} rx={g.fr} fill={frame} />
      ))}
      {P_WINS.map((x) =>
        x === g.x ? (
          <Rect key={`g${x}`} x={x} y={g.y} width={g.w} height={g.h} rx={g.r} fill="#222222" />
        ) : (
          <G key={`g${x}`}>
            <Rect x={x} y={g.y} width={g.w} height={g.h} rx={g.r} fill={c.shade} />
            <Path d={`M${x + 3} 78 H${x + 23} M${x + 3} 87 H${x + 23}`} stroke={c.slat} strokeWidth={1.4} strokeLinecap="round" fill="none" />
            <Rect x={x + 9} y={94} width={8} height={3} rx={1.5} fill={c.slat} />
          </G>
        )
      )}
      {/* the logo, in a well pressed into the body */}
      <G transform="rotate(-3 124 88)">
        <Path d={P_WELL} transform="translate(0 1)" fill="#FFFFFF" />
        <Path d={P_WELL} fill={c.shade} />
        <G clipPath="url(#zpWell)">
          <Path d={P_WELL} transform="translate(0.7 1.5)" fill="none" stroke="#000000" strokeWidth={3.2} opacity={0.17} />
        </G>
        {P_DOTS.map((o, j) => (
          <Ellipse key={j} cx={o.x} cy={o.y} rx={1.08} ry={o.ry} fill="#2F343B" />
        ))}
        <Circle cx={141} cy={71.5} r={1.3} fill={red} />
      </G>
      {/* tailplane and wing lie on the body; the wing's upper edge is the belly line, so the white band flows into it */}
      <Path d={P_TAIL} fill={c.belly} />
      <G clipPath="url(#zpTail)">
        <Path d={P_TAIL} transform="translate(1 -4)" fill={c.body} />
      </G>
      <Path d={P_WING} fill={c.liv2} />
      <G clipPath="url(#zpWing)">
        <Path d={P_WING} transform="translate(-4 -7)" fill="url(#zpWingFill)" />
        <Path d="M336 150 C294 178 228 206 158 224" fill="none" stroke={c.slat} strokeWidth={1.4} strokeLinecap="round" opacity={0.7} />
      </G>
    </Svg>
  );
});

// a flat cloud: a pill with two bumps, shaded along its underside
function Cloud({ x, w, h = 34, lift, cl, cl2 }: { x: number; w: number; h?: number; lift?: boolean; cl: string; cl2: string }) {
  const d1 = w * 0.44;
  const d2 = w * 0.34;
  return (
    <View style={{ position: 'absolute', left: x, top: 0, width: w, height: h }}>
      <View style={{ position: 'absolute', left: w * 0.14, top: -d1 * 0.5, width: d1, height: d1, borderRadius: d1 / 2, backgroundColor: cl }} />
      <View style={{ position: 'absolute', left: w * 0.48, top: -d2 * 0.45, width: d2, height: d2, borderRadius: d2 / 2, backgroundColor: cl }} />
      <View style={[StyleSheet.absoluteFill, { borderRadius: h / 2, backgroundColor: cl, boxShadow: lift ? `inset 0px -9px 0px ${cl2}, 0px 10px 18px rgba(0,0,0,0.08)` : `inset 0px -8px 0px ${cl2}` }]} />
    </View>
  );
}
const LANE = 780; // a lane of clouds repeats every 780
// clouds that drift by without end: `turns` whole lane lengths for each loop of the sky clock
function CloudLane({ y, turns, clock, clouds, far, lift, width, cl, cl2 }: { y: number; turns: number; clock: SharedValue<number>; clouds: [number, number, number?][]; far?: boolean; lift?: boolean; width: number; cl: string; cl2: string }) {
  const st = useAnimatedStyle(() => ({ transform: [{ translateX: -LANE * ((clock.value * turns) % 1) }] }));
  const n = Math.ceil(width / LANE) + 1;
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: y, width: LANE * n, height: 0, opacity: far ? 0.55 : 1 }, st]}>
      {Array.from({ length: n }, (_, j) => clouds.map(([x, w, h], q) => <Cloud key={`${j}${q}`} x={x + j * LANE} w={w} h={h} lift={lift} cl={cl} cl2={cl2} />))}
    </Animated.View>
  );
}
// a streak of wind rushing past the plane, so it always reads as moving
function Wind({ y, w, turns, phase, faint, clock, rush, show, width, color }: { y: number; w: number; turns: number; phase: number; faint?: boolean; clock: SharedValue<number>; rush: SharedValue<number>; show: SharedValue<number>; width: number; color: string }) {
  const st = useAnimatedStyle(() => {
    const k = (clock.value * turns + phase + seg(rush.value, 0, 1300) * 4) % 1;
    return { opacity: (faint ? 0.28 : 0.5) * seg(show.value, 0.7, 0.95), transform: [{ translateX: width + 40 - k * (width + 180) }] };
  });
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: y, width: w, height: 4, borderRadius: 2, backgroundColor: color }, st]} />;
}
// one puff of the smoke the plane leaves: it pops where the tail was, then swells with the rest to cover the screen
function Puff({ x, y, d, at, grow, swellAt, i, clock, color }: { x: number; y: number; d: number; at: number; grow: number; swellAt: number; i: number; clock: SharedValue<number>; color: string }) {
  const st = useAnimatedStyle(() => {
    const t = clock.value;
    const pop = out3(seg(t, at, at + 260));
    const swell = io3(seg(t, swellAt + i * 14, swellAt + i * 14 + 620));
    return { transform: [{ scale: pop * (1 + (grow - 1) * swell) }] };
  });
  return <Animated.View style={[{ position: 'absolute', left: x - d / 2, top: y - d / 2, width: d, height: d, borderRadius: d / 2, backgroundColor: color }, st]} />;
}

// ---------- 5 Window seat ----------
// The hint next to the window: an arrow that taps three frames (rest, pressed, pressed with sparks). Gone after the
// first touch on the window
function TapHint({ color }: { color: string }) {
  const reduced = useReducedMotion();
  const [f, setF] = useState(0);
  useEffect(() => {
    if (reduced) return;
    const wait = [680, 250, 270, 300];
    const frame = [0, 1, 2, 0];
    let i = 0;
    let t: ReturnType<typeof setTimeout>;
    const step = () => {
      i = (i + 1) % 4;
      setF(frame[i]);
      t = setTimeout(step, wait[i]);
    };
    t = setTimeout(step, wait[0]);
    return () => clearTimeout(t);
  }, [reduced]);
  const spark = (x: number, y: number, w: number, h: number, rot = 0) => <View style={{ position: 'absolute', left: x, top: y, width: w, height: h, backgroundColor: color, transform: [{ rotate: `${rot}deg` }] }} />;
  return (
    <View pointerEvents="none" style={{ width: 44, height: 44, transform: f ? [{ translateX: -6 }, { translateY: -6 }, { scale: 0.86 }] : undefined }}>
      <Svg width={44} height={44} viewBox="0 0 24 24">
        <Path d="M5 5 L21 11 L13 14 L10 21.5 Z" fill={color} stroke={color} strokeWidth={3} strokeLinejoin="round" />
      </Svg>
      {f === 2 && (
        <>
          {spark(-8, 6, 9, 3, 28)}
          {spark(5, -8, 3, 9, -28)}
          {spark(-5, -3, 3, 3)}
          {spark(-2, -6, 3, 3)}
          {spark(-8, -6, 3, 3)}
          {spark(11, -6, 3, 3)}
          {spark(14, -9, 3, 3)}
          {spark(-9, 13, 8, 3, -20)}
          {spark(16, -1, 8, 3, -25)}
        </>
      )}
    </View>
  );
}
const SHADE_OPEN = -0.86; // how far up the shade rests, as a part of the window's height
// when the plane leaves for the last screen (ms on the landing clock)
const WIND_UP = 520;
const DASH = 750;
// ---------- 5 Window seat, 6 Flight over the playlists ----------
// One component for both screens, so the window can turn into the plane. As the window seat it holds the three songs
// flown most; left by a tap on the right, its headline slides up and its caption down, and the view zooms out of
// the window to the whole plane. The plane then flies over the three playlists played most, one for each tap. A tap
// on the last one sends it off: it pulls back, shoots out to the right and leaves smoke that fills the screen, under
// which the story moves on to the last screen.
function Cabin({ d, phase }: { d: WrapData; phase: 'seat' | 'fly' }) {
  const p = usePal();
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const songs = d.topSongs;
  const lists = d.playlists;
  const turns = useContext(TurnCtx);
  const [k, setK] = useState(() => (phase === 'fly' ? Math.max(0, songs.length - 1) : 0));
  const [at, setAt] = useState(0); // the playlist under the plane
  const [hint, setHint] = useState(true);
  const land = useLand();
  const roomy = useRoomy();
  const win = useWindowDimensions();
  // upright the window is 62% of the width; sideways it is as tall as the half-height screen allows
  const frameW = land ? Math.min(230, ((win.height - 110) * 3) / 4 + 26) : Math.min(260, (win.width - 36) * 0.62);
  const innerW = frameW - 26;
  const innerH = (innerW * 4) / 3;
  const pos = useSharedValue(0); // 0 = shade closed, SHADE_OPEN = up
  const start = useSharedValue(0);
  const busy = useSharedValue(false);
  const drift = useSharedValue(0);
  useEffect(() => {
    pos.value = withDelay(350, withTiming(SHADE_OPEN, { duration: 700, easing: EASE }));
    if (!reduced) drift.value = withTiming(1, { duration: 14000, easing: Easing.inOut(Easing.ease) });
    return () => {
      cancelAnimation(pos);
      cancelAnimation(drift);
    };
  }, [pos, drift, reduced]);
  const nextSong = useCallback(() => {
    hapticSnap();
    setK((x) => (x + 1) % Math.max(1, songs.length));
  }, [songs.length]);
  const touched = useCallback(() => setHint(false), []);

  // ----- the flight -----
  const padL = Math.max(insets.left, 18);
  const padR = Math.max(insets.right, 18);
  const W = win.width; // the scene runs from one edge of the display to the other
  const padB = Math.max(insets.bottom, land ? 10 : 14) + (land ? 2 : 6); // and down to its bottom edge (the story's own bottom margin)
  const [H, setH] = useState(0); // height of the screen's own area
  const SH = H + padB; // height of the scene
  const fly = useSharedValue(phase === 'fly' ? 1 : 0); // 0 = at the window, 1 = the plane is out and flying
  const track = useSharedValue(0); // which playlist is under the plane (it slides between them)
  const leave = useSharedValue(0); // ms since the plane was sent off
  const sky = useSharedValue(0); // the clock of the clouds
  const gust = useSharedValue(0); // the clock of the wind
  const bob = useSharedValue(0);
  const flying = phase === 'fly';
  useEffect(() => {
    if (reduced || !flying) return;
    sky.value = withRepeat(withTiming(1, { duration: 60000, easing: Easing.linear }), -1);
    gust.value = withRepeat(withTiming(1, { duration: 6000, easing: Easing.linear }), -1);
    bob.value = withRepeat(withTiming(1, { duration: 2800, easing: Easing.linear }), -1);
    return () => {
      cancelAnimation(sky);
      cancelAnimation(gust);
      cancelAnimation(bob);
    };
  }, [flying, reduced, sky, gust, bob]);
  // the plane is drawn three times its flying size and scaled down, so it stays sharp while it fills the screen
  const flyW = land ? Math.min(300, W * 0.36) : Math.min(330, W - 60);
  const baseW = flyW * 3;
  const baseH = (baseW * P_H) / P_W;
  const U = baseW / P_W; // one unit of the drawing
  const SF = 1 / 3;
  const homeX = land ? padL + 6 : (W - flyW) / 2;
  const homeY = land ? 58 : 96;
  // where the window's glass is on the scene, measured when the flight starts
  const rootRef = useRef<React.ComponentRef<typeof View>>(null);
  const frameRef = useRef<React.ComponentRef<typeof View>>(null);
  const [glass, setGlass] = useState<{ x: number; y: number } | null>(null);
  const gx = glass?.x ?? (land ? W * 0.62 : (W - innerW) / 2);
  const gy = glass?.y ?? (land ? 20 : 150);
  const measure = useCallback(() => {
    rootRef.current?.measureInWindow((rx: number, ry: number) => {
      frameRef.current?.measureInWindow((fx: number, fy: number) => {
        if (Number.isFinite(fx - rx) && Number.isFinite(fy - ry)) setGlass({ x: fx - rx + padL + 13, y: fy - ry + 13 });
      });
    });
  }, [padL]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (flying) {
      measure();
      setAt(0);
      track.value = 0;
      fly.value = withTiming(1, { duration: reduced ? 1 : 1700, easing: Easing.linear });
    } else fly.value = withTiming(0, { duration: reduced ? 1 : 1300, easing: Easing.linear });
  }, [flying, reduced, fly, track, measure]);
  const S0 = innerW / (P_GLASS.w * U); // the scale at which the plane's middle window is the window of the seat
  const X0 = gx - P_GLASS.x * U * S0;
  const Y0 = gy - P_GLASS.y * U * S0;
  const dashTo = W - homeX + 70;
  // the smoke: a puff wherever the tail is, first a few small ones while the plane pulls back, then one every few
  // moments of the dash until the tail has left the screen
  const smoke = useMemo(() => {
    const tailX = (t: number) => homeX + P_TAIL_END.x * U * SF + (t < WIND_UP ? -52 * (1 - Math.pow(1 - Math.min(1, t / 500), 3)) : -52 + (dashTo + 52) * Math.pow(Math.min(1, (t - WIND_UP) / DASH), 2.6));
    const y = homeY + P_TAIL_END.y * U * SF;
    const puffs: { x: number; y: number; d: number; at: number }[] = [];
    for (let t = 110; t < WIND_UP; t += 110) puffs.push({ x: tailX(t), y, d: 30 + puffs.length * 5, at: t });
    let gone = WIND_UP + DASH;
    for (let t = WIND_UP; t <= WIND_UP + DASH; t += 30) {
      const x = tailX(t);
      if (x > W + 14) {
        gone = t;
        break;
      }
      if (puffs.length < 26) puffs.push({ x, y: y + ((puffs.length % 3) - 1) * 9, d: Math.min(150, 64 + puffs.length * 5), at: t });
    }
    return { puffs, gone, cover: 1.85 * Math.max(W, H || win.height), total: gone + 14 * puffs.length + 620 + 120 };
  }, [homeX, homeY, U, SF, dashTo, W, H, win.height]);
  const arrive = useCallback(() => turns.advance.current(), [turns]);
  const kRef = useRef(0);
  kRef.current = k;
  const atRef = useRef(0);
  atRef.current = at;
  const leaving = useRef(false);
  const showSong = useCallback((n: number) => {
    hapticSnap();
    setK(n);
  }, []);
  // A tap on the page's right or left side. At the window: the next or the previous of the three songs, behind the
  // shade like a pull. In flight: the next or the previous playlist, and after the last one the plane leaves. A tap
  // the screen has no use for (past the last song, before the first playlist) is left to the story, which turns
  // between the window and the flight; taps while something is on its way are swallowed
  useEffect(() => {
    turns.step.current = (dir) => {
      if (leaving.current) return true;
      if (flying) {
        if (fly.value < 1) return true;
        const to = atRef.current + dir;
        if (to < 0) return false;
        if (to > lists.length - 1) {
          leaving.current = true;
          hapticTick();
          if (reduced) arrive();
          else
            leave.value = withTiming(smoke.total, { duration: smoke.total, easing: Easing.linear }, (done) => {
              if (done) scheduleOnRN(arrive);
            });
          return true;
        }
        hapticSnap();
        setAt(to);
        track.value = withTiming(to, { duration: reduced ? 1 : 1100, easing: Easing.bezier(0.77, 0, 0.175, 1) });
        return true;
      }
      if (fly.value > 0) return true;
      const n = songs.length;
      const to = (kRef.current % Math.max(1, n)) + dir;
      if (to < 0 || to > n - 1) return false;
      setHint(false);
      if (busy.value) return true;
      busy.value = true;
      pos.value = withTiming(0, { duration: 260, easing: Easing.in(Easing.quad) }, (done) => {
        if (!done) {
          busy.value = false;
          return;
        }
        scheduleOnRN(showSong, to);
        pos.value = withDelay(220, withTiming(SHADE_OPEN, { duration: 520, easing: EASE }, () => (busy.value = false)));
      });
      return true;
    };
    return () => {
      turns.step.current = null;
    };
  }, [turns, songs.length, lists.length, flying, reduced, smoke.total, busy, pos, fly, leave, track, showSong, arrive]);
  // close the shade, change the view behind it, open again
  const cycle = () => {
    'worklet';
    if (busy.value) return;
    busy.value = true;
    pos.value = withTiming(0, { duration: 260, easing: Easing.in(Easing.quad) }, (done) => {
      if (!done) {
        busy.value = false;
        return;
      }
      scheduleOnRN(nextSong);
      pos.value = withDelay(220, withTiming(SHADE_OPEN, { duration: 520, easing: EASE }, () => (busy.value = false)));
    });
  };
  const gesture = useMemo(() => {
    const tap = Gesture.Tap().onStart(() => {
      scheduleOnRN(touched);
      cycle();
    });
    const pan = Gesture.Pan()
      .activeOffsetY([-8, 8])
      .onStart(() => {
        scheduleOnRN(touched);
        start.value = pos.value;
      })
      .onUpdate((e) => {
        if (busy.value) return;
        pos.value = Math.min(0, Math.max(SHADE_OPEN, start.value + e.translationY / innerH));
      })
      .onEnd((e) => {
        if (busy.value) return;
        // pulled most of the way down, or flicked down: the next song
        if (pos.value > SHADE_OPEN * 0.5 || e.velocityY > 600) cycle();
        else pos.value = withTiming(SHADE_OPEN, { duration: 260, easing: EASE });
      });
    return Gesture.Exclusive(pan, tap);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [innerH, touched, nextSong]);
  const shade = useAnimatedStyle(() => ({ transform: [{ translateY: pos.value * innerH }] }));
  const view = useAnimatedStyle(() => ({ transform: [{ translateX: innerW * 0.08 * (drift.value - 0.5) }, { translateY: innerH * 0.06 * (drift.value - 0.5) }] }));
  // leaving the window: what is above it slides up and away, what is below slides down and away; coming back, the reverse
  const slideUp = useAnimatedStyle(() => ({ transform: [{ translateY: -280 * io3(seg(fly.value, 0, 0.36)) }] }));
  const slideDown = useAnimatedStyle(() => ({ transform: [{ translateY: ((H || 700) + padB + 40) * io3(seg(fly.value, 0, 0.36)) }] }));
  const frameFade = useAnimatedStyle(() => ({ opacity: 1 - seg(fly.value, 0.14, 0.28) }));
  const skyStyle = useAnimatedStyle(() => ({ opacity: seg(fly.value, 0.05, 0.4) }));
  const planeStyle = useAnimatedStyle(() => {
    const f = fly.value;
    const z = io3(seg(f, 0, 0.9));
    const s = S0 + (SF - S0) * z;
    const t = leave.value;
    const cruise = f >= 1 ? 1 - seg(t, 0, 200) : 0;
    const a = bob.value * 2 * Math.PI;
    const back = out3(seg(t, 0, 500));
    const dash = Math.pow(seg(t, WIND_UP, WIND_UP + DASH), 2.6);
    const x = X0 + (homeX - X0) * z + cruise * 3 * Math.sin(a) + (t < WIND_UP ? -52 * back : -52 + (dashTo + 52) * dash);
    const y = Y0 + (homeY - Y0) * z - cruise * 4.5 * (1 - Math.cos(a)) + 4 * back - 22 * dash;
    const rot = cruise * 0.8 * Math.sin(a + 1.2) + 2.5 * back * (1 - seg(t, WIND_UP, WIND_UP + 200)) - 5 * seg(t, WIND_UP, WIND_UP + 200);
    // the view scales about its centre: move it so the result is a scale about its top left corner
    return { opacity: seg(f, 0.1, 0.24), transform: [{ translateX: x - (baseW * (1 - s)) / 2 }, { translateY: y - (baseH * (1 - s)) / 2 }, { rotate: `${rot}deg` }, { scale: s }] };
  });
  const headIn = useAnimatedStyle(() => ({ transform: [{ translateY: -170 * (1 - io3(seg(fly.value, 0.5, 0.86))) - 170 * io3(seg(leave.value, 0, 500)) }] }));
  const footIn = useAnimatedStyle(() => ({ transform: [{ translateY: (160 + padB) * (1 - io3(seg(fly.value, 0.56, 0.92))) + (160 + padB) * io3(seg(leave.value, 0, 420)) }] }));
  const away = (H || 700) + padB + 80;
  const trackIn = useAnimatedStyle(() => ({ transform: [{ translateY: away * (1 - io3(seg(fly.value, 0.5, 0.94))) + away * io3(seg(leave.value, 0, 520)) }] }));
  const trackX = useAnimatedStyle(() => ({ transform: [{ translateX: -W * track.value }] }));
  const veil = useAnimatedStyle(() => ({ opacity: seg(leave.value, smoke.total - 260, smoke.total - 60) }));

  const song = songs[k % Math.max(1, songs.length)];
  if (!song) return null;
  const idx = k % songs.length;
  const ranks = rankColors(p);
  const rk = ranks[idx] ?? p.ink;
  const head = (
    <>
      <In>
        <Animated.View style={slideUp}>
          <Lab>Window seat</Lab>
        </Animated.View>
      </In>
      <In i={1} style={{ marginTop: 4 }}>
        <Animated.View style={slideUp}>
          <D b size={50} style={{ lineHeight: 44 }}>
            {'One last look\noutside'}
          </D>
        </Animated.View>
      </In>
    </>
  );
  const frame = (
    <Animated.View pointerEvents={flying ? 'none' : 'box-none'} style={[{ width: frameW }, frameFade]}>
      <View ref={frameRef} collapsable={false} style={{ width: frameW, padding: 13, borderRadius: 92, borderCurve: 'circular', backgroundColor: p.up, boxShadow: p.raise }}>
        <GestureDetector gesture={gesture}>
          <View accessibilityRole="button" accessibilityLabel="Pull the shade for the next song" style={{ width: innerW, height: innerH, borderRadius: 80, borderCurve: 'circular', overflow: 'hidden', backgroundColor: '#222222' }}>
            <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: '-12%', top: '-12%', width: '124%', height: '124%' }, view]}>
              {!!song.track.thumb && <SmartImage url={song.track.thumb} size={600} style={StyleSheet.absoluteFill} />}
            </Animated.View>
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 80, boxShadow: 'inset 0px 5px 14px rgba(0,0,0,0.5)' }]} />
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#E8E8E5', alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 12, boxShadow: '0px 8px 16px rgba(0,0,0,0.3)' }, shade]}>
              {Array.from({ length: Math.max(0, Math.floor((innerH - 30) / 12)) }, (_, i) => (
                <View key={i} style={{ position: 'absolute', left: 0, right: 0, top: i * 12 + 11, height: 1, backgroundColor: '#D9D9D5' }} />
              ))}
              <View style={{ width: 62, height: 12, borderRadius: 6, backgroundColor: '#FBFBFA', boxShadow: '0px 1px 2px rgba(0,0,0,0.2)' }} />
            </Animated.View>
          </View>
        </GestureDetector>
      </View>
      {hint && !flying && (
        <View pointerEvents="none" style={{ position: 'absolute', left: frameW + 6, bottom: 0 }}>
          <TapHint color={p.ink} />
        </View>
      )}
    </Animated.View>
  );
  // the song's place among the three, large and in its own colour, at the end of the title row
  const caption = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: rk }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <D b size={42} lines={1} fit style={{ lineHeight: 42 }}>
          {song.track.title}
        </D>
        <Lab>{[song.track.artist, `${num(song.plays)} ${song.plays === 1 ? 'flight' : 'flights'}`].filter(Boolean).join(' · ')}</Lab>
      </View>
      {/* a line as tall as the glyph, or its top is cut off; the margins take the extra height back out of the row */}
      <D b size={84} color={rk} style={{ lineHeight: 92, marginVertical: -14 }}>
        {String(idx + 1)}
      </D>
    </View>
  );
  const lastOne = idx === songs.length - 1;
  const tip = !lastOne ? 'Tap right for the next view' : turns.after === 'bags' ? 'Tap right to fly out' : 'Tap right to land';
  // the log of the song in the window: its place in the year, the time on it, its latest play. It changes with the view
  const picks = roomy && (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Field label="Rank" value={`#${idx + 1}`} />
      <Field label="In the air" value={`${num(Math.max(1, song.seconds / 60))} min`} />
      <Field label="Latest" value={shortDate(song.last)} />
    </View>
  );

  // ----- the scene of the flight, over the whole screen area -----
  const cl = p.dark ? '#34343A' : '#FBFBFA';
  const cl2 = p.dark ? '#1F1F23' : '#DFDFDC';
  const trackTop = land ? 0 : homeY + (flyW * P_H) / P_W + 22;
  const u = land ? 1 : Math.min(1, Math.max(0.62, ((H || 700) - trackTop - 96) / 290)); // a short phone gets a smaller card
  const cover = land ? Math.min(132, Math.max(80, (H || 300) * 0.44)) : 150 * u;
  const lastSong = songs[songs.length - 1];
  const g0 = innerW / (P_GLASS.w * U); // the seat's window, drawn at the plane's own scale
  const scene = lists.length > 0 && (
    <>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: -padL, top: 0, width: W, height: SH, zIndex: 0 }, skyStyle]}>
        <CloudLane y={homeY - 22} turns={2} clock={sky} far width={W} cl={cl} cl2={cl2} clouds={[[60, 120], [520, 90]]} />
      </Animated.View>
      {/* the playlists: a row as wide as three screens; the plane stays, the row moves under it */}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: -padL, top: trackTop, width: W, height: Math.max(0, H - trackTop), zIndex: 2 }, trackIn]}>
        <Animated.View style={[{ flexDirection: 'row', width: W * lists.length, height: '100%' }, trackX]}>
          {lists.map((b, i) => (
            <View key={i} style={land ? { width: W, paddingLeft: W * 0.47, paddingRight: padR, flexDirection: 'row', alignItems: 'center', gap: 18 } : { width: W, paddingLeft: padL, paddingRight: padR }}>
              <D b size={land ? 120 : 150 * u} color={ranks[i] ?? p.ink} style={{ position: 'absolute', right: padR + 2, top: land ? -14 : -46 * u, lineHeight: land ? 132 : 164 * u, opacity: 0.92 }}>
                {String(i + 1)}
              </D>
              <View style={{ width: cover + 40, marginTop: land ? 0 : 6 }}>
                <Pic url={b.thumb} icon={b.liked ? 'heart' : 'musical-notes'} size={cover} r={cover * 0.17} style={{ marginLeft: 20, boxShadow: p.raise, transform: [{ rotate: '-4deg' }] }} />
                {/* the cloud the cover rests on */}
                <View style={{ position: 'absolute', left: 0, right: 0, bottom: -20, height: 44 }}>
                  <View style={{ position: 'absolute', left: -18, bottom: 0, width: 70, height: 34, borderRadius: 17, backgroundColor: p.up, boxShadow: `inset 0px -8px 0px ${p.dn}` }} />
                  <View style={{ position: 'absolute', right: -30, bottom: 4, width: 84, height: 30, borderRadius: 15, backgroundColor: p.up, boxShadow: `inset 0px -7px 0px ${p.dn}` }} />
                  <View style={[StyleSheet.absoluteFill, { borderRadius: 22, backgroundColor: p.up, boxShadow: `inset 0px -10px 0px ${p.dn}` }]} />
                </View>
              </View>
              <View style={land ? { flex: 1, minWidth: 0, paddingRight: 70 } : { marginTop: 30 * u + 6 }}>
                <D b size={land ? 34 : 46 * u} lines={land ? 2 : 1} fit minScale={0.6} style={{ lineHeight: land ? 34 : 46 * u }}>
                  {b.title}
                </D>
                <Lab>{`${num(b.plays)} ${b.plays === 1 ? 'flight' : 'flights'} · ${durWords(b.seconds)}`}</Lab>
              </View>
            </View>
          ))}
        </Animated.View>
      </Animated.View>
      {/* the cloud layer drifts over the playlists, which lie below it */}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: -padL, top: 0, width: W, height: SH, zIndex: 4, overflow: 'hidden' }, skyStyle]}>
        {!land && <CloudLane y={trackTop + 54 * u} turns={3} clock={sky} lift width={W} cl={cl} cl2={cl2} clouds={[[250, 150, 40], [640, 110]]} />}
        {!land && <CloudLane y={trackTop + 150 * u} turns={5} clock={sky} lift width={W} cl={cl} cl2={cl2} clouds={[[40, 180, 44], [470, 120, 36]]} />}
        <CloudLane y={SH - 20} turns={7} clock={sky} lift width={W} cl={cl} cl2={cl2} clouds={[[20, 220, 50], [430, 160, 42]]} />
      </Animated.View>
      <View pointerEvents="none" style={{ position: 'absolute', left: -padL, top: 0, width: W, height: SH, zIndex: 5, overflow: 'hidden' }}>
        {!reduced &&
          [
            [18, 54, 7, 0, 0],
            [42, 34, 5, 0.5, 1],
            [80, 70, 8, 0.3, 0],
            [132, 44, 5, 0.8, 1],
            [156, 60, 4, 0.2, 1],
            [-6, 30, 5, 0.9, 0],
          ].map(([dy, w, n, ph, faint], i) => <Wind key={i} y={homeY + (dy * flyW) / 330} w={w} turns={n} phase={ph} faint={!!faint} clock={gust} rush={leave} show={fly} width={W} color={p.t2} />)}
        {smoke.puffs.map((o, i) => (
          <Puff key={i} x={o.x} y={o.y} d={o.d} at={o.at} grow={smoke.cover / o.d} swellAt={smoke.gone} i={i} clock={leave} color={i % 2 ? cl2 : cl} />
        ))}
      </View>
      {/* the plane. Over its middle window lies the seat's own window at the plane's scale: frame, cover and shade */}
      <View pointerEvents="none" style={{ position: 'absolute', left: -padL, top: 0, width: W, height: H, zIndex: 6 }}>
        <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: baseW, height: baseH }, planeStyle]}>
          <PlaneArt width={baseW} dark={p.dark} red={p.red} frame={p.up} />
          <View style={{ position: 'absolute', left: P_GLASS.x * U - 13 / g0, top: P_GLASS.y * U - 13 / g0, width: frameW / g0, height: (innerH + 26) / g0, borderRadius: 92 / g0, borderCurve: 'circular', backgroundColor: p.up }} />
          <View style={{ position: 'absolute', left: P_GLASS.x * U, top: P_GLASS.y * U, width: innerW / g0, height: innerH / g0, borderRadius: 80 / g0, borderCurve: 'circular', overflow: 'hidden', backgroundColor: '#222222' }}>
            {!!lastSong?.track.thumb && <SmartImage url={lastSong.track.thumb} size={600} style={StyleSheet.absoluteFill} />}
            <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: (innerH * (1 + SHADE_OPEN)) / g0, backgroundColor: '#E8E8E5', alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 12 / g0 }}>
              <View style={{ width: 62 / g0, height: 12 / g0, borderRadius: 6 / g0, backgroundColor: '#FBFBFA' }} />
            </View>
          </View>
        </Animated.View>
      </View>
      {/* headline, the three dots and the hint stay in front of the plane */}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top: -4, zIndex: 7 }, headIn]}>
        <Lab>Now passing</Lab>
        <D b size={land ? 30 : 34} style={{ lineHeight: land ? 30 : 32 }}>
          {land ? 'Your most played playlists' : 'Your most\nplayed playlists'}
        </D>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 7, alignItems: land ? 'flex-start' : 'center' }, footIn]}>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: land ? 8 : 18 }}>
          {lists.map((_, i) => (
            <View key={i} style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: i === at ? p.red : p.dn, boxShadow: i === at ? undefined : p.well }} />
          ))}
        </View>
        <Lab>{at === lists.length - 1 ? 'Tap right to land' : 'Tap right for the next one'}</Lab>
      </Animated.View>
      {/* at the very end the smoke settles into the page, and the story moves on under it */}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: -padL, top: 0, width: W, height: SH, zIndex: 8, backgroundColor: p.bg }, veil]} />
    </>
  );
  const body = land ? (
    <Split
      left={
        <>
          {head}
          <In i={3} style={{ marginTop: 16 }}>
            <Animated.View style={slideDown}>{caption}</Animated.View>
          </In>
          {picks && (
            <In i={4} style={{ marginTop: 10 }}>
              <Animated.View style={slideDown}>{picks}</Animated.View>
            </In>
          )}
          <Gap />
          <In i={4}>
            <Animated.View style={slideDown}>
              <Lab lines={2}>{tip}</Lab>
            </Animated.View>
          </In>
        </>
      }
      right={
        <In i={2} touch style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          {frame}
        </In>
      }
    />
  ) : (
    <>
      <View pointerEvents="none" style={{ zIndex: 7 }}>
        {head}
      </View>
      <In i={2} touch style={{ marginTop: 14, alignItems: 'center', zIndex: 1 }}>
        {frame}
      </In>
      <In i={3} style={{ marginTop: 14, zIndex: 7 }}>
        <Animated.View style={slideDown}>{caption}</Animated.View>
      </In>
      {picks && (
        <In i={4} style={{ marginTop: 12, zIndex: 7 }}>
          <Animated.View style={slideDown}>{picks}</Animated.View>
        </In>
      )}
      <Gap />
      <In i={4} style={{ zIndex: 7 }}>
        <Animated.View style={slideDown}>
          <Lab lines={2} style={{ textAlign: 'center' }}>
            {tip}
          </Lab>
        </Animated.View>
      </In>
    </>
  );
  return (
    <View ref={rootRef} collapsable={false} pointerEvents="box-none" style={{ flex: 1 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
      {body}
      {scene}
    </View>
  );
}
// the two screens Cabin draws: the story keeps one Cabin for both and tells it which one is showing
const WindowSeat: ScreenC = () => null;
const Flyover: ScreenC = () => null;

// ---------- 7 Landed ----------
// the word of the last screen: its letters fly in from the right one after another
function FlyLetter({ ch, i, clock, size, lineHeight }: { ch: string; i: number; clock: SharedValue<number>; size: number; lineHeight: number }) {
  const st = useAnimatedStyle(() => {
    const e = out3(seg(clock.value, i * 90, i * 90 + 550));
    return { opacity: seg(clock.value, i * 90, i * 90 + 180), transform: [{ translateX: 420 * (1 - e) }, { rotate: `${14 * (1 - e)}deg` }] };
  });
  return (
    <Animated.View style={st}>
      <D b size={size} style={{ lineHeight }}>
        {ch}
      </D>
    </Animated.View>
  );
}
function LandedWord({ size, lineHeight }: { size: number; lineHeight: number }) {
  const reduced = useReducedMotion();
  const clock = useSharedValue(reduced ? 2000 : 0);
  useEffect(() => {
    if (!reduced) clock.value = withTiming(1100, { duration: 1100, easing: Easing.linear });
    return () => cancelAnimation(clock);
  }, [clock, reduced]);
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="Landed" style={{ flexDirection: 'row' }}>
      {[...'LANDED'].map((ch, i) => (
        <FlyLetter key={i} ch={ch} i={i} clock={clock} size={size} lineHeight={lineHeight} />
      ))}
    </View>
  );
}
function Landed({ d }: { d: WrapData }) {
  const win = useWindowDimensions();
  const p = usePal();
  const land = useLand();
  // numbers shrink to fit their tile; a name keeps its size and may take two lines
  const stat = (label: string, value: string, name = false) => (
    <Well r={18} style={{ flex: 1, paddingVertical: land ? 7 : 10, paddingHorizontal: 14 }}>
      <D size={17} color={p.t2} lines={1}>
        {label}
      </D>
      <D b size={name ? 21 : 28} lines={name ? 2 : 1} fit={!name} style={{ lineHeight: name ? 22 : land ? 28 : 30 }}>
        {value}
      </D>
    </Well>
  );
  const roomy = useRoomy();
  const L = 12; // the blocks rise after the word has flown in
  const more = roomy && (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {stat('Top song', d.topSongs[0]?.track.title ?? '—', true)}
      {stat('Days flown', num(d.daysFlown))}
    </View>
  );
  const stampSize = land ? 104 : 124;
  const who = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Avatar size={land ? 64 : 84} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <D b size={30} lines={1} fit>
          {handle()}
        </D>
        <Lab lines={2}>{classOf(peakOf(d.byHour))}</Lab>
      </View>
      <Animated.View entering={FadeIn.delay(1100).duration(220)} style={{ width: stampSize, height: stampSize, borderRadius: stampSize / 2, borderWidth: 4, borderStyle: 'dotted', borderColor: p.red, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-12deg' }] }}>
        <D b size={land ? 17 : 20} color={p.red} style={{ lineHeight: land ? 17 : 20 }}>
          ZYX AIR
        </D>
        <D b size={land ? 34 : 40} color={p.red} style={{ lineHeight: land ? 32 : 38 }}>
          {String(d.year)}
        </D>
        <D b size={land ? 17 : 20} color={p.red} style={{ lineHeight: land ? 17 : 20 }}>
          ARRIVED
        </D>
      </Animated.View>
    </View>
  );
  const playlist = d.playlist && (
    <Well r={18} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: land ? 7 : 9, paddingHorizontal: 12 }}>
      <Pic url={d.playlist.thumb} icon={d.playlist.liked ? 'heart' : 'musical-notes'} size={land ? 46 : 56} r={12} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <D size={17} color={p.t2} lines={1}>
          Most played playlist
        </D>
        <D b size={26} lines={1}>
          {d.playlist.title}
        </D>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <D size={17} color={p.t2}>
          Plays
        </D>
        <D b size={26}>{num(d.playlist.plays)}</D>
      </View>
    </Well>
  );
  const bye = (
    <Well style={{ padding: land ? 10 : 12, paddingHorizontal: 14 }}>
      <Bars seed={23} height={land ? 22 : 38} />
      <D b size={22} style={{ marginTop: land ? 4 : 8 }}>
        See you on the next flight.
      </D>
    </Well>
  );
  if (land)
    return (
      <Split
        left={
          <>
            <In>
              <Lab>Arrival</Lab>
            </In>
            <View pointerEvents="none">
              <LandedWord size={Math.min(84, (win.width / 2 - 40) / 2.95)} lineHeight={72} />
            </View>
            <In i={L} style={{ marginTop: 6 }}>
              {who}
            </In>
            <Gap />
            <In i={L + 4}>{bye}</In>
          </>
        }
        right={
          <>
            <In i={L + 1} style={{ flexDirection: 'row', gap: 10 }}>
              {stat('Minutes', num(d.seconds / 60))}
              {stat('Songs', num(d.songs))}
            </In>
            <In i={L + 2} style={{ marginTop: 10, flexDirection: 'row', gap: 10 }}>
              {stat('Top artist', d.artists[0]?.artist ?? '—', true)}
              {stat('Longest streak', `${d.streak} ${d.streak === 1 ? 'day' : 'days'}`)}
            </In>
            {more && (
              <In i={L + 3} style={{ marginTop: 10 }}>
                {more}
              </In>
            )}
            {playlist && (
              <In i={L + 3} style={{ marginTop: 10 }}>
                {playlist}
              </In>
            )}
          </>
        }
      />
    );
  return (
    <>
      <In>
        <Lab>Arrival</Lab>
      </In>
      <View pointerEvents="none" style={{ marginTop: 2 }}>
        <LandedWord size={Math.min(96, (win.width - 36) / 2.95)} lineHeight={84} />
      </View>
      <In i={L} style={{ marginTop: 10 }}>
        {who}
      </In>
      <In i={L + 1} style={{ marginTop: 14, flexDirection: 'row', gap: 10 }}>
        {stat('Minutes', num(d.seconds / 60))}
        {stat('Songs', num(d.songs))}
      </In>
      <In i={L + 2} style={{ marginTop: 10, flexDirection: 'row', gap: 10 }}>
        {stat('Top artist', d.artists[0]?.artist ?? '—', true)}
        {stat('Longest streak', `${d.streak} ${d.streak === 1 ? 'day' : 'days'}`)}
      </In>
      {more && (
        <In i={L + 3} style={{ marginTop: 10 }}>
          {more}
        </In>
      )}
      {playlist && (
        <In i={L + 3} style={{ marginTop: 10 }}>
          {playlist}
        </In>
      )}
      <Gap />
      <In i={L + 4}>{bye}</In>
    </>
  );
}

// ---------- the story ----------
type ScreenC = (props: { d: WrapData }) => React.ReactNode;
const AUTO_MS = 8000;
// screens that wait for a tap; the others move on by themselves
const MANUAL = new Set<ScreenC>([WindowSeat, Flyover, Landed]);

function Story({ d, onClose }: { d: WrapData; onClose: () => void }) {
  const p = usePal();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  // the flight over the playlists needs a playlist that was played
  const SCREENS = useMemo<ScreenC[]>(() => [Boarding, Route, Destinations, MostFlown, WindowSeat, ...(d.playlists.length ? [Flyover] : []), Landed], [d]);
  const [i, setI] = useState(0);
  const win = useWindowDimensions();
  const land = win.width > win.height;
  const [w, setW] = useState(win.width);
  const prog = useSharedValue(0);
  const step = useRef<((dir: 1 | -1) => boolean) | null>(null);
  const advance = useRef(() => {});
  advance.current = () => setI((x) => Math.min(SCREENS.length - 1, x + 1));
  const turns = useMemo<Turns>(() => ({ step, advance, after: d.playlists.length ? 'bags' : 'land' }), [d]);
  const go = useCallback(
    (dir: 1 | -1) => {
      if (step.current?.(dir)) return; // the screen used the tap itself
      if (dir < 0 && SCREENS[i] === Landed) return; // the plane has landed: there is no way back from the last screen
      const to = Math.max(0, i + dir);
      if (to === i) return;
      if (to > SCREENS.length - 1) return onClose();
      hapticTick();
      setI(to);
    },
    [i, SCREENS, onClose]
  );
  const auto = useCallback(() => setI((x) => Math.min(SCREENS.length - 1, x + 1)), [SCREENS]);
  useEffect(() => {
    cancelAnimation(prog);
    prog.value = 0;
    if (!MANUAL.has(SCREENS[i]) && !reduced) {
      prog.value = withTiming(1, { duration: AUTO_MS, easing: Easing.linear }, (done) => {
        if (done) scheduleOnRN(auto);
      });
    } else prog.value = 1;
    return () => cancelAnimation(prog);
  }, [i, reduced, prog, auto, SCREENS]);
  const fill = useAnimatedStyle(() => ({ width: `${prog.value * 100}%` }));
  const Screen = SCREENS[i];
  const cabin = Screen === WindowSeat || Screen === Flyover;
  const padL = Math.max(insets.left, 18);
  const padR = Math.max(insets.right, 18);
  const padB = Math.max(insets.bottom, land ? 10 : 14) + (land ? 2 : 6);
  const bars = (
    <View style={{ flexDirection: 'row', gap: 5 }}>
      {SCREENS.map((_, j) => (
        <View key={j} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: p.dn, boxShadow: p.well, overflow: 'hidden' }}>
          {j < i ? <View style={{ flex: 1, backgroundColor: p.ink, borderRadius: 3 }} /> : j === i ? <Animated.View style={[{ height: '100%', backgroundColor: p.ink, borderRadius: 3 }, fill]} /> : null}
        </View>
      ))}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: p.bg }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {/* under everything: tap the left third to go back, anywhere else to go on */}
      <Pressable accessibilityRole="button" accessibilityLabel="Next" style={StyleSheet.absoluteFill} onPress={(e) => go(e.nativeEvent.pageX < w * 0.3 ? -1 : 1)} />
      {/* sideways: the notch and the home bar are on the sides and the bottom; the six bars and the title share one row */}
      <View pointerEvents="box-none" style={{ flex: 1, paddingTop: insets.top + (land ? 6 : 8), paddingBottom: padB, paddingLeft: padL, paddingRight: padR }}>
        {!land && <View pointerEvents="none">{bars}</View>}
        <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', marginTop: land ? 0 : 8, height: 36, gap: land ? 14 : 0 }}>
          <View pointerEvents="none" style={land ? undefined : { flex: 1 }}>
            <D b size={19}>ZYX AIR · WRAP</D>
          </View>
          {land && (
            <View pointerEvents="none" style={{ flex: 1 }}>
              {bars}
            </View>
          )}
          <View pointerEvents="none">
            <Lab>{`FLIGHT ${d.year}`}</Lab>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={onClose} style={{ marginLeft: land ? 0 : 10, width: 36, height: 36, borderRadius: 18, backgroundColor: p.dn, boxShadow: p.well, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={20} color={p.ink} />
          </Pressable>
        </View>
        <LandCtx.Provider value={land}>
          <TurnCtx.Provider value={turns}>
            {/* clipped, so what slides away in the window seat does not pass over the bars above. The clip reaches
                the edges and the bottom of the display, so the plane, the clouds and the smoke run right up to them.
                The window seat and the flight are one Cabin that stays mounted between the two */}
            <View pointerEvents="box-none" style={{ flex: 1, marginTop: land ? 6 : 10, marginLeft: -padL, marginRight: -padR, marginBottom: -padB, paddingLeft: padL, paddingRight: padR, paddingBottom: padB, overflow: 'hidden' }}>
              <View key={`${cabin ? 'cabin' : i}${land ? 'l' : 'p'}`} pointerEvents="box-none" style={{ flex: 1 }}>
                {cabin ? <Cabin d={d} phase={Screen === Flyover ? 'fly' : 'seat'} /> : <Screen d={d} />}
              </View>
            </View>
          </TurnCtx.Provider>
        </LandCtx.Provider>
      </View>
    </View>
  );
}

// Sits last in App.tsx, over the docks and the player. Nothing is mounted while the Wrap is closed
export function WrapHost() {
  const { open, origin } = useWrapState();
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const dark = theme.style === 'dot' ? theme.dot.dark : theme.colors.glassTint === 'dark';
  const pal = useMemo(() => makePal(dark), [dark]);
  const [data, setData] = useState<WrapData | null>(null);
  const [shown, setShown] = useState(false); // the story is mounted (under the flood)
  const flood = useSharedValue(0); // 0..1 the foil circle grows from the bar
  const veil = useSharedValue(0); // opacity of the flood layer
  const out = useSharedValue(1); // opacity of the whole Wrap while it closes
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const win = useWindowDimensions();

  useEffect(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (!open) return;
    out.value = 1;
    setShown(false);
    if (reduced) {
      veil.value = 0;
      flood.value = 1;
    } else {
      veil.value = 1;
      flood.value = 0;
      flood.value = withTiming(1, { duration: 560, easing: EASE });
    }
    // read the year once the flood is on its way (the query runs on the JS thread; the flood does not)
    timers.current.push(
      setTimeout(
        () => {
          const year = wrapYear() ?? new Date().getFullYear();
          const d = getWrapData(year);
          if (!d || !d.topSongs.length || !d.artists.length) {
            appLog('ui', `wrap ${year}: not enough history to draw`);
            closeWrap();
            return;
          }
          appLog('ui', `wrap ${year} opened: ${Math.round(d.seconds / 60)} min, ${d.songs} songs, ${d.months.length} months`);
          setData(d);
        },
        reduced ? 0 : 120
      ),
      setTimeout(() => setShown(true), reduced ? 0 : 900),
      setTimeout(() => (veil.value = withTiming(0, { duration: 620, easing: Easing.out(Easing.quad) })), reduced ? 0 : 1000)
    );
    return () => timers.current.forEach(clearTimeout);
  }, [open, reduced, flood, veil, out]);

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    if (open) return setMounted(true);
    if (!mounted) return;
    const gone = () => {
      setMounted(false);
      setData(null);
      setShown(false);
    };
    out.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.quad) }, (done) => {
      if (done) scheduleOnRN(gone);
    });
  }, [open, mounted, out]);

  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => (closeWrap(), true));
    return () => sub.remove();
  }, [open]);

  // a circle big enough to reach the farthest corner from the bar
  const R = Math.hypot(Math.max(origin.x, win.width - origin.x), Math.max(origin.y, win.height - origin.y)) + 8;
  const circle = useAnimatedStyle(() => ({ transform: [{ scale: 0.04 + 0.96 * flood.value }] }));
  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.value }));
  const outStyle = useAnimatedStyle(() => ({ opacity: out.value }));
  const mark = useAnimatedStyle(() => ({ opacity: Math.max(0, (flood.value - 0.45) / 0.55), transform: [{ translateY: 10 * (1 - flood.value) }] }));

  if (!mounted) return null;
  return (
    <PalCtx.Provider value={pal}>
      <Animated.View style={[StyleSheet.absoluteFill, { zIndex: 50 }, outStyle]}>
        {shown && data && (
          <>
            <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
            <Story d={data} onClose={closeWrap} />
          </>
        )}
        <Animated.View pointerEvents={shown ? 'none' : 'auto'} style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, veilStyle]}>
          <Animated.View style={[{ position: 'absolute', left: origin.x - R, top: origin.y - R, width: R * 2, height: R * 2, borderRadius: R, overflow: 'hidden' }, circle]}>
            <LinearGradient colors={FOIL} start={{ x: 0.1, y: 0.2 }} end={{ x: 0.9, y: 0.8 }} style={StyleSheet.absoluteFill} />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }, mark]}>
            <D b size={22} color="#16131F">
              ZYX AIR
            </D>
            <D b size={56} color="#16131F" style={{ lineHeight: 54 }}>
              {`WRAP ${wrapYear() ?? new Date().getFullYear()}`}
            </D>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </PalCtx.Provider>
  );
}
