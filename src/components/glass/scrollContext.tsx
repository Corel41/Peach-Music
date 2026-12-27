import React, { createContext, useContext } from 'react';
import { useAnimatedReaction, type SharedValue } from 'react-native-reanimated';
import { alexScroll } from '../../data/alexEyes';

// The scroll offset of the list a glass sits in (Lens.tsx). Reading the glass's screen position with measure() while the
// list scrolls gave stale positions (06/12: Home cards turned grey right after a scroll and only caught up when it
// stopped). With this, a glass measures itself only when the list is still, and while it scrolls moves by the live offset.
const Ctx = createContext<SharedValue<number> | null>(null);
export const useGlassScroll = () => useContext(Ctx);
export function GlassScroll({ y, children }: { y: SharedValue<number>; children: React.ReactNode }) {
  // 09/12: Alex watches the page being scrolled (data/alexEyes.ts) — every list adds its movement to one running total
  useAnimatedReaction(
    () => y.value,
    (v, prev) => {
      if (prev != null && v !== prev) alexScroll.value += v - prev;
    }
  );
  return <Ctx.Provider value={y}>{children}</Ctx.Provider>;
}
