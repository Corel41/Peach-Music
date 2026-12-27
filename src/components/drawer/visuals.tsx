// What the account panel's tiles show instead of icons (23/12, Tyson's approved mock "Account panel A": real things in
// the tiles). Each is drawn 72 × 52 and scaled by `k` on phones where the tiles are lower. Nothing here moves.
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Rect } from 'react-native-svg';
import { SmartImage } from '../Cover';

export interface VisualLook {
  tile: string; // the tile behind: the cut-out between two covers
  solid: string; // strongest: outlines and lit dots
  mid: string;
  low: string;
  accent: string;
  bg: string; // the app's page
  card: string; // a card on it
  ink?: string; // Pop: the outline
}

const Box = ({ k, children }: { k: number; children: React.ReactNode }) => <View style={{ height: 52 * k, justifyContent: 'center' }}>{children}</View>;

// The app as it looks now, on a small screen with two more behind it. Only the theme in use is shown, so it stays the
// same tile however many themes there will be
export function ThemeVisual({ look: l, k }: { look: VisualLook; k: number }) {
  return (
    <Box k={k}>
      <Svg width={62 * k} height={52 * k} viewBox="0 0 62 52">
        <Rect x={30} y={8} width={30} height={38} rx={6} fill={l.low} stroke={l.ink} strokeWidth={l.ink ? 1.5 : 0} />
        <Rect x={16} y={4} width={34} height={45} rx={7} fill={l.mid} stroke={l.ink} strokeWidth={l.ink ? 1.5 : 0} />
        <Rect x={1} y={1} width={38} height={50} rx={8} fill={l.bg} stroke={l.solid} strokeWidth={2} />
        <Rect x={7} y={8} width={17} height={4} rx={2} fill={l.solid} />
        <Rect x={7} y={16} width={12} height={12} rx={3} fill={l.card} />
        <Rect x={21} y={16} width={12} height={12} rx={3} fill={l.card} />
        <Rect x={7} y={31} width={26} height={5} rx={2.5} fill={l.card} />
        <Rect x={7} y={40} width={26} height={6} rx={3} fill={l.accent} />
      </Svg>
    </Box>
  );
}

const Pic = ({ url, s, r, bg, style }: { url?: string; s: number; r: number; bg: string; style?: object }) => (
  <View style={[{ width: s, height: s, borderRadius: r, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: bg }, style]}>
    {url ? <SmartImage url={url} size={120} style={StyleSheet.absoluteFill} /> : null}
  </View>
);

// The last three covers, the newest in front
export function HistoryVisual({ look: l, k, covers, w }: { look: VisualLook; k: number; covers: (string | undefined)[]; w: number /* the tile's inner width */ }) {
  const s = 52 * k;
  const step = Math.min(32 * k, Math.floor((w - s - 3) / 2));
  return (
    <Box k={k}>
      <View style={{ width: s + step * 2, height: s }}>
        {[2, 1, 0].map((i) => (
          <View key={i} style={{ position: 'absolute', left: i * step, top: 0, borderRadius: 12 * k, borderCurve: 'continuous', paddingRight: i < 2 ? 3 : 0, backgroundColor: i < 2 ? l.tile : 'transparent' }}>
            <Pic url={covers[i]} s={s} r={10 * k} bg={i === 1 ? l.mid : l.low} style={l.ink ? { borderWidth: 1.5, borderColor: l.ink } : undefined} />
          </View>
        ))}
      </View>
    </Box>
  );
}

// A short list, as a playlist from another app
export function ImportVisual({ look: l, k, covers }: { look: VisualLook; k: number; covers: (string | undefined)[] }) {
  return (
    <Box k={k}>
      <View style={{ gap: 5 * k }}>
        {[52, 38, 46].map((w, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 * k }}>
            <Pic url={covers[i]} s={14 * k} r={3 * k} bg={l.mid} />
            <View style={{ width: w * k, height: 5 * k, borderRadius: 2.5 * k, backgroundColor: l.mid }} />
          </View>
        ))}
      </View>
    </Box>
  );
}

// Home, with one section being moved
export function HomeVisual({ look: l, k }: { look: VisualLook; k: number }) {
  const p = { fill: l.mid, stroke: l.ink, strokeWidth: l.ink ? 1.5 : 0 };
  return (
    <Box k={k}>
      <Svg width={74 * k} height={54 * k} viewBox="-1 -1 74 54">
        <Rect width={66} height={10} rx={3} {...p} />
        <Rect y={14} width={31} height={16} rx={4} {...p} />
        <Rect x={37} y={11} width={31} height={16} rx={4} {...p} fill={l.accent} transform="rotate(5 52 19)" />
        {[0, 23, 46].map((x) => (
          <Rect key={x} x={x} y={34} width={20} height={18} rx={4} {...p} />
        ))}
      </Svg>
    </Box>
  );
}

// One dot per place in the Collection, lit when it holds something
export const PlacesVisual = React.memo(function PlacesVisual({ look: l, n, max, w }: { look: VisualLook; n: number; max: number; w: number }) {
  const cols = 28;
  const rows = Math.ceil(max / cols);
  const step = w / cols;
  const dots = useMemo(() => Array.from({ length: max }, (_, i) => [(i % cols) + 0.5, Math.floor(i / cols) + 0.5] as const), [max]);
  return (
    <View style={{ height: rows * 11 }}>
    <Svg width={w} height={rows * 11}>
      {dots.map(([x, y], i) => (
        <Circle key={i} cx={x * step} cy={y * 11} r={i < n ? 3.4 : 2.6} fill={i < n ? l.solid : l.low} />
      ))}
    </Svg>
    </View>
  );
});
