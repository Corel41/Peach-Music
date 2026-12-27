// The Beach player's scene, drawn flat (21/12, replaces the live water shader of 20/12, which was too heavy to run
// under music): every piece is one filled shape, and the pieces move apart from each other, the way a flat cartoon
// is animated in layers.
//   sand    lobed drifts over the four edges of the cover, so the picture lies half buried (still)
//   water   the shallow water, the foam and the foam's shade share one front: a row of big arcs that take turns
//           swelling toward the sand; further out two tone edges roll as smooth swells
// The shapes are built once per screen size in the shore's own axes (x along the shore, y out to sea); a moving
// shape is a short list of poses with the same points, and Skia blends from one pose to the next.
import { Skia, type SkFont, type SkPath, type SkPathBuilder } from '@shopify/react-native-skia';

export const SWELL_LENGTH = 150; // points from one swell to the next (the waiting lyric lines lean on this)
export const SWELL_SPEED = 1.1; // radians per second
export const SURGE = 5.7; // seconds for the foam to run up the sand and back
export const POSES = 4; // poses of the foam front
export const SWELL_POSES = 8; // poses of a tone edge

// the shore runs from the right edge (20 % down) to the left edge (59 % down); `to` points from the sea to the sand
export function shoreOf(w: number, h: number) {
  const ax = w;
  const ay = h * 0.2;
  const dx = -w;
  const dy = h * 0.39;
  const len = Math.hypot(dx, dy);
  const tx = dx / len;
  const ty = dy / len;
  return { ax, ay, tx, ty, toX: -ty, toY: tx, len, angle: -Math.atan2(dy, w) };
}
// where a point is on the swell at time t (radians); a crest is where sin() of it is 1
export function swellPhase(x: number, y: number, t: number, toX: number, toY: number) {
  'worklet';
  return ((x * toX + y * toY) * 2 * Math.PI) / SWELL_LENGTH - SWELL_SPEED * t;
}

const rng = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
type Pt = [number, number];
type Map = (u: number, v: number) => Pt;
const same: Map = (u, v) => [u, v];

// a row of round lobes along the line v, bulging by `depth` (dir -1: toward smaller v); returns where it ended
function lobes(p: SkPathBuilder, map: Map, rnd: () => number, u0: number, u1: number, v: number, wMin: number, wMax: number, depth: number, dir: number) {
  let u = u0;
  p.moveTo(...map(u0, v));
  while (u < u1) {
    const w = wMin + rnd() * (wMax - wMin);
    const h = depth * (0.55 + rnd() * 0.45) * dir;
    const a = map(u + w * 0.1, v + h * 1.25);
    const b = map(u + w * 0.9, v + h * 1.25);
    const c = map(u + w, v);
    p.cubicTo(a[0], a[1], b[0], b[1], c[0], c[1]);
    u += w;
  }
  return u;
}
// a smooth line through the points (continues the path when `go` is false)
function trace(p: SkPathBuilder, pts: Pt[], go: boolean) {
  if (go) p.moveTo(pts[0][0], pts[0][1]);
  else p.lineTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) p.quadTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
  p.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
}

export type BeachScene = {
  lips: { path: SkPath; dx: number; dy: number; shore: boolean }[]; // the darker edge where a drift lies on the picture
  sands: { path: SkPath; shore: boolean }[];
  grains: SkPath; // loose grains on the picture, page axes
  shoreGrains: SkPath; // the same along the water, shore axes
  wet: SkPath; // shore axes, like everything below
  shallow: SkPath[];
  lip: SkPath[];
  foam: SkPath[];
  mid: SkPath[];
  deep: SkPath[];
  stars: { x: number; y: number; r: number; at: number; every: number }[];
};

