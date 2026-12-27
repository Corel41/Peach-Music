import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useGlassEngine } from './glass/engine';
import { log } from '../data/applog';
import { BlurTargetCtx, InsideBlurTargetCtx } from './glass/blurTarget';
import { LinearGradient } from 'expo-linear-gradient';
import RNMaskedView from '@react-native-masked-view/masked-view';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

const MaskedView = RNMaskedView as unknown as React.ComponentType<any>;
import { useTheme } from '../theme/ThemeProvider';
import { POP_DARK, popMode, shapeMode } from '../theme/pop';
import { Ionicons } from '@expo/vector-icons';
import { SmartImage } from './Cover';
import { skinMode, mono } from '../theme/skin';
import { SkinFill } from './kit/SkinFill';
import { isLens, LENS, rimShadow, type GlassMaterial } from './glass/materials';
import { useGlassBackdrop } from './glass/backdropContext';
import { useGlassA11y } from '../theme/a11y';
import { useLiquidEpochIf } from './glass/liquidEpoch';
import { TabFadeCtx } from './tabFade';

// Apple's own glass (iOS 26+), only for the dock and the mini player in the Liquid type (19/12, Tyson: "take the
// native app's dock design over"). The native iOS app draws its dock with SwiftUI's glassEffect, Clear or Frosted,
// with nothing painted over it and nothing clipping it, and there it looks clear and bends what is behind. The first
// tries here (06/12-16/12) put a tint colour over the glass and clipped it with overflow: hidden, which is what made
// it look like a solid lid: iOS paints a tint thickly, and a clip cuts off the bent rim. Here the glass gets its corner
// radius through the library's own corner setting and no tint, as in the native app. (LG below stays null: the rest
// of the app keeps its own glass.)
const AG: typeof import('expo-glass-effect') | null = (() => {
  if (Platform.OS !== 'ios') return null;
  try {
    const m = require('expo-glass-effect') as typeof import('expo-glass-effect');
    return m.isLiquidGlassAvailable() && m.isGlassEffectAPIAvailable() ? m : null;
  } catch {
    return null;
  }
})();
export const hasIosDockGlass = !!AG;
// Skia only on iOS / Android (web has no refraction)
const LensMod: typeof import('./glass/Lens') | null = Platform.OS === 'web' ? null : require('./glass/Lens');
const Lens = LensMod?.Lens ?? null;
import type { Track } from '../data/mock';

// Lớp kính mờ (frosted) phủ kín khung chứa nó, đặt làm con đầu tiên của dock, mini player, popup...
// Gồm: làm mờ phần phía sau (độ mờ chỉnh trong Theme Studio) + lớp màu theo theme + viền mảnh.
// Độ mờ = 0 thì thành nền đặc theo theme.
// Android: expo-blur mặc định chỉ phủ màu trong suốt (làm mờ thật trên Android rất tốn máy), nhìn vẫn như kính nhạt.
// solid: độ đậm tối thiểu của lớp màu (0..1). Dock dùng mức cao để luôn rõ ràng như thanh tab của Apple Music
// slab: kiểu "tấm kính" của Apple Music: lớp màu mỏng hơn để thấy rõ phần mờ phía sau, thêm vệt sáng ở mép trên
// và viền sáng mảnh như cạnh kính bắt sáng, nên trông như một tấm kính thật đặt nổi trên nền
// Mức kính dùng chung cả app (thanh "Độ mờ kính" trong Theme Studio, 0..100):
//  0   = gần như trong suốt: nhìn rõ nền phía sau (trời sao, ảnh...), chỉ phủ một lớp màu rất mỏng
//  100 = kính mờ đục: làm nhoè mạnh, lớp màu dày
// (Trước đây kéo về 0 lại thành nền đặc, ngược với cảm giác "trong suốt")
// level: 0..1. intensity: độ nhoè cho BlurView. alpha(min, max): độ đậm lớp phủ theo mức kính
export function useGlass() {
  const { theme } = useTheme();
  const level = Math.max(0, Math.min(1, theme.glass.blur / 100));
  return {
    level,
    intensity: Math.round(level * 60),
    alpha: (min: number, max: number) => min + (max - min) * level,
  };
}

