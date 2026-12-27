// Avatar frames (08/12): decorative frames around the avatar, like Discord's avatar decorations — ONE transparent
// picture laid over the avatar, nothing drawn in code, so a frame costs one small image wherever an avatar shows.
// The pictures are 3D renders on a square canvas 1.6x the avatar's width (the avatar is the middle 62.5 %); the
// premium ones are denser and spill further, on a canvas 1.8x the avatar's width.
// 08/12: the first four frames are free for everyone. Premium sets (an avatar frame + a frame round the profile
// card) will be bought; the shop is not built yet, so on the test builds every frame can be worn by everyone.
// The choice is kept on this phone (other people do not see it yet — that needs a column on the server).
import { useSyncExternalStore } from 'react';
import { kvGet, kvSet } from './db';
import { IS_LAB } from './variant';

// 12/12 (Tyson): frames stay out of the stable app for v1.4.0 (no shop yet, and they are not finished for every style).
// Off = nobody wears one and the pickers are not shown; the choice saved on the phone is kept for later.
export const FRAMES_ON = IS_LAB;
import { WHITE_ROSE_CARD, WHITE_ROSE_LAYERS, type LayeredCard, type LayeredFrame } from './frameLayers';

export type FrameId = 'rose_ribbon' | 'midnight_butterfly' | 'golden_laurel' | 'sakura_breeze' | 'christmas' | 'white_rose';
export const FREE_FRAMES: FrameId[] = ['rose_ribbon', 'midnight_butterfly', 'golden_laurel', 'sakura_breeze'];
export const PREMIUM_FRAMES: FrameId[] = ['christmas', 'white_rose'];
export const FRAME_IDS: FrameId[] = [...PREMIUM_FRAMES, ...FREE_FRAMES];
export const isPremiumFrame = (id: FrameId | null | undefined) => !!id && PREMIUM_FRAMES.includes(id);
// frame picture width / avatar width
export const frameScale = (id: FrameId) => (isPremiumFrame(id) ? 1.8 : 1.6);

/* eslint-disable @typescript-eslint/no-require-imports */
const IMG: Record<FrameId, { s: number; l: number }> = {
  christmas: { s: require('../../assets/frames/christmas_216.webp'), l: require('../../assets/frames/christmas_486.webp') },
  white_rose: { s: require('../../assets/frames/white_rose_216.webp'), l: require('../../assets/frames/white_rose_486.webp') },
  rose_ribbon: { s: require('../../assets/frames/rose_ribbon_192.webp'), l: require('../../assets/frames/rose_ribbon_432.webp') },
  midnight_butterfly: { s: require('../../assets/frames/midnight_butterfly_192.webp'), l: require('../../assets/frames/midnight_butterfly_432.webp') },
  golden_laurel: { s: require('../../assets/frames/golden_laurel_192.webp'), l: require('../../assets/frames/golden_laurel_432.webp') },
  sakura_breeze: { s: require('../../assets/frames/sakura_breeze_192.webp'), l: require('../../assets/frames/sakura_breeze_432.webp') },
};
export const FX_SPRITES = {
  star: require('../../assets/frames/fx_star.png'),
  glow: require('../../assets/frames/fx_glow.png'),
  petal: require('../../assets/frames/fx_petal.png'),
  butterfly: require('../../assets/frames/fx_butterfly.webp'),
  sleigh: require('../../assets/frames/fx_sleigh.webp'), // 8 frames, one gallop, 2:1
};
// The frame round the profile card that comes with a premium set: one render cut in three bands — the top and bottom
// ones hold every ornament and keep their size, the middle one is only the two plain rails and stretches with the card.
// Numbers are in pixels of that render: the whole canvas, the card's own box inside it, and the two band heights.
// A part that hangs and swings (09/12): its own small picture, left out of the base picture. Numbers are pixels of the
// render it was cut from: box = left, top, width, height; pivot = the point it hangs from. amp = degrees to each side,
// cycles = swings per turn of the clock that drives it, phase = where in the swing it starts (0..1).
export type Swing = { src: number; box: [number, number, number, number]; pivot: [number, number]; amp: number; cycles: number; phase: number };
// swings sit in the top band. lights: the garland's bulbs in the bottom band (pixels from that band's left and top), which glow in turn.
export type CardFrame = { top: number; mid: number; bottom: number; w: number; h: number; cardW: number; padY: number; topH: number; bottomH: number; snow?: boolean; sleigh?: boolean; swings?: Swing[]; lights?: [number, number][]; notch?: { w: number; h: number; r: number } };
// notch (09/12): the frame's rail steps round the notch cut from the profile card's bottom-right corner — its width, height
// and corner radius in pixels of the render. The card cuts its notch to these (scaled to its width), so the two always meet.
export const CARD_FRAMES: Partial<Record<FrameId, CardFrame>> = {
  christmas: {
    top: require('../../assets/frames/christmas_card_top.webp'),
    mid: require('../../assets/frames/christmas_card_mid.webp'),
    bottom: require('../../assets/frames/christmas_card_bottom.webp'),
    w: 759, h: 962, cardW: 759 * (4.98 / 5.68), padY: 962 * (0.6 / 7.2), topH: 347, bottomH: 367,
    notch: { w: 363.8, h: 111.3, r: 40.8 },
    snow: true,
    sleigh: true,
    // the stocking swings slowly on its loop, the two bells under the bow ring against each other
    swings: [
      { src: require('../../assets/frames/christmas_card_sock.webp'), box: [537, 46, 200, 187], pivot: [730.1, 54.8], amp: 3.2, cycles: 4, phase: 0 },
      { src: require('../../assets/frames/christmas_card_bell0.webp'), box: [45, 124, 48, 56], pivot: [79.8, 125.6], amp: 7, cycles: 6, phase: 0.1 },
      { src: require('../../assets/frames/christmas_card_bell1.webp'), box: [91, 124, 49, 56], pivot: [104.6, 125.6], amp: 7, cycles: 6, phase: 0.45 },
    ],
    lights: [[113.6, 265.5], [152.3, 305.5], [191.1, 265.5], [229.8, 305.5], [268.6, 265.5], [377.9, 159.5], [416.6, 148.8], [455.4, 159.5], [494.1, 148.8], [532.9, 159.5], [571.6, 148.8], [610.4, 159.5], [649.1, 148.8]],
  },
};
// The same for avatar frames, in pixels of the 640 px render. Only on avatars over 56 pt, where the large picture is used:
// that picture leaves these parts out; the small one still has them painted in.
export const FRAME_SWINGS: Partial<Record<FrameId, { size: number; swings: Swing[] }>> = {
  christmas: {
    size: 640,
    swings: [
      { src: require('../../assets/frames/christmas_bell0.webp'), box: [265, 546, 55, 64], pivot: [305.8, 546.7], amp: 7, cycles: 2, phase: 0.1 },
      { src: require('../../assets/frames/christmas_bell1.webp'), box: [319, 545, 55, 65], pivot: [334.2, 546.7], amp: 7, cycles: 2, phase: 0.45 },
    ],
  },
};
/* eslint-enable @typescript-eslint/no-require-imports */

