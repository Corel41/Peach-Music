// Audio mode, opened by the headset button of the player. The sheet itself is the tape deck in ./deck (23/12); the tile
// stack and the row sheet before it are in the git history (last in 2533c31f).
import React, { useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { Modal } from './kit/Modal';
import { BlurView } from './kit/Blur';
import { DeckSheet } from './deck/DeckSheet';

// open / close from anywhere (the player's headset button)
let shown = false;
const subs = new Set<() => void>();
const setShown = (v: boolean) => {
  shown = v;
  subs.forEach((f) => f());
};
export const openAudioMode = () => setShown(true);
const useShown = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => shown);
const closed = () => setShown(false);

export function AudioModeHost() {
  const open = useShown();
  return (
    <Modal name="AudioModeSheet" visible={open} transparent animationType="none" statusBarTranslucent onRequestClose={closed} supportedOrientations={['portrait', 'landscape-left', 'landscape-right']}>
      {open && <DeckSheet onClosed={closed} />}
    </Modal>
  );
}

// The dark glass panel of the queue sheet
export function DarkGlass({ radius }: { radius: number }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      {/* flat="panel": in Dot and Material there is no blur, and the default dim layer left the tiles see-through, so the
          player behind showed through the text (12/12) */}
      <BlurView flat="panel" intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { borderRadius: radius, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.28)' }]} />
    </View>
  );
}
