// The flat picture of My Collection's surface: every place drawn as a card (cover, title, artist; a playlist card
// carries a "Playlist" tag; an empty place is a grey card with a plus). Globe.tsx bends this one picture over the globe
// with a shader, which is why each card curves with the surface instead of sitting on it like a flat plate.
// Drawn with Skia off screen at 2x. Covers are downloaded one at a time, drawn in, and released (a decoded cover is
// never kept), and the finished picture is handed out as a plain image the screen's canvas can use.
import { Platform } from 'react-native';
import { ClipOp, FilterMode, MipmapMode, PaintStyle, Skia, TextAlign, TileMode, type SkCanvas, type SkImage, type SkSurface } from '@shopify/react-native-skia';
import { thumbCandidates } from '../Cover';
import { PLACES, PLACE_GAP, SURF_H, SURF_W, itemKey, type CollectionItem, type Place } from '../../data/collection';

export const TEX_SCALE = 2;
const FAMILIES = Platform.OS === 'ios' ? ['Helvetica Neue', 'PingFang SC', 'Apple Color Emoji'] : ['sans-serif'];
const BG = '#0B0911';

function hueOf(color: string | undefined, key: string): number {
  // the card is tinted from the track colour when there is one, else from a stable hash of its id
  const m = color && /^#([0-9a-f]{6})$/i.exec(color);
  if (m) {
    const n = parseInt(m[1], 16);
    const r = (n >> 16) / 255;
    const g = ((n >> 8) & 255) / 255;
    const b = (n & 255) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max - min > 0.04) {
      const d = max - min;
      const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return (h * 60 + 360) % 360;
    }
  }
  let x = 0;
  for (let i = 0; i < key.length; i++) x = (x * 31 + key.charCodeAt(i)) % 360;
  return x;
}
function hsl(h: number, s: number, l: number) {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return Skia.Color(`rgb(${f(0)},${f(8)},${f(4)})`);
}
function text(c: SkCanvas, s: string, x: number, y: number, w: number, size: number, weight: number, color: string) {
  const b = Skia.ParagraphBuilder.Make({ textAlign: TextAlign.Left, maxLines: 1, ellipsis: '…' });
  b.pushStyle({ color: Skia.Color(color), fontSize: size, fontFamilies: FAMILIES, fontStyle: { weight } });
  b.addText(s);
  const p = b.build();
  p.layout(w);
  p.paint(c, x, y);
}

export class GlobeTexture {
  private surface: SkSurface | null;
  private drawn: (string | null)[] = PLACES.map(() => '?'); // what each place shows now (item key, null = empty)
  private covers = new Map<string, 'loading' | 'done' | 'failed'>();
  private dead = false;
  onChange: (() => void) | null = null; // the picture changed (a card was drawn, a cover arrived)
  onCover: ((place: number) => void) | null = null; // this place's cover is in (or there is none to wait for)

  constructor() {
    const w = SURF_W * TEX_SCALE;
    const h = SURF_H * TEX_SCALE;
    this.surface = Skia.Surface.MakeOffscreen(w, h) ?? Skia.Surface.Make(w, h);
    const c = this.surface?.getCanvas();
    c?.clear(Skia.Color(BG));
  }
  get ok() {
    return !!this.surface;
  }
  dispose() {
    this.dead = true;
    this.onChange = null;
    this.onCover = null;
    this.surface = null;
  }
  // the current picture as an image that does not live on this thread's GPU context
  image(): SkImage | null {
    if (!this.surface) return null;
    this.surface.flush();
    const snap = this.surface.makeImageSnapshot();
    return snap.makeNonTextureImage() ?? snap;
  }

  // bring the picture in line with the collection: redraw only the places whose content changed. Many changes at once
  // (the first build draws every card) are spread over several turns of the JS thread, a batch at a time, so opening
  // the screen does not freeze the app.
  private queue: number[] = [];
  private items: (CollectionItem | null)[] = [];
  private pumping = false;
  sync(items: (CollectionItem | null)[]) {
    this.items = items;
    PLACES.forEach((_, i) => {
      const it = items[i] ?? null;
      const key = it ? itemKey(it) : null;
      if (this.drawn[i] !== key && !this.queue.includes(i)) this.queue.push(i);
    });
    if (this.queue.length <= 6) this.pump(6);
    else if (!this.pumping) {
      this.pumping = true;
      const step = () => {
        if (this.dead) return;
        this.pump(14);
        if (this.queue.length) setTimeout(step, 0);
        else this.pumping = false;
      };
      setTimeout(step, 0);
    }
  }
  private pump(max: number) {
    let n = 0;
    while (this.queue.length && n < max) {
      const i = this.queue.shift()!;
      const it = this.items[i] ?? null;
      const key = it ? itemKey(it) : null;
      if (this.drawn[i] === key) continue;
      this.drawn[i] = key;
      // a card whose cover is still on its way is drawn plain grey with its title; cover, colour and title then come
      // in together (10/12, Tyson: a letter on an unrelated colour flashed first)
      this.card(PLACES[i], it, null, !!it?.thumb);
      if (it?.thumb) this.loadCover(i, it);
      n++;
    }
    // one picture when the batch run is over, not one per batch (taking the picture is the slow part)
    if (n && !this.queue.length) this.onChange?.();
  }

