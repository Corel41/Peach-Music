// The sleep timer's sheet (23/12, approved mock): the hour the music stops, large, and a ruler to pull under a mark.
// The ruler is a list of 15-minute pieces, each one small drawing: one drawing of ten hours would be wider than a phone
// can hold in memory.
import React, { memo, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { useT } from '../../i18n';
import { hapticTick } from '../haptics';
import { Text } from '../T';
import { PopButtons, PopRow, type PopLook } from './Popup';

const STEP = 10; // points per minute
const MAX = 600;
const PIECES = Array.from({ length: MAX / 15 }, (_, i) => i * 15);

const Ruler = memo(function Ruler({ from, ink, soft }: { from: number; ink: string; soft: string }) {
  const d = (big: boolean) => Array.from({ length: 15 }, (_, i) => i).filter((i) => (i % 5 === 0) === big).map((i) => `M${i * STEP + 1} ${big ? 4 : 12}V${big ? 40 : 32}`).join('');
  return (
    <View style={{ width: 15 * STEP, height: 66 }}>
      <Svg width={15 * STEP} height={44}>
        <Path d={d(false)} stroke={soft} strokeWidth={1.5} opacity={0.5} />
        <Path d={d(true)} stroke={ink} strokeWidth={2} />
      </Svg>
      <Text style={{ position: 'absolute', left: -19, top: 46, width: 40, textAlign: 'center', color: soft, fontSize: 12 }}>{from || ''}</Text>
    </View>
  );
});

const clock = (min: number) => {
  const d = new Date(Date.now() + min * 60_000);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function SleepBody({ look, start, running, onStart, onEndOfSong, onOff }: { look: PopLook; start: number; running: boolean; onStart: (n: number) => void; onEndOfSong: () => void; onOff: () => void }) {
  const t = useT();
  const [n, setN] = useState(start);
  const [w, setW] = useState(0);
  const last = useRef(start);
  const list = useRef<FlatList<number>>(null);
  const placed = useRef(false);
  const pad = w / 2 - 1;
  return (
    <View>
      <Text style={{ color: look.soft, fontSize: 15, textAlign: 'center', marginTop: 4 }}>{t('popup.stopsAt')}</Text>
      <Text accessibilityLiveRegion="polite" allowFontScaling={false} style={{ color: look.ink, fontSize: 72, lineHeight: 84, fontWeight: '600', letterSpacing: -2, textAlign: 'center', fontVariant: ['tabular-nums'] }}>{clock(n)}</Text>
      <View
        onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t('popup.inMin', { n })}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => setN((v) => Math.max(1, Math.min(MAX, v + (e.nativeEvent.actionName === 'increment' ? 5 : -5))))}
        style={{ height: 66, marginTop: 14 }}
      >
        {w ? (
          <FlatList
            ref={list}
            horizontal
            data={PIECES}
            keyExtractor={String}
            renderItem={({ item }) => <Ruler from={item} ink={look.ink} soft={look.soft} />}
            getItemLayout={(_, i) => ({ length: 15 * STEP, offset: 15 * STEP * i, index: i })}
            contentContainerStyle={{ paddingLeft: pad, paddingRight: pad }}
            // start under the mark: once, when the list knows its full width
            onContentSizeChange={() => {
              if (placed.current) return;
              placed.current = true;
              list.current?.scrollToOffset({ offset: start * STEP, animated: false });
            }}
            initialNumToRender={Math.ceil((start + 60) / 15)}
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            snapToInterval={STEP}
            scrollEventThrottle={16}
            onScroll={(e) => {
              if (!placed.current) return;
              const v = Math.max(1, Math.min(MAX, Math.round(e.nativeEvent.contentOffset.x / STEP)));
              if (v === last.current) return;
              last.current = v;
              setN(v);
              if (v % 5 === 0) hapticTick();
            }}
          />
        ) : null}
        <View pointerEvents="none" style={{ position: 'absolute', left: pad - 1, top: 0, width: 4, height: 44, borderRadius: 2, backgroundColor: look.edge ? '#E2401B' : look.accent }} />
        <LinearGradient pointerEvents="none" colors={[look.sheet, `${look.sheet}00`]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 90 }} />
        <LinearGradient pointerEvents="none" colors={[`${look.sheet}00`, look.sheet]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 90 }} />
      </View>
      <Text style={{ color: look.ink, fontSize: 16, fontWeight: '600', textAlign: 'center', marginTop: 8, marginBottom: running ? 8 : 22 }}>{t('popup.inMin', { n })}</Text>
      {running ? <PopRow look={look} centre label={t('sleep.off')} danger onPress={onOff} /> : null}
      <PopButtons look={look} quiet={{ label: t('sleep.chipEnd'), onPress: onEndOfSong }} main={{ label: t('popup.start'), onPress: () => onStart(n) }} />
    </View>
  );
}
