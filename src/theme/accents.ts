// Button colour (07/12): the Default (glass) themes no longer carry their own accent on the tile; the user picks one
// colour for buttons, switches and the chosen tab from a row of dots. Each colour has a shade for dark backgrounds and
// a deeper one for light backgrounds (so text in it stays readable), and the colour of text / icons placed on it.
export const ACCENT_IDS = ['green', 'blue', 'purple', 'pink', 'red', 'orange', 'yellow', 'teal', 'mono'] as const;
export type AccentId = (typeof ACCENT_IDS)[number];

type Shade = { accent: string; onAccent: string };
export const ACCENTS: Record<AccentId, { dark: Shade; light: Shade }> = {
  green: { dark: { accent: '#1DB954', onAccent: '#000000' }, light: { accent: '#12833A', onAccent: '#FFFFFF' } },
  blue: { dark: { accent: '#4C8DFF', onAccent: '#FFFFFF' }, light: { accent: '#1D63D8', onAccent: '#FFFFFF' } },
  purple: { dark: { accent: '#A98BFF', onAccent: '#000000' }, light: { accent: '#7339E6', onAccent: '#FFFFFF' } },
  pink: { dark: { accent: '#F472B6', onAccent: '#000000' }, light: { accent: '#C2337A', onAccent: '#FFFFFF' } },
  red: { dark: { accent: '#F2545B', onAccent: '#000000' }, light: { accent: '#CF2E36', onAccent: '#FFFFFF' } },
  orange: { dark: { accent: '#FB923C', onAccent: '#000000' }, light: { accent: '#C2560C', onAccent: '#FFFFFF' } },
  yellow: { dark: { accent: '#FACC15', onAccent: '#000000' }, light: { accent: '#A16207', onAccent: '#FFFFFF' } },
  teal: { dark: { accent: '#2DD4BF', onAccent: '#000000' }, light: { accent: '#0F8A7E', onAccent: '#FFFFFF' } },
  mono: { dark: { accent: '#F2F2F2', onAccent: '#000000' }, light: { accent: '#161616', onAccent: '#FFFFFF' } },
};

export const isAccentId = (v: unknown): v is AccentId => typeof v === 'string' && (ACCENT_IDS as readonly string[]).includes(v);

// "#RRGGBB" background → is it a light theme
export function isLightBg(hex: string) {
  const n = parseInt(hex.slice(1, 7), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.55;
}
