// The app's BlurView for layers behind and inside popups (11/12). Glass and Pop get the real blur; Dot and Material are
// flat styles with no blur anywhere, so there the same place is a plain layer:
//   scrim (default)  a light dim, for the page behind an open popup
//   panel            a solid surface, for a sheet that used blur as its own material
//   none             nothing at all, for a soft edge or a motion veil
// Android (19/12, user report: the account panel was see-through and hard to read): expo-blur draws no blur on Android
// unless it is given a blur target and method, so a "panel" there showed only a faint tint over the page. A panel now
// blurs the pages for real when the see-through dock's blur target exists (Android 12+, glass/blurTarget.ts), and is a
// frosted, nearly solid sheet otherwise.
import React, { useContext } from 'react';
import { Platform, View } from 'react-native';
import { BlurView as ExpoBlurView } from 'expo-blur';
import { skinMode } from '../../theme/skin';
import { useBlurLevel } from '../glass/blurLevel';
import { BlurTargetCtx, InsideBlurTargetCtx } from '../glass/blurTarget';

type Props = React.ComponentProps<typeof ExpoBlurView> & { flat?: 'scrim' | 'panel' | 'none' };

const ANDROID = Platform.OS === 'android';
const ANDROID_12 = ANDROID && Number(Platform.Version) >= 31;

export function BlurView({ flat = 'scrim', ...props }: Props) {
  const target = useContext(BlurTargetCtx);
  const inside = useContext(InsideBlurTargetCtx);
  const level = useBlurLevel();
  const dark = props.tint === 'dark';
  if (!skinMode.id || (skinMode.id === 'haze' && flat === 'panel')) {
    if (ANDROID && flat === 'panel') {
      if (ANDROID_12 && target && !inside && level !== 'off') return <ExpoBlurView {...props} blurTarget={target} blurMethod="dimezisBlurViewSdk31Plus" blurReductionFactor={level === 'low' ? 4 : 2} />;
      return <View pointerEvents="none" style={[props.style, { backgroundColor: dark ? 'rgba(24,26,32,0.9)' : 'rgba(244,244,246,0.92)' }]} />;
    }
    return <ExpoBlurView {...props} />;
  }
  if (flat === 'none') return null;
  const backgroundColor = flat === 'panel' ? (dark ? skinMode.look.panelDark : skinMode.look.float) : dark ? 'rgba(0,0,0,0.3)' : 'rgba(0,0,0,0.14)';
  return <View pointerEvents="none" style={[props.style, { backgroundColor }]} />;
}
