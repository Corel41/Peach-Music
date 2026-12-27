import { skinMode } from '../../theme/skin';

// Cards and buttons inside a frosted popup (11/12, Tyson): a clearly lighter fill than the popup itself, so a tile,
// chip or field does not melt into the panel behind it. lightPanel = the popup is a light frost
// Dot / Material: the popup is a solid panel, so its tiles take the style's recessed colour (a thin white veil on the
// panels that are always dark, like the Queue)
export const popupFill = (lightPanel: boolean) =>
  skinMode.id ? (lightPanel ? skinMode.look.dn : 'rgba(255,255,255,0.10)') : lightPanel ? 'rgba(255,255,255,0.62)' : 'rgba(255,255,255,0.09)'; // 16/12: a quieter tile on dark panels, like Apple's sheets
