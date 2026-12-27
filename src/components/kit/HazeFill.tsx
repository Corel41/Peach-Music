// Haze (23/12, Tyson; approved mock zyx-haze): what floats — dock, mini player, round buttons on top of a page, menus,
// sheets — is one heavy live blur under a thin wash, so the covers behind it melt into soft colour. No rim light and no
// bent edge: that is the glass of the other style. Cards on a page stay flat (SkinFill), there is nothing behind them.
//  - iOS: the system's blur
//  - Android 12+: blurs the pages for real, for what lies outside them (App.tsx wraps the pages in a blur target)
//  - older Android, a button inside a page on Android, or "Reduce Transparency": a nearly solid sheet
import React, { useContext, useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { skinMode } from '../../theme/skin';
import { useGlassA11y } from '../../theme/a11y';
import { BLUR_REDUCTION, countLiveBlur, useBlurLevel } from '../glass/blurLevel';
import { BlurTargetCtx, InsideBlurTargetCtx } from '../glass/blurTarget';

const ANDROID = Platform.OS === 'android';
const ANDROID_12 = ANDROID && Number(Platform.Version) >= 31;

export function HazeFill({ radius, dark: force }: { radius: number; dark?: boolean }) {
  const a11y = useGlassA11y();
  const target = useContext(BlurTargetCtx);
  const inside = useContext(InsideBlurTargetCtx);
  const dark = force || skinMode.dark;
  const rgb = dark ? '30,31,35' : '248,248,250';
  const level = useBlurLevel(); // Android: how much blur this phone can take (glass/blurLevel.ts)
  const can = !a11y.reduceTransparency && (!ANDROID || (ANDROID_12 && !!target && !inside));
  const live = can && level !== 'off';
  useEffect(() => {
    if (!ANDROID || !can) return;
    countLiveBlur(1);
    return () => countLiveBlur(-1);
  }, [can]);
  const shape = { borderRadius: radius, borderCurve: 'circular' as const };
  return (
    <>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, shape, { boxShadow: `0px 6px 20px rgba(0,0,0,${dark ? 0.28 : 0.1})` }]} />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, shape, { overflow: 'hidden' }]}>
        {live && (
          <BlurView
            intensity={75}
            tint={dark ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
            {...(ANDROID ? { blurTarget: target!, blurMethod: 'dimezisBlurViewSdk31Plus' as const, blurReductionFactor: BLUR_REDUCTION[level === 'low' ? 'low' : 'high'] } : null)}
          />
        )}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(${rgb},${live ? (dark ? 0.32 : 0.36) : 0.96})` }]} />
        {a11y.moreContrast && <View style={[StyleSheet.absoluteFill, shape, { borderWidth: 1, borderColor: dark ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.35)' }]} />}
      </View>
    </>
  );
}
