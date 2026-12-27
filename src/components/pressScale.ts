// How far the Tap around a thing is pressed (0..1) and how much it shrinks then (components/Tap.tsx provides it). A glass
// whose refraction is drawn elsewhere — the page's shared GlassLayer canvas, which does not shrink with the card — reads
// it and shrinks its picture by the same amount (glass/Lens.tsx). Its own file so Tap and the glass do not import each other.
import { createContext } from 'react';
import type { SharedValue } from 'react-native-reanimated';

export const PressScaleCtx = createContext<{ v: SharedValue<number>; shrink: number; sink?: boolean } | null>(null);
// Cartoon: how many points a pressed block goes down (sink = the Tap around it moves this way)
export const TOON_SINK = 4;
