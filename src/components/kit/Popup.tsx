// The one frame of every popup (23/12, Tyson; approved mock "ZYX popups"): a solid sheet 8 pt off the sides and the
// bottom, a grabber, a centred title, the real thing the popup is about in the middle (the cover, the song, the people),
// plain rows without icons or boxes, and at most two buttons. The layout is the same in every style; usePopLook gives
// the material. A choice between two or three things is a row of words (PopWords), not a list of tiles.
//   PopupSheet   the frame in a window of its own. The app's action sheet (ActionSheet.tsx) draws the same parts itself
import { EASE_SHEET } from '../../theme/motion';
import React, { useEffect, useRef } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeProvider';
import { popMode } from '../../theme/pop';
import { greyTile, mono, skinMode } from '../../theme/skin';
import { useT } from '../../i18n';
import { Ionicons } from '@expo/vector-icons';
import { SmartImage } from '../Cover';
import { useScreenSize } from '../ScreenSize';
import { Tap } from '../Tap';
import { Text } from '../T';
import { Modal } from './Modal';

export type PopLook = {
  dark: boolean;
  sheet: string; // always #RRGGBB: the pictures fade into it
  ink: string;
  soft: string;
  fill: string; // fields and the quiet button
  accent: string;
  onAccent: string;
  danger: string; // text
  dangerFill: string; // button
  radius: number;
  frame: ViewStyle; // outline and shadow
  edge: ViewStyle | null; // Pop: the outline of buttons, fields and pictures
  btnR: number;
};

// dark: a popup over something that is always dark (the player, the Collection globe)
export function usePopLook(force?: boolean): PopLook {
  const { colors: C } = useTheme().theme;
  const L = skinMode.look;
  const id = skinMode.id;
  const dark = force || C.glassTint === 'dark';
  const over = force && C.glassTint !== 'dark'; // a dark popup in a light theme
  const base = {
    dark,
    ink: over ? '#F4F4F6' : C.text,
    soft: over ? '#A3A4AB' : C.textSecondary,
    accent: C.accent,
    onAccent: C.onAccent,
    danger: dark ? '#FF7A74' : '#C62F38',
    dangerFill: '#D63A42',
    radius: 46,
    btnR: 26,
    edge: null as ViewStyle | null,
    frame: { boxShadow: `0px -6px 40px rgba(0,0,0,${dark ? 0.4 : 0.18})` } as ViewStyle,
  };
  if (popMode.on) {
    const line = Math.min(popMode.line, 2.5);
    return { ...base, dark: false, ink: '#111111', soft: '#5A5A5A', sheet: '#FFFFFF', fill: '#F1F1EC', danger: '#C62F38', radius: 28, btnR: 16, edge: { borderWidth: line, borderColor: '#111111' }, frame: { borderWidth: line, borderColor: '#111111', boxShadow: '4px 4px 0px #111111' } };
  }
  // black and white styles: on a dark popup over a light theme the ink button turns white
  if (over && (id === 'dot' || id === 'minimal')) return { ...base, sheet: L.panelDark, fill: '#2E2E2E', accent: '#F4F4F4', onAccent: '#111111' };
  if (over && id) return { ...base, sheet: L.panelDark, fill: '#34343A' };
  if (id === 'dot') return { ...base, sheet: L.float, fill: dark ? '#2B2B2B' : L.dn, radius: 40 };
  if (id === 'material') return { ...base, sheet: L.float, fill: L.tonal, radius: 34 };
  if (id === 'minimal') return { ...base, sheet: dark ? '#1A1A1A' : '#FFFFFF', fill: dark ? '#303030' : '#E6E6E6' };
  if (id === 'cartoon') return { ...base, sheet: L.up, fill: L.dn, radius: 36, btnR: 20, frame: { boxShadow: `0px 6px 0px ${L.lip ?? 'rgba(60,70,100,0.18)'}, 0px -6px 40px rgba(0,0,0,${dark ? 0.4 : 0.18})` } };
  return { ...base, sheet: dark ? '#1B1C20' : '#FFFFFF', fill: dark ? '#2C2D33' : '#EFEFF2' };
}
const clear = (hex: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? `${hex}00` : 'transparent');
const middle = (hex: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? `${hex}B0` : hex);

