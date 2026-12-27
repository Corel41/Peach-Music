// Pictures in the Minimal style are black and white (23/12, Tyson). Nothing is redrawn for it: a flat grey lies over the
// picture and takes only its colour away (blend mode "saturation"), which the phone's graphics chip does by itself. So it
// works for every picture at once (covers, avatars, the user's photos), and a long list costs no JS time.
//  - iOS: a compositing filter on the layer. Android 10+: a blend mode; the picture is kept as one texture while a page
//    scrolls. Older Android: BlendMode does not exist there, pictures keep their colours
//  - <Image>: react-native's Image for pictures with an address. In every other style it is exactly that Image
//  - <Grey />: put last inside any box that must lose its colour (a coloured tile, an avatar with a letter)
import React from 'react';
import { Image as RNImage, Platform, StyleSheet, View, type ImageStyle } from 'react-native';
import { isMinimal } from '../../theme/skin';

const CAN = Platform.OS !== 'android' || Number(Platform.Version) >= 29;
export const greyOn = () => CAN && isMinimal();

export function Grey() {
  return greyOn() ? <View pointerEvents="none" style={styles.grey} /> : null;
}

// the box takes the picture's own style, so its size, corners and margins stay where they were
export function GreyBox({ style, children }: { style?: any; children: React.ReactNode }) {
  return (
    <View renderToHardwareTextureAndroid style={[style, styles.clip]}>
      {children}
      <View pointerEvents="none" style={styles.grey} />
    </View>
  );
}

export function Image(props: React.ComponentProps<typeof RNImage>) {
  if (!greyOn()) return <RNImage {...props} />;
  const { resizeMode: mode, tintColor, ...box } = (StyleSheet.flatten(props.style) ?? {}) as ImageStyle;
  if (tintColor || props.tintColor) return <RNImage {...props} />; // an icon
  return (
    <GreyBox style={box}>
      <RNImage {...props} resizeMode={props.resizeMode ?? mode} style={StyleSheet.absoluteFill} />
    </GreyBox>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  grey: { ...StyleSheet.absoluteFill, backgroundColor: '#808080', mixBlendMode: 'saturation' },
});