// Liquid Glass thật của iOS (iOS 26 trở lên, cần bản app có module expo-glass-effect).
// Không có (Android, iOS cũ, bản app cũ chưa build lại) thì dùng kính tự vẽ bên dưới.
type LGModule = typeof import('expo-glass-effect');
// 16/12 (Tyson): the real iOS glass is dropped. It drew the dock solid on his iPhone and could not be fixed from the
// app, and it needed a rebuild after every fade (liquidEpoch.ts). The Liquid type keeps its name and is drawn with the
// app's own ColorOS 17 glass: cards keep the look picked for them, the dock and mini player are see-through with a
// bent edge. expo-glass-effect stays installed (native module) but is never loaded.
const LG = null as LGModule | null;
export const hasLiquidGlass = !!LG;
// Apple's own glass can be drawn on this phone (iOS 26+); callers still check the Glass type (Glass for all)
export const hasAppleGlass = !!AG;
// the raw module, for Glass Lab experiments only (null when real Liquid Glass is not available)
export const liquidGlassModule = LG;

// ---------------- Liquid Glass chỉ dùng ở dock + mini player ----------------
// 4 lần sửa (2544d2d, 32c715e, 319da56, 43636ed) không giữ được Liquid Glass trong các vùng hay bị ẩn / làm mờ (tab, trang mở chồng,
// player): log cho thấy JS đã bật kính đúng lúc nhưng iOS không vẽ. Apple (diễn đàn dev): kính từng ở trong view cha mờ thì không
// vẽ lại, lỗi này không xảy ra với kính làm mờ kiểu cũ (UIBlurEffect). Dock và mini player luôn hiện nên chưa lần nào mất kính.
// → Mọi tấm kính nằm trong GlassInside dùng kính tự vẽ (BlurView + lớp màu + viền sáng); ngoài GlassInside vẫn là Liquid Glass thật
const GlassInsideCtx = createContext(false);
export function GlassInside({ children }: { children: React.ReactNode }) {
  return <GlassInsideCtx.Provider value>{children}</GlassInsideCtx.Provider>;
}
// Glass that does not sit on the app background (the player draws its own cover backdrop): no refraction inside
const NoLensCtx = createContext(false);
export function NoLens({ children }: { children: React.ReactNode }) {
  return <NoLensCtx.Provider value>{children}</NoLensCtx.Provider>;
}

// Ba loại kính (Theme Studio): Trong / Mờ / Khói. Thanh "Độ mờ kính" chỉnh độ đậm bên trong loại đó
// Frosted (frost): the system's thick blur material, like the glass Tyson sees in the iOS app switcher — heavy blur,
// darkened + lightly tinted with the theme colour, a thin light rim, no reflection or refraction. Not Liquid Glass
// 27/11: the old self-drawn 'frost' was removed; 'frost' (Frosted) now uses the system thick-blur material that used to be
// called 'matte' (Tyson: that one is the real frosted look). Saved 'matte' themes are migrated to 'frost' in ThemeProvider.
// 27/11: 'smoke' was removed too; saved 'smoke' themes are migrated to 'frost' in ThemeProvider.
export type { GlassMaterial } from './glass/materials';

// Bóng hai lớp của tấm kính đặt nổi trên mặt bàn (công thức chốt từ trang thử kính):
// một bóng đậm, gọn sát chân + một bóng mềm, rộng. lift: độ nổi (1 = bình thường, cầm lên thì lớn hơn)
export function glassShadow(lift = 1, light = false) {
  // Pop: the hard shadow is drawn by GlassFill itself, on the same view as the outline — a shadow cast by the parent
  // left a thin light seam on curved edges however the colours were set (Library chips, 27/11). Here only the
  // corner shape is kept so the parent's own shape matches
  if (popMode.on) return { borderCurve: 'circular' } as const;
  return solidShadow(lift, light);
}

