// Alex's speech bubble on Home (08/12). Design A (approved): an iMessage-like bubble under the header — his line on
// top, the suggested playlist as its own row with a play button. After midnight (design E) it is a small "shh" bubble
// and "z z z" drifts up beside him.
// The bubble and its tail are ONE shape (a single SVG path with one fill and one outline): the first version drew the
// tail as a separate rotated square, which showed a seam and a different shade where it met the bubble.
// Scrolling down tucks the bubble back into Alex; scrolling up (or the top of the page) brings it out again — on the
// UI thread.
// 08/12 (Tyson): the bubble wears the theme's glass (Theme Studio → Glass type) instead of one solid fill:
//  - Pop: the flat card with the ink outline and the hard shadow, in the bubble's own shape
//  - Neon: a dark see-through body with the theme's neon line glowing round the whole outline, tail included
//  - Frosted / Liquid / the card looks: what is behind is blurred through the bubble's shape (a mask cut from the same
//    path), with that look's blur strength and tint and a light edge. iOS's own Liquid Glass view cannot be cut to a
//    shape with a tail, so the Liquid theme gets this blurred glass with a brighter edge, without the refraction.
//  - Reduce Transparency, Android (blur under a mask is not reliable there) and web: the solid bubble, as before.
// A blurred view must not be faded (iOS drops the blur while its parent is see-through), so with a glass skin the
// bubble shrinks into Alex instead of fading.
import { cookiePath } from './kit/Cookie';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { Text } from './T';
import Svg, { Path } from 'react-native-svg';
import { skinMode } from '../theme/skin';
import { BlurView } from 'expo-blur';
import RNMaskedView from '@react-native-masked-view/masked-view';
import Animated, { Easing, useAnimatedProps, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeProvider';
import { popMode } from '../theme/pop';
import { EASE_OUT } from '../theme/motion';
import { useT, type StringKey } from '../i18n';
import { useNav } from '../nav/Nav';
import { useProfile } from '../data/profile';
import { useStreak } from '../data/streak';
import { Count } from './Count';
import { useAlexSay } from '../data/alexBrain';
import { ytmusic, toTrack } from '../music/lazy';
import { usePlayerPick } from '../player/PlayerProvider';
import { log } from '../data/applog';
import { useActionSheet } from './ActionSheet';
import { SmartImage } from './Cover';
import { Tap } from './Tap';
import { useGlass } from './Glass';
import { isLens, LENS } from './glass/materials';
import { useGlassA11y } from '../theme/a11y';

const MaskedView = RNMaskedView as unknown as React.ComponentType<any>;

export const BUBBLE_MIN = 40; // height before it has been measured (the one-line bubble)
const R = 20; // corner radius
const TAIL_H = 13; // how far the tail rises above the bubble
const TAIL_X = 26; // where the tail leaves the top edge (from the bubble's left)

// The whole bubble as one outline: a rounded rectangle whose top edge flows into a curved tail pointing up-left
function bubblePath(w: number, h: number) {
  const T = TAIL_H;
  const a = TAIL_X;
  return [
    `M${R} ${T}`,
    `L${a} ${T}`,
    `C${a} ${T - 5} ${a - 2} ${T - 10} ${a - 5} 1`, // up the left side of the tail to its tip
    `C${a + 3} ${T - 10} ${a + 13} ${T - 1} ${a + 30} ${T}`, // and a full, soft sweep back into the top edge
    `L${w - R} ${T}`,
    `A${R} ${R} 0 0 1 ${w} ${T + R}`,
    `L${w} ${T + h - R}`,
    `A${R} ${R} 0 0 1 ${w - R} ${T + h}`,
    `L${R} ${T + h}`,
    `A${R} ${R} 0 0 1 0 ${T + h - R}`,
    `L0 ${T + R}`,
    `A${R} ${R} 0 0 1 ${R} ${T}`,
    'Z',
  ].join(' ');
}

type Skin = 'pop' | 'neon' | 'glass' | 'solid';
// which skin the bubble wears, from the theme (see the note at the top)
function useBubbleSkin(): Skin {
  const { theme } = useTheme();
  const a11y = useGlassA11y();
  if (popMode.on) return 'pop';
  if (a11y.reduceTransparency || Platform.OS !== 'ios') return theme.glass.material === 'neon' && Platform.OS !== 'web' ? 'neon' : 'solid';
  return theme.glass.material === 'neon' ? 'neon' : 'glass';
}

// The bubble's body in the theme's material. w, h: the body's size; the drawing is TAIL_H taller (the tail on top)
function BubbleSkin({ skin, w, h }: { skin: Skin; w: number; h: number }) {
  const { theme } = useTheme();
  const g = useGlass();
  const a11y = useGlassA11y();
  const d = bubblePath(w, h);
  const H = h + TAIL_H;
  const dark = theme.colors.glassTint === 'dark';
  if (skin === 'pop') {
    const o = popMode.offset ? Math.max(3, Math.round(popMode.offset * 0.75)) : 0;
    return (
      <Svg pointerEvents="none" width={w + o + 2} height={H + o + 2} style={{ position: 'absolute', left: 0, top: 0 }}>
        {o > 0 && <Path d={d} transform={`translate(${o} ${o})`} fill={popMode.shadow} />}
        <Path d={d} fill={theme.colors.surface} stroke={popMode.ink} strokeWidth={popMode.line} strokeLinejoin="round" />
      </Svg>
    );
  }
  if (skin === 'solid') {
    return (
      <Svg pointerEvents="none" width={w} height={H} style={StyleSheet.absoluteFill}>
        <Path d={d} fill={dark ? 'rgba(44,44,50,0.96)' : 'rgba(255,255,255,0.97)'} stroke={dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.1)'} strokeWidth={1} strokeLinejoin="round" />
      </Svg>
    );
  }
  const neon = skin === 'neon';
  const material = theme.glass.material ?? 'glow';
  const look = LENS[isLens(material) ? material : material === 'liquid' ? theme.glass.cardLook ?? 'ios' : 'glow'];
  const liquid = material === 'liquid';
  const col = theme.glass.neon || theme.colors.accent;
  const canBlur = Platform.OS === 'ios' && !a11y.reduceTransparency;
  // 11/12 (Tyson): Home's bubble is a light frost: a soft blur and a thinner wash, so it stays see-through
  const blur = neon ? Math.round(10 + 30 * g.level) : Math.round(8 + 10 * g.level);
  // enough of the theme colour under the text to read it over anything that scrolls behind; clearer looks get more
  const wash = neon
    ? `rgba(8,8,20,${(canBlur ? 0.5 : 0.86) + 0.2 * g.level})`
    : `rgba(${theme.colors.glassRgb},${Math.min(0.9, 0.2 + 0.25 * g.level + (a11y.moreContrast ? 0.25 : 0)).toFixed(2)})`;
  const edge = neon ? col : dark ? `rgba(255,255,255,${liquid && theme.glass.rim !== false ? 0.34 : 0.18})` : liquid && theme.glass.rim !== false ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.1)';
  // Dot / Material: no blur. The bubble's shape filled with one colour — Material's accent container (it leads the
  // page), Dot's raised surface — and a hair line for Dot
  if (skinMode.id) {
    return (
      <Svg pointerEvents="none" width={w + 16} height={H + 16} style={{ position: 'absolute', left: -8, top: -8 }}>
        <Path d={d} transform="translate(8 8)" fill={skinMode.look.tint} stroke={skinMode.id === 'dot' ? theme.colors.border : 'none'} strokeWidth={1} strokeLinejoin="round" />
      </Svg>
    );
  }
  return (
    <>
      <MaskedView
        pointerEvents="none"
        style={{ position: 'absolute', left: 0, top: 0, width: w, height: H }}
        maskElement={
          <Svg width={w} height={H}>
            <Path d={d} fill="#000" />
          </Svg>
        }
      >
        {canBlur && <BlurView intensity={blur} tint={neon || dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />}
        {!neon && <View style={[StyleSheet.absoluteFill, { backgroundColor: dark ? look.tintDark : look.tintLight }]} />}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: wash }]} />
      </MaskedView>
      {/* the edge, on top: one line round the body and the tail; neon adds two wider, fainter lines as its glow */}
      <Svg pointerEvents="none" width={w + 16} height={H + 16} style={{ position: 'absolute', left: -8, top: -8 }}>
        {neon && <Path d={d} transform="translate(8 8)" fill="none" stroke={col} strokeOpacity={0.16} strokeWidth={9} strokeLinejoin="round" />}
        {neon && <Path d={d} transform="translate(8 8)" fill="none" stroke={col} strokeOpacity={0.32} strokeWidth={4.5} strokeLinejoin="round" />}
        <Path d={d} transform="translate(8 8)" fill="none" stroke={edge} strokeWidth={neon ? 1.3 : 1} strokeLinejoin="round" />
      </Svg>
    </>
  );
}