// ---- the parts
export function PopTitle({ look, title, sub, lines = 2, style }: { look: PopLook; title: string; sub?: string; lines?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ paddingHorizontal: 32 }, style]}>
      <Text numberOfLines={lines} accessibilityRole="header" style={{ color: look.ink, fontSize: 20, lineHeight: 26, fontWeight: '600', textAlign: 'center' }}>{title}</Text>
      {!!sub && <Text numberOfLines={3} style={{ color: look.soft, fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 4 }}>{sub}</Text>}
    </View>
  );
}

type Btn = { label: string; onPress: () => void; disabled?: boolean };
export function PopButtons({ look, quiet, main, danger }: { look: PopLook; quiet?: Btn | null; main?: Btn | null; danger?: boolean }) {
  const one = (b: Btn, strong: boolean) => {
    const bg = !strong ? look.fill : danger ? look.dangerFill : look.accent;
    return (
      <Tap key={b.label} kind="button" radius={look.btnR} haptic={strong && danger ? 'medium' : 'light'} disabled={b.disabled} onPress={b.onPress} accessibilityLabel={b.label} style={[styles.btn, { borderRadius: look.btnR, backgroundColor: bg, opacity: b.disabled ? 0.45 : 1 }, look.edge]}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: !strong ? look.ink : danger ? '#FFFFFF' : look.onAccent, fontSize: 16, fontWeight: '600' }}>{b.label}</Text>
      </Tap>
    );
  };
  return (
    <View style={styles.btns}>
      {quiet ? one(quiet, false) : null}
      {main ? one(main, true) : null}
    </View>
  );
}

export function PopRow({ look, label, value, on, danger, busy, centre, onPress }: { look: PopLook; label: string; value?: string; on?: boolean; danger?: boolean; busy?: boolean; centre?: boolean; onPress: () => void }) {
  return (
    <Tap kind="row" radius={16} haptic={danger ? 'medium' : false} onPress={onPress} accessibilityLabel={value ? `${label}, ${value}` : label} accessibilityState={{ selected: on, busy }} style={[styles.row, centre && { justifyContent: 'center' }]}>
      <Text numberOfLines={1} style={{ color: danger ? look.danger : look.ink, opacity: busy ? 0.5 : 1, fontSize: 16, fontWeight: on ? '600' : '500', flexShrink: value ? 0 : 1, maxWidth: value ? '70%' : undefined }}>{label}</Text>
      {on ? <Tick color={look.ink} /> : value ? <Text numberOfLines={1} style={{ color: look.soft, fontSize: 15, flexShrink: 1 }}>{value}</Text> : null}
    </Tap>
  );
}
const Tick = ({ color }: { color: string }) => <View style={{ width: 13, height: 7, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: color, transform: [{ rotate: '-45deg' }], marginTop: -5 }} />;

export function PopSwitch({ look, label, value, onChange }: { look: PopLook; label: string; value: boolean; onChange: (v: boolean) => void }) {
  const x = useSharedValue(value ? 1 : 0);
  useEffect(() => void x.set(withTiming(value ? 1 : 0, { duration: 180 })), [value, x]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() * 18 }] }));
  return (
    <Tap kind="row" radius={16} haptic="select" onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value }} accessibilityLabel={label} style={styles.row}>
      <Text numberOfLines={1} style={{ color: look.ink, fontSize: 16, fontWeight: '500', flexShrink: 1 }}>{label}</Text>
      <View style={[{ width: 46, height: 28, borderRadius: 14, padding: 3, backgroundColor: value ? look.accent : /^#[0-9a-f]{6}$/i.test(look.soft) && !look.edge ? `${look.soft}59` : look.fill }, look.edge && { ...look.edge, padding: 1 }]}>
        <Animated.View style={[{ width: 22, height: 22, borderRadius: 11, backgroundColor: value ? look.onAccent : look.dark ? '#FFFFFF' : look.edge ? '#111111' : '#FFFFFF' }, !value && !look.dark && !look.edge && { boxShadow: '0px 1px 3px rgba(0,0,0,0.25)' }, knob]} />
      </View>
    </Tap>
  );
}

// A choice as words side by side: the chosen one is bolder with a short line under it
export function PopWords<K extends string>({ look, items, value, onChange, style }: { look: PopLook; items: { id: K; label: string }[]; value: K | null; onChange: (id: K) => void; style?: StyleProp<ViewStyle> }) {
  return (
    <View accessibilityRole="radiogroup" style={[{ flexDirection: 'row' }, style]}>
      {items.map((it) => {
        const on = it.id === value;
        return (
          <Tap key={it.id} kind="row" radius={14} haptic="select" onPress={() => onChange(it.id)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={it.label} style={styles.word}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: on ? look.ink : look.soft, fontSize: 16, fontWeight: on ? '600' : '500' }}>{it.label}</Text>
            <View style={{ position: 'absolute', bottom: 7, width: 22, height: 3, borderRadius: 1.5, backgroundColor: on ? (look.edge ? look.ink : look.accent) : 'transparent' }} />
          </Tap>
        );
      })}
    </View>
  );
}

