// "Original sound": the song that plays, as a cassette. The label carries its title and artist; through the wide window
// both reels are seen, and tape moves from the left one to the right one as the song goes on.
// Drawn once (memo); only the two hubs turn (UI thread), and the reels are redrawn when they have changed by 1 %.
import React, { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Path, Rect } from 'react-native-svg';
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { Text } from '../T';
import { runLoop } from '../../nav/motion';
import type { DeckLook } from './look';

export const CASS_W = 274;
export const CASS_H = 174;
const HUBS = [92, 182];
const CY = 90;
const FULL = 28; // the radius of a full reel, and of an empty one
const EMPTY = 15.5;
const TEETH = [0, 60, 120, 180, 240, 300];

const Screw = ({ x, y, tape }: { x: number; y: number; tape: DeckLook['tape'] }) => (
  <G transform={`translate(${x} ${y}) rotate(${(x * 7 + y) % 60})`}>
    <Circle r={4.5} fill={tape.metal} />
    <Path d="M-2.2 0H2.2M0 -2.2V2.2" stroke={tape.shell} strokeWidth={1.4} strokeLinecap="round" />
  </G>
);

const Shell = memo(function Shell({ tape, hole }: { tape: DeckLook['tape']; hole: string }) {
  const edge = tape.edge ? { stroke: tape.edge, strokeWidth: 2 } : null;
  return (
    <Svg width={CASS_W} height={CASS_H} style={StyleSheet.absoluteFill}>
      <Defs>
        <ClipPath id="deckLabel">
          <Rect x={20} y={14} width={234} height={110} rx={7} />
        </ClipPath>
      </Defs>
      <Rect x={1} y={1} width={272} height={172} rx={11} fill={tape.shell} {...edge} />
      {!tape.edge && <Rect x={5} y={5} width={264} height={164} rx={7} fill="none" stroke={tape.raised} strokeWidth={1.5} />}
      <G clipPath="url(#deckLabel)">
        <Rect x={20} y={14} width={234} height={110} fill={tape.label} />
        {tape.stripes.map((c, i) => (
          <Rect key={c} x={20} y={88 + i * 12} width={234} height={12} fill={c} />
        ))}
      </G>
      <Path d="M62 38H242M62 53H242" stroke={tape.ink} strokeWidth={0.8} opacity={0.3} />
      <Rect x={30} y={22} width={22} height={22} rx={4} fill={tape.ink} />
      <Path d="M54 173L64 135a4 4 0 0 1 4 -3H206a4 4 0 0 1 4 3L220 173z" fill={tape.raised} {...edge} />
      <Circle cx={88} cy={156} r={6} fill={hole} />
      <Circle cx={186} cy={156} r={6} fill={hole} />
      <Rect x={110} y={151} width={9} height={9} rx={2} fill={hole} />
      <Rect x={155} y={151} width={9} height={9} rx={2} fill={hole} />
      <Screw x={14} y={14} tape={tape} />
      <Screw x={260} y={14} tape={tape} />
      <Screw x={14} y={160} tape={tape} />
      <Screw x={260} y={160} tape={tape} />
      <Screw x={137} y={147} tape={tape} />
    </Svg>
  );
});

// The tape between the reels: the line that touches both circles from below, so it leaves each reel along its rim
// (23/12, Tyson: from bottom point to bottom point it looked like a stick laid next to them)
const STRAND = 1.8;
function strand(left: number, right: number) {
  const d = HUBS[1] - HUBS[0];
  const nx = (left - right) / d;
  const ny = Math.sqrt(1 - nx * nx);
  const a = left - STRAND / 2; // the outer side of the line is flush with the rim
  const b = right - STRAND / 2;
  return `M${HUBS[0] + a * nx} ${CY + a * ny}L${HUBS[1] + b * nx} ${CY + b * ny}`;
}

// The window with the two reels. A reel's area is what is left of the song on that side
const Reels = memo(function Reels({ tape, hole, pct }: { tape: DeckLook['tape']; hole: string; pct: number }) {
  const r = (share: number) => Math.sqrt(EMPTY * EMPTY + (FULL * FULL - EMPTY * EMPTY) * share);
  const left = r(1 - pct / 100);
  const right = r(pct / 100);
  return (
    <Svg width={CASS_W} height={CASS_H} style={StyleSheet.absoluteFill}>
      <Rect x={56} y={58} width={162} height={64} rx={32} fill={hole} stroke={tape.edge ?? tape.shell} strokeWidth={tape.edge ? 2 : 4} />
      <Path d={strand(left, right)} stroke={tape.pack} strokeWidth={STRAND} />
      {[left, right].map((rad, i) => (
        <G key={i}>
          <Circle cx={HUBS[i]} cy={CY} r={rad} fill={tape.pack} />
          {[0.35, 0.7].map((k) => (
            <Circle key={k} cx={HUBS[i]} cy={CY} r={EMPTY + (rad - EMPTY) * k} fill="none" stroke={tape.shell} strokeWidth={0.8} opacity={0.6} />
          ))}
        </G>
      ))}
    </Svg>
  );
});

const Hub = memo(function Hub({ tape }: { tape: DeckLook['tape'] }) {
  return (
    <Svg width={28} height={28} viewBox="-14 -14 28 28">
      <Circle r={13} fill={tape.label} />
      <Circle r={8.5} fill={tape.shell} />
      {TEETH.map((a) => (
        <Rect key={a} x={-1.6} y={-9} width={3.2} height={4.6} fill={tape.label} transform={`rotate(${a})`} />
      ))}
    </Svg>
  );
});

export function Cassette({ look, title, artist, share, playing, width }: { look: DeckLook; title: string; artist: string; share: number; playing: boolean; width: number }) {
  const reduced = useReducedMotion();
  const turn = useSharedValue(0);
  const go = playing && !reduced;
  useEffect(() => {
    if (!go) return;
    runLoop(turn, 4200); // goes on from where it stood
    return () => cancelAnimation(turn);
  }, [go, turn]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${(turn.value % 1) * -360}deg` }] }));
  const { tape } = look;
  const k = Math.min(1, (width - 24) / CASS_W); // small phones
  const pct = Math.round(Math.max(0, Math.min(1, share)) * 100);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`${title}, ${artist}`} style={{ width: CASS_W, height: CASS_H, alignSelf: 'center', transform: [{ scale: k }] }}>
      <Shell tape={tape} hole={look.screenBg} />
      <Reels tape={tape} hole={look.screenBg} pct={pct} />
      {HUBS.map((x) => (
        <Animated.View key={x} style={[{ position: 'absolute', left: x - 14, top: CY - 14 }, spin]}>
          <Hub tape={tape} />
        </Animated.View>
      ))}
      <Text style={[styles.side, { color: tape.label, fontWeight: look.bold }]}>A</Text>
      <Text numberOfLines={1} style={[styles.title, { color: tape.ink, fontWeight: look.bold }]}>{title}</Text>
      <Text numberOfLines={1} style={[styles.artist, { color: tape.ink }]}>{artist}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  side: { position: 'absolute', left: 30, top: 23, width: 22, textAlign: 'center', fontSize: 15, lineHeight: 20 },
  title: { position: 'absolute', left: 63, top: 20, width: 180, fontSize: 13.5, lineHeight: 18 },
  artist: { position: 'absolute', left: 63, top: 38, width: 180, fontSize: 10.5, lineHeight: 15 },
});
