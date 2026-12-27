// The three dots that open a song's menu (24/12). Reported on Android: the dots answered only to a long press. The button
// was as big as its glyph (26 to 32 x 20 points), so a tap a little off it landed on the row, and holding the row opens
// the same menu. The box itself is 44 x 44 now (no hitSlop: Android does not count it outside the parent); the negative
// margins keep the glyph and the row where they were.
import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import type { Track } from '../data/mock';
import { useT } from '../i18n';
import { Tap } from './Tap';
import { useSleepTimerSheet } from './sleepTimerSheet';
import { useSongMenu } from './useSongMenu';

export const DOTS = 44;

// At the end of a song's row. width: what it took in the row before
export function RowDots({ onPress, color, width = 26 }: { onPress: () => void; color: string; width?: number }) {
  const t = useT();
  return (
    <Tap kind="button" radius={16} onPress={onPress} accessibilityLabel={t('home.more')} style={{ width: DOTS, height: DOTS, marginLeft: width - DOTS, marginVertical: -8, alignItems: 'flex-end', justifyContent: 'center' }}>
      <Ionicons name="ellipsis-horizontal" size={20} color={color} />
    </Tap>
  );
}

// In a player: the menu of the song that plays, with the sleep timer as in the classic player
export function PlayerDots({ track, size = DOTS, glyph = 23, color = '#FFFFFF', style }: { track: Track; size?: number; glyph?: number; color?: string; style?: React.ComponentProps<typeof Tap>['style'] }) {
  const t = useT();
  const songMenu = useSongMenu();
  const sleep = useSleepTimerSheet();
  return (
    <Tap kind="button" radius={size * 0.35} haptic="light" onPress={() => track.id !== 'none' && songMenu(track, [sleep.menuEntry()])} accessibilityLabel={t('home.more')} style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Ionicons name="ellipsis-horizontal" size={glyph} color={color} />
    </Tap>
  );
}