// "z z z" drifting up beside a sleeping Alex
function Zzz({ left, top }: { left: number; top: number }) {
  const reduced = useReducedMotion();
  const v = [useSharedValue(0), useSharedValue(0), useSharedValue(0)];
  useEffect(() => {
    if (reduced) return;
    v.forEach((s, i) => {
      s.value = withDelay(i * 500, withRepeat(withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.quad) }), -1, true));
    });
  }, [reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  const st = v.map((s) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useAnimatedStyle(() => ({ opacity: reduced ? 0.8 : 0.25 + 0.7 * s.value, transform: [{ translateY: reduced ? 0 : 2 - 5 * s.value }] }))
  );
  const z = [
    { x: 0, y: 22, f: 11 },
    { x: 9, y: 11, f: 14 },
    { x: 21, y: -2, f: 18 },
  ];
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left, top, zIndex: 21 }}>
      {z.map((p, i) => (
        <Animated.Text key={i} allowFontScaling={false} style={[{ position: 'absolute', left: p.x, top: p.y, fontSize: p.f, fontWeight: '800', color: '#FFFFFF' }, st[i]]}>
          z
        </Animated.Text>
      ))}
    </View>
  );
}

// width: the bubble fills this width (Home: the page width inside its margins), so it lines up with the cards under
// it instead of leaving a gap on the right (Tyson 08/12). Asleep, it stays a small bubble.
export function AlexBubble({ y, top, left = 16, width, onHeight }: { y: SharedValue<number>; top: number; left?: number; width: number; onHeight?: (h: number) => void }) {
  const { theme } = useTheme();
  const t = useT();
  const { push } = useNav();
  const sheet = useActionSheet();
  const { playTrack } = usePlayerPick('playTrack');
  const reduced = useReducedMotion();
  const me = useProfile();
  const { phase, card } = useAlexSay();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [busy, setBusy] = useState(false);

  // 1 = out, 0 = tucked into Alex. Down hides, up shows, the top of the page always shows
  const show = useSharedValue(1);
  useAnimatedReaction(
    () => y.value,
    (v, prev) => {
      if (prev == null) return;
      const d = v - prev;
      const want = v < 30 ? 1 : d > 4 ? 0 : d < -6 ? 1 : -1;
      if (want === -1) return;
      if (want === 1 && show.value < 1) show.value = withTiming(1, { duration: 240, easing: EASE_OUT });
      else if (want === 0 && show.value > 0) show.value = withTiming(0, { duration: 160, easing: EASE_OUT }); // leaves faster than it comes
    }
  );
  // grows out of Alex (above, to the left): the corner nearest him stays put
  const skin = useBubbleSkin();
  const blurred = skin === 'glass' || skin === 'neon'; // has a blur inside: never faded, it shrinks into Alex instead
  const style = useAnimatedStyle(() => {
    const s = show.value;
    if (blurred) return reduced ? { opacity: s > 0.5 ? 1 : 0 } : { opacity: s < 0.03 ? 0 : 1, transform: [{ translateY: (1 - s) * -10 }, { scale: Math.max(0.001, s) }] };
    return reduced ? { opacity: s } : { opacity: s, transform: [{ translateY: (1 - s) * -14 }, { scale: 0.6 + 0.4 * s }] };
  });
  const touch = useAnimatedProps(() => ({ pointerEvents: (show.value > 0.5 ? 'box-none' : 'none') as 'box-none' | 'none' }));

  const pop = popMode.on;
  const dark = theme.colors.glassTint === 'dark';
  const neon = skin === 'neon'; // always a dark body, whatever the theme
  const ink = pop ? popMode.ink : neon ? '#FFFFFF' : theme.colors.text;
  const soft = pop ? popMode.ink : neon ? 'rgba(255,255,255,0.66)' : theme.colors.textSecondary;
  const name = me.name.split(' ').slice(-1)[0] || me.name; // Vietnamese given name comes last
  const asleep = phase === 'asleep';
  const streak = useStreak(); // 09/12: the 🔥 streak moved here from under the Home avatar: end of the greeting's row
  const line = t(`alexSay.${phase}` as StringKey, { name });

  const open = () => {
    if (!card) return;
    log('ui', `alex bubble: open ${phase} → ${card.title}`);
    push({ type: 'collection', source: 'yt', kind: 'playlist', id: card.id, title: card.title, thumb: card.thumb });
  };
  // the play button really plays: load the playlist's songs, start the first one
  const play = async () => {
    if (!card || busy) return;
    setBusy(true);
    log('ui', `alex bubble: play ${phase} → ${card.title}`);
    try {
      const col = await ytmusic().getCollection('playlist', card.id, 60);
      const list = col.songs.map(toTrack);
      if (!list.length) throw new Error('empty');
      playTrack(list[0], list, { kind: 'playlist', id: card.id, title: card.title, thumb: card.thumb });
    } catch {
      sheet.toast(t('moment.fail'));
    }
    setBusy(false);
  };

  return (
    <>
      {asleep && <Zzz left={left + 40} top={top - 62} />}
      <Animated.View animatedProps={touch} style={[styles.wrap, { top: top - TAIL_H, left, transformOrigin: 'left top' }, asleep ? { maxWidth: width } : { width }, style]}>
        {/* soft shadow under the body only (the tail is too thin to cast one) */}
        <View pointerEvents="none" style={[styles.shadow, { top: TAIL_H }, pop && { boxShadow: undefined }, blurred && { boxShadow: '0px 8px 22px rgba(0,0,0,0.18)' }]} />
        {box.w > 0 && <BubbleSkin skin={skin} w={box.w} h={box.h} />}
        <View
          style={[styles.body, { marginTop: TAIL_H }, asleep && styles.bodySmall]}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            if (Math.abs(width - box.w) > 0.5 || Math.abs(height - box.h) > 0.5) {
              setBox({ w: width, h: height });
              onHeight?.(height);
            }
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
            <Text numberOfLines={2} style={[styles.line, { flex: asleep ? undefined : 1, color: asleep ? soft : ink }]}>
              {line}
            </Text>
            {!asleep && streak.current > 0 && (
              skinMode.id === 'material' ? (
                <View accessible accessibilityLabel={`🔥 ${streak.current}`} style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center', marginTop: -6, opacity: streak.listenedToday ? 1 : 0.6 }}>
                  <Svg width={38} height={38} style={{ position: 'absolute' }}>
                    <Path d={cookiePath(38, 8)} fill={theme.colors.accent} />
                  </Svg>
                  <Count value={streak.current} style={{ color: theme.colors.onAccent, fontSize: 13, fontWeight: '800' }} />
                </View>
              ) : (
              <View accessible accessibilityLabel={`🔥 ${streak.current}`} style={[styles.streak, skinMode.id === 'dot' && { height: 24, borderRadius: 12, flexDirection: 'row', gap: 3 }, { borderColor: streak.listenedToday ? '#FF9500' : soft, backgroundColor: pop ? '#FFFFFF' : dark || neon ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' }]}>
                {skinMode.id === 'dot' ? (
                  // Dot: the flame is drawn apart from the number — inside one string the emoji is taller than the dot
                  // typeface's line and pushed the number down out of the badge (11/12)
                  <>
                    <Text allowFontScaling={false} style={{ fontSize: 12, lineHeight: 16, opacity: streak.listenedToday ? 1 : 0.7 }}>🔥</Text>
                    <Count value={streak.current} style={{ color: ink, fontSize: 12.5, lineHeight: 17, fontWeight: '800', opacity: streak.listenedToday ? 1 : 0.7 }} />
                  </>
                ) : (
                  <Count value={streak.current} prefix="🔥 " style={{ color: ink, fontSize: 12.5, fontWeight: '800', opacity: streak.listenedToday ? 1 : 0.7 }} />
                )}
              </View>
              )
            )}
          </View>
          {card && (
            <Tap kind="row" radius={14} onPress={open} accessibilityLabel={card.title} style={[styles.row, { backgroundColor: pop ? 'rgba(17,17,17,0.06)' : dark || neon ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' }]}>
              {card.thumb ? <SmartImage url={card.thumb} size={120} style={styles.cover} /> : <View style={[styles.cover, { backgroundColor: theme.colors.skeleton }]} />}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: ink, fontSize: 13.5, fontWeight: '600' }}>
                  {card.title}
                </Text>
                <Text numberOfLines={1} style={{ color: soft, fontSize: 11.5, marginTop: 1 }}>
                  {t('alexSay.forYou')}
                </Text>
              </View>
              <Tap kind="button" radius={16} haptic="light" onPress={play} hitSlop={8} accessibilityLabel={t('home.play')} style={[styles.play, { backgroundColor: pop || skinMode.id ? theme.colors.accent : dark || neon ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.08)' }, skinMode.id === 'material' ? { borderRadius: 11 } : null]}>
                {busy ? <ActivityIndicator size="small" color={ink} /> : <Text style={{ color: pop || skinMode.id ? theme.colors.onAccent : ink, fontSize: 11, marginLeft: 2 }}>▶</Text>}
              </Tap>
            </Tap>
          )}
        </View>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', zIndex: 19 },
  shadow: { position: 'absolute', left: 0, right: 0, bottom: 0, borderRadius: R, boxShadow: '0px 8px 22px rgba(0,0,0,0.28)' },
  body: { paddingTop: 12, paddingBottom: 10, paddingLeft: 14, paddingRight: 12, minWidth: 150 },
  bodySmall: { paddingTop: 10, paddingBottom: 10, paddingRight: 16, minWidth: 0 },
  line: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
  streak: { height: 22, paddingHorizontal: 8, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: -1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, marginLeft: -6, padding: 6, paddingRight: 8, borderRadius: 14 },
  cover: { width: 34, height: 34, borderRadius: 8 },
  play: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
