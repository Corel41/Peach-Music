// The colours and shapes of the tape deck (Audio mode, 23/12) in each style. One layout, five skins:
//   Default / glass  cream keys on a dark warm body, whatever the cover's colour
//   Dot              raised black keys, a lamp that turns red, lines made of dots
//   Material         tonal keys that turn into a filled pill
//   Pop              ink outlines; a key sinks into its hard shadow
//   Cartoon          chubby keys with a thick lower lip
import type { TextStyle, ViewStyle } from 'react-native';
import type { Theme } from '../../theme/types';
import type { Palette } from '../../theme/presets';
import { popMode } from '../../theme/pop';
import { skinMode } from '../../theme/skin';

export interface DeckLook {
  id: 'default' | 'dot' | 'material' | 'pop' | 'cartoon' | 'minimal';
  sheet: ViewStyle;
  ink: string; // text on the sheet
  screen: ViewStyle;
  screenBg: string;
  on: string; // text on the screen
  soft: string;
  line: string; // the curve, the picked underline
  lineW: number;
  dotted: boolean;
  dot: { r: number; fill: string; stroke?: string; sw?: number };
  grid: string;
  rail: string;
  railW: number;
  knob: string;
  knobInk: string;
  knobEdge?: string;
  tick: string;
  tickBig: string;
  needle: string;
  bold: TextStyle['fontWeight'];
  tray: ViewStyle; // around the keys
  key: (on: boolean, i: number, n: number) => ViewStyle;
  keyFace?: (on: boolean) => [string, string]; // top and bottom of the key's face
  keyInk: (on: boolean) => string;
  lamp: (on: boolean, lit: boolean) => ViewStyle;
  side?: { bg: string; bgOn: string; ink: string; inkOn: string }; // Crossfade and Sleep, where the keys' own look does not fit a flat button
  tape: { shell: string; raised: string; metal: string; label: string; stripes: [string, string, string]; ink: string; pack: string; edge?: string };
  sea: { swells: [string, string, string, string]; deep: string; foam: string; phones: string; edge?: string };
}