export function buildBeach(W: number, H: number, topBand: number): BeachScene {
  const sh = shoreOf(W, H);
  const X0 = -sh.len - 250;
  const X1 = 250;
  const FAR = H * 1.7;
  const rnd = rng(7);

  // ---- sand over the cover's edges: top (deep enough for the song's name), left, right, and along the water
  const top = Skia.PathBuilder.Make();
  let end = lobes(top, same, rnd, -20, W + 30, topBand, 56, 120, 12, 1);
  top.lineTo(end, -20);
  top.lineTo(-20, -20);
  top.close();
  const turn: Map = (u, v) => [-v, u]; // a quarter turn: the row runs down the screen
  const left = Skia.PathBuilder.Make();
  end = lobes(left, turn, rnd, -20, H * 0.76, -24, 48, 112, 13, -1);
  left.lineTo(...turn(end, 20));
  left.lineTo(...turn(-20, 20));
  left.close();
  const right = Skia.PathBuilder.Make();
  end = lobes(right, turn, rnd, -20, sh.ay + 92, -(W - 24), 48, 100, 12, 1);
  right.lineTo(...turn(end, -(W + 20)));
  right.lineTo(...turn(-20, -(W + 20)));
  right.close();
  const band = (v: number, wMin: number, wMax: number, depth: number) => {
    const p = Skia.PathBuilder.Make();
    const e = lobes(p, same, rnd, X0, X1, v, wMin, wMax, depth, -1);
    p.lineTo(e, FAR);
    p.lineTo(X0, FAR);
    p.close();
    return p.build();
  };
  const along = band(-30, 56, 124, 14);
  const grains = Skia.PathBuilder.Make();
  for (let i = 0; i < 26; i++) {
    const onTop = rnd() < 0.5;
    const a = rnd();
    grains.addCircle(onTop ? 30 + a * (W - 60) : 34 + rnd() * 16, onTop ? topBand + 12 + rnd() * 16 : topBand + 24 + a * (H * 0.36), 1.6 + rnd() * 2.2);
  }
  const shoreGrains = Skia.PathBuilder.Make();
  for (let i = 0; i < 18; i++) shoreGrains.addCircle(-sh.len + 40 + rnd() * (sh.len - 60), -48 - rnd() * 16, 1.6 + rnd() * 2.2);
  const wet = band(-26, 120, 200, 8);

  // ---- the water's edge
  const arcFront = (wMin: number, wMax: number, base: number, amp: number) => {
    const arcs: { x: number; w: number; ph: number }[] = [];
    for (let ax = X0; ax < X1; ) {
      const w = wMin + rnd() * (wMax - wMin);
      arcs.push({ x: ax, w, ph: rnd() * 6.283 });
      ax += w;
    }
    return (x: number, k: number) => {
      const a = arcs.find((q) => x < q.x + q.w) ?? arcs[arcs.length - 1];
      const s = Math.sin(Math.PI * Math.min(1, Math.max(0, (x - a.x) / a.w)));
      return { y: -(base + amp * Math.sin((6.283 * k) / POSES + a.ph)) * Math.pow(s, 0.75), s };
    };
  };
  const front = arcFront(105, 200, 25, 16);
  const foamShape = (y0: number, thin: number, fat: number, k: number) => {
    const up: Pt[] = [];
    const down: Pt[] = [];
    for (let x = X0; x <= X1; x += 8) {
      const f = front(x, k);
      up.push([x, y0 + f.y - 2.5 * Math.sin(x * 0.09) - 1.5 * Math.sin(x * 0.23 + 1)]);
      down.push([x, y0 + f.y * 0.55 + thin + fat * f.s + 6 * Math.sin(x * 0.045 + 2 + 1.57 * k)]);
    }
    const p = Skia.PathBuilder.Make();
    trace(p, up, true);
    trace(p, down.reverse(), false);
    p.close();
    return p.build();
  };
  const waterShape = (y0: number, k: number) => {
    const up: Pt[] = [];
    for (let x = X0; x <= X1; x += 8) up.push([x, y0 + front(x, k).y]);
    const p = Skia.PathBuilder.Make();
    trace(p, up, true);
    p.lineTo(X1, FAR);
    p.lineTo(X0, FAR);
    p.close();
    return p.build();
  };
  // a tone edge further out: two sines running against each other, so it has no fixed dent anywhere
  const swellShape = (y0: number, k: number, a1: number, l1: number, a2: number, l2: number, ph: number) => {
    const up: Pt[] = [];
    const t = (6.283 * k) / SWELL_POSES;
    for (let x = X0; x <= X1; x += 10) up.push([x, y0 + a1 * Math.sin(x / l1 + ph + t) + a2 * Math.sin(x / l2 + ph * 2.3 - t)]);
    const p = Skia.PathBuilder.Make();
    trace(p, up, true);
    p.lineTo(X1, FAR);
    p.lineTo(X0, FAR);
    p.close();
    return p.build();
  };
  const loop = (n: number, make: (k: number) => SkPath) => {
    const out: SkPath[] = [];
    for (let k = 0; k < n; k++) out.push(make(k));
    out.push(out[0]); // the last pose is the first again
    return out;
  };
  const topP = top.build();
  const leftP = left.build();
  const rightP = right.build();
  const stars: BeachScene['stars'] = [];
  for (let i = 0; i < 9; i++) stars.push({ x: -sh.len + 30 + rnd() * (sh.len - 40), y: 80 + rnd() * (H * 0.62), r: 6 + rnd() * 6, at: rnd() * 4, every: 2.4 + rnd() * 2 });

  return {
    lips: [
      { path: topP, dx: 0, dy: 5, shore: false },
      { path: leftP, dx: 5, dy: 0, shore: false },
      { path: rightP, dx: -5, dy: 0, shore: false },
      { path: along, dx: 0, dy: -5, shore: true },
    ],
    sands: [
      { path: topP, shore: false },
      { path: leftP, shore: false },
      { path: rightP, shore: false },
      { path: along, shore: true },
    ],
    grains: grains.build(),
    shoreGrains: shoreGrains.build(),
    wet,
    shallow: loop(POSES, (k) => waterShape(30, k)),
    lip: loop(POSES, (k) => foamShape(27, 18, 20, k)),
    foam: loop(POSES, (k) => foamShape(18, 17, 20, k)),
    mid: loop(SWELL_POSES, (k) => swellShape(170, k, 20, 62, 9, 27, 1.1)),
    deep: loop(SWELL_POSES, (k) => swellShape(384, k, 24, 74, 10, 31, 4.2)),
    stars,
  };
}