// Shadow for things that are NOT drawn by GlassFill (cover art, avatars, coloured buttons): in Pop a hard offset
// shadow on the view itself, otherwise the normal two-layer glass shadow
export function solidShadow(lift = 1, light = false) {
  // Dot / Material: the fill draws its own depth (SkinFill); a second shadow from the parent would double it
  if (skinMode.id) return { borderCurve: 'circular' } as const;
  if (popMode.on) {
    // Theme Studio → Pop → Shadow (none / short / long) and Shadow colour (ink / accent); smaller things get a shorter shadow
    if (!popMode.offset) return { boxShadow: undefined } as const;
    // Circular corners: iOS "continuous" corners go wrong when the radius is half the height or more (pills), and the
    // shadow and the outlined fill then don't line up — a double edge (Library "Artists" chip, 27/11)
    const o = Math.max(3, Math.round(popMode.offset * Math.min(lift, 1.5)));
    return { boxShadow: `${o}px ${o}px 0px ${popMode.shadow}`, borderCurve: 'circular' } as const;
  }
  const k = light ? 0.55 : 1;
  const e = 7 * lift;
  return {
    boxShadow: `0px ${(e * 0.25).toFixed(1)}px ${(e * 0.5).toFixed(1)}px rgba(0,0,0,${(0.45 * k).toFixed(2)}), 0px ${(e * 1.6).toFixed(1)}px ${(e * 4.2).toFixed(1)}px rgba(0,0,0,${(0.32 * k).toFixed(2)})`,
  } as const;
}

// Góc bo liền mạch kiểu icon iPhone (squircle) cho mọi tấm kính
export const SQUIRCLE = { borderCurve: 'continuous' as const };
// The self-drawn glass itself has plain circular corners (09/12, "the glass edge is jagged / not one continuous line"):
// its edge light is an inset box-shadow and its refraction is a Skia shape, and React Native draws both with circular
// corners whatever borderCurve says (RCTBoxShadow builds its paths with RCTPathCreateWithRoundedRect) — while the view
// that clipped them had iOS's "continuous" corners. The two curves differ by a fraction of a point round every corner,
// so the hair-thin rim was shaved thinner and thicker along the bend and the bent picture showed past the tint.
// With one curve for clip, rim, refraction and shadow, the rim is one even line.
const EDGE = { borderCurve: 'circular' as const };

// dark: luôn là kính tối (bảng mở từ trong player, chữ trắng) bất kể theme
// noRim: tắt ánh sáng ở viền (vệt sáng mép trên, bóng tối mép dưới, viền bắt sáng) — tuỳ chọn của dock.
// Liquid Glass thật của iOS tự vẽ ánh sáng viền và không tắt được, nên khi tắt thì dùng kính tự vẽ (vẫn mờ, vẫn trong)
// material / liquid: overrides used by the Glass Lab debug screen (compare each material, real Liquid Glass vs self-drawn)
// smaller things (chips, small buttons) get a slightly shorter shadow
// Button shape "round" doubles an icon button's radius (size·0.3 → size·0.5), so the small-thing cut-off moves with it:
// a button up to 66pt stays "small" in both shapes (66·0.3 ≈ 20, 66·0.5 = 33) and its Pop shadow keeps the same length
export const popShadowOffset = (radius: number) => Math.max(3, Math.round(popMode.offset * (radius <= (shapeMode.round ? 33 : 20) ? 0.75 : 1)));

// Square buttons app-wide (Tyson 04/12): icon buttons are rounded squares, not circles. Corner radius for a button of this size
// Theme Studio → Button shape: 'round' makes the same buttons fully round (shapeMode lives in theme/pop.ts, set by ThemeProvider next to setPopMode)
export { shapeMode };
// Pop is always square (Tyson 20/12: its player buttons were designed square; a Round picked for Glass leaked into it)
export const squareRadius = (size: number) => (shapeMode.round && !popMode.on ? Math.round(size / 2) : Math.round(size * 0.3));
// Press look for those buttons. Pop: the button drops by its shadow offset onto its hard shadow — pass the same `pressed`
// to its GlassFill so the shadow is hidden while pressed. Glass (or a button without a Pop shadow): a small shrink.
// Use with Pressable's style/children callbacks: style={({ pressed }) => [..., pressLook(pressed, radius)]}
export function pressLook(pressed: boolean, radius: number, popShadow = true) {
  if (!pressed) return null;
  if (popMode.on && popShadow && popMode.offset) {
    const o = popShadowOffset(radius);
    return { transform: [{ translateX: o }, { translateY: o }] };
  }
  return { transform: [{ scale: 0.93 }] };
}

// Pop fill whose hard shadow follows a Tap press: the parent slides by o·p, the shadow offset shrinks to o·(1−p),
// so on screen the shadow never moves and the face lands on it
function PopPressFill({ press, radius, fill, ink }: { press: SharedValue<number>; radius: number; fill: string; ink: string }) {
  const o = popShadowOffset(radius);
  const color = popMode.shadow;
  const sh = useAnimatedStyle(() => {
    const d = o * (1 - press.get());
    return { boxShadow: `${d}px ${d}px 0px ${color}` };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { borderRadius: radius, borderCurve: 'circular', backgroundColor: fill, borderWidth: popMode.line, borderColor: ink }, sh]}
    />
  );
}

