import { createContext, useContext } from 'react';
import { Platform } from 'react-native';

// Android opens the player in two steps (23/12). Logs of 29 Android phones: the opening ran at 39% of the screen's rate
// with JS busy for 192 ms (iPhone: 85%, 44 ms), because a new song's lyric lines and the queue rows were built while the
// player was growing. Now the cover, the names and the buttons come first; the heavy parts wait until it is fully open.
// iOS builds everything at once, as before
export const LIGHT_OPEN = Platform.OS === 'android';

// true = the player is open and at rest, heavy parts may be built. Outside the player (live rooms) always true
export const HeavyContext = createContext(true);
export const useHeavyReady = () => useContext(HeavyContext);