export function starPath(r: number) {
  const p = Skia.PathBuilder.Make();
  p.moveTo(0, -r);
  p.quadTo(0, 0, r, 0);
  p.quadTo(0, 0, 0, r);
  p.quadTo(0, 0, -r, 0);
  p.quadTo(0, 0, 0, -r);
  p.close();
  return p.build();
}

// The song's name, drawn in the sand with a fingertip: centred on cx, each letter a little out of line (the same
// way every time for the same name), shrunk to fit and cut with … when it is still too long. `crumbs` are the grains
// the finger pushed up beside the grooves.
export function sandTitle(font: SkFont, name: string, cx: number, baseline: number, maxW: number) {
  const gap = 1.6;
  const lay = (text: string) => {
    const chars = Array.from(text.normalize('NFC'));
    const widths = chars.map((c) => font.getGlyphWidths(font.getGlyphIDs(c)).reduce((s, v) => s + v, 0));
    return { chars, widths, total: widths.reduce((s, v) => s + v + gap, -gap) };
  };
  let text = name.trim() || '♪';
  let l = lay(text);
  const fit = Math.max(20 / 30, Math.min(1, maxW / Math.max(1, l.total)));
  while (l.total * fit > maxW && text.length > 4) {
    text = `${text.slice(0, -2).trimEnd()}…`;
    l = lay(text);
  }
  const letters = Skia.PathBuilder.Make();
  let x = -l.total / 2;
  l.chars.forEach((c, i) => {
    if (c.trim()) {
      const h = Math.sin(((c.codePointAt(0) ?? 0) * 7 + i * 131) * 12.9898) * 43758.5453;
      const r = h - Math.floor(h);
      const r2 = (r * 97) % 1;
      const g = Skia.Path.MakeFromText(c, 0, 0, font);
      if (g) {
        const m = Skia.Matrix();
        m.translate(x, (r - 0.5) * 6);
        m.rotate(((r2 - 0.5) * 16 * Math.PI) / 180);
        letters.addPath(g, m);
      }
    }
    x += l.widths[i] + gap;
  });
  const place = Skia.Matrix();
  place.translate(cx, baseline);
  place.scale(fit, fit);
  const title = Skia.PathBuilder.Make().addPath(letters.build(), place).build();

  const crumbs = Skia.PathBuilder.Make();
  const rnd = rng(11 + text.length);
  const it = Skia.ContourMeasureIter(title, false, 1);
  for (let c = it.next(); c; c = it.next()) {
    const len = c.length();
    for (let d = rnd() * 4; d < len; d += 3.2 + rnd() * 3.6) {
      const [pos, tan] = c.getPosTan(d);
      const side = rnd() < 0.5 ? -1 : 1;
      const far = 2.8 + rnd() * 4.6;
      const gx = pos.x - tan.y * side * far;
      const gy = pos.y + tan.x * side * far;
      if (rnd() < 0.3 || title.contains(gx, gy)) continue;
      crumbs.addCircle(gx, gy, 0.7 + rnd() * 1.5);
    }
  }
  return { title, crumbs: crumbs.build(), shown: text };
}
