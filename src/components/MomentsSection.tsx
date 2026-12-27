// Home "For right now" (08/12, second pass after Tyson's feedback): what fits THIS hour of THIS person's day.
// The day is picked from what they do (onboarding: office job, student, freelance…): an office worker at 7:00 gets
// "Before work", at 9:00 "At work", at 12:00 "Lunch break", after 17:30 "On the way home"… The cards are real
// playlists for that moment (YouTube Music playlist search), each showing its own cover; tap opens the playlist.
// Results are kept for the day per moment and country, so Home does not search again on every visit.
import React, { useEffect, useState } from 'react';
import { EdgeFade } from './kit/EdgeFade';
import { AppState, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './T';
import { LinearGradient } from 'expo-linear-gradient';
import { mono } from '../theme/skin';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useT, type StringKey } from '../i18n';
import { useTheme } from '../theme/ThemeProvider';
import { searchPlaylists, type Card } from '../music/ytmusic';
import { useNav } from '../nav/Nav';
import { kvGet, kvSet } from '../data/db';
import { queryFor, useCountry } from '../data/country';
import { log } from '../data/applog';
import { dayKey } from '../data/streak';
import { SmartImage } from './Cover';
import { Bone, Pulse } from './Skeleton';
import { Tap } from './Tap';

export type MomentId = 'wake' | 'work' | 'study' | 'workout' | 'commute' | 'chill' | 'focus' | 'party' | 'sleep';
type Slot = { from: number; key: string; vi: string; en: string }; // from = hour (decimal) the slot starts; the search in Vietnamese / English

// One day per kind of person. Keys are i18n keys under moment.*; the search follows the listener's country (data/country.ts)
const OFFICE: Slot[] = [
  { from: 5, key: 'wakeUp', vi: 'playlist nhạc buổi sáng nhẹ nhàng', en: 'soft morning music playlist' },
  { from: 6.5, key: 'beforeWork', vi: 'playlist nhạc trước giờ đi làm', en: 'getting ready for work music playlist' },
  { from: 8, key: 'atWork', vi: 'playlist nhạc làm việc văn phòng tập trung', en: 'office focus music playlist' },
  { from: 11.5, key: 'lunch', vi: 'playlist nhạc chill giờ nghỉ trưa', en: 'chill lunch break music playlist' },
  { from: 13.5, key: 'afternoonWork', vi: 'playlist lofi làm việc buổi chiều', en: 'lofi afternoon work playlist' },
  { from: 17.5, key: 'wayHome', vi: 'playlist nhạc tan làm đi đường', en: 'drive home music playlist' },
  { from: 19, key: 'evening', vi: 'playlist nhạc thư giãn buổi tối', en: 'evening unwind music playlist' },
  { from: 22.5, key: 'sleep', vi: 'playlist nhạc dễ ngủ', en: 'sleep relaxing music playlist' },
];
const STUDENT: Slot[] = [
  { from: 5, key: 'wakeUp', vi: 'playlist nhạc buổi sáng năng lượng', en: 'soft morning music playlist' },
  { from: 6.5, key: 'beforeClass', vi: 'playlist nhạc trên đường đi học', en: 'on the way to school music playlist' },
  { from: 8, key: 'inClass', vi: 'playlist nhạc học bài tập trung', en: 'study focus music playlist' },
  { from: 11.5, key: 'lunch', vi: 'playlist nhạc chill giờ nghỉ trưa', en: 'chill lunch break music playlist' },
  { from: 13.5, key: 'study', vi: 'playlist lofi học bài', en: 'lofi study playlist' },
  { from: 17, key: 'workout', vi: 'playlist nhạc tập thể dục sôi động', en: 'workout energy music playlist' },
  { from: 19, key: 'homework', vi: 'playlist nhạc làm bài tập buổi tối', en: 'evening homework music playlist' },
  { from: 22.5, key: 'sleep', vi: 'playlist nhạc dễ ngủ', en: 'sleep relaxing music playlist' },
];
const FREE: Slot[] = [
  { from: 5, key: 'wakeUp', vi: 'playlist nhạc buổi sáng nhẹ nhàng', en: 'soft morning music playlist' },
  { from: 8, key: 'deepWork', vi: 'playlist nhạc tập trung không lời', en: 'instrumental deep focus playlist' },
  { from: 11.5, key: 'lunch', vi: 'playlist nhạc chill giờ nghỉ trưa', en: 'chill lunch break music playlist' },
  { from: 13.5, key: 'create', vi: 'playlist nhạc sáng tạo cảm hứng', en: 'creative inspiration music playlist' },
  { from: 17.5, key: 'workout', vi: 'playlist nhạc tập gym sôi động', en: 'workout energy music playlist' },
  { from: 19, key: 'evening', vi: 'playlist nhạc thư giãn buổi tối', en: 'evening unwind music playlist' },
  { from: 22.5, key: 'sleep', vi: 'playlist nhạc dễ ngủ', en: 'sleep relaxing music playlist' },
];
function dayFor(job: string | null): Slot[] {
  if (job === 'school' || job === 'uni') return STUDENT;
  if (job === 'freelance' || job === 'creative') return FREE;
  return OFFICE; // office, other, or skipped
}
export function slotNow(job = kvGet<string>('onboard.job') ?? null, d = new Date()): Slot {
  const h = d.getHours() + d.getMinutes() / 60;
  const day = dayFor(job);
  let cur = day[day.length - 1]; // before 5:00 = the last slot (sleep)
  for (const s of day) if (h >= s.from) cur = s;
  return cur;
}

