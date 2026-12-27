// The card deck (Home redesign 07/12): a full-screen sheet over a blurred backdrop, the cards in a straight row
// with a gap between them (the fanned look was dropped the same day), the side cards a little smaller and dimmer. Opened by the "···" box of Your playlists, the "···" of Recently played and the "···" tile of
// a section page; the Museum day deck will use it too.
//  - 3 or more cards (and not lazy): the deck loops, swipe either way forever.
//  - 1 or 2 cards: a straight row, the first card in the middle.
//  - lazy (section pages): the left end stops at the first card, the right keeps going; onNeedMore is called when the
//    front card is 3 from the end, and only the front card and two on each side are drawn however long the list is.
// The swipe runs on the UI thread (shared value `pos` = which card is in front, as a float). React only re-renders
// when a swipe settles. Tap the front card to pick it, tap a side card to bring it to the front.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, PixelRatio, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Modal } from './Modal';
import { Text } from '../T';
import Animated, { SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { BlurView } from './Blur';
import { isHaze } from '../../theme/skin';
import { Ionicons } from '@expo/vector-icons';
import { SmartImage } from '../Cover';
import { Tap } from '../Tap';
import { popMode } from '../../theme/pop';
import { useTheme } from '../../theme/ThemeProvider';

export type DeckItem = {
  key: string;
  title: string;
  sub?: string;
  thumb?: string;
  icon?: keyof typeof Ionicons.glyphMap; // shown when there is no cover (Liked songs, a new playlist)
  iconBg?: string;
  rank?: number; // "#9" in front of the title (section pages)
  round?: boolean; // artists: round cover
};

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  meta?: string;
  hint?: string;
  items: DeckItem[];
  onPick: (index: number) => void;
  playingKey?: string;
  playingLabel?: string;
  closeLabel: string;
  loadingLabel?: string;
  lazy?: { more: boolean; loading: boolean; onNeedMore: () => void };
  footer?: React.ReactNode; // extra buttons under the deck (Museum: Use my photo, Caption)
  onFront?: (index: number) => void; // the card now in front (after a swipe or a tap on a side card)
};

const CARD_GAP = 16;
const STAGE_H = 440;
const CARD_W = 280; // bigger and in the middle of the screen, easier to swipe (Tyson 07/12)
const ART = 248;
const STEP = CARD_W + CARD_GAP; // a straight row (Tyson 07/12: no fan), the cards side by side with a gap
const SPRING = { duration: 320, dampingRatio: 0.85 };

const mod = (a: number, n: number) => ((a % n) + n) % n;

export function CardDeck(p: Props) {
  // The sheet is only built while open, so a closed deck costs nothing on Home
  return (
    <Modal name="CardDeck" visible={p.open} transparent animationType="fade" statusBarTranslucent onRequestClose={p.onClose} supportedOrientations={['portrait', 'landscape-left', 'landscape-right']}>
      {p.open && <Deck {...p} />}
    </Modal>
  );
}

