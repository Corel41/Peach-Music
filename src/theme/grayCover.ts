// The cover in black and white, for the Minimal player (23/12, Tyson: always black and white, whatever the song).
// Drawn once per cover with Skia into a picture and shown as a plain image: a live colour filter is not available on
// iPhone in React Native, and a live Skia canvas goes missing while the player grows or shrinks (VectorIcon.tsx).
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { log } from '../data/applog';
import { thumbCandidates } from '../components/Cover';

const SIDE = 640;
const KEEP = 4; // data uris of ~100 KB each
const cache = new Map<string, string>();
// luminance, with a little more contrast than a flat grey
const C = 1.16;
const LIFT = -0.05;
const ROW = [0.2126 * C, 0.7152 * C, 0.0722 * C, 0, LIFT];
const GREY = [...ROW, ...ROW, ...ROW, 0, 0, 0, 1, 0];

async function draw(url: string, list: string[]): Promise<string | null> {
  const t0 = Date.now();
  const S = require('@shopify/react-native-skia') as typeof import('@shopify/react-native-skia');
  for (const uri of list) {
    try {
      const img = S.Skia.Image.MakeImageFromEncoded(await S.Skia.Data.fromURI(uri));
      const surf = img ? S.Skia.Surface.Make(SIDE, SIDE) : null;
      if (!img || !surf) continue;
      const paint = S.Skia.Paint();
      paint.setAntiAlias(true);
      paint.setColorFilter(S.Skia.ColorFilter.MakeMatrix(GREY));
      const w = img.width(), h = img.height(), side = Math.min(w, h);
      surf.getCanvas().drawImageRect(img, S.Skia.XYWHRect((w - side) / 2, (h - side) / 2, side, side), S.Skia.XYWHRect(0, 0, SIDE, SIDE), paint);
      surf.flush();
      const out = `data:image/jpeg;base64,${surf.makeImageSnapshot().encodeToBase64(S.ImageFormat.JPEG, 86)}`;
      cache.set(url, out);
      if (cache.size > KEEP) cache.delete(cache.keys().next().value as string);
      log('ui', `grayCover: cover drawn in black and white (${Date.now() - t0}ms, ${Math.round(out.length / 1024)} KB)`);
      return out;
    } catch {
      // the next link
    }
  }
  log('ui', `grayCover: no link of this cover could be read, the colour cover is shown (${Date.now() - t0}ms)`);
  return null;
}

// undefined = being drawn, null = could not be drawn (show the colour one). The web has a live filter instead
export function useGrayCover(url: string | undefined | null, local?: string | null): string | null | undefined {
  const [s, setS] = useState<{ url: string; uri: string | null } | null>(null);
  const hit = url ? cache.get(url) : null;
  useEffect(() => {
    if (!url || Platform.OS === 'web' || cache.has(url)) return;
    let alive = true;
    const id = setTimeout(() => {
      const net = thumbCandidates(url, SIDE);
      draw(url, local ? [local, ...net] : net).then((uri) => alive && setS({ url, uri }));
    }, 40);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [url, local]);
  if (!url || Platform.OS === 'web') return null;
  return hit ?? (s?.url === url ? s.uri : undefined);
}