const CACHE = 'home.moments'; // { day, key, country, cards }
const saved = (key: string, country: string): Card[] | null => {
  const c = kvGet<{ day: string; key: string; country?: string; cards: Card[] }>(CACHE);
  return c && c.day === dayKey() && c.key === key && c.country === country ? c.cards : null;
};
const GRADS: [string, string][] = [
  ['#6C5CE7', '#3B2E8F'],
  ['#4F7CFF', '#2A3D8F'],
  ['#FF4D6D', '#A3122E'],
  ['#20B2AA', '#11615C'],
  ['#FFB547', '#C2410C'],
  ['#3D3B8E', '#14123A'],
];

export function MomentsSection({ Title }: { Title: React.ComponentType<{ title: string; right?: React.ReactNode }> }) {
  const t = useT();
  const { theme, landscape } = useTheme();
  const { push } = useNav();
  const country = useCountry();
  const [slot, setSlot] = useState(() => slotNow());
  // Home stays mounted for days: look at the clock again each time the app comes back
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && setSlot(slotNow()));
    return () => sub.remove();
  }, []);
  const [cards, setCards] = useState<Card[] | null>(() => saved(slot.key, country));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const kept = saved(slot.key, country);
    setCards(kept);
    setFailed(false);
    if (kept) return;
    let alive = true;
    searchPlaylists(queryFor(country, slot.vi, slot.en), country)
      .then((list) => {
        // the same playlist re-uploaded by several channels shows once
        const seen = new Set<string>();
        const top = list.filter((c) => c.thumb && !seen.has(c.title.toLowerCase()) && !!seen.add(c.title.toLowerCase())).slice(0, 8);
        if (!alive) return;
        setCards(top);
        log('ui', `home moments: ${slot.key}, country ${country || '?'}, ${top.length} playlists`);
        if (top.length) kvSet(CACHE, { day: dayKey(), key: slot.key, country, cards: top });
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [slot.key, country]); // eslint-disable-line react-hooks/exhaustive-deps

  if (failed || (cards && cards.length === 0)) return null; // nothing to show rather than an empty row
  const open = (c: Card) => {
    log('ui', `home moments: ${slot.key} → ${c.title}`);
    push({ type: 'collection', source: 'yt', kind: 'playlist', id: c.id, title: c.title, thumb: c.thumb });
  };
  return (
    <View>
      <Title title={t('home.section.moments')} />
      <Text style={[styles.moment, { color: theme.colors.textSecondary }]}>{t(`moment.${slot.key}` as StringKey)}</Text>
      <EdgeFade on={landscape} style={{ marginHorizontal: -16 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 16 }} style={landscape ? undefined : { marginHorizontal: -16 }}>
        {cards === null
          ? (
            <Pulse style={{ flexDirection: 'row', gap: 12 }}>
              {[0, 1, 2].map((i) => (
                <Bone key={i} w={150} h={170} r={20} />
              ))}
            </Pulse>
          )
          : cards.map((c, i) => (
              <Animated.View key={c.id} entering={FadeIn.duration(220)}>
              <Tap kind="card" radius={20} onPress={() => open(c)} accessibilityLabel={c.title} style={[styles.card, landscape && styles.land]}>
                <LinearGradient colors={[mono(GRADS[i % GRADS.length][0]), mono(GRADS[i % GRADS.length][1])]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                <SmartImage url={c.thumb!} size={300} style={StyleSheet.absoluteFill} />
                <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.15)', 'rgba(0,0,0,0.78)']} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
                <View style={{ flex: 1 }} />
                <Text numberOfLines={2} style={styles.name}>{c.title}</Text>
                {!!c.subtitle && <Text numberOfLines={1} style={styles.sub}>{c.subtitle}</Text>}
              </Tap>
              </Animated.View>
            ))}
      </ScrollView>
      </EdgeFade>
    </View>
  );
}

const styles = StyleSheet.create({
  moment: { fontSize: 14, fontWeight: '600', marginTop: -6, marginBottom: 12 },
  land: { width: 128, height: 146 },
  card: { width: 150, height: 170, borderRadius: 20, borderCurve: 'continuous', overflow: 'hidden', padding: 12 },
  name: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', lineHeight: 19 },
  sub: { color: 'rgba(255,255,255,0.8)', fontSize: 11.5, marginTop: 3 },
});