  private loadCover(i: number, it: CollectionItem) {
    const key = itemKey(it);
    const url = it.thumb!;
    (async () => {
      // 10/12: the saved link is a small thumbnail (it looked blurry on a large card): ask for a big version first and
      // fall back to smaller ones
      const p = PLACES[i];
      const want = Math.min(720, Math.round(p.w * TEX_SCALE * 1.2));
      for (const u of thumbCandidates(url, want)) {
        try {
          const data = await Skia.Data.fromURI(u);
          const img = Skia.Image.MakeImageFromEncoded(data);
          if (this.dead || this.drawn[i] !== key) return; // gone, or the place shows something else now
          if (!img) continue;
          this.card(p, it, img, false);
          this.onCover?.(i);
          this.onChange?.();
          return;
        } catch {
          // try the next size; with no cover at all the card keeps its coloured tile with the first letter
        }
      }
      if (!this.dead && this.drawn[i] === key) {
        this.card(p, it, null, false); // no cover exists: the coloured tile with the first letter
        this.onCover?.(i);
        this.onChange?.();
      }
    })();
  }

  // one card, drawn at its place (and once more across the seam when it crosses the bottom edge)
  private card(p: Place, it: CollectionItem | null, cover: SkImage | null, waiting: boolean) {
    const c = this.surface?.getCanvas();
    if (!c) return;
    const offs = p.y + p.h > SURF_H ? [0, -SURF_H] : [0];
    for (const oy of offs) {
      c.save();
      c.scale(TEX_SCALE, TEX_SCALE);
      c.clipRect(Skia.XYWHRect(p.x, p.y + oy, p.w, p.h), ClipOp.Intersect, false);
      this.paintCard(c, p, oy, it, cover, waiting);
      c.restore();
    }
  }

