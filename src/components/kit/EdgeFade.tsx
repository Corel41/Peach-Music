// A sideways row that fades out at its left and right edges instead of being cut in a straight line (10/12, Tyson:
// sideways the Home shelves end at the column's edges, and cards slid out "cut off" there). Only used where the row
// ends inside the screen (landscape columns); upright the row runs to the screen's edges and needs no fade.
import React, { useState } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import RNMaskedView from '@react-native-masked-view/masked-view';
import { LinearGradient } from 'expo-linear-gradient';

// the library's class type does not fit this React version's JSX types; same cast as CardFrame.tsx
const MaskedView = RNMaskedView as unknown as React.ComponentType<{ maskElement: React.ReactElement; children?: React.ReactNode }>;
const FADE = 22; // points of fade at each edge

export function EdgeFade({ on, children, style }: { on: boolean; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const [w, setW] = useState(0);
  if (!on) return <>{children}</>;
  const f = w > FADE * 3 ? FADE / w : 0.08;
  return (
    <View style={style} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
      <MaskedView
        maskElement={
          <LinearGradient
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            colors={['transparent', '#000', '#000', 'transparent']}
            locations={[0, f, 1 - f, 1]}
            style={{ flex: 1 }}
          />
        }
      >
        {children}
      </MaskedView>
    </View>
  );
}
