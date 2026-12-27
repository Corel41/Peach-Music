// The opacity of the tab a component sits in (App.tsx TabPane provides it; null outside the tabs). Hidden tabs are
// frozen, so React state cannot tell a component its tab went away — this shared value can, on the UI thread.
// Alex uses it to stop his looping smoke / float while his tab is not on screen.
import { createContext } from 'react';
import type { SharedValue } from 'react-native-reanimated';

export const TabFadeCtx = createContext<SharedValue<number> | null>(null);
