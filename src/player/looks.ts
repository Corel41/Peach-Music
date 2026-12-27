// The player looks, in the order of the picker. The stable app gets the finished ones only (Tyson 23/12: Beach and the
// first Minimal, code name halo, stay in ZYX Lab).
import { IS_LAB } from '../data/variant';
import type { PlayerLook } from '../theme/types';

export const PLAYER_LOOKS: readonly PlayerLook[] = IS_LAB
  ? ['classic', 'vinyl', 'halo', 'beach', 'fireplace', 'frame', 'minimal']
  : ['classic', 'vinyl', 'fireplace', 'frame', 'minimal'];
export const LOOK_NAME = {
  classic: 'settings.playerClassic',
  vinyl: 'settings.playerVinyl',
  halo: 'settings.playerHalo',
  beach: 'settings.playerBeach',
  fireplace: 'settings.playerFireplace',
  frame: 'settings.playerFrame',
  minimal: 'settings.playerMinimal',
} as const;
// Looks with a sideways layout of their own. With any other one the player keeps the phone upright
const SIDEWAYS: readonly PlayerLook[] = ['classic', 'vinyl', 'frame', 'minimal'];
export const turns = (look: PlayerLook) => SIDEWAYS.includes(look);
// the look that is really shown: a saved one this app does not offer counts as classic
export const lookOf = (look: PlayerLook | undefined): PlayerLook => (look && PLAYER_LOOKS.includes(look) ? look : 'classic');