// One Apple glass view (iOS 26+).
// Glass inside a tab gets its effect only while that tab is fully opaque (its fade value is 1): on mount if the tab is
// already opaque, otherwise at the tab's next rebuild signal (liquidEpoch.ts fires it 60 ms after the fade ends). Until
// then the view has NO effect. Glass in pushed pages keeps a short wait; the dock and mini player (chrome) never fade
// and are re-created by key.
// 19/12: this alone did not bring Library's glass back. The cause was how the tab is first built (App.tsx, keepAll in
// TabStage); this timing was part of the build in which the glass first drew and has not been tested without it.
// When the pushed page a glass sits in was built (App.tsx PageGlass); null outside pushed pages
export const PageBornCtx = createContext<{ t: number } | null>(null);
// Glass under this gets its effect the moment it is built. Only for content that appears on a screen which is already
// fully shown and opaque (Library's list when its filter changes): never around anything that fades in
const GlassNowCtx = createContext(false);
export function GlassNow({ children }: { children: React.ReactNode }) {
  return <GlassNowCtx.Provider value>{children}</GlassNowCtx.Provider>;
}
export function useGlassArmed(epoch: string, chrome: boolean) {
  const fade = useContext(TabFadeCtx);
  // 19/12 (Tyson: the buttons and first rows of a playlist page jumped once after the page had slid in — why not as in
  // Home and Library, whose glass is ready before it is seen?). A pushed page is fully opaque from its first frame (it
  // slides in, it does not fade), so glass built together with the page gets its effect at once and is ready while the
  // page is still off screen. Only glass built in the page's first 0.7 s: a popup or menu opened from the page later
  // fades in, and keeps the short wait below
  const born = useContext(PageBornCtx);
  // 20/12 (Tyson: going from Playlist to Album or Artist in Library, the new tiles were bare outlines for about half a
  // second): tiles built on a tab that is already on screen waited the 0.38 s meant for tabs still fading in
  const now = useContext(GlassNowCtx);
  const instant = useRef(!chrome && (now || (!!born && Date.now() - born.t < 700))).current;
  const [armed, setArmed] = useState(chrome || instant);
  const first = useRef(true);
  const armedRef = useRef(chrome || instant);
  useEffect(() => {
    if (chrome) return;
    // TEST 19/12 (Tyson: any blink of the glass is not acceptable): a glass that has its effect keeps it, whatever the
    // rebuild signal (launch, app back, player closed, rotation, tab, page). Tabs and the screen under a page are no
    // longer made see-through in Glass for all (App.tsx keepAll, nav/SwipeBack.tsx FadeLayer), which is what used to
    // make the refresh necessary. A signal now only gives the effect to a glass that is still waiting for its tab.
    // If glass goes missing after one of those moments, that signal's refresh has to come back for it alone
    if (armedRef.current) return;
    const id = setTimeout(() => {
      if (fade && fade.get() < 0.999) return; // tab hidden or still fading: its own rebuild signal comes when it is opaque
      armedRef.current = true;
      setArmed(true);
    }, first.current ? 380 : 34);
    first.current = false;
    return () => clearTimeout(id);
  }, [epoch, chrome, fade]);
  return armed;
}
function AppleGlass({ radius, tint, dark, regular, epoch, chrome }: { radius: number; tint?: string; dark: boolean; regular: boolean; epoch: string; chrome: boolean }) {
  const armed = useGlassArmed(epoch, chrome);
  if (!AG) return null;
  return (
    <AG.GlassView
      key={chrome ? epoch : undefined}
      pointerEvents="none"
      glassEffectStyle={armed ? (regular ? 'regular' : 'clear') : 'none'}
      tintColor={tint}
      colorScheme={dark ? 'dark' : 'light'}
      style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
    />
  );
}