// The animated layer of each frame (components/AvatarFrame.tsx runs it). Places are given the way the 3D scenes are
// built: a = angle in degrees (0 = right, 90 = top), R = distance from the centre in avatar radii, s = size in radii.
export type FrameFx = {
  tint?: string; // sparkle colour
  glow?: string; // gem glow colour
  twinkles?: { a: number; R: number; s: number }[];
  pulses?: { a: number; R: number; s: number }[];
  petals?: { x: number; phase: number; s: number }[];
  butterflies?: { a: number; R: number; s: number; rot: number }[]; // s = sprite width
  flakes?: { x: number; phase: number; s: number }[]; // snow falling through the frame (soft white dots)
  sleigh?: { a: number; R: number; s: number }; // the reindeer sleigh galloping in place; s = sprite width
};
// Frames whose parts sway (09/12): on a large avatar the still picture is replaced by its layers (data/frameLayers.ts),
// each swinging on its own point, and loose petals drift down inside the avatar. Small avatars keep the still picture.
export const LAYERED_FRAMES: Partial<Record<FrameId, LayeredFrame>> = { white_rose: WHITE_ROSE_LAYERS };
// …and the card frame that goes with it: two corner sprays drawn in the same layers (components/CardFrame.tsx)
export const LAYERED_CARDS: Partial<Record<FrameId, LayeredCard>> = { white_rose: WHITE_ROSE_CARD };
export const hasCardFrame = (id: FrameId | null | undefined) => !!id && (!!CARD_FRAMES[id] || !!LAYERED_CARDS[id]);
export const FRAME_FX: Record<FrameId, FrameFx> = {
  white_rose: {}, // all its motion is in its layers
  christmas: {
    tint: '#FFE9A8', // the garland's lights
    twinkles: [{ a: 100, R: 1.24, s: 0.07 }, { a: 142, R: 1.02, s: 0.06 }, { a: 198, R: 1.24, s: 0.07 }, { a: 240, R: 1.02, s: 0.06 }, { a: 300, R: 1.24, s: 0.07 }, { a: 338, R: 1.02, s: 0.06 }, { a: 12, R: 1.24, s: 0.07 }, { a: 20, R: 1.56, s: 0.08 }],
    flakes: [{ x: -1.3, phase: 0, s: 0.05 }, { x: -0.5, phase: 0.42, s: 0.04 }, { x: 0.4, phase: 0.76, s: 0.045 }, { x: 1.2, phase: 0.22, s: 0.04 }, { x: 0.85, phase: 0.6, s: 0.035 }],
    sleigh: { a: 133, R: 2.05, s: 2.1 },
  },
  rose_ribbon: {
    tint: '#FFD9EA',
    glow: '#FF6FA3',
    pulses: [{ a: 270, R: 1.1, s: 0.62 }, { a: 90, R: 1.12, s: 0.46 }, { a: 135, R: 1.1, s: 0.36 }, { a: 45, R: 1.1, s: 0.36 }],
    twinkles: [{ a: 70, R: 1.32, s: 0.09 }, { a: 110, R: 1.34, s: 0.06 }, { a: 205, R: 1.33, s: 0.08 }, { a: 332, R: 1.34, s: 0.09 }, { a: 0, R: 1.3, s: 0.05 }, { a: 180, R: 1.3, s: 0.05 }],
  },
  midnight_butterfly: {
    tint: '#EAE6FF',
    twinkles: [{ a: 80, R: 1.27, s: 0.1 }, { a: 160, R: 1.2, s: 0.13 }, { a: 190, R: 1.3, s: 0.07 }, { a: 275, R: 1.26, s: 0.08 }, { a: 350, R: 1.28, s: 0.11 }, { a: 20, R: 1.33, s: 0.06 }],
    butterflies: [{ a: 48, R: 1.14, s: 1.25, rot: 28 }, { a: 118, R: 1.22, s: 0.68, rot: -24 }],
  },
  golden_laurel: {
    tint: '#FFF0B8',
    glow: '#FF4257',
    pulses: [{ a: 90, R: 1.19, s: 0.3 }],
    // one after another round the wreath: reads as a glint travelling over the leaves
    twinkles: [{ a: 300, R: 1.14, s: 0.08 }, { a: 340, R: 1.15, s: 0.08 }, { a: 20, R: 1.15, s: 0.08 }, { a: 60, R: 1.14, s: 0.08 }, { a: 120, R: 1.14, s: 0.08 }, { a: 160, R: 1.15, s: 0.08 }, { a: 200, R: 1.15, s: 0.08 }, { a: 240, R: 1.14, s: 0.08 }],
  },
  sakura_breeze: {
    tint: '#FFE3EC',
    petals: [{ x: -1.2, phase: 0, s: 0.055 }, { x: -0.45, phase: 0.37, s: 0.045 }, { x: 0.35, phase: 0.71, s: 0.05 }, { x: 1.15, phase: 0.2, s: 0.045 }, { x: 0.8, phase: 0.55, s: 0.04 }, { x: -0.9, phase: 0.85, s: 0.04 }],
    twinkles: [{ a: 100, R: 1.3, s: 0.05 }, { a: 320, R: 1.3, s: 0.05 }],
  },
};
// avatarSize in points: the small picture is enough up to a 40 pt avatar at 3x
export const usesLargeFrame = (avatarSize: number) => avatarSize > 56;
export const frameImage = (id: FrameId, avatarSize: number) => (usesLargeFrame(avatarSize) ? IMG[id].l : IMG[id].s);

const KEY = 'avatar.frame';
let current: FrameId | null = (() => {
  const v = kvGet<string>(KEY);
  return FRAME_IDS.includes(v as FrameId) ? (v as FrameId) : null;
})();
const subs = new Set<() => void>();
export function wearFrame(id: FrameId | null) {
  current = id;
  kvSet(KEY, id);
  subs.forEach((f) => f());
}
export function useFrame(): FrameId | null {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => (FRAMES_ON ? current : null)
  );
}

// Who owns what. The four first frames are free. Premium sets will be bought (kv 'frames.owned' is where a purchase
// will land); until the shop exists the test builds let everyone wear them, so they can be tried on real phones.
const K_OWNED = 'frames.owned';
const PREMIUM_OPEN = true; // TODO(shop): false once frames can be bought
export function ownedFrames(): FrameId[] {
  if (!FRAMES_ON) return [];
  if (PREMIUM_OPEN) return FRAME_IDS;
  const bought = kvGet<string[]>(K_OWNED) ?? [];
  return FRAME_IDS.filter((id) => !isPremiumFrame(id) || bought.includes(id));
}
