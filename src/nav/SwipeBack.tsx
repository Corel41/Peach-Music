import { useTheme } from '../theme/ThemeProvider';
import { Platform } from 'react-native';
import { SPRING_SETTLE } from '../theme/motion';
import { popMode } from '../theme/pop';
import React, { createContext, useCallback, useContext, useEffect, useState, useLayoutEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, SharedValue, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { MotionCache, setSliding, usePageSliding } from './motion';
import { wakeTimers } from '../components/jsTimers';
import { whenHandsOff } from '../components/touchWatch';
import { beginMotion, endMotion } from '../components/JankMonitor';
import { useScreenSize } from '../components/ScreenSize';
import { PageBackdrop } from '../components/AppBackground';
import { log } from '../data/applog';

const EDGE = 28; // ngón tay đặt cách cạnh trái bao nhiêu px thì tính là vuốt để quay lại
export const SHEET_R = 34; // corners of the screen that moves aside, the same as when the account panel pushes Home (AccountDrawer)
export const SLIDE = { ...SPRING_SETTLE, overshootClamping: true }; // and the same spring

// Cho nút "quay lại" trong trang dùng chung hiệu ứng trượt ra
// Ghi vào nhật ký (mục Vuốt) để dò lỗi lúc vuốt quay lại
function swipeLog(msg: string) {
  log('swipe', msg);
  // thả tay: đo nốt đoạn trang trượt ra / trượt về rồi ghi vào mục Chuyển động
  if (msg.startsWith('thả tay')) setTimeout(() => endMotion(msg.includes('quay lại') ? 'đã quay lại' : 'ở lại trang'), 320);
}


const BackContext = createContext<(() => void) | null>(null);
export const useAnimatedBack = () => useContext(BackContext);
// Trang đã trượt vào xong chưa. Trang nặng (danh sách dài, nhiều ảnh) đợi tới lúc này mới dựng phần nặng,
// để hiệu ứng trượt vào không bị khựng vì máy đang bận dựng trang
const EnteredContext = createContext(true);
export const useEntered = () => useContext(EnteredContext);

// Khung cho một trang mở chồng (playlist, album, nghệ sĩ, thể loại...):
//  - mở ra: trượt vào từ bên phải
//  - đặt ngón tay sát cạnh trái rồi vuốt sang phải: trang đi theo ngón tay, thả quá 1/3 màn hình (hoặc vuốt nhanh) thì quay lại
//  - 23/12 (Tyson): the page is not laid over the screen below any more. Both lie side by side on one sheet: the new page
//    comes in from the right while the screen it was opened from leaves to the left at the same speed. Nothing overlaps, so
//    there is no background copy and no shadow to draw during the move (what the next lines describe is history).
//    It moves like Home does when the account panel opens: same spring, rounded right corners, a little darker; only the
//    dock and mini player stay where they are
//  - trong lúc trượt: trang có nền đặc + bóng mềm ở mép trái (giống thẻ trượt của iOS), đứng yên thì nền tan đi
//    để nền chung và hiệu ứng tuyết / lá / cá vẫn chạy phía sau
//  - `fade` (từ App) là độ hiện của lớp ngay bên dưới (tab, hoặc trang trước): trang mở ra thì lớp dưới mờ đi,
//    vuốt quay lại thì lớp dưới hiện dần theo ngón tay
// Toàn bộ chuyển động và cử chỉ chạy trên UI thread (Reanimated + Gesture Handler): luồng JS có bận dựng trang
// thì hiệu ứng vẫn mượt. (Trước đây chạy bằng luồng JS nên mở trang nặng là khựng.)
export function SwipeBack({ onBack, fade, children }: { onBack: () => void; fade?: SharedValue<number>; children: React.ReactNode }) {
  const { width } = useScreenSize();
  const w = useSharedValue(width);
  useEffect(() => {
    w.value = width;
  }, [width, w]);
  const x = useSharedValue(width);
  const leaving = useSharedValue(false);
  const [entered, setEntered] = useState(false);

  const { theme } = useTheme();
  const veiled = Platform.OS === 'ios' && theme.glass.material === 'all' && theme.style === 'glass';
  const cache = usePageSliding() && theme.style !== 'glass'; // refracting glass is drawn again on every frame anyway
  const markEntered = useCallback(() => {
    endMotion('src/nav/SwipeBack.tsx');
    setSliding('page', false);
    setEntered(true);
  }, []);
  const back = useCallback(() => whenHandsOff('closing a page', onBack), [onBack]);

  useLayoutEffect(() => {
    setSliding('page', true);
    return () => setSliding('page', false);
  }, []);

  // Trượt vào
  useEffect(() => {
    // veiled (Glass for all on iOS): a fade in two halves (screen underneath out, this page in), at an even pace so
    // both halves can be seen, and started a moment late so building the page does not swallow the first half
    // (recording 20/12 00:46: with the sheet curve the change read as a cut)
    const veilIn = { duration: 440, easing: Easing.linear };
    // Two frames later: the page has just been built and the phone is still putting its views on screen. Starting at once
    // lost the first frames of the slide, which are its fastest, so the page seemed to jump in (Tyson 23/12, 120 Hz)
    // Counted on the UI thread: the JavaScript timers can sleep (components/jsTimers.ts)
    beginMotion('open page');
    scheduleOnUI(() => {
      'worklet';
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (leaving.value) return;
        scheduleOnRN(wakeTimers, Date.now());
        const end = (done?: boolean) => {
          'worklet';
          if (done) scheduleOnRN(markEntered);
        };
        if (veiled) {
          if (fade) fade.value = withDelay(60, withTiming(0, veilIn));
          x.value = withDelay(60, withTiming(0, veilIn, end));
        } else {
          if (fade) fade.value = withSpring(0, SLIDE);
          x.value = withSpring(0, SLIDE, end);
        }
      }));
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Trượt ra rồi đóng trang (dùng cho cả nút back và vuốt)
  // velocity > 0 (a swipe): the page keeps the finger's speed and the layer underneath follows the page exactly
  const leaveWorklet = (velocity = 0) => {
    'worklet';
    if (leaving.value) return;
    leaving.value = true;
    const finish = (done?: boolean) => {
      'worklet';
      if (done) scheduleOnRN(back);
    };
    if (velocity > 0) {
      const cfg = { duration: 320, dampingRatio: 1, velocity, overshootClamping: true };
      if (fade) fade.value = withSpring(1, { ...cfg, velocity: velocity / Math.max(1, w.value) });
      x.value = withSpring(w.value, cfg, finish);
    } else if (!veiled) {
      if (fade) fade.value = withSpring(1, SLIDE);
      x.value = withSpring(w.value, SLIDE, finish);
    } else {
      const out = { duration: 400, easing: Easing.linear };
      if (fade) fade.value = withTiming(1, out);
      x.value = withTiming(w.value, out, finish);
    }
  };
  const leave = useCallback(() => {
    setSliding('page', true);
    leaveWorklet();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Vuốt từ cạnh trái
  const onActivate = () => {
    'worklet';
    scheduleOnRN(swipeLog, 'bắt đầu vuốt từ cạnh trái');
    scheduleOnRN(setSliding, 'page', true);
    scheduleOnRN(beginMotion, 'vuốt quay lại', '');
  };
  const onUpdate = (e: { translationX: number }) => {
    'worklet';
    if (leaving.value) return;
    const v = Math.max(0, e.translationX);
    x.value = v;
    if (fade) fade.value = Math.min(1, v / w.value);
  };
  const onDeactivate = (e: { translationX: number; velocityX: number }) => {
    'worklet';
    if (leaving.value) return;
    if (e.translationX > w.value / 3 || e.velocityX > 700) {
      scheduleOnRN(swipeLog, `thả tay → quay lại (kéo ${Math.round(e.translationX)}px, tốc độ ${Math.round(e.velocityX)})`);
      leaveWorklet(Math.max(1, e.velocityX));
      return;
    }
    scheduleOnRN(swipeLog, `thả tay → ở lại trang (kéo ${Math.round(e.translationX)}px)`);
    const back0 = { duration: 400, dampingRatio: 1, velocity: e.velocityX, overshootClamping: true };
    if (fade) fade.value = withSpring(0, { ...back0, velocity: -e.velocityX / Math.max(1, w.value) });
    x.value = withSpring(0, back0, (done) => {
      if (done) scheduleOnRN(setSliding, 'page', false);
    });
  };
  const pan = usePanGesture({
    hitSlop: { left: 0, width: EDGE },
    activeOffsetX: 8,
    failOffsetY: [-14, 14],
    onActivate,
    onUpdate,
    onDeactivate,
  });

  // Glass for all on iOS (20/12, Tyson: open a page and come back with a fade, not a slide). Nothing is made see-through
  // (Apple's glass would stop being drawn): the screen underneath first fades into the shared background under its own
  // background copy (FadeLayer below), then this page, which waits off screen until half way, fades in from under a
  // background copy of its own. The swipe from the left edge runs the same two halves backwards, with the finger
  const pageStyle = useAnimatedStyle(() => ({ transform: [{ translateX: veiled ? (x.value > w.value * 0.5 ? w.value : 0) : x.value }] }));
  const pageVeil = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, (2 * x.value) / Math.max(1, w.value))) }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <BackContext.Provider value={leave}>
        <EnteredContext.Provider value={entered}>
          <GestureDetector gesture={pan}>
            <Animated.View style={[StyleSheet.absoluteFill, pageStyle]}>
              <MotionCache active={cache}>{children}</MotionCache>
              {veiled && (
                <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, pageVeil]}>
                  <PageBackdrop />
                </Animated.View>
              )}
            </Animated.View>
          </GestureDetector>
        </EnteredContext.Provider>
      </BackContext.Provider>
    </View>
  );
}

