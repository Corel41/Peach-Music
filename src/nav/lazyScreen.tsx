// A screen whose module is loaded the first time it is shown, not when the app starts (polish pass 08/12).
// The app bundle is one file, so `require` here is synchronous: no loading state, no flash — only the module's own
// set-up work (its imports, StyleSheet.create, constants) moves from app start to the first time the page opens.
// Use for pages most sessions never open (Log, Theme Studio, Admin, Import…). Keep the import type-checked:
//   const LogScreen = lazyScreen(() => (require('../screens/LogScreen') as typeof import('../screens/LogScreen')).LogScreen);
import React from 'react';

export function lazyScreen<P extends object>(load: () => React.ComponentType<P>): React.ComponentType<P> {
  let C: React.ComponentType<P> | null = null;
  function Lazy(props: P) {
    C ??= load();
    return <C {...props} />;
  }
  return Lazy;
}
