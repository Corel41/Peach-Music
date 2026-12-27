import { argbFromHex, hexFromArgb, Hct, MaterialDynamicColors as M, SchemeTonalSpot } from '@material/material-color-utilities';
import type { Palette } from './presets';

// Dot and Material (11/12): two flat styles next to Glass and Pop. No background photo, no blur, no refraction — every
// surface is a solid colour, so nothing is redrawn while a page scrolls.
//   Dot       monochrome, one red accent; depth from raised (light top edge + soft shadow) and recessed (inner shadow) surfaces
//   Material  tonal surfaces generated from the user's button colour with Google's colour algorithm (Material 3)
// Like Pop, the look is kept in a plain object for the fills and shadow helpers that are not components.
// Cartoon (22/12): chunky white cards with a thick bottom edge, snow lying on their tops, Nunito, snow falling behind
// Haze (23/12): the app's default. Flat cards on a plain page; only what floats is blurred (kit/HazeFill.tsx)
// Minimal (23/12): white or black, one grey for whatever is chosen, no cards, no shadows, no blur; pictures lose their
// colour (kit/Img.tsx). Made to go with the Minimal player
export type SkinId = 'dot' | 'material' | 'cartoon' | 'haze' | 'minimal';
export const isSkin = (s: string | undefined): s is SkinId => s === 'dot' || s === 'material' || s === 'cartoon' || s === 'haze' || s === 'minimal';
export const isHaze = () => skinMode.id === 'haze';
// the styles whose chrome is a solid block (their buttons on it are filled); Haze keeps bare icons on its blur
export const solidChrome = () => !!skinMode.id && skinMode.id !== 'haze';
export const isMinimal = () => skinMode.id === 'minimal';
// Coloured boxes in Minimal. likedBox: Liked Songs and Downloaded, everywhere else their own colour with a white icon.
// mono: a person's or a cover's own colour as the grey of the same lightness
export const greyTile = (bg: string, fg = '#FFFFFF'): [string, string] => (isMinimal() ? [skinMode.look.tonal, skinMode.dark ? '#FFFFFF' : '#111111'] : [bg, fg]);
export const mono = <T extends string | undefined>(c: T): T | string => {
  if (!c || !isMinimal() || !/^#[0-9a-f]{6}/i.test(c)) return c;
  const l = Math.round(parseInt(c.slice(1, 3), 16) * 0.299 + parseInt(c.slice(3, 5), 16) * 0.587 + parseInt(c.slice(5, 7), 16) * 0.114).toString(16).padStart(2, '0');
  return `#${l}${l}${l}`;
};
export const isToon = () => skinMode.id === 'cartoon';

export interface SkinLook {
  lip?: string; // Cartoon: the thick lower edge of a plain card
  up: string; // raised surface: cards, buttons, rows
  upShadow?: string;
  dn: string; // recessed surface: fields, switch tracks, wells
  dnShadow?: string;
  float: string; // floating chrome: dock, mini player
  floatShadow: string;
  onImage: string; // a control lying on a photo
  well: string; // the chosen tab in the dock: pressed in (Dot) or tinted with the accent (Material)
  wellShadow?: string;
  panelDark: string; // a sheet that is always dark whatever the theme (Queue, sound): solid, not see-through
  tint: string; // a card that leads the page (Home's greeting): the accent's container colour in Material
  tonal: string; // a secondary button
  knob: string; // the chosen side of a switch: a raised knob in the track (Dot) or the tonal fill (Material)
  knobShadow?: string;
}
export const skinMode: { id: SkinId | null; dark: boolean; look: SkinLook } = {
  id: null,
  dark: false,
  look: { up: '#FFFFFF', dn: '#E0E0E0', float: '#FFFFFF', floatShadow: '', onImage: 'rgba(0,0,0,0.4)', well: '#E0E0E0', knob: '#FFFFFF', tint: '#FFFFFF', tonal: '#FFFFFF', panelDark: '#161616' },
};

const DOT_LIGHT: Palette = {
  bg: '#ECECEA',
  surface: '#FBFBFA',
  card: '#FBFBFA',
  text: '#0E0E0E',
  textSecondary: '#6F6F6A',
  accent: '#0E0E0E',
  accentText: '#D42E24',
  onAccent: '#F4F4F2',
  border: '#D4D4D0',
  skeleton: 'rgba(14,14,14,0.08)',
  glass: '#FBFBFA',
  glassRgb: '251,251,250',
  glassTint: 'light',
  statusBar: 'dark-content',
  switchOff: '#DFDFDC',
};
const DOT_DARK: Palette = {
  bg: '#0A0A0A',
  surface: '#1A1A1A',
  card: '#1A1A1A',
  text: '#F2F2EE',
  textSecondary: '#8C8C87',
  accent: '#F2F2EE',
  accentText: '#FF453A',
  onAccent: '#0A0A0A',
  border: '#262626',
  skeleton: 'rgba(242,242,238,0.08)',
  glass: '#1A1A1A',
  glassRgb: '26,26,26',
  glassTint: 'dark',
  statusBar: 'light-content',
  switchOff: '#030303',
};
const DOT_LOOK_LIGHT: SkinLook = {
  up: '#FBFBFA',
  upShadow: 'inset 0px 1px 0px #FFFFFF, 0px 1px 2px rgba(0,0,0,0.07), 0px 8px 16px rgba(0,0,0,0.09)',
  dn: '#DFDFDC',
  dnShadow: 'inset 0px 2px 5px rgba(0,0,0,0.14), inset 0px -1px 0px rgba(255,255,255,0.9)',
  float: '#FBFBFA',
  floatShadow: 'inset 0px 1px 0px #FFFFFF, 0px 1px 2px rgba(0,0,0,0.07), 0px 12px 26px rgba(0,0,0,0.16)',
  onImage: 'rgba(0,0,0,0.4)',
  panelDark: '#161616',
  tint: '#FBFBFA',
  tonal: '#FBFBFA',
  knob: '#FBFBFA',
  knobShadow: 'inset 0px 1px 0px #FFFFFF, 0px 1px 2px rgba(0,0,0,0.10), 0px 3px 8px rgba(0,0,0,0.10)',
  well: '#DFDFDC',
  wellShadow: 'inset 0px 2px 5px rgba(0,0,0,0.14), inset 0px -1px 0px rgba(255,255,255,0.9)',
};
const DOT_LOOK_DARK: SkinLook = {
  up: '#1A1A1A',
  upShadow: 'inset 0px 1px 0px rgba(255,255,255,0.10), 0px 0px 0px 1px rgba(0,0,0,0.6), 0px 8px 16px rgba(0,0,0,0.7)',
  dn: '#030303',
  dnShadow: 'inset 0px 2px 6px #000000, inset 0px -1px 0px rgba(255,255,255,0.07)',
  float: '#1C1C1C',
  floatShadow: 'inset 0px 1px 0px rgba(255,255,255,0.10), 0px 0px 0px 1px rgba(0,0,0,0.6), 0px 12px 26px rgba(0,0,0,0.8)',
  onImage: 'rgba(0,0,0,0.5)',
  panelDark: '#161616',
  tint: '#1A1A1A',
  tonal: '#1A1A1A',
  knob: '#242424',
  knobShadow: 'inset 0px 1px 0px rgba(255,255,255,0.12), 0px 3px 8px rgba(0,0,0,0.7)',
  well: '#030303',
  wellShadow: 'inset 0px 2px 6px #000000, inset 0px -1px 0px rgba(255,255,255,0.07)',
};

const rgb = (hex: string) => `${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)}`;
const cache = new Map<string, { colors: Palette; look: SkinLook }>();
function material(seed: string, dark: boolean) {
  const key = `${seed}${dark ? 'd' : 'l'}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const s = new SchemeTonalSpot(Hct.fromInt(argbFromHex(seed)), dark, 0);
  const c = (role: { getArgb: (scheme: SchemeTonalSpot) => number }) => hexFromArgb(role.getArgb(s));
  const container = c(M.surfaceContainer);
  const high = c(M.surfaceContainerHigh);
  const highest = c(M.surfaceContainerHighest);
  const colors: Palette = {
    bg: c(M.surface),
    surface: container,
    card: container,
    text: c(M.onSurface),
    textSecondary: c(M.onSurfaceVariant),
    accent: c(M.primary),
    accentText: c(M.primary),
    onAccent: c(M.onPrimary),
    border: c(M.outlineVariant),
    skeleton: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)',
    glass: high,
    glassRgb: rgb(high),
    glassTint: dark ? 'dark' : 'light',
    statusBar: dark ? 'light-content' : 'dark-content',
    switchOff: highest,
  };
  const look: SkinLook = {
    up: container,
    dn: high,
    float: highest,
    floatShadow: dark ? '0px 2px 6px rgba(0,0,0,0.5), 0px 8px 20px rgba(0,0,0,0.4)' : '0px 2px 6px rgba(0,0,0,0.16), 0px 8px 20px rgba(0,0,0,0.12)',
    onImage: 'rgba(0,0,0,0.4)',
    well: c(M.primary),
    knob: c(M.secondaryContainer),
    tint: c(M.primaryContainer),
    panelDark: dark ? container : hexFromArgb(M.surfaceContainer.getArgb(new SchemeTonalSpot(Hct.fromInt(argbFromHex(seed)), true, 0))),
    tonal: c(M.secondaryContainer),
  };
  const out = { colors, look };
  cache.set(key, out);
  return out;
}

const shadeHex = (c: string, k: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('');
// Cartoon: light cards on a pale snow sky, or slate cards on a night sky. The accent is the colour picked in Appearance
function cartoon(dark: boolean, accent: string): { colors: Palette; look: SkinLook } {
  const edge = shadeHex(accent, 0.2);
  const colors: Palette = dark
    ? { bg: '#1D2440', surface: '#2D3558', card: '#2D3558', text: '#F3F0FF', textSecondary: '#A7AECB', accent, accentText: accent, onAccent: '#FFFFFF', border: '#3A4268', skeleton: 'rgba(255,255,255,0.08)', glass: '#2D3558', glassRgb: '45,53,88', glassTint: 'dark', statusBar: 'light-content', switchOff: '#3A4268' }
    : { bg: '#E2EFFB', surface: '#FFFFFF', card: '#FFFFFF', text: '#3B3440', textSecondary: '#7D8396', accent, accentText: accent, onAccent: '#FFFFFF', border: '#E3E8F2', skeleton: 'rgba(59,52,64,0.08)', glass: '#FFFFFF', glassRgb: '255,255,255', glassTint: 'light', statusBar: 'dark-content', switchOff: '#DFE5EF' };
  const lip = dark ? '#161B33' : 'rgba(60,70,100,0.18)';
  const look: SkinLook = {
    up: colors.card,
    lip,
    upShadow: `0px 6px 0px ${lip}`,
    dn: dark ? '#232A4A' : '#EEF3FA',
    dnShadow: dark ? 'inset 0px 3px 0px rgba(0,0,0,0.25)' : 'inset 0px 3px 0px rgba(60,70,100,0.08)',
    float: colors.card,
    floatShadow: `0px 6px 0px ${lip}`,
    onImage: 'rgba(0,0,0,0.4)',
    panelDark: '#26305A',
    tint: colors.card,
    tonal: colors.card,
    knob: '#FFFFFF',
    knobShadow: '0px 3px 0px rgba(60,70,100,0.22)',
    well: accent,
    wellShadow: `0px 5px 0px ${edge}`,
  };
  return { colors, look };
}
// Cartoon's own bright button colours (the row of dots in Appearance)
export const TOON_ACCENTS = { green: '#2FB37F', blue: '#3FA9FF', purple: '#8F7BF2', pink: '#FF5D8F', red: '#FF5A4E', orange: '#FF9A3D' } as const;
export type ToonAccent = keyof typeof TOON_ACCENTS;
export const toonSeed = (c?: { accent?: string }) => TOON_ACCENTS[(c?.accent ?? 'purple') as ToonAccent] ?? TOON_ACCENTS.purple;
export const toonDark = (c?: { dark?: boolean }) => c?.dark === true;
// The colour bands of the 'palette' background, [light, dark] (Fable's cartoon mock, 21/12)
export const TOON_BANDS: [string, string][] = [['#FFF8EC', '#2B2620'], ['#FFEEF2', '#3A1F2B'], ['#E2EFFB', '#1C2740'], ['#E4F6EC', '#1D4638'], ['#F0EBFC', '#2A2148'], ['#FFF5D6', '#3A3018']];
export const toonEdge = (accent: string) => shadeHex(accent, 0.2);

// Haze: light or dark follows the choice in Appearance (or the phone), the accent is the button colour picked there
function haze(dark: boolean, accent: string): { colors: Palette; look: SkinLook } {
  const on = parseInt(accent.slice(1, 3), 16) * 0.299 + parseInt(accent.slice(3, 5), 16) * 0.587 + parseInt(accent.slice(5, 7), 16) * 0.114 > 120;
  const colors: Palette = dark
    ? { bg: '#0C0D0F', surface: '#1A1B1F', card: '#1A1B1F', text: '#F4F4F6', textSecondary: '#A3A4AB', accent, accentText: accent, onAccent: on ? '#000000' : '#FFFFFF', border: '#2B2C32', skeleton: 'rgba(255,255,255,0.08)', glass: '#1E1F23', glassRgb: '30,31,35', glassTint: 'dark', statusBar: 'light-content', switchOff: '#3A3B42' }
    : { bg: '#F4F4F6', surface: '#FFFFFF', card: '#FFFFFF', text: '#141518', textSecondary: '#62646B', accent, accentText: accent, onAccent: on ? '#000000' : '#FFFFFF', border: '#DFE0E5', skeleton: 'rgba(20,21,24,0.08)', glass: '#F8F8FA', glassRgb: '248,248,250', glassTint: 'light', statusBar: 'dark-content', switchOff: '#D5D6DC' };
  const look: SkinLook = {
    up: colors.card,
    dn: dark ? '#222328' : '#E6E7EB',
    float: colors.glass,
    floatShadow: '',
    onImage: 'rgba(0,0,0,0.4)',
    panelDark: '#1E1F23',
    tint: colors.card,
    tonal: dark ? '#2B2C32' : '#E6E7EB',
    knob: dark ? '#3A3B42' : '#FFFFFF',
    well: dark ? 'rgba(255,255,255,0.14)' : 'rgba(20,21,24,0.10)',
  };
  return { colors, look };
}

// Minimal: only the main button of a page is solid ink (accent). Everything else that is a surface is grey, the dock too
// (Tyson 23/12: a white dock on the black page was too much contrast)
const MINIMAL_LIGHT: { colors: Palette; look: SkinLook } = {
  colors: { bg: '#FFFFFF', surface: '#EFEFEF', card: '#EFEFEF', text: '#111111', textSecondary: '#6B6B6B', accent: '#111111', accentText: '#111111', onAccent: '#FFFFFF', border: '#DEDEDE', skeleton: 'rgba(17,17,17,0.07)', glass: '#E6E6E6', glassRgb: '230,230,230', glassTint: 'light', statusBar: 'dark-content', switchOff: '#D2D2D2' },
  look: { up: '#EFEFEF', dn: '#EDEDED', float: '#E6E6E6', floatShadow: '', onImage: 'rgba(0,0,0,0.45)', panelDark: '#1C1C1C', tint: '#EFEFEF', tonal: '#D2D2D2', knob: '#D2D2D2', well: '#CDCDCD' },
};
const MINIMAL_DARK: { colors: Palette; look: SkinLook } = {
  colors: { bg: '#000000', surface: '#1C1C1C', card: '#1C1C1C', text: '#FFFFFF', textSecondary: '#A6A6A6', accent: '#FFFFFF', accentText: '#FFFFFF', onAccent: '#111111', border: '#333333', skeleton: 'rgba(255,255,255,0.09)', glass: '#232323', glassRgb: '35,35,35', glassTint: 'dark', statusBar: 'light-content', switchOff: '#3A3A3A' },
  look: { up: '#1C1C1C', dn: '#1C1C1C', float: '#232323', floatShadow: '', onImage: 'rgba(0,0,0,0.5)', panelDark: '#1C1C1C', tint: '#1C1C1C', tonal: '#3A3A3A', knob: '#3A3A3A', well: '#3E3E3E' },
};

// The palette of a flat style. dark: taken from the Glass theme the user has (a light theme gives the light version).
// seed: the button colour picked in Appearance (Material only)
export function skinPalette(id: SkinId, dark: boolean, seed: string): { colors: Palette; look: SkinLook } {
  if (id === 'cartoon') return cartoon(dark, seed);
  if (id === 'haze') return haze(dark, seed);
  if (id === 'minimal') return dark ? MINIMAL_DARK : MINIMAL_LIGHT;
  if (id === 'dot') return dark ? { colors: DOT_DARK, look: DOT_LOOK_DARK } : { colors: DOT_LIGHT, look: DOT_LOOK_LIGHT };
  return material(seed, dark);
}
export function setSkinMode(id: SkinId | null, dark: boolean, look: SkinLook | null) {
  skinMode.id = id;
  skinMode.dark = dark;
  if (look) skinMode.look = look;
}

// A choice chip in Material (the Material 3 filter chip): outlined while off, a tonal block with a tick while on.
// null in the other styles. The caller draws the tick and uses the page's text colour while `on`.
export const isMat = () => skinMode.id === 'material';
export const matChip = (on: boolean) =>
  skinMode.id === 'material'
    ? ({ flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 10, borderWidth: 1, borderColor: on ? 'transparent' : 'rgba(128,128,128,0.45)', backgroundColor: on ? skinMode.look.tonal : 'transparent' } as const)
    : null;

// The one colour a Cartoon page fades into at its top and bottom edge: the page colour, or the average of the picture
// (measured on the bundled ice / night pictures). null = the user's own photo or video, which has no one colour
export function toonSky(c: { bg: string; dark?: boolean } | undefined, page: string): string | null {
  if (!c || c.bg === 'image' || c.bg === 'video') return null;
  if (c.bg === 'ice') return c.dark ? '#1B5188' : '#8BC9F1';
  if (c.bg === 'night') return c.dark ? '#101736' : '#D2DEF1';
  return page;
}
