// Android, Test glass "see-through dock" (16/12): the pages and the app background are wrapped in expo-blur's
// BlurTargetView (App.tsx), and floating glass outside it (dock, mini player) blurs what is really behind it. From
// Android 12 the blur library replays the target's own drawing commands on the GPU with a blur on them: no screenshot,
// no bitmap. Glass that sits inside the target (a page's own top buttons) must not use it: it would blur itself.
import { createContext, type ComponentRef, type RefObject } from 'react';
import type { View } from 'react-native';

export const BlurTargetCtx = createContext<RefObject<ComponentRef<typeof View> | null> | null>(null);
export const InsideBlurTargetCtx = createContext(false);
