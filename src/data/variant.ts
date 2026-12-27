// Which app this is. ZYX Lab (the test app, app id ending in .zyx.lab — scripts/ci/lab-variant.js) shows things that
// are still being tried; the stable app and ZYX Beta do not.
// 12/12 and 23/12 (Tyson), v1.4.0 and v1.5.0: Lab only = the players Minimal (dev) (code name halo) and Beach
// (player/looks.ts), avatar and profile-card frames, and the Log rows in Settings with the fps hunt.
function isLab(): boolean {
  try {
    const A = require('expo-application') as typeof import('expo-application');
    return (A.applicationId ?? '').endsWith('.zyx.lab');
  } catch {
    return false;
  }
}
export const IS_LAB = isLab();
