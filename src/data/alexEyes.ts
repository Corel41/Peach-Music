// What Alex's eyes do beyond blinking (09/12):
//  - they follow the user: a glance now and then, down while the page is being scrolled, to the lower right when it stops
//    (components/Alex.tsx does the looking; here is only the scroll it watches)
//  - they react to a few things the user does on purpose — never to playback, which happens all the time:
//      heart   a post or a song is liked            repost  a post is reposted
//      note    a song goes into a playlist, or a playlist is made
//      happy   someone is followed, the streak grows       sad     the network is lost
// One reaction at a time; a new one replaces the one showing. Nothing here knows how it is drawn.
import { useSyncExternalStore } from 'react';
import { makeMutable } from 'react-native-reanimated';

export type AlexReaction = 'heart' | 'repost' | 'note' | 'happy' | 'sad';
export type AlexReactionEvent = { kind: AlexReaction; id: number };

let current: AlexReactionEvent | null = null;
const subs = new Set<() => void>();
export function alexReact(kind: AlexReaction) {
  current = { kind, id: (current?.id ?? 0) + 1 };
  subs.forEach((f) => f());
}
export function useAlexReaction(): AlexReactionEvent | null {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => current
  );
}

// How far the lists have been scrolled, all of them added up (glass/scrollContext.tsx feeds it from every list). Alex
// only looks at how it changes from one frame to the next, on the UI thread.
export const alexScroll = makeMutable(0);

// The streak went up since it was last seen in this app session: Alex is pleased. Called by whoever shows the streak.
let seenStreak: number | null = null;
export function noteStreak(n: number) {
  if (seenStreak !== null && n > seenStreak) alexReact('happy');
  seenStreak = n;
}