const hsl = (h: number, s: number, l: number) => {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
};
const hueOf = (hex: string | undefined): number | null => {
  if (!hex || !/^#[0-9a-f]{6}/i.test(hex)) return null;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const hi = Math.max(r, g, b);
  const d = hi - Math.min(r, g, b);
  if (d < 0.08) return null; // a grey has no hue of its own
  const h = hi === r ? ((g - b) / d) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};
const bar = (w = 24, h = 4): ViewStyle => ({ width: w, height: h, borderRadius: h / 2 });

export function deckLook(C: Palette, style: Theme['style']): DeckLook {
  const L = skinMode.look;
  const dark = skinMode.dark;
  if (popMode.on) {
    const ink = '#111111';
    const hot = C.accent.toUpperCase() === '#FF7A59' ? '#FFD23F' : '#FF7A59';
    const edge: ViewStyle = { borderWidth: 2.5, borderColor: ink };
    return {
      id: 'pop', ink, on: ink, soft: 'rgba(17,17,17,0.72)', bold: '700',
      sheet: { ...edge, backgroundColor: '#FFFFFF', borderRadius: 24, boxShadow: `5px 5px 0px ${ink}` },
      screen: { ...edge, borderRadius: 16 }, screenBg: C.accent,
      line: ink, lineW: 3.5, dotted: false, dot: { r: 8, fill: '#FFFFFF', stroke: ink, sw: 2.5 },
      grid: 'rgba(17,17,17,0.16)', rail: 'rgba(17,17,17,0.2)', railW: 4, knob: '#FFFFFF', knobInk: ink, knobEdge: ink,
      tick: 'rgba(17,17,17,0.5)', tickBig: ink, needle: '#E2401B',
      tray: { gap: 8, paddingRight: 4, paddingBottom: 4 },
      key: (on) => ({ ...edge, height: 80, borderRadius: 14, backgroundColor: on ? hot : '#FFFFFF', boxShadow: on ? undefined : `4px 4px 0px ${ink}`, transform: on ? [{ translateX: 4 }, { translateY: 4 }] : [] }),
      keyInk: () => ink,
      lamp: (_, lit) => ({ ...bar(), backgroundColor: ink, opacity: lit ? 1 : 0.18 }),
      tape: { shell: '#A98BF5', raised: '#8463DE', metal: ink, label: '#FFFFFF', stripes: ['#FFD23F', '#FF7A59', '#FF9BD0'], ink, pack: '#5A3AA8', edge: ink },
      sea: { swells: ['#BDE3FB', '#7CC8F8', '#45A5E6', '#1F7FC4'], deep: '#0B3560', foam: '#FFFFFF', phones: '#FFD23F', edge: ink },
    };
  }
  if (style === 'dot') {
    const T = C.text;
    return {
      id: 'dot', ink: T, on: T, soft: dark ? '#9A9A94' : '#62625E', bold: '700',
      sheet: { backgroundColor: L.float, borderRadius: 34, boxShadow: L.floatShadow },
      screen: { borderRadius: 16, boxShadow: L.dnShadow }, screenBg: L.dn,
      line: T, lineW: 5, dotted: true, dot: { r: 6, fill: T },
      grid: dark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.09)', rail: dark ? '#262626' : '#C6C6C2', railW: 4, knob: T, knobInk: C.bg,
      tick: dark ? '#5C5C58' : '#A8A8A3', tickBig: T, needle: '#FF453A',
      tray: { gap: 8 },
      key: (on) => ({ height: 88, borderRadius: 18, backgroundColor: on ? (dark ? '#343434' : '#E3E3DF') : dark ? '#1F1F1F' : L.up, boxShadow: on ? L.dnShadow : L.upShadow, transform: on ? [{ translateY: 3 }] : [] }),
      keyInk: () => T,
      side: { bg: dark ? '#2C2C2C' : '#EAEAE6', bgOn: T, ink: T, inkOn: C.bg },
      lamp: (_, lit) => ({ width: 8, height: 8, borderRadius: 4, backgroundColor: lit ? '#FF453A' : dark ? '#050505' : '#CFCFCB' }),
      tape: { shell: dark ? '#1D1D1D' : '#2B2B2B', raised: dark ? '#333333' : '#414141', metal: '#6A6A66', label: '#F2F2EE', stripes: ['#C9C9C4', '#8C8C87', '#FF453A'], ink: '#0A0A0A', pack: '#575754' },
      sea: dark
        ? { swells: ['#5B5B58', '#40403E', '#2B2B2A', '#1C1C1B'], deep: '#000000', foam: '#F2F2EE', phones: '#F2F2EE' }
        : { swells: ['#8F8F8B', '#6B6B67', '#4A4A47', '#333331'], deep: '#0A0A0A', foam: '#FFFFFF', phones: '#FFFFFF' },
    };
  }
  // Minimal: one grey sheet, darker grey keys, ink for what is on; no colour and no shadow
  if (style === 'minimal') {
    const T = C.text;
    return {
      id: 'minimal', ink: T, on: T, soft: C.textSecondary, bold: '600',
      sheet: { backgroundColor: L.up, borderRadius: 34 },
      screen: { borderRadius: 18 }, screenBg: dark ? '#0D0D0D' : '#DEDEDE',
      line: T, lineW: 4, dotted: false, dot: { r: 7, fill: T },
      grid: dark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.09)', rail: L.tonal, railW: 4, knob: T, knobInk: C.bg,
      tick: dark ? '#5C5C5C' : '#A8A8A8', tickBig: T, needle: T,
      tray: { gap: 6 },
      key: (on) => ({ height: 88, borderRadius: 18, backgroundColor: on ? T : L.tonal }),
      keyInk: (on) => (on ? C.bg : T),
      lamp: (on, lit) => ({ ...bar(), backgroundColor: on ? C.bg : T, opacity: lit ? 1 : 0.25 }),
      tape: { shell: dark ? '#1D1D1D' : '#2B2B2B', raised: dark ? '#333333' : '#414141', metal: '#6A6A6A', label: '#F2F2F2', stripes: ['#C9C9C9', '#8C8C8C', '#5A5A5A'], ink: '#0A0A0A', pack: '#575757' },
      sea: dark
        ? { swells: ['#5B5B5B', '#404040', '#2B2B2B', '#1C1C1C'], deep: '#000000', foam: '#F2F2F2', phones: '#F2F2F2' }
        : { swells: ['#8F8F8F', '#6B6B6B', '#4A4A4A', '#333333'], deep: '#0A0A0A', foam: '#FFFFFF', phones: '#FFFFFF' },
    };
  }
  if (style === 'material') {
    const h = hueOf(C.accent) ?? 262;
    return {
      id: 'material', ink: C.text, on: C.text, soft: C.textSecondary, bold: '600',
      sheet: { backgroundColor: L.up, borderRadius: 28, boxShadow: L.floatShadow },
      screen: { borderRadius: 24 }, screenBg: L.float,
      line: C.accent, lineW: 5, dotted: false, dot: { r: 9, fill: C.accent },
      grid: dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.09)', rail: C.border, railW: 8, knob: C.accent, knobInk: C.onAccent,
      tick: C.border, tickBig: C.textSecondary, needle: C.accent,
      tray: { gap: 6 },
      key: (on) => ({ height: 88, borderRadius: on ? 32 : 16, backgroundColor: on ? C.accent : L.tonal }),
      keyInk: (on) => (on ? C.onAccent : C.text),
      lamp: (on, lit) => ({ ...bar(), backgroundColor: on ? C.onAccent : C.text, opacity: lit ? 1 : on ? 0.4 : 0.2 }),
      tape: { shell: hsl(h, 0.35, 0.48), raised: hsl(h, 0.36, 0.61), metal: hsl(h, 0.7, 0.87), label: hsl(h, 0.4, 0.96), stripes: [hsl(h, 0.8, 0.87), hsl(h, 0.5, 0.68), hsl((h + 60) % 360, 0.25, 0.46)], ink: hsl(h, 0.1, 0.12), pack: hsl(h, 0.36, 0.28) },
      sea: { swells: [hsl(h, 0.75, 0.84), hsl(h, 0.55, 0.7), hsl(h, 0.42, 0.58), hsl(h, 0.35, 0.48)], deep: hsl(h, 0.8, 0.14), foam: '#FFFFFF', phones: hsl((h + 60) % 360, 0.9, 0.92) },
    };
  }
  if (style === 'cartoon') {
    const h = hueOf(C.accent) ?? 250;
    const face = dark ? hsl(h, 0.3, 0.32) : hsl(h, 0.74, 0.95);
    const lip = dark ? hsl(h, 0.35, 0.22) : hsl(h, 0.68, 0.87);
    return {
      id: 'cartoon', ink: C.text, on: C.text, soft: dark ? C.textSecondary : '#676D80', bold: '900',
      sheet: { backgroundColor: C.card, borderRadius: 30, boxShadow: L.upShadow },
      screen: { borderRadius: 22, boxShadow: L.dnShadow }, screenBg: L.dn,
      line: C.accent, lineW: 6, dotted: false, dot: { r: 10, fill: C.accent, stroke: '#FFFFFF', sw: 4 },
      grid: dark ? 'rgba(255,255,255,0.1)' : 'rgba(60,70,100,0.12)', rail: C.border, railW: 9, knob: '#FFFFFF', knobInk: C.accent, knobEdge: C.accent,
      tick: dark ? '#56608C' : '#B6C0D3', tickBig: C.textSecondary, needle: '#FF5D8F',
      tray: { gap: 7, paddingBottom: 6 },
      key: (on) => ({ height: 88, borderRadius: 18, backgroundColor: on ? C.accent : face, boxShadow: on ? `0px 2px 0px ${hsl(h, 0.45, 0.45)}` : `0px 6px 0px ${lip}`, transform: on ? [{ translateY: 4 }] : [] }),
      keyInk: (on) => (on ? '#FFFFFF' : dark ? '#FFFFFF' : hsl(h, 0.4, 0.38)),
      lamp: (on, lit) => ({ ...bar(24, 6), backgroundColor: lit ? '#FFE07A' : on ? 'rgba(255,255,255,0.4)' : lip }),
      tape: { shell: '#8F7BF2', raised: '#7561DC', metal: '#DCD4FF', label: '#FFF8EC', stripes: ['#FFB23F', '#FF5D8F', '#3FA9FF'], ink: '#3B3440', pack: '#4A3AA0' },
      sea: { swells: ['#BFE6FF', '#7FCBFF', '#3FA9FF', '#2489DE'], deep: '#0E3E7A', foam: '#FFFFFF', phones: '#FFE07A' },
    };
  }
  // Default and glass
  const h = 44;
  return {
    id: 'default', ink: hsl(h, 0.6, 0.92), on: hsl(h, 1, 0.91), soft: hsl(h, 0.26, 0.64), bold: '600',
    sheet: { backgroundColor: hsl(h, 0.18, 0.125), borderRadius: 36 },
    screen: { borderRadius: 16, boxShadow: 'inset 0px 2px 6px rgba(0,0,0,0.6)' }, screenBg: hsl(h, 0.28, 0.06),
    line: hsl(h, 0.84, 0.64), lineW: 3, dotted: false, dot: { r: 8, fill: hsl(h, 0.84, 0.64) },
    grid: 'rgba(255,255,255,0.1)', rail: hsl(h, 0.28, 0.16), railW: 4, knob: hsl(h, 0.45, 0.84), knobInk: hsl(h, 0.18, 0.125),
    tick: hsl(h, 0.18, 0.47), tickBig: hsl(h, 0.4, 0.75), needle: '#E4572E',
    tray: { gap: 3, borderRadius: 18, backgroundColor: hsl(h, 0.33, 0.047), paddingHorizontal: 3, paddingTop: 3, paddingBottom: 8 },
    key: (on, i, n) => ({ height: 88, borderRadius: 6, ...(i === 0 ? { borderTopLeftRadius: 15, borderBottomLeftRadius: 15 } : i === n - 1 ? { borderTopRightRadius: 15, borderBottomRightRadius: 15 } : null), boxShadow: on ? 'inset 0px 2px 3px rgba(0,0,0,0.3)' : `0px 5px 0px ${hsl(h, 0.21, 0.53)}`, transform: on ? [{ translateY: 4 }] : [] }),
    keyFace: (on) => (on ? [hsl(h, 0.28, 0.705), hsl(h, 0.33, 0.77)] : [hsl(h, 0.5, 0.875), hsl(h, 0.34, 0.752)]),
    keyInk: () => hsl(h, 0.18, 0.125),
    lamp: (_, lit) => ({ ...bar(), backgroundColor: lit ? '#D9431B' : 'rgba(38,35,26,0.25)' }),
    side: { bg: hsl(h, 0.2, 0.19), bgOn: hsl(h, 1, 0.91), ink: hsl(h, 0.6, 0.92), inkOn: hsl(h, 0.18, 0.125) },
    tape: { shell: hsl(h, 0.24, 0.187), raised: hsl(h, 0.23, 0.276), metal: hsl(h, 0.18, 0.47), label: hsl(h, 0.53, 0.866), stripes: ['#D98E32', '#B4502F', '#3F5A55'], ink: '#26231A', pack: '#5A3D22' },
    sea: { swells: ['#6FA39A', '#3F7C77', '#2B5F60', '#1D494E'], deep: '#071619', foam: '#E3F1E6', phones: '#F3D9A0' },
  };
}