export function GlassFill({ sunk,
  radius = 0,
  solid = 0,
  dark: forceDark = false,
  noRim = false,
  tint,
  material: forceMaterial,
  liquid,
  pressed = false,
  press,
  dock = false,
  chrome = false,
  lens = true,
}: {
  chrome?: boolean; // part of the app chrome above the tabs (dock, mini player): not rebuilt on a tab switch or page push
  dock?: boolean; // a floating control (dock, mini player, Live/Song/Feed bar, a page's top buttons): gets iOS glass in Liquid mode
  lens?: boolean; // false: glass that does not sit on the app background (sheets over a page) — no refraction
  pressed?: boolean; // Pop: hide the hard shadow while the button is held down (see pressLook)
  press?: SharedValue<number>; // from <Tap shadow="fill">: the shadow shrinks as the face slides onto it (0 up … 1 down)
  radius?: number;
  solid?: number;
  slab?: boolean;
  dark?: boolean;
  noRim?: boolean;
  tint?: string; // Glass for all: a coloured button's colour, laid over its glass
  material?: GlassMaterial;
  liquid?: boolean;
  sunk?: boolean; // Dot / Material: a track or a field (pressed in)
}) {
  const { theme } = useTheme();
  const noLens = useContext(NoLensCtx);
  const backdrop = useGlassBackdrop();
  const a11y = useGlassA11y();
  const glassRgb = forceDark ? '22,22,26' : theme.colors.glassRgb;
  const glassTint = forceDark ? 'dark' : theme.colors.glassTint;
  const g = useGlass();
  const engine = useGlassEngine();
  const blurTarget = useContext(BlurTargetCtx);
  const insideTarget = useContext(InsideBlurTargetCtx);
  const picked: GlassMaterial = forceMaterial ?? theme.glass.material ?? 'glow';
  // Glass for all without Apple's glass (Android, older iOS): ColorOS 17 everywhere
  const material: GlassMaterial = picked === 'all' ? 'coloros' : picked;
  const dark = glassTint === 'dark';
  const real = Platform.OS !== 'web';
  // A glass view created while something above it was see-through (a fade, the player over the screen, the app coming
  // back) is never drawn by iOS: the dock's glass is re-created after those moments (glass/liquidEpoch.ts, 'all' only)
  const appleOk = !!AG && real && !forceMaterial && !insideTarget && !skinMode.id && theme.style !== 'pop' && !a11y.reduceTransparency;
  const appleDock = appleOk && dock && chrome && picked === 'liquid';
  const appleAll = appleOk && picked === 'all'; // Glass for all: every glass (cards, buttons, dock) is Apple's
  const liquidEpoch = useLiquidEpochIf(appleDock || appleAll, chrome);
  // Which glass the dock really draws, written to the log once per change (16/12: "iOS glass on the dock" was switched
  // on and the dock looked the same; from a screenshot nobody can tell real iOS glass from the blurred fill)
  const dockPath = !(dock && chrome) ? '' : skinMode.id ? 'flat style fill' : theme.style === 'pop' ? 'pop fill' : a11y.reduceTransparency ? 'solid sheet (Reduce Transparency is on)' : material === 'neon' ? 'neon' : appleDock || appleAll ? `Apple glass (${g.level > 0.5 ? 'regular' : 'clear'}, as the native app${appleAll ? ', glass for all' : ''})` : 'self-drawn';
  useEffect(() => {
    if (dockPath) log('ui', `dock glass: ${dockPath} · type ${material} · blur ${Math.round(g.level * 100)} · radius ${Math.round(radius)} · src/components/Glass.tsx (GlassFill)`);
  }, [dockPath, material, g.level, radius]);
  // ---- Dot / Material: one solid surface (kit/SkinFill.tsx). The dock and mini player float, the rest is raised
  if (skinMode.id && !forceMaterial) return <SkinFill radius={radius} kind={sunk ? 'dn' : dock ? 'float' : 'up'} dark={forceDark} />;
  // ---- Pop: a flat card with a thick ink outline (the hard shadow comes from glassShadow on the outer view).
  // Glass Lab passes an explicit material to compare glass types, so it keeps drawing glass
  if (theme.style === 'pop' && !forceMaterial) {
    const fill = forceDark ? POP_DARK.surface : theme.colors.surface;
    const ink = forceDark ? POP_DARK.border : theme.colors.border;
    if (press && solid !== 0 && popMode.offset) return <PopPressFill press={press} radius={radius} fill={fill} ink={ink} />;
    return (
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { borderRadius: radius, borderCurve: 'circular', backgroundColor: fill, borderWidth: popMode.line, borderColor: ink },
          // hard shadow on this same view (see glassShadow). solid 0 = a highlight inside another card: no shadow
          solid !== 0 && popMode.offset && !pressed ? { boxShadow: `${popShadowOffset(radius)}px ${popShadowOffset(radius)}px 0px ${popMode.shadow}` } : null,
        ]}
      />
    );
  }
  // ---- Reduce Transparency (iOS setting): no blur, no refraction, no see-through — a solid sheet in the theme's
  // surface colour with a thin edge, so text on it always has the palette's full contrast. Increase Contrast keeps
  // the glass but gets a clearer edge (below).
  if (a11y.reduceTransparency) {
    return (
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          SQUIRCLE,
          { borderRadius: radius, backgroundColor: forceDark ? '#1A1A1E' : theme.colors.surface, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: dark ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.22)' },
        ]}
      />
    );
  }
  // ---- Liquid on iOS 26+: the dock and mini player get Apple's glass exactly as the native app draws them (see LG above):
  // Clear, or Frosted (regular) once the Glass blur slider is past half, like the native Clear / Frosted choice
  if ((appleDock || appleAll) && AG) {
    return <AppleGlass radius={radius} tint={tint} dark={dark} regular={g.level > 0.5} epoch={liquidEpoch} chrome={chrome} />;
  }
  // ---- Neon: gần như trong suốt (nhoè rất nhẹ + lớp tối mỏng), chỉ có viền phát sáng màu đèn (chọn trong Theme Studio).
  // Quầng sáng toả RA NGOÀI nên lớp viền nằm ngoài khung cắt (không overflow: hidden), còn lớp nhoè nằm trong khung cắt
  if (material === 'neon') {
    const col = theme.glass.neon || theme.colors.accent;
    return (
      <>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, EDGE, { borderRadius: radius, overflow: 'hidden' }]}>
          {real && <BlurView intensity={Math.round(10 + 30 * g.level)} tint="dark" style={StyleSheet.absoluteFill} />}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(8,8,20,${(0.22 + 0.4 * g.level + solid * 0.1 + (Platform.OS === 'android' ? 0.15 : 0)).toFixed(2)})` }]} />
        </View>
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            EDGE,
            { borderRadius: radius, borderWidth: 1.2, borderColor: col, boxShadow: `0px 0px 12px ${col}99, inset 0px 0px 9px ${col}40` },
          ]}
        />
      </>
    );
  }

  // ---- The 8 looks Tyson picked from the lens test page (05/12): refraction of the app background at the edge +
  // frost + tint + an edge style, the same everywhere, the dock included (no more iOS Liquid Glass and its white rim).
  // Refraction needs the background image (backdrop.tsx); without it (video background, player, sheets over a page,
  // or "Refraction" off in Theme Studio) the glass keeps its frost, tint and edge, as plain blur
  // ---- Liquid (iOS): the dock's real Liquid Glass on everything (iOS 26+). It refracts whatever is behind, the list
  // included. Re-created after every fade / cover / app return (liquidEpoch.ts) so iOS never keeps a glass it did not draw.
  // "White rim" off: the glass view is made 4pt bigger on every side and clipped back, so iOS's white edge falls outside
  // Dock see-through test (06/12): with Liquid on the cards too, the dock showed only the background through itself, not
  // the cards under it (suspected iOS rule: Liquid Glass does not show other Liquid Glass under it). "cards" off keeps
  // Liquid on the dock only and draws in-page glass as Clean, to check whether the dock then sees the cards
  // Liquid: cards (and everything when iOS glass is unavailable) use the look picked for cards
  // Liquid: cards use the look picked for cards; the dock, mini player and other floating glass use ColorOS 17 (16/12)
  const look = LENS[isLens(material) ? material : material === 'liquid' ? ((dock || chrome) && !forceMaterial ? 'coloros' : theme.glass.cardLook ?? 'ios') : 'glow'];
  const frost = look.frost + 6 * g.level;
  const ios = Platform.OS === 'ios';
  // ColorOS 17 on floating controls (dock, mini player, top bars and buttons), 09/12: these float over lists, and the
  // refraction only knows the app background — the dock looked like a solid lid. On iOS they are see-through instead:
  // the system's live blur of whatever is really behind (cheap there), kept light, under the same wash and soft rim.
  // Android keeps the refracted background (its live blur is redrawn every frame).
  // Android 12+, Test glass "see-through dock": floating glass outside the pages blurs what is really behind it
  const androidSee = Platform.OS === 'android' && Number(Platform.Version) >= 31 && engine.dockBlur && !!blurTarget && !insideTarget && (dock || chrome);
  // 16/12 evening (Tyson): the iOS dock is see-through again (bending only the app background made it a flat grey lid),
  // but with a heavier live blur than before, so the cards under it melt into soft colour instead of the streaks he
  // disliked; the cushion edge is still drawn over its rim. Cards keep their refraction, drawn by the page's layer.
  const seeThrough = (!!look.pillow && (dock || chrome) && ios && real) || androidSee;
  const canLens = real && lens && !noLens && !seeThrough && theme.glass.lens !== false && !!backdrop.image;
  const img = canLens && LensMod?.lensAvailable() ? backdrop.blurred(frost) : null;
  // what the bent edge band reads near the rim: the same background a few points softer (Lens.tsx)
  const softImg = img ? backdrop.blurred(frost + (look.pillow ? 6 : 5)) ?? img : null;
  // Bent edge on the see-through dock: the live blur stays, and the cushion edge is drawn over its rim
  // 16/12: on by default (Tyson picked "see-through + bent edge" for the dock once the real iOS glass was dropped)
  const edgeOn = seeThrough && !!look.pillow && real && lens && !noLens && theme.glass.lens !== false && !!backdrop.image && !!LensMod?.lensAvailable();
  const edgeImg = edgeOn ? backdrop.blurred(frost) : null;
  const edgeSoft = edgeImg ? backdrop.blurred(frost + 6) ?? edgeImg : null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, EDGE, { borderRadius: radius, overflow: 'hidden' }]}>
      {img && softImg && Lens ? (
        <Lens image={img} soft={softImg} scale={backdrop.scale} radius={radius} look={look} floating={dock || chrome} />
      ) : (
        // 07/12: refraction switched off on Android (weak-phone mode) = clear glass with no live blur either (Android's
        // blur re-renders every frame); iOS keeps its blur, which the system draws cheaply
        real && (androidSee || !(theme.glass.lens === false && !ios)) && (
          <BlurView
            intensity={seeThrough ? (androidSee ? Math.round(10 + 16 * g.level) : Math.round(38 + 20 * g.level)) : Math.round(Math.min(100, (ios ? 10 : 6) + frost * 7))}
            tint={dark ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
            {...(androidSee ? { blurTarget, blurMethod: 'dimezisBlurViewSdk31Plus' as const, blurReductionFactor: 2 } : null)}
          />
        )
      )}
      {edgeImg && edgeSoft && Lens && <Lens image={edgeImg} soft={edgeSoft} scale={backdrop.scale} radius={radius} look={look} floating edgeOnly />}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: real ? (dark ? look.tintDark : look.tintLight) : theme.colors.surface }]} />
      {/* ColorOS 17: the sheet is a touch lighter towards the bottom */}
      {look.pillow && <LinearGradient colors={['rgba(255,255,255,0)', dark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.14)']} style={StyleSheet.absoluteFill} />}
      {/* solid: things that must stay readable over anything (dock, mini player, popups) get a little more of the theme colour */}
      {solid > 0 && <View style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(${glassRgb},${(solid * (seeThrough ? 0.1 : img ? 0.16 : 0.3) + (Platform.OS === 'android' && !img ? 0.15 : 0)).toFixed(2)})` }]} />}
      {!!rimShadow(look.rim, dark) && <View style={[StyleSheet.absoluteFill, EDGE, { borderRadius: radius, boxShadow: rimShadow(look.rim, dark) }]} />}
      {/* Increase Contrast: a little more of the theme colour under the text and a clear edge */}
      {a11y.moreContrast && <View style={[StyleSheet.absoluteFill, EDGE, { borderRadius: radius, backgroundColor: `rgba(${glassRgb},0.35)`, borderWidth: 1, borderColor: dark ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.4)' }]} />}
    </View>
  );
}

// Ảnh bìa là chính tấm kính (mini player): mặt ảnh đặc, không trong suốt, còn phần "kính" nằm ở mép và góc —
// như ảnh được đúc trong một khối kính dày đặt trên mặt bàn:
//  1. vành khúc xạ: dải mép rộng ~8% cạnh hiện lại chính ảnh đó nhưng phóng to + nhoè (ánh sáng bẻ cong qua mép vát)
//  2. mép vát: sáng ở góc trên trái (đèn chiếu từ trên), tối dần về góc dưới phải
//  3. đường cạnh: viền sáng mảnh bắt sáng ở mép ngoài + một đường mảnh nơi mép vát gặp mặt phẳng
//  4. vệt phản chiếu chéo nhẹ trên mặt
// Bóng đổ do khung bên ngoài lo (glassShadow)
export function ArtSlab({ track, size, radius }: { track: Track; size: number; radius: number }) {
  const E = Math.max(4, Math.round(size * 0.085)); // bề rộng mép vát
  const masks = Platform.OS !== 'web';
  const round = [StyleSheet.absoluteFill, SQUIRCLE, { borderRadius: radius }];
  const ring = (w: number) => <View style={[StyleSheet.absoluteFill, SQUIRCLE, { borderRadius: radius, borderWidth: w, borderColor: '#000' }]} />;
  // Dot / Material: the cover as it is — no gloss, no refracting rim (flat styles draw no glass)
  if (skinMode.id) {
    return (
      <View style={{ width: size, height: size, borderRadius: radius, overflow: 'hidden', backgroundColor: mono(track.color) }}>
        {track.thumb ? (
          <SmartImage url={track.thumb} size={180} style={StyleSheet.absoluteFill} />
        ) : (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
            <Ionicons name="musical-notes" size={Math.round(size * 0.36)} color="rgba(255,255,255,0.85)" />
          </View>
        )}
      </View>
    );
  }
  return (
    <View style={[{ width: size, height: size, borderRadius: radius, overflow: 'hidden', backgroundColor: mono(track.color) }, SQUIRCLE]}>
      {track.thumb ? (
        <SmartImage url={track.thumb} size={180} style={StyleSheet.absoluteFill} />
      ) : (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <Ionicons name="musical-notes" size={Math.round(size * 0.36)} color="rgba(255,255,255,0.85)" />
        </View>
      )}
      {/* vệt phản chiếu chéo trên mặt */}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(255,255,255,0.22)', 'rgba(255,255,255,0.06)', 'rgba(255,255,255,0)']}
        locations={[0, 0.3, 0.55]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {masks && (
        <MaskedView pointerEvents="none" style={StyleSheet.absoluteFill} maskElement={ring(E)}>
          {/* 1. vành khúc xạ */}
          {track.thumb ? (
            <View style={[StyleSheet.absoluteFill, { transform: [{ scale: 1.14 }] }]}>
              <SmartImage url={track.thumb} size={96} blurRadius={4} style={StyleSheet.absoluteFill} />
            </View>
          ) : null}
          {/* 2. mép vát: sáng trên trái → tối dưới phải */}
          <LinearGradient
            colors={['rgba(255,255,255,0.42)', 'rgba(255,255,255,0.1)', 'rgba(0,0,0,0.06)', 'rgba(0,0,0,0.34)']}
            locations={[0, 0.35, 0.65, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        </MaskedView>
      )}
      {/* 3. đường cạnh: viền ngoài bắt sáng (sáng nhất ở góc trên trái, hắt lại nhẹ ở góc dưới phải) */}
      {masks ? (
        <MaskedView pointerEvents="none" style={StyleSheet.absoluteFill} maskElement={ring(1.25)}>
          <LinearGradient
            colors={['rgba(255,255,255,0.95)', 'rgba(255,255,255,0.25)', 'rgba(255,255,255,0.08)', 'rgba(255,255,255,0.5)']}
            locations={[0, 0.4, 0.7, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        </MaskedView>
      ) : (
        <View pointerEvents="none" style={[...round, { borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)' }]} />
      )}
      {/* đường mảnh nơi mép vát gặp mặt phẳng */}
      <View
        pointerEvents="none"
        style={[
          { position: 'absolute', left: E, top: E, right: E, bottom: E, borderRadius: Math.max(2, radius - E), borderWidth: StyleSheet.hairlineWidth },
          SQUIRCLE,
          { borderTopColor: 'rgba(0,0,0,0.25)', borderLeftColor: 'rgba(0,0,0,0.2)', borderRightColor: 'rgba(255,255,255,0.28)', borderBottomColor: 'rgba(255,255,255,0.32)' },
        ]}
      />
    </View>
  );
}
