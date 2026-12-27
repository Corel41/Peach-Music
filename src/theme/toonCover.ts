// Cartoon (22/12): a playlist card takes its colour from that playlist's cover (Tyson 21/12), as in the approved mocks.
// The cover's main hue is read once from a small copy (Skia, 24×24), turned into one friendly mid-bright colour, and
// remembered on the phone, so a list of covers costs nothing the next time it is opened.
import { useEffect, useState } from 'react';
import { kvGet, kvSet } from '../data/db';
import { thumbCandidates } from '../components/Cover';
import { pickHue } from './coverTint';
import { skinMode } from './skin';

export type ToonFace = { face: string; edge: string; ink: string; soft: string };

const toRgb = (h: number, s: number, l: number) => {
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => {
    const k = (n + h / 30) % 12;
    return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255);
  });
};
const hex = (c: number[]) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
const lum = (c: number[]) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// a nearly black-and-white cover has no hue of its own: a calm slate instead of a random colour
export function toonFace({ h, s }: { h: number; s: number }): ToonFace {
  const c = s < 0.12 ? toRgb(222, 0.2, 0.5) : (h > 48 && h < 175 ? toRgb(h, 0.5, 0.47) : toRgb(h, 0.62, 0.57));
  const dark = lum(c) > 0.42; // yellow, lime, cyan: dark words
  return { face: hex(c), edge: hex(c.map((v) => Math.round(v * 0.78))), ink: dark ? '#33290C' : '#FFFFFF', soft: dark ? 'rgba(51,41,12,0.72)' : 'rgba(255,255,255,0.86)' };
}
export const TOON_PLAIN = toonFace({ h: 222, s: 0 });
export const TOON_LIKED = toonFace({ h: 340, s: 1 }); // Liked Songs: the pink heart of the mock

const mem = new Map<string, ToonFace>();
const jobs = new Map<string, Promise<ToonFace | null>>();
let line: Promise<unknown> = Promise.resolve(); // one cover at a time: opening Library must not decode twenty at once

function read(url: string): Promise<ToonFace | null> {
  let job = jobs.get(url);
  if (!job) {
    job = line.then(async () => {
      try {
        const S = require('@shopify/react-native-skia') as typeof import('@shopify/react-native-skia');
        const small = thumbCandidates(url, 96)[0] ?? url;
        const data = await S.Skia.Data.fromURI(small).catch(() => S.Skia.Data.fromURI(url));
        const img = S.Skia.Image.MakeImageFromEncoded(data);
        const surf = img && S.Skia.Surface.Make(24, 24);
        if (!img || !surf) return null;
        surf.getCanvas().drawImageRect(img, S.Skia.XYWHRect(0, 0, img.width(), img.height()), S.Skia.XYWHRect(0, 0, 24, 24), S.Skia.Paint());
        surf.flush();
        const px = surf.makeImageSnapshot().readPixels(0, 0, { width: 24, height: 24, colorType: S.ColorType.RGBA_8888, alphaType: S.AlphaType.Unpremul });
        if (!px) return null;
        const hue = pickHue(px instanceof Uint8Array ? px : Uint8Array.from(px, (v) => Math.round(v * 255)));
        const face = toonFace(hue);
        mem.set(url, face);
        kvSet(`toonface:${url}`, hue);
        return face;
      } catch {
        return null; // offline or a broken picture: the plain slate card, asked again next time
      } finally {
        jobs.delete(url);
      }
    });
    jobs.set(url, job);
    line = job;
  }
  return job;
}

// The card colours for a cover; null outside the Cartoon style. liked: the Liked Songs card
export function useToonFace(url: string | undefined, liked = false): ToonFace | null {
  const on = skinMode.id === 'cartoon';
  const known = () => {
    if (!on || liked || !url) return null;
    const hit = mem.get(url);
    if (hit) return hit;
    const kept = kvGet<{ h: number; s: number }>(`toonface:${url}`);
    if (!kept) return null;
    const face = toonFace(kept);
    mem.set(url, face);
    return face;
  };
  const [got, setGot] = useState<{ url?: string; face: ToonFace | null }>(() => ({ url, face: known() }));
  useEffect(() => {
    if (!on || liked || !url) return;
    const now = known();
    if (now) return setGot({ url, face: now });
    let live = true;
    read(url).then((face) => live && setGot({ url, face }));
    return () => {
      live = false;
    };
  }, [url, on, liked]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!on) return null;
  if (liked) return TOON_LIKED;
  return (got.url === url ? got.face : null) ?? TOON_PLAIN;
}
