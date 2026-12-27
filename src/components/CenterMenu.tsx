// A small menu (09/12, Tyson's profile redesign; 23/12 moved into the shared popup frame): tapping the avatar in Library,
// and the "+" tiles on Edit profile. The picture it is about on top, plain rows, at most two buttons.
import React from 'react';
import { View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { mono } from '../theme/skin';
import { PopButtons, PopFace, PopHero, PopRow, PopTitle, PopupSheet, usePopLook } from './kit/Popup';

export type CenterItem = { label: string; run: () => void; destructive?: boolean };
// cover: the user's cover picture (or its colour) with their avatar on it. big: the avatar itself is the subject
type Me = { cover?: string | null; wall?: string; avatar?: string | null; name: string; color?: string; big?: boolean; noFace?: boolean };

export function CenterMenu({ visible, title, sub, items, me, buttons, onClose }: { visible: boolean; title: string; sub?: string; items: CenterItem[]; me?: Me; buttons?: [CenterItem, CenterItem]; onClose: () => void }) {
  const look = usePopLook();
  if (!visible) return null;
  const size = me?.big ? 148 : 96;
  const h = me?.noFace ? 170 : 128;
  const head = (
    <View>
      {me ? (
        <>
          {me.cover ? (
            <PopHero look={look} uri={me.cover} height={h} />
          ) : (
            <View style={{ height: h, backgroundColor: mono(me.wall ?? look.fill) }}>
              <LinearGradient colors={[`${look.sheet}00`, look.sheet]} style={{ position: 'absolute', left: 0, right: 0, bottom: -1, height: h * 0.7 }} />
            </View>
          )}
          {me.noFace ? null : <View style={{ alignItems: 'center', marginTop: me.big ? -84 : -62 }}><PopFace uri={me.avatar ?? undefined} name={me.name} color={me.color} size={size} /></View>}
        </>
      ) : null}
      <PopTitle look={look} title={title} sub={sub} style={{ paddingTop: me?.noFace ? 0 : me ? 14 : 34, marginTop: me?.noFace ? -14 : 0 }} />
    </View>
  );
  return (
    <PopupSheet name="CenterMenu" hero={!!me} head={head} onClose={onClose}>
      {(close) => (
        <View style={{ paddingTop: 12, paddingBottom: buttons ? 0 : 16 }}>
          {items.map((it) => <PopRow key={it.label} look={look} label={it.label} danger={it.destructive} centre={!!buttons} onPress={() => close(it.run)} />)}
          {buttons ? (
            <View style={{ paddingTop: 10 }}>
              <PopButtons look={look} quiet={{ label: buttons[0].label, onPress: () => close(buttons[0].run) }} main={{ label: buttons[1].label, onPress: () => close(buttons[1].run) }} />
            </View>
          ) : null}
        </View>
      )}
    </PopupSheet>
  );
}