// ---- pictures for the middle
// a picture across the top of the sheet that melts into it
export function PopHero({ look, uri, height = 180 }: { look: PopLook; uri: string; height?: number }) {
  return (
    <View pointerEvents="none" style={{ height }}>
      <SmartImage url={uri} size={800} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={[clear(look.sheet), middle(look.sheet), look.sheet]} locations={[0, 0.62, 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: -1, height: height * 0.62 }} />
    </View>
  );
}
const PATCH = ['#7A2E4B', '#3F5A55', '#274B5A', '#7A5A2A', '#453A6B', '#2F5D4A'];
// icon + bg: Liked Songs, Downloaded
export function Piece({ uri, size, i, look, r = 14, icon, bg }: { uri?: string; size: number; i: number; look: PopLook; r?: number; icon?: React.ComponentProps<typeof Ionicons>['name']; bg?: string }) {
  const [tile, fg] = greyTile(bg ?? PATCH[i % PATCH.length]);
  return (
    <View style={[{ width: size, height: size, borderRadius: r, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: icon ? tile : mono(PATCH[i % PATCH.length]) }, look.edge]}>
      {uri ? <SmartImage url={uri} size={300} style={StyleSheet.absoluteFill} /> : icon ? <Ionicons name={icon} size={size * 0.42} color={fg} /> : null}
    </View>
  );
}
// what is about to go: two rows of covers that fade out at the sides
export function PopCovers({ look, uris }: { look: PopLook; uris: (string | undefined)[] }) {
  const list = uris.filter((u, i) => u && uris.indexOf(u) === i) as string[];
  if (!list.length) return null;
  const n = list.length;
  const rows = n < 4 ? [[0, 1, 2, 3, 4]] : [[0, 1, 2, 3, 4], [5, 6, 7, 8, 9]];
  return (
    <View pointerEvents="none" style={{ paddingTop: 40, gap: 10, overflow: 'hidden' }}>
      {rows.map((r, k) => (
        <View key={k} style={{ flexDirection: 'row', gap: 10, alignSelf: 'center', transform: [{ translateX: k ? 36 : -20 }] }}>
          {r.map((i) => <Piece key={i} uri={list[i % n]} size={84} i={i} look={look} />)}
        </View>
      ))}
      <LinearGradient colors={[look.sheet, clear(look.sheet)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.side, { left: 0 }]} />
      <LinearGradient colors={[clear(look.sheet), look.sheet]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.side, { right: 0 }]} />
    </View>
  );
}
export function PopFace({ uri, name, color, size }: { uri?: string; name: string; color?: string; size: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: mono(color ?? '#5B5F6B') }}>
      {uri ? <SmartImage url={uri} size={300} style={StyleSheet.absoluteFill} /> : <Text style={{ color: '#FFFFFF', fontSize: size * 0.4, fontWeight: '700' }}>{name.slice(0, 1).toUpperCase()}</Text>}
    </View>
  );
}
export function PopGrab({ look, over }: { look: PopLook; over?: boolean }) {
  return <View pointerEvents="none" style={[styles.grab, { backgroundColor: over ? '#FFFFFF' : look.ink, opacity: over ? 0.55 : 0.24 }]} />;
}

