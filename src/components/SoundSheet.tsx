// The headset button of the players: opens Audio mode (AudioModeSheet.tsx)
import { useCallback } from 'react';
import { openAudioMode } from './AudioModeSheet';

export function useSoundSheet() {
  return useCallback(() => openAudioMode(), []);
}
