// The fill of the two flat styles, Dot and Material (src/theme/skin.ts): one solid colour and, for Dot, a static
// shadow that makes the surface look raised or pressed in. No blur and nothing read from behind, so it costs the
// same whether the page is still or scrolling.
//   up     cards, buttons, rows            dn   fields, switch tracks, wells
//   float  dock and mini player            dark on a photo (back button on a cover)
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { skinMode } from '../../theme/skin';
import { ToonBlock } from './ToonBlock';
import { SnowLayer } from './ToonSnow';
import { HazeFill } from './HazeFill';

export type SkinKind = 'up' | 'dn' | 'float';
// panelDark: a whole sheet that is dark in every theme — a solid dark surface
export function SkinFill({ radius, kind = 'up', dark, panelDark }: { radius: number; kind?: SkinKind; dark?: boolean; panelDark?: boolean }) {
  const l = skinMode.look;
  const backgroundColor = panelDark ? l.panelDark : dark ? l.onImage : kind === 'dn' ? l.dn : kind === 'float' ? l.float : l.up;
  const boxShadow = dark || panelDark ? undefined : kind === 'dn' ? l.dnShadow : kind === 'float' ? l.floatShadow : l.upShadow;
  // Material: a small round surface is an icon button, and those are tonal (the secondary container), where cards and
  // rows keep the plain container colour. The fill cannot know what it is used for, so it looks at its own size once
  const [round, setRound] = useState(false);
  const watch = skinMode.id === 'material' && kind === 'up' && !dark && !panelDark && radius >= 14 && radius <= 32;
  // Cartoon: a raised card (not a small button, not a field) gets a cap of snow along its top edge
  const toon = skinMode.id === 'cartoon' && kind === 'up' && !dark && !panelDark;
  const fill = (
    <View
      pointerEvents="none"
      onLayout={
        watch
          ? (e) => {
              const { width, height } = e.nativeEvent.layout;
              const is = Math.abs(width - height) < 2 && Math.abs(height - radius * 2) < 3;
              if (is !== round) setRound(is);
            }
          : undefined
      }
      style={[StyleSheet.absoluteFill, { borderRadius: radius, borderCurve: 'circular', backgroundColor: round && watch ? l.tonal : backgroundColor, boxShadow }]}
    />
  );
  // Haze: what floats, and every sheet, is a live blur
  if (skinMode.id === 'haze' && (panelDark || (kind === 'float' && !dark))) return <HazeFill radius={radius} dark={panelDark} />;
  // the snow lies above the card's own content (zIndex): covers and buttons are under it
  if (skinMode.id === 'cartoon' && !dark && !panelDark && kind !== 'dn') return (
    <>
      <ToonBlock face={backgroundColor} foot={l.lip ?? 'rgba(60,70,100,0.18)'} radius={radius} edge={6} />
      {toon ? <SnowLayer minW={70} minH={50} /> : null}
    </>
  );
  return fill;
}
