// Sends "Listening now" (src/data/presence.ts) when the song changes or starts playing. Draws nothing
import { useEffect } from 'react';
import { usePlayerPick } from '../player/PlayerProvider';
import { reportListening, useShowListening } from '../data/presence';

export function PresenceReporter() {
  const { track, isPlaying } = usePlayerPick('track', 'isPlaying');
  const show = useShowListening();
  useEffect(() => {
    reportListening(track, isPlaying);
  }, [track.id, isPlaying, show]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