  private paintCard(c: SkCanvas, p: Place, oy: number, it: CollectionItem | null, cover: SkImage | null, waiting: boolean) {
    const x = p.x + PLACE_GAP / 2;
    const y = p.y + oy + PLACE_GAP / 2;
    const w = p.w - PLACE_GAP;
    const h = p.h - PLACE_GAP;
    const pad = w * 0.07;
    const cw = w - pad * 2;
    const r = w * 0.11;
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    paint.setColor(Skia.Color(BG));
    c.drawRect(Skia.XYWHRect(p.x, p.y + oy, p.w, p.h), paint);

    const hue = it ? hueOf(it.kind === 'song' ? it.color : undefined, itemKey(it)) : 0;
    const body = Skia.RRectXY(Skia.XYWHRect(x, y, w, h), r, r);
    const top = it && !waiting ? hsl(hue, 0.4, 0.31) : Skia.Color('#3B3944');
    const bot = it && !waiting ? hsl(hue, 0.46, 0.15) : Skia.Color('#222029');
    if (cover) {
      // 10/12 (Tyson): the card takes its colour from its own cover — the cover blown up and blurred behind
      // everything, darkened towards the bottom so the title stays readable
      const iw = cover.width();
      const ih = cover.height();
      const side = Math.min(iw, ih);
      const sigma = w * 0.16;
      const grow = sigma * 2.5; // drawn larger than the card so the blur's faded edge falls outside it
      const blur = Skia.Paint();
      blur.setImageFilter(Skia.ImageFilter.MakeBlur(sigma, sigma, TileMode.Clamp, null));
      c.save();
      c.clipRRect(body, ClipOp.Intersect, true);
      c.drawImageRectOptions(cover, Skia.XYWHRect((iw - side) / 2, (ih - side) / 2, side, side), Skia.XYWHRect(x - grow, y - grow - (h - w) / 2, h + grow * 2, h + grow * 2), FilterMode.Linear, MipmapMode.None, blur);
      paint.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y }, { x: 0, y: y + h }, [Skia.Color('rgba(0,0,0,0.22)'), Skia.Color('rgba(0,0,0,0.58)')], null, TileMode.Clamp));
      c.drawRect(Skia.XYWHRect(x, y, w, h), paint);
      paint.setShader(null);
      c.restore();
    } else {
      paint.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y }, { x: 0, y: y + h }, [top, bot], null, TileMode.Clamp));
      c.drawRRect(body, paint);
      paint.setShader(null);
    }
    const line = Skia.Paint();
    line.setAntiAlias(true);
    line.setStyle(PaintStyle.Stroke);
    line.setStrokeWidth(1);
    line.setColor(Skia.Color('rgba(255,255,255,0.16)'));
    c.drawRRect(body, line);

    const box = Skia.XYWHRect(x + pad, y + pad, cw, cw);
    const coverShape = Skia.RRectXY(box, r * 0.7, r * 0.7);
    const textTop = y + pad + cw;
    const room = h - pad * 2 - cw; // height left under the cover
    if (!it) {
      paint.setColor(Skia.Color('rgba(255,255,255,0.07)'));
      c.drawRRect(coverShape, paint);
      paint.setColor(Skia.Color('rgba(255,255,255,0.3)'));
      const m = cw * 0.11;
      const mx = x + w / 2;
      const my = y + pad + cw / 2;
      c.drawRect(Skia.XYWHRect(mx - m, my - m * 0.12, m * 2, m * 0.24), paint);
      c.drawRect(Skia.XYWHRect(mx - m * 0.12, my - m, m * 0.24, m * 2), paint);
      paint.setColor(Skia.Color('rgba(255,255,255,0.13)'));
      c.drawRRect(Skia.RRectXY(Skia.XYWHRect(x + pad, textTop + room * 0.3, cw * 0.62, w * 0.055), w * 0.03, w * 0.03), paint);
      paint.setColor(Skia.Color('rgba(255,255,255,0.08)'));
      c.drawRRect(Skia.RRectXY(Skia.XYWHRect(x + pad, textTop + room * 0.3 + w * 0.1, cw * 0.38, w * 0.045), w * 0.025, w * 0.025), paint);
      return;
    }
    // cover: the picture when it is here, else a coloured tile with the first letter
    c.save();
    c.clipRRect(coverShape, ClipOp.Intersect, true);
    if (cover) {
      const iw = cover.width();
      const ih = cover.height();
      const side = Math.min(iw, ih);
      c.drawImageRectOptions(cover, Skia.XYWHRect((iw - side) / 2, (ih - side) / 2, side, side), box, FilterMode.Linear, MipmapMode.None, paint);
    } else if (waiting) {
      paint.setColor(Skia.Color('rgba(255,255,255,0.07)'));
      c.drawRect(box, paint);
    } else {
      paint.setShader(Skia.Shader.MakeLinearGradient({ x: box.x, y: box.y }, { x: box.x + cw, y: box.y + cw }, [hsl(hue, 0.72, 0.58), hsl((hue + 48) % 360, 0.7, 0.34)], null, TileMode.Clamp));
      c.drawRect(box, paint);
      paint.setShader(null);
      const b = Skia.ParagraphBuilder.Make({ textAlign: TextAlign.Center, maxLines: 1 });
      b.pushStyle({ color: Skia.Color('rgba(255,255,255,0.93)'), fontSize: cw * 0.36, fontFamilies: FAMILIES, fontStyle: { weight: 800 } });
      b.addText((it.title.trim()[0] ?? '♪').toUpperCase());
      const pg = b.build();
      pg.layout(cw);
      pg.paint(c, box.x, box.y + cw / 2 - pg.getHeight() / 2);
    }
    c.restore();
    const titleSize = w * 0.088;
    const subSize = w * 0.07;
    const ty = textTop + Math.max(0, (room - titleSize * 1.25 - subSize * 1.3) / 2);
    text(c, it.title, x + pad, ty, cw, titleSize, 700, '#FFFFFF');
    if (it.kind === 'song') text(c, it.artist, x + pad, ty + titleSize * 1.28, cw, subSize, 500, 'rgba(255,255,255,0.6)');
    else {
      // 10/12 (Tyson: the pill tag looked generated): a playlist or album says so in the plain second line, where a
      // song has its artist
      text(c, it.listKind === 'album' ? 'Album' : 'Playlist', x + pad, ty + titleSize * 1.28, cw, subSize, 500, 'rgba(255,255,255,0.6)');
    }
  }
}
