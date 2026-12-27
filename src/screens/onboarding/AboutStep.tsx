// Welcome: a little about you (08/12) — age range, what you do, and when you listen. Three short pages after the
// genres, each one skippable. The answers stay on this phone (kv) and order Home's "For right now" cards.
// English only, like the other welcome screens.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../../components/T';
import Animated, { FadeIn } from 'react-native-reanimated';
import { hapticTick } from '../../components/haptics';
import { kvSet } from '../../data/db';
import { Tap } from '../../components/Tap';
import { BackButton, Dots, Hard, Headline, OB, PopButton } from './kit';
import type { MomentId } from '../../components/MomentsSection';

const AGES = ['Under 18', '18–24', '25–34', '35–44', '45+'];
const AGE_IDS = ['u18', '18-24', '25-34', '35-44', '45+'];
const JOBS: [string, string][] = [
  ['school', 'High school'],
  ['uni', 'University'],
  ['office', 'Office job'],
  ['freelance', 'Freelance'],
  ['creative', 'Creative work'],
  ['other', 'Something else'],
];
const MOMENT_CHOICES: [MomentId, string][] = [
  ['wake', '☀️ Waking up'],
  ['work', '💼 Working'],
  ['study', '📚 Studying'],
  ['workout', '🏋️ Working out'],
  ['commute', '🚌 On the way'],
  ['chill', '🍃 Unwinding'],
  ['focus', '🎧 Focusing'],
  ['party', '🎉 Partying'],
  ['sleep', '🌙 Falling asleep'],
];

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Tap
      kind="button"
      radius={22}
      onPress={() => {
        hapticTick();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={label}
    >
      <Hard offset={on ? 1 : 3} style={[styles.chip, on && { backgroundColor: OB.ink }]}>
        <Text style={[styles.chipText, on && { color: OB.acc }]}>{label}</Text>
      </Hard>
    </Tap>
  );
}

export function AboutStep({ onBack, onNext, scale }: { onBack: () => void; onNext: () => void; scale: number }) {
  const [page, setPage] = useState(0);
  const [age, setAge] = useState<string | null>(null);
  const [job, setJob] = useState<string | null>(null);
  const [moments, setMoments] = useState<MomentId[]>([]);
  const next = () => {
    if (page === 0 && age) kvSet('onboard.age', age);
    if (page === 1 && job) kvSet('onboard.job', job);
    if (page === 2) kvSet('onboard.moments', moments);
    if (page < 2) setPage(page + 1);
    else onNext();
  };
  const skip = () => (page < 2 ? setPage(page + 1) : onNext());
  const back = () => (page > 0 ? setPage(page - 1) : onBack());
  const chosen = page === 0 ? !!age : page === 1 ? !!job : moments.length > 0;
  const title = ['How old are you?', 'What do you do?', 'When do you listen?'][page];
  const hint = ['So we can pick music people your age love.', 'Your days shape what you play.', 'Pick as many as you like. Home will have a mix ready.'][page];

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Dots at={page} />
        <View style={{ flex: 1 }} />
        <Tap kind="button" radius={14} onPress={skip} hitSlop={10} accessibilityRole="button" accessibilityLabel="Skip">
          <Text style={styles.skip}>Skip</Text>
        </Tap>
      </View>
      <Animated.View key={page} entering={FadeIn.duration(220)} style={{ flex: 1 }}>
        <Headline size={44 * scale} style={{ marginTop: 14 }}>
          {title}
        </Headline>
        <Text style={styles.hint}>{hint}</Text>
        <View style={styles.wrap}>
          {page === 0 && AGES.map((a, i) => <Chip key={a} label={a} on={age === AGE_IDS[i]} onPress={() => setAge(AGE_IDS[i])} />)}
          {page === 1 && JOBS.map(([id, label]) => <Chip key={id} label={label} on={job === id} onPress={() => setJob(id)} />)}
          {page === 2 &&
            MOMENT_CHOICES.map(([id, label]) => (
              <Chip key={id} label={label} on={moments.includes(id)} onPress={() => setMoments((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]))} />
            ))}
        </View>
      </Animated.View>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 'auto' }}>
        <BackButton onPress={back} />
        <PopButton kind="ink" label={chosen ? 'Next' : 'Skip'} onPress={chosen ? next : skip} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  skip: { fontSize: 15, fontWeight: '800', color: OB.ink, opacity: 0.7 },
  hint: { fontSize: 15, fontWeight: '600', color: OB.ink, opacity: 0.8, marginTop: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 22 },
  chip: { height: 46, paddingHorizontal: 18, justifyContent: 'center', backgroundColor: OB.paper },
  chipText: { fontSize: 15, fontWeight: '800', color: OB.ink },
});