function Deck({ onClose, title, meta, hint, items, onPick, playingKey, playingLabel, closeLabel, loadingLabel, lazy, footer, onFront }: Props) {
  const { theme } = useTheme();
  const pop = popMode.on;
  const n = items.length;
  // sideways the screen is shorter than the 440 pt stage (10/12: the cards ran off the top and bottom): the whole
  // stage shrinks to fit, cards and gaps alike
  const win = useWindowDimensions();
  const fit = win.width > win.height ? Math.min(1, (win.height - 120) / STAGE_H) : 1;
  const loop = !lazy && n >= 3;
  const [idx, setIdx] = useState(0);
  const pos = useSharedValue(0);
  const start = useSharedValue(0);
  const maxV = useSharedValue(Math.max(0, n - 1));
  const loopV = useSharedValue(loop ? 1 : 0);
  const swipedAt = useRef(0);
  const reduced = useReducedMotion();
  useEffect(() => {
    maxV.value = Math.max(0, n - 1);
    loopV.value = loop ? 1 : 0;
  }, [n, loop]); // eslint-disable-line react-hooks/exhaustive-deps

  const settle = (target: number) => {
    swipedAt.current = Date.now();
    setIdx(target);
    if (n) onFront?.(loop ? mod(target, n) : target);
    if (lazy && lazy.more && !lazy.loading && target >= n - 3) lazy.onNeedMore();
  };
  // the gesture calls this through a ref, so it always sees the current list length and lazy state
  const settleRef = useRef(settle);
  settleRef.current = settle;
  const onSettle = useRef((target: number) => settleRef.current(target)).current;
  const goTo = (target: number) => {
    const t = loop ? target : Math.max(0, Math.min(n - 1, target));
    pos.value = reduced ? t : withSpring(t, SPRING);
    settle(t);
  };

  const pan = usePanGesture({
    activeOffsetX: [-10, 10],
    failOffsetY: [-24, 24],
    onActivate: () => {
      'worklet';
      start.value = pos.value;
    },
    onUpdate: (e) => {
      'worklet';
      let v = start.value - e.translationX / STEP;
      if (!loopV.value) {
        // rubber band past either end
        if (v < 0) v = v * 0.3;
        else if (v > maxV.value) v = maxV.value + (v - maxV.value) * 0.3;
      }
      pos.value = v;
    },
    onDeactivate: (e) => {
      'worklet';
      const vel = -e.velocityX / STEP;
      let target = Math.round(pos.value + vel * 0.12);
      target = Math.max(Math.round(start.value) - 3, Math.min(Math.round(start.value) + 3, target));
      if (!loopV.value) target = Math.max(0, Math.min(maxV.value, target));
      pos.value = withSpring(target, { ...SPRING, velocity: vel });
      scheduleOnRN(onSettle, target);
    },
  });

  // Slots around the front card. Loop: no card twice (3 cards → one each side). Straight / lazy: clipped at the ends
  let lo: number, hi: number;
  if (loop) {
    const left = Math.min(2, Math.floor((n - 1) / 2));
    lo = idx - left;
    hi = idx + Math.min(2, n - 1 - left);
  } else {
    lo = Math.max(0, idx - 2);
    hi = Math.min(n - 1, idx + 2);
  }
  const slots: number[] = [];
  for (let s = lo; s <= hi; s++) slots.push(s);

  const ink = popMode.ink;
  const fg = pop ? ink : '#FFFFFF';
  const front = n ? mod(idx, n) : 0;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {pop ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.bg, opacity: 0.94 }]} />
      ) : (
        <>
          <BlurView flat={isHaze() ? 'panel' : undefined} intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(8,8,12,0.45)' }]} />
        </>
      )}
      {/* 07/12: no × button — a tap anywhere outside the cards and buttons closes the deck (the cards and buttons
          take their own taps first; empty space, titles and the stage around the cards fall through to this) */}
      <Pressable style={styles.wrap} onPress={() => Date.now() - swipedAt.current > 300 && onClose()} accessibilityRole="button" accessibilityLabel={closeLabel}>
        <Text style={[styles.title, { color: fg }]}>{title}</Text>
        {!!meta && <Text style={[styles.meta, { color: fg }]}>{meta}</Text>}
        <GestureDetector gesture={pan}>
          <View style={[styles.stage, fit < 1 && { height: STAGE_H * fit, marginTop: 12 }]}>
          <View style={fit < 1 ? { width: `${100 / fit}%`, height: STAGE_H, alignSelf: 'center', transform: [{ scale: fit }], marginTop: (STAGE_H * fit - STAGE_H) / 2 } : StyleSheet.absoluteFill}>
            {slots.map((s) => {
              const it = items[loop ? mod(s, n) : s];
              if (!it) return null;
              return (
                <DeckCard
                  key={s}
                  slot={s}
                  pos={pos}
                  z={10 - Math.abs(s - idx)}
                  item={it}
                  playing={!!playingKey && playingKey === it.key}
                  playingLabel={playingLabel}
                  onPress={() => {
                    if (Date.now() - swipedAt.current < 250) return;
                    if (s === idx) onPick(loop ? mod(s, n) : s);
                    else goTo(s);
                  }}
                />
              );
            })}
          </View>
          </View>
        </GestureDetector>
        {!lazy && n > 1 && n <= 12 && (
          <View style={styles.dots}>
            {items.map((it, i) => (
              <View key={it.key} style={[styles.dot, { backgroundColor: fg, width: i === front ? 16 : 6, opacity: i === front ? 0.9 : 0.3 }]} />
            ))}
          </View>
        )}
        {!lazy && n > 12 && <Text style={[styles.hint, { color: fg }]}>{`${front + 1} / ${n}`}</Text>}
        {!!hint && <Text style={[styles.hint, { color: fg }]}>{hint}</Text>}
        {footer}
        {lazy?.loading && (
          <View style={styles.loading}>
            <ActivityIndicator size="small" color={fg} />
            {!!loadingLabel && <Text style={{ color: fg, fontSize: 12, opacity: 0.7 }}>{loadingLabel}</Text>}
          </View>
        )}
      </Pressable>
    </GestureHandlerRootView>
  );
}

