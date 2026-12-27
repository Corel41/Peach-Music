// A Cartoon block: a flat face standing on its thick lower edge. Inside a Tap the face sinks onto the edge while the
// edge stays where it is, like a key going down (Tyson 22/12: pressed in, not wobbling like jelly). The Tap moves
// everything down by the press; the edge is moved back up by the same amount here, so it never leaves its place.
import React, { useContext } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { PressScaleCtx, TOON_SINK } from '../pressScale';

function Foot({ press, color, radius, edge }: { press: SharedValue<number>; color: string; radius: number; edge: number }) {
  const st = useAnimatedStyle(() => ({ transform: [{ translateY: edge - TOON_SINK * press.value }] }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, borderCurve: 'circular', backgroundColor: color }, st]} />;
}
export function ToonBlock({ face, foot, radius, edge }: { face: string; foot: string; radius: number; edge: number }) {
  const ctx = useContext(PressScaleCtx);
  return (
    <>
      {ctx?.sink ? (
        <Foot press={ctx.v} color={foot} radius={radius} edge={edge} />
      ) : (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, borderCurve: 'circular', backgroundColor: foot, transform: [{ translateY: edge }] }]} />
      )}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, borderCurve: 'circular', backgroundColor: face }]} />
    </>
  );
}
