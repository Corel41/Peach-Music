import React, { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Canvas, Picture, Skia, type SkPicture, type SkShader } from '@shopify/react-native-skia';
import { scheduleOnRN } from 'react-native-worklets';
import { getLogContext, log } from '../../data/applog';
import { engineName, useGlassEngine } from './engine';
import Animated, { measure, useAnimatedRef, useAnimatedStyle, useDerivedValue, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { getLensEffect, LENS_PEAK } from './Lens';

// ONE canvas per tab / page that draws the refraction of every card glass in it (07/12). Before, every card had its
// own Skia canvas (dozens of GPU surfaces on one screen) and its own redraw: the main reason Liquid glass lagged on a
// 16 Pro Max. Now each card glass only measures where it is and writes that into this layer; the layer redraws all of
// them in one picture, at most once per frame, and only when something moved.
// The layer sits behind the page's content, so it is only for glass IN the page (cards, rows, buttons). Floating glass
// (dock, mini player, the Live/Song/Feed bar, a page's top buttons) floats over other content and keeps its own canvas.

export const LAYER_SLOTS = 48; // a glass that finds the layer full draws itself, as before

export type LayerSlot = {
  child: SkShader;
  soft: SkShader; // the softened background the bent band reads near the rim
  plain: SkShader; // the background as a plain picture in screen points (a glass's flat middle, engine "band")
  pillow: number; // 1 = the cushion edge (ColorOS 17)
  r: number;
  strength: number;
  bezel: number | 'dome';
  chroma: number;
  mag: number;
  scale: number;
};

type LayerCtx = {
  take: () => number; // -1 = full
  give: (i: number) => void;
  setSlot: (i: number, s: LayerSlot | null) => void;
  pos: SharedValue<number[]>; // x, y, w, h per slot, in screen coordinates
  dirty: SharedValue<number>;
  wake: SharedValue<number>; // +1 each time the tab / page comes back on screen
};
// One [glass] line in the app log after every scroll (or other move) of a page with refracting glass (16/12, Tyson:
// "show which page lags and how"): the page, how long it moved, frames drawn and dropped, the longest frame, the time
// spent building the glass picture, how many glasses were in it, the engine, and a verdict:
//   smooth                       at least 90% of the screen's rate
//   lag · the glass is the cost  the glass picture took 40% or more of a frame: fewer glasses or a cheaper engine helps
//   lag · not the glass          the picture was cheap, so the frames went to something else on that page
function report(ms: number, frames: number, base: number, longest: number, rec: number, recMax: number, glasses: number, engine: string) {
  const hz = Math.round(1000 / Math.max(1, base));
  const fps = Math.round((frames * 1000) / Math.max(1, ms));
  const dropped = Math.max(0, Math.round(ms / Math.max(1, base)) - frames);
  const avg = rec / Math.max(1, frames);
  const verdict =
    fps >= hz * 0.9
      ? 'smooth'
      : avg >= base * 0.4 || recMax >= base
        ? `lag · the glass is the cost (picture ${avg.toFixed(1)}ms of a ${base.toFixed(1)}ms frame)`
        : `lag · not the glass (picture only ${avg.toFixed(2)}ms of a ${base.toFixed(1)}ms frame, longest frame ${Math.round(longest)}ms)`;
  log(
    'glass',
    `${getLogContext() || '?'} · ${verdict} · moved ${(ms / 1000).toFixed(1)}s, ~${fps}/${hz} fps, ${dropped} dropped (${Math.round((dropped * 100) / Math.max(1, frames + dropped))}%), longest ${Math.round(longest)}ms · picture avg ${avg.toFixed(2)}ms, max ${recMax.toFixed(1)}ms · ${glasses} glasses · engine ${engine} · ${Platform.OS} · src/components/glass/GlassLayer.tsx (picture, useFrameCallback)`
  );
}

const Ctx = createContext<LayerCtx | null>(null);
export const useGlassLayer = () => useContext(Ctx);

// fade / shift / awake (tabs): the tab hides its content with display: none, and a Skia canvas that comes back from
// display: none shows nothing for a frame or two (the Home ⇄ Library glitch, 07/12). So for a tab the canvas lives
// OUTSIDE the hidden view, always on screen, following the tab's own fade and slide; `awake` tells it the tab is shown.
export function GlassLayer({
  children,
  fade,
  shift,
  awake = true,
}: {
  children: React.ReactNode;
  fade?: SharedValue<number>;
  shift?: SharedValue<number>;
  awake?: boolean;
}) {
  const fx = getLensEffect();
  const engine = useGlassEngine();
  const band = engine.band;
  const KK = engine.half ? 2 : 1; // the canvas is this many times smaller than the page, and stretched back
  const ename = engineName(engine);
  // the move being timed: [ms, frames, shortest frame, longest frame, ms building pictures, longest build, glasses, frames still]
  const stat = useSharedValue<number[]>([0, 0, 1000, 0, 0, 0, 0, 0, 0, 0, 0]);
  const { width: SW, height: SH } = useWindowDimensions();
  const ref = useAnimatedRef<Animated.View>();
  const pos = useSharedValue<number[]>(new Array(LAYER_SLOTS * 4).fill(0));
  const slots = useSharedValue<(LayerSlot | null)[]>(new Array(LAYER_SLOTS).fill(null));
  const dirty = useSharedValue(0);
  const version = useSharedValue(0);
  const wake = useSharedValue(0);
  const shown = useSharedValue(0);
  const origin = useSharedValue([0, 0]); // where the layer itself is on screen (a tab or page can be moved)
  const free = useRef<number[]>(Array.from({ length: LAYER_SLOTS }, (_, i) => LAYER_SLOTS - 1 - i));

  const ctx = useMemo<LayerCtx>(
    () => ({
      take: () => free.current.pop() ?? -1,
      give: (i) => {
        if (i < 0) return;
        pos.modify((a) => {
          'worklet';
          a[i * 4 + 2] = 0;
          return a;
        }, false);
        slots.modify((s) => {
          'worklet';
          s[i] = null;
          return s;
        });
        dirty.value = 1;
        free.current.push(i);
      },
      setSlot: (i, s) => {
        if (i < 0) return;
        slots.modify((a) => {
          'worklet';
          a[i] = s;
          return a;
        });
        dirty.value = 1;
      },
      pos,
      dirty,
      wake,
    }),
    [] // eslint-disable-line react-hooks/exhaustive-deps
  );

  // one check per frame for the whole page: has the layer moved, or did a glass write a new place?
  useFrameCallback((info) => {
    'worklet';
    const m = measure(ref);
    if (!m || m.width === 0) {
      shown.value = 0; // hidden tab
      return;
    }
    // timing of one move (see report): a move ends after half a second with nothing to redraw
    const st = stat.value;
    const dt = info.timeSincePreviousFrame ?? 0;
    if (dirty.value && shown.value) {
      if (st[1] > 0 && dt > 0 && dt < 1000) {
        st[0] += dt;
        if (dt > st[3]) st[3] = dt;
        // the screen's own frame time is the commonest one seen (120, 90 or 60 Hz). 16/12: taking the shortest frame
        // gave "106/192 fps, 45% dropped" on an iPhone, because one frame that arrives early is shorter than any real one
        if (dt < 9.8) st[8] += 1;
        else if (dt < 14) st[9] += 1;
        else if (dt < 25) st[10] += 1;
      }
      st[1] += 1;
      st[7] = 0;
    } else if (st[1] > 0) {
      st[7] += 1;
      if (st[7] > 30) {
        const base = st[8] >= st[9] && st[8] >= st[10] ? 1000 / 120 : st[9] >= st[10] ? 1000 / 90 : 1000 / 60;
        if (st[1] >= 30 && st[0] >= 500) scheduleOnRN(report, st[0], st[1], base, st[3], st[4], st[5], st[6], ename);
        st[0] = 0;
        st[1] = 0;
        st[2] = 1000;
        st[3] = 0;
        st[4] = 0;
        st[5] = 0;
        st[6] = 0;
        st[7] = 0;
        st[8] = 0;
        st[9] = 0;
        st[10] = 0;
      }
    }
    // 07/12 fix (glitch when switching Home ⇄ Library with refraction on): coming back from a hidden tab, every glass
    // in it was asleep (it had backed off to one look every 30 frames) and the canvas showed its old picture until they
    // woke up. Now the layer wakes them all on the first visible frame and redraws at once.
    if (!shown.value) {
      shown.value = 1;
      wake.value = wake.value + 1;
      dirty.value = 1;
    }
    const o = origin.value;
    if (Math.abs(m.pageX - o[0]) > 0.25 || Math.abs(m.pageY - o[1]) > 0.25) {
      origin.value = [m.pageX, m.pageY];
      dirty.value = 1;
    }
    if (dirty.value) {
      dirty.value = 0;
      version.value = version.value + 1;
    }
  });

  const picture = useDerivedValue<SkPicture>(() => {
    version.value; // the only trigger: pos is written without notifying anyone
    const t0 = globalThis.performance ? performance.now() : 0;
    const a = pos.value;
    const s = slots.value;
    const [ox, oy] = origin.value;
    const rec = Skia.PictureRecorder();
    const cv = rec.beginRecording(Skia.XYWHRect(0, 0, SW / KK, SH / KK));
    let drawn = 0;
    if (fx) {
      if (KK !== 1) cv.scale(1 / KK, 1 / KK);
      for (let i = 0; i < LAYER_SLOTS; i++) {
        const sl = s[i];
        if (!sl) continue;
        const x = a[i * 4];
        const y = a[i * 4 + 1];
        const w = a[i * 4 + 2];
        const h = a[i * 4 + 3];
        if (w < 1 || h < 1) continue;
        if (y + h < -40 || y > SH + 40 || x + w < -40 || x > SW + 40) continue; // off screen
        drawn += 1;
        const half = Math.min(w, h) / 2;
        const B = Math.max(1, sl.bezel === 'dome' ? half : Math.min(sl.bezel, sl.pillow ? half * 0.7 : half)); // small glass: a narrower cushion (Lens.tsx)
        const r = Math.min(sl.r, half);
        const str = sl.pillow ? Math.min(sl.strength, B) : sl.strength;
        const lens = Skia.Paint();
        lens.setShader(fx.makeShaderWithChildren([w, h, r, x, y, B, str, sl.chroma, sl.mag, sl.scale, LENS_PEAK, sl.pillow], [sl.child, sl.soft]));
        // engine "band": inside the bent band the lens shows the background untouched (Lens.tsx, "-d >= bezel"), unless
        // the look zooms the middle. That middle is drawn as a plain picture, and the lens only on the band. The band
        // reaches one point into the middle, where both draw the same thing, so no seam shows between them
        const rr = Math.max(r, Math.min(B, half));
        const mid = band && sl.mag <= 1 && w - 2 * B >= 4 && h - 2 * B >= 4;
        if (mid) {
          const plain = Skia.Paint();
          plain.setShader(sl.plain);
          const ri = Math.max(0, rr - B);
          cv.save();
          cv.translate(-ox, -oy); // screen points, as the plain picture is laid out
          cv.drawRRect(Skia.RRectXY(Skia.XYWHRect(x + B, y + B, w - 2 * B, h - 2 * B), ri, ri), plain);
          cv.restore();
        }
        cv.save();
        cv.translate(x - ox, y - oy);
        const outer = Skia.RRectXY(Skia.XYWHRect(0, 0, w, h), r, r);
        if (mid) {
          const ri = Math.max(0, rr - B - 1);
          cv.drawDRRect(outer, Skia.RRectXY(Skia.XYWHRect(B + 1, B + 1, w - 2 * B - 2, h - 2 * B - 2), ri, ri), lens);
        } else cv.drawRRect(outer, lens);
        cv.restore();
      }
    }
    const out = rec.finishRecordingAsPicture();
    if (t0) {
      const st = stat.value;
      const d = performance.now() - t0;
      st[4] += d;
      if (d > st[5]) st[5] = d;
      if (drawn > st[6]) st[6] = drawn;
    }
    return out;
  });

  useEffect(() => {
    if (!awake) return;
    wake.value = wake.value + 1;
    dirty.value = 1;
  }, [awake]); // eslint-disable-line react-hooks/exhaustive-deps
  const follow = useAnimatedStyle(() =>
    fade || shift ? { opacity: fade ? fade.value : 1, transform: [{ translateX: shift ? shift.value : 0 }] } : {}
  );

  // engine "perCard": no layer, so every glass in the page finds none and draws itself (Lens.tsx)
  if (!fx || engine.perCard) return <>{children}</>;
  return (
    <Ctx.Provider value={ctx}>
      <Animated.View ref={ref} pointerEvents="none" style={[StyleSheet.absoluteFill, follow]} collapsable={false}>
        {KK === 1 ? (
          <Canvas style={StyleSheet.absoluteFill}>
            <Picture picture={picture} />
          </Canvas>
        ) : (
          // engine "half": a canvas half the page's size, stretched back over it from the top left corner
          <View style={{ position: 'absolute', left: 0, top: 0, width: SW / KK, height: SH / KK, transformOrigin: 'top left', transform: [{ scale: KK }] }}>
            <Canvas style={StyleSheet.absoluteFill}>
              <Picture picture={picture} />
            </Canvas>
          </View>
        )}
      </Animated.View>
      {children}
    </Ctx.Provider>
  );
}
