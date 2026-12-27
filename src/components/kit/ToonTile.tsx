import { ToonBlock } from './ToonBlock';
// The playlist card of the Cartoon style (Home's shortcuts and the Library grid): the cover, the name and one line
// under it, on a card in the cover's own colour with a thick bottom edge and snow on top
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../T';
import { useToonFace, type ToonFace } from '../../theme/toonCover';
import { skinMode, toonEdge } from '../../theme/skin';
import { SnowLayer } from './ToonSnow';

export const TOON_GAP = 28; // between two rows of cards: 6 for the edge, 9 for the snow, and air
export function ToonTile({ thumb, liked, face: own, title, sub, cover }: { thumb?: string; liked?: boolean; face?: ToonFace; title: string; sub?: string; cover: React.ReactNode }) {
  const read = useToonFace(own ? undefined : thumb, liked);
  const c = own ?? read;
  if (!c) return null;
  return (
    <>
      <ToonBlock face={c.face} foot={c.edge} radius={18} edge={5} />
      {/* the cover is a chubby sticker (Tyson 22/12, mock 2B): a white rim with its own thick edge, lying wholly below the
          snow line. The caller draws a 50 pt cover; here it is scaled into the rim */}
      <View style={{ width: 39, height: 39, marginLeft: 3, marginTop: 8, borderRadius: 12, backgroundColor: '#FFFFFF', boxShadow: '0px 3px 0px rgba(0,0,0,0.2)', alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 33, height: 33, borderRadius: 9, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 50, height: 50, transform: [{ scale: 0.7 }] }}>{cover}</View>
        </View>
      </View>
      <View style={{ flex: 1, marginLeft: 9, marginRight: 6, paddingTop: 9 }}>
        <Text numberOfLines={1} style={{ color: c.ink, fontSize: 14, fontWeight: '800' }}>{title}</Text>
        {!!sub && <Text numberOfLines={1} style={{ color: c.soft, fontSize: 11.5, fontWeight: '500', marginTop: 1 }}>{sub}</Text>}
      </View>
      <SnowLayer depth={0.8} />
    </>
  );
}

// The chunky block everything in Cartoon is made of, as a layer inside any pressable: a flat face, its thick lower
// edge, and the snow (snow = 0: none). Without a colour it is the plain card of the page
export function ToonFill({ color, radius = 20, snow = 0.75, edge = 6 }: { color?: string; radius?: number; snow?: number; edge?: number }) {
  const l = skinMode.look;
  return (
    <>
      <ToonBlock face={color ?? l.up} foot={color ? toonEdge(color) : l.lip ?? 'rgba(60,70,100,0.18)'} radius={radius} edge={edge} />
      {snow > 0 ? <SnowLayer depth={snow} /> : null}
    </>
  );
}
// a small coloured square behind an icon
export function ToonBadge({ color, size = 34, children }: { color: string; size?: number; children: React.ReactNode }) {
  return <View style={{ width: size, height: size, borderRadius: size * 0.34, backgroundColor: color, boxShadow: '0px 3px 0px rgba(0,0,0,0.15)', alignItems: 'center', justifyContent: 'center' }}>{children}</View>;
}