function DeckCard({ slot, pos, z, item, playing, playingLabel, onPress }: {
  slot: number;
  pos: SharedValue<number>;
  z: number;
  item: DeckItem;
  playing: boolean;
  playingLabel?: string;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const pop = popMode.on;
  const style = useAnimatedStyle(() => {
    const k = slot - pos.value;
    const a = Math.abs(k);
    return {
      opacity: a <= 1 ? 1 - a * 0.35 : Math.max(0, 0.65 - (a - 1) * 0.65),
      transform: [{ translateX: k * STEP }, { scale: 1 - Math.min(a, 1) * 0.08 }],
    };
  });
  const dim = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.abs(slot - pos.value)) * (pop ? 0.08 : 0.4) }));
  const ink = popMode.ink;
  const artR = item.round ? ART / 2 : 22;
  const cardSkin = pop
    ? { backgroundColor: '#FFFFFF', borderWidth: 2.5, borderColor: ink, boxShadow: `5px 5px 0px ${ink}` }
    : { backgroundColor: 'rgba(255,255,255,0.10)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.3)', boxShadow: '0px 20px 40px rgba(0,0,0,0.45)' };
  const fg = pop ? ink : '#FFFFFF';
  return (
    <Animated.View style={[styles.cardPos, { zIndex: z }, style]}>
      <Tap kind="card" radius={36} onPress={onPress} accessibilityLabel={item.title} style={[styles.card, cardSkin]}>
        <View style={[styles.art, { borderRadius: artR, backgroundColor: item.iconBg ?? theme.colors.surface }, pop && { borderWidth: 2, borderColor: ink }]}>
          {item.thumb ? (
            <SmartImage url={item.thumb} size={Math.round(ART * PixelRatio.get())} style={StyleSheet.absoluteFill} />
          ) : (
            <Ionicons name={item.icon ?? 'musical-notes'} size={56} color={item.iconBg ? '#FFFFFF' : theme.colors.textSecondary} />
          )}
        </View>
        <Text numberOfLines={1} style={[styles.cardTitle, { color: fg }]}>
          {item.rank != null && <Text style={{ opacity: 0.55, fontWeight: '500' }}>{`#${item.rank}  `}</Text>}
          {item.title}
        </Text>
        {playing && !!playingLabel ? (
          <Text numberOfLines={1} style={[styles.cardSub, { color: pop ? ink : theme.colors.accent, opacity: 1, fontWeight: '600' }]}>{playingLabel}</Text>
        ) : (
          !!item.sub && <Text numberOfLines={1} style={[styles.cardSub, { color: fg }]}>{item.sub}</Text>
        )}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 32, backgroundColor: '#000000' }, dim]} />
      </Tap>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '700' },
  meta: { fontSize: 12.5, opacity: 0.6, marginTop: 4 },
  stage: { width: '100%', height: STAGE_H, marginTop: 24 },
  // cards sit at the bottom of the stage, just above the dots (07/12: they floated ~90 pt too high, empty space below)
  cardPos: { position: 'absolute', left: '50%', bottom: 24, width: CARD_W, marginLeft: -CARD_W / 2 },
  card: { width: CARD_W, padding: 16, paddingBottom: 18, borderRadius: 36, borderCurve: 'continuous' },
  art: { width: ART, height: ART, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  cardTitle: { marginTop: 14, fontSize: 19, fontWeight: '700' },
  cardSub: { fontSize: 14, opacity: 0.6, marginTop: 2 },
  dots: { flexDirection: 'row', gap: 6, marginTop: 4 },
  dot: { height: 6, borderRadius: 3 },
  hint: { fontSize: 12, opacity: 0.55, marginTop: 10 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  close: { position: 'absolute', top: 58, right: 16, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
