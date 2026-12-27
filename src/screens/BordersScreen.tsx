// Profile borders (08/12): the listening streak and the borders it unlocks. Reached from the account drawer and from
// Alex's unlock message. Borders stay once unlocked, even if the streak ends; tap one to wear it.
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/T';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { useT, type StringKey } from '../i18n';
import { useNav } from '../nav/Nav';
import { useAnimatedBack } from '../nav/SwipeBack';
import { useContentInsets } from '../components/FloatingDock';
import { FrostFill } from '../components/kit/FrostFill';
import { GlassFill, glassShadow } from '../components/Glass';
import { Tap } from '../components/Tap';
import { Count } from '../components/Count';
import { Alex } from '../components/Alex';
import { RingAvatar } from '../components/StreakAvatar';
import { useProfile } from '../data/profile';
import { BORDERS, spendFreeze, useStreak, wearBorder } from '../data/streak';
import { FRAMES_ON, isPremiumFrame, ownedFrames, useFrame, wearFrame } from '../data/frames';

export function BordersScreen() {
  const { theme } = useTheme();
  const t = useT();
  const { pop: popPage } = useNav();
  const goBack = useAnimatedBack() ?? popPage;
  const pad = useContentInsets();
  const s = useStreak();
  const profile = useProfile();
  const frame = useFrame();
  const { text, textSecondary, accent, onAccent } = theme.colors;
  const dark = theme.colors.glassTint === 'dark';
  const initial = profile.name.slice(0, 1).toUpperCase();
  const card = [styles.card]; // 11/12 (Tyson): every card here is a light frost, no glass and no shadow

  return (
    <ScrollView contentContainerStyle={{ paddingTop: pad.top + 8, paddingBottom: pad.bottom + pad.endPadding + 24, paddingHorizontal: 16 }}>
      <View style={styles.head}>
        <Tap kind="button" radius={21} onPress={goBack} hitSlop={8} accessibilityLabel={t('common.back' as StringKey)} style={styles.circle}>
          <FrostFill radius={21} />
          <Ionicons name="chevron-back" size={22} color={text} />
        </Tap>
        <Text style={[styles.title, { color: text }]}>{t('streak.borders')}</Text>
        <View style={{ width: 42 }} />
      </View>

      {/* 09/12: Alex's hat rises above his own box and was cut by the card's edge; the card leaves room for it, and the
          bottom gets the same visual margin so the group sits in the middle */}
      <View style={[...card, { alignItems: 'center', paddingTop: 48, paddingBottom: 28 }]}>
        <FrostFill radius={24} />
        <Alex size={72} mood={s.listenedToday ? 'happy' : 'open'} />
        <Count value={s.current} prefix="🔥 " style={[styles.big, { color: text }]} />
        <Text style={{ color: text, opacity: 0.8, fontSize: 14 }}>{t('streak.days', { best: s.best })}</Text>
        <Text style={{ color: text, opacity: 0.8, fontSize: 13, marginTop: 10, textAlign: 'center' }}>
          {s.listenedToday ? t('streak.doneToday') : t('streak.notYet')}
        </Text>
        {!s.listenedToday && s.current > 0 && s.freezeLeft && (
          <Tap kind="button" radius={20} onPress={spendFreeze} style={[styles.btn, { backgroundColor: accent }]}>
            <Text style={{ color: onAccent, fontWeight: '700' }}>{t('alexMsg.freeze')}</Text>
          </Tap>
        )}
        <Text style={{ color: text, opacity: 0.7, fontSize: 12, marginTop: 10 }}>{s.freezeLeft ? t('streak.freezeLeft') : t('streak.freezeUsed')}</Text>
      </View>

      <Text style={[styles.section, { color: text }]}>{t('streak.pick')}</Text>
      <View style={styles.grid}>
        <Tap kind="button" radius={20} onPress={() => wearBorder(null)} style={[...card, styles.tile, s.border === null && { borderColor: accent, borderWidth: 2 }]}>
          <FrostFill radius={20} />
          <RingAvatar size={64} ring={null} uri={profile.avatar} color={profile.avatarColor} initial={initial} />
          <Text style={[styles.tileName, { color: text }]}>{t('alex.acc.none')}</Text>
        </Tap>
        {BORDERS.map((b) => {
          const have = s.unlocked.includes(b.id);
          const on = s.border === b.id;
          return (
            <Tap
              key={b.id}
              kind="button"
              radius={20}
              disabled={!have}
              onPress={() => wearBorder(b.id)}
              accessibilityState={{ selected: on, disabled: !have }}
              style={[...card, styles.tile, on && { borderColor: accent, borderWidth: 2 }]}
            >
              <FrostFill radius={20} />
              <View style={{ opacity: have ? 1 : 0.35 }}>
                <RingAvatar size={64} ring={b.id} uri={profile.avatar} color={profile.avatarColor} initial={initial} />
              </View>
              {!have && <Ionicons name="lock-closed" size={18} color={text} style={styles.lock} />}
              <Text style={[styles.tileName, { color: text }]}>{t(`border.${b.id}` as StringKey)}</Text>
              <Text style={{ color: text, opacity: on ? 1 : 0.75, fontSize: 11.5, fontWeight: on ? '700' : '500' }}>{have ? (on ? t('streak.wearing') : t('alex.owned')) : t('streak.need', { n: b.days })}</Text>
            </Tap>
          );
        })}
      </View>
      <Text style={{ color: textSecondary, fontSize: 12, marginTop: 14, textAlign: 'center' }}>{t('streak.localNote')}</Text>

      {/* Avatar frames: four free ones, and premium sets (bought later; open to everyone on the test builds) */}
      {FRAMES_ON && (
      <>
          <Text style={[styles.section, { color: text }]}>{t('frame.title')}</Text>
          <View style={styles.grid}>
            {[null, ...ownedFrames()].map((id) => {
              const on = frame === id;
              return (
                <Tap key={id ?? 'none'} kind="button" radius={20} onPress={() => wearFrame(id)} accessibilityState={{ selected: on }} style={[...card, styles.frameTile, on && { borderColor: accent, borderWidth: 2 }]}>
                  <FrostFill radius={20} />
                  <View style={{ height: 124, alignItems: 'center', justifyContent: 'center' }}>
                    <RingAvatar size={62} ring={null} frame={id} animated uri={profile.avatar} color={profile.avatarColor} initial={initial} />
                  </View>
                  <Text style={[styles.tileName, { color: text, marginTop: 0 }]}>{id ? t(`frame.${id}` as StringKey) : t('alex.acc.none')}</Text>
                  <Text style={{ color: text, opacity: on ? 1 : 0.75, fontSize: 11.5, fontWeight: on ? '700' : '500' }}>{on ? t('streak.wearing') : isPremiumFrame(id) ? t('frame.premium') : ' '}</Text>
                </Tap>
              );
            })}
          </View>
          <Text style={{ color: textSecondary, fontSize: 12, marginTop: 14, textAlign: 'center' }}>{t('frame.note')}</Text>
      </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  circle: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '800' },
  card: { borderRadius: 24, borderCurve: 'continuous', padding: 14, overflow: 'hidden' },
  big: { fontSize: 40, fontWeight: '900', marginTop: 8 },
  btn: { marginTop: 14, height: 44, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  section: { fontSize: 17, fontWeight: '800', marginTop: 24, marginBottom: 10, marginLeft: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '31%', flexGrow: 1, alignItems: 'center', gap: 4, paddingVertical: 14 },
  frameTile: { width: '47%', flexGrow: 1, alignItems: 'center', gap: 4, paddingVertical: 12 },
  tileName: { fontSize: 13, fontWeight: '700', marginTop: 6 },
  lock: { position: 'absolute', top: 36, alignSelf: 'center' },
});