// The shade over a screen that is moving aside (a tab or a page), with Pop's ink line along its round edge
export function SheetShade({ dim }: { dim: ReturnType<typeof useAnimatedStyle> }) {
  const { theme } = useTheme();
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: theme.colors.glassTint === 'dark' ? 'rgba(0,0,0,0.28)' : 'rgba(0,0,0,0.12)' },
        theme.style === 'pop' && { borderRightWidth: popMode.line, borderColor: popMode.ink, borderTopRightRadius: SHEET_R, borderBottomRightRadius: SHEET_R },
        dim,
      ]}
    />
  );
}

// Lớp có độ hiện theo một shared value (tab bên dưới, hoặc trang bên dưới trang trên cùng)
// While a page is open it stands one screen to the left, right beside the page, and comes back with it (23/12)
export function FadeLayer({ value, style, pointerEvents, children }: {
  value: SharedValue<number>;
  style?: any;
  pointerEvents?: 'auto' | 'none' | 'box-none';
  children: React.ReactNode;
}) {
  const { width } = useScreenSize();
  // Glass for all on iOS: the layer under a page is never made see-through itself (Apple's glass inside it would stop
  // being drawn). It keeps its full opacity and place, and a copy of the app background laid OVER it (a sibling above
  // its content) fades in during the first half of the page's opening and out during the second half of the way back
  // (the other half belongs to the page: see SwipeBack). The copy is always mounted so its picture is loaded in time
  const { theme } = useTheme();
  const veiled = Platform.OS === 'ios' && theme.glass.material === 'all' && theme.style === 'glass';
  const cache = usePageSliding() && theme.style !== 'glass';
  const s = useAnimatedStyle(() => ({
    opacity: veiled || value.value > 0.001 ? 1 : 0, // fully away: nothing to draw, and a screen reader skips it
    transform: [{ translateX: veiled ? 0 : -(1 - value.value) * width }],
    borderTopRightRadius: veiled ? 0 : Math.min(1, ((1 - value.value) * width) / 40) * SHEET_R,
    borderBottomRightRadius: veiled ? 0 : Math.min(1, ((1 - value.value) * width) / 40) * SHEET_R,
  }));
  const dim = useAnimatedStyle(() => ({ opacity: Math.min(1, (1 - value.value) * 3) }));
  const veil = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, Math.max(0, (value.value - 0.5) * 2)) }));
  return (
    <Animated.View pointerEvents={pointerEvents} style={[style, !veiled && styles.sheet, s]}>
      <MotionCache active={cache}>{children}</MotionCache>
      {!veiled && <SheetShade dim={dim} />}
      {veiled && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, veil]}>
          <PageBackdrop />
        </Animated.View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({ sheet: { overflow: 'hidden', borderCurve: 'continuous' } });