// ---- the frame in its own window
const SPRING = { damping: 30, stiffness: 260, mass: 1, overshootClamping: true };
// head: the part the sheet can be pulled down by. children get close(then): the sheet slides away, the window goes, and
// only then `then` runs, so a system picker or another popup never opens over a window that is still closing
export function PopupSheet({ name, dark, look: own, hero, head, children, onClose, fixed, inline }: {
  name: string;
  dark?: boolean;
  look?: PopLook; // a screen with colours of its own (sign-in)
  hero?: boolean; // the head starts with a picture: the grabber lies on it
  head: React.ReactNode;
  children?: (close: (then?: () => void) => void) => React.ReactNode;
  onClose: () => void;
  fixed?: boolean; // the body scrolls by itself (a long list)
  inline?: boolean; // drawn in the page instead of in a window
}) {
  const themed = usePopLook(dark);
  const look = own ?? themed;
  const t = useT();
  const insets = useSafeAreaInsets();
  const { width: W, height: H } = useScreenSize();
  const y = useSharedValue(2000);
  const h = useSharedValue(600);
  const after = useRef<(() => void) | undefined>(undefined);
  const leaving = useRef(false);
  const gone = () => {
    onClose();
    after.current?.();
  };
  const leave = (velocity = 0, then?: () => void) => {
    if (leaving.current) return;
    leaving.current = true;
    after.current = then;
    const done = (ok?: boolean) => {
      'worklet';
      if (ok) scheduleOnRN(gone);
    };
    y.set(velocity > 0 ? withSpring(h.get() + 60, { duration: 300, dampingRatio: 1, velocity, overshootClamping: true }, done) : withTiming(h.get() + 60, { duration: 220, easing: EASE_SHEET }, done));
  };
  const swiped = (v: number) => leave(v);
  const drag = usePanGesture({
    activeOffsetY: 8,
    failOffsetX: [-20, 20],
    onUpdate: (e) => {
      'worklet';
      y.set(e.translationY < 0 ? e.translationY * 0.15 : e.translationY);
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY > 90 || e.velocityY > 900) scheduleOnRN(swiped, Math.max(1, e.velocityY));
      else y.set(withSpring(0, { ...SPRING, velocity: e.velocityY }));
    },
  });
  const cardSt = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  const dimSt = useAnimatedStyle(() => ({ opacity: interpolate(y.get(), [0, Math.max(1, h.get())], [1, 0], 'clamp') }));
  const land = W > H;
  const close = (then?: () => void) => leave(0, then);
  const max = H - insets.top - Math.max(8, insets.bottom - 26) - 12;
  const body = children?.(close);
  const all = (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: look.dark ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.28)' }, dimSt]}>
        <Pressable style={{ flex: 1 }} onPress={() => leave()} accessibilityLabel={t('common.close')} />
      </Animated.View>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} pointerEvents="box-none" style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end' }]}>
        <Animated.View
          accessibilityViewIsModal
          onLayout={(e) => {
            const first = y.get() >= 1999;
            h.set(e.nativeEvent.layout.height);
            if (first) {
              y.set(e.nativeEvent.layout.height + 40);
              y.set(withSpring(0, SPRING));
            }
          }}
          style={[styles.card, { maxHeight: max, flexShrink: 1, marginBottom: Math.max(8, insets.bottom - 26), borderRadius: look.radius, backgroundColor: look.sheet }, look.frame, land && { width: Math.min(W - 32, 520), alignSelf: 'center', marginHorizontal: 0 }, cardSt]}
        >
          <View style={{ flexShrink: 1, overflow: 'hidden', borderRadius: look.radius - (look.edge ? 2 : 0), borderCurve: 'continuous' }}>
            {fixed ? (
              <>
                <GestureDetector gesture={drag}><View collapsable={false}>{head}</View></GestureDetector>
                {body}
              </>
            ) : (
              <ScrollView bounces={false} overScrollMode="never" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={{ flexGrow: 0 }}>
                <GestureDetector gesture={drag}><View collapsable={false}>{head}</View></GestureDetector>
                {body}
              </ScrollView>
            )}
            <PopGrab look={look} over={hero} />
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
  if (inline) return all;
  return (
    <Modal name={name} visible transparent animationType="none" statusBarTranslucent onRequestClose={() => leave()} supportedOrientations={['portrait', 'landscape', 'landscape-left', 'landscape-right']}>
      <GestureHandlerRootView style={{ flex: 1 }}>{all}</GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 8, borderCurve: 'continuous' },
  grab: { position: 'absolute', top: 9, alignSelf: 'center', width: 38, height: 5, borderRadius: 3 },
  btns: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingBottom: 20 },
  btn: { flex: 1, height: 52, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  row: { height: 50, paddingHorizontal: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  word: { flexGrow: 1, height: 52, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  side: { position: 'absolute', top: 0, bottom: 0, width: 80 },
});
