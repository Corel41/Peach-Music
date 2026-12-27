// Shared look for the small pills that sit on top of a cover image (owner / artist pill, "▶ Play", time).
// No blur view: a pill over every card would be one native blur per card, which is what made the old Home heavy on
// Android. A see-through white fill with a thin light edge reads as glass over a photo at a fraction of the cost.
// Pop: a white pill with the ink outline, like every other Pop control.
import { StyleSheet } from 'react-native';
import { popMode } from '../../theme/pop';
import { skinMode } from '../../theme/skin';

export function onImagePill() {
  if (popMode.on) return { backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: popMode.ink };
  return { backgroundColor: 'rgba(255,255,255,0.2)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.45)' };
}

export function onImageText() {
  return popMode.on ? popMode.ink : '#FFFFFF';
}

// Trial (13/12, branch dot-sunken): in Dot a cover card is pressed INTO the page like the Song / Feed switch, where it
// used to be lifted by a drop shadow. coverEdgeSunk() drops the outer shadow; coverWell() is the inner shadow, drawn
// by one extra view on top of the picture (null in every other style)
export const dotSunk = () => skinMode.id === 'dot';
export function coverEdgeSunk(radius: number) {
  return dotSunk() ? { borderWidth: 0, borderRadius: radius, boxShadow: undefined } : coverEdge(radius);
}
export function coverWell(radius: number) {
  if (!dotSunk()) return null;
  const boxShadow = skinMode.dark
    ? 'inset 0px 3px 8px rgba(0,0,0,0.85), inset 0px -1px 0px rgba(255,255,255,0.10)'
    : 'inset 0px 3px 7px rgba(0,0,0,0.38), inset 0px -1px 0px rgba(255,255,255,0.6)';
  return { position: 'absolute' as const, left: 0, right: 0, top: 0, bottom: 0, borderRadius: radius, boxShadow };
}

// Dot (13/12, Tyson after the trial): a card whose title sits UNDER its cover is one tray pressed into the page that
// holds the cover, the title and the label together; the cover lies flat inside it. A card whose title sits ON the
// picture keeps coverWell(): the picture itself is pressed in.
export const TRAY_PAD = 8;
export function coverTray(radius: number) {
  if (!dotSunk()) return null;
  return { padding: TRAY_PAD, paddingBottom: TRAY_PAD + 3, borderRadius: radius + TRAY_PAD, borderCurve: 'circular' as const, backgroundColor: skinMode.look.dn, boxShadow: skinMode.look.dnShadow };
}

// Cards built on a cover image: Pop gets the outline + hard shadow, glass themes a soft drop shadow
export function coverEdge(radius: number) {
  if (popMode.on) {
    const o = popMode.offset;
    return { borderWidth: Math.min(popMode.line, 2.5), borderColor: popMode.ink, borderRadius: radius, ...(o ? { boxShadow: `${o}px ${o}px 0px ${popMode.shadow}` } : null) };
  }
  return { borderWidth: 0, borderRadius: radius, boxShadow: '0px 6px 16px rgba(0,0,0,0.28)' };
}
