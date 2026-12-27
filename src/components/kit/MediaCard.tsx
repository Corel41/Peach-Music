// Tall cover card (Home redesign, Serene style, Tyson 07/12): the cover fills the card; a small line, the big title and
// the artist's name (plain text, no pill since 10/12) sit at the bottom over a dark fade.
import React from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import { Text } from '../T';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { SmartImage } from '../Cover';
import { Tap } from '../Tap';
import { useTheme } from '../../theme/ThemeProvider';
import { coverEdgeSunk, coverWell } from './pill';

export const MEDIA_W = 210;
const H = 270;
const R = 26;

export function MediaCard({ title, top, playing, count, thumb, onPress, onTop, onLongPress, testID }: {
  onTop?: () => void; // tapping the artist's name does this instead of the card's own action
  title: string;
  top?: string; // the line under the title (artist); leave out for none
  playing?: boolean; // shows a small speaker beside the count
  count?: string; // small line above the title
  thumb?: string;
  onPress: () => void;
  onLongPress?: () => void;
  testID?: string;
}) {
  const { theme, landscape } = useTheme();
  return (
    // sideways: a smaller card (10/12, 270 pt was more than half of the short side)
    <Tap kind="card" radius={R} onPress={onPress} onLongPress={onLongPress} testID={testID} style={[styles.card, landscape && { width: 156, height: 200 }, coverEdgeSunk(R)]}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: R - (coverEdgeSunk(R).borderWidth ?? 0), overflow: 'hidden', backgroundColor: theme.colors.surface }]}>
        {thumb ? <SmartImage url={thumb} size={Math.round(H * PixelRatio.get())} style={StyleSheet.absoluteFill} /> : (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
            <Ionicons name="musical-notes" size={44} color={theme.colors.textSecondary} />
          </View>
        )}
        <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.68)']} locations={[0.4, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
        {coverWell(R) && <View pointerEvents="none" style={coverWell(R)} />}
        <View style={styles.bottom} pointerEvents="box-none">
          {(!!count || playing) && (
            <View style={styles.countRow} pointerEvents="none">
              {!!count && <Text numberOfLines={1} style={styles.count}>{count}</Text>}
              {playing && <Ionicons name="volume-medium" size={13} color="rgba(255,255,255,0.85)" />}
            </View>
          )}
          <Text numberOfLines={2} style={styles.title} pointerEvents="none">{title}</Text>
          {!!top && (onTop ? (
            <Tap kind="button" radius={8} onPress={onTop} hitSlop={8} accessibilityRole="button" accessibilityLabel={top} style={styles.byTap}>
              <Text numberOfLines={1} style={styles.by}>{top}</Text>
            </Tap>
          ) : (
            <Text numberOfLines={1} style={[styles.by, styles.byTap]}>{top}</Text>
          ))}
        </View>
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  card: { width: MEDIA_W, height: H, borderCurve: 'continuous' },
  bottom: { position: 'absolute', left: 14, right: 14, bottom: 14 },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  by: { color: 'rgba(255,255,255,0.8)', fontSize: 13, fontWeight: '500' },
  byTap: { alignSelf: 'flex-start', marginTop: 3 },
  count: { color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: '600' },
  title: { color: '#FFFFFF', fontSize: 19, fontWeight: '800', lineHeight: 22, marginTop: 2 },
});
