// First-run flow (11/12, Tyson approved the mocks): Welcome → Language → Sign in → Country → Age group → Occupation.
// This file holds the shared pieces (top bar, the black button, option rows) and every step except sign-in, which
// stays in AuthScreen. Since 16/12 they are drawn in the Dot style (light or dark with the phone), whatever the app's
// theme: buttons raised, fields and choices in wells, the chosen one a raised block with a red dot. Welcome and Language
// are always in English (the language is not chosen yet).
//
// Welcome → Language (the one authored transition): the speech bubble tucks into Alex, Alex hops, winks and drops
// into the button, the button gulps, the headline fades. Everything runs on the UI thread. Reduce Motion: a plain fade.
import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '../../components/vibrate';
import Animated, { Easing, FadeIn, FadeInDown, FadeInLeft, FadeInRight, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { AlexPixel } from '../../components/AlexFlat';
import { Text, TextInput } from '../../components/T';
import { useTheme } from '../../theme/ThemeProvider';
import { deviceCountry } from '../../theme/deviceRegion';
import { useT, type Language, type StringKey } from '../../i18n';
import { COUNTRIES, countryName, getCountry } from '../../data/country';
import { AGE_GROUPS, OCCUPATIONS, saveAbout, type AgeGroup, type Occupation } from '../../data/about';
import { DotChoice, DotTitle, DotTray, dotText, EASE_OUT, useDot } from './kit';
import { useWelcomeScale, WelcomeFrame } from './Onboarding';

const FLOW_STEPS = 5; // language, sign in, country, age, occupation

// ---- shared pieces ----------------------------------------------------------------------------------------------

// Back (a raised round button), the progress dots (done = ink, now = red, to come = a small well), Skip
export function FlowTop({ at, count = FLOW_STEPS, onBack, onSkip }: { at: number; count?: number; onBack?: () => void; onSkip?: () => void }) {
  const t = useT();
  const d = useDot();
  return (
    <View style={styles.top}>
      <View style={{ width: 56 }}>
        {onBack && (
          <Pressable onPress={onBack} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back" style={({ pressed }) => [styles.back, d.up, pressed && { transform: [{ scale: 0.94 }] }]}>
            <Ionicons name="chevron-back" size={20} color={d.ink} />
          </Pressable>
        )}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        {Array.from({ length: count }, (_, i) =>
          i < at ? <View key={i} style={[styles.pip, { backgroundColor: d.ink }]} /> : i === at ? <View key={i} style={[styles.pip, { width: 9, height: 9, backgroundColor: d.red }]} /> : <View key={i} style={[styles.pip, d.well]} />
        )}
      </View>
      <View style={{ width: 56, alignItems: 'flex-end' }}>
        {onSkip && (
          <Pressable onPress={onSkip} hitSlop={10} accessibilityRole="button">
            <Text style={[dotText(15), { color: d.t2 }]}>{t('flow.skip')}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

// The main button at the bottom of every step: an ink pill, same place and size on all of them
export function Cta({ label, onPress, disabled, busy }: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean }) {
  const d = useDot();
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.cta, { backgroundColor: d.ink, opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
      <Text numberOfLines={1} style={[dotText(18, true), { color: d.bg }]}>{busy ? '…' : label}</Text>
    </Pressable>
  );
}


// ---- Welcome ----------------------------------------------------------------------------------------------------

export function WelcomeStep({ onNext }: { onNext: () => void }) {
  const scale = useWelcomeScale();
  const reduced = useReducedMotion();
  const d = useDot();
  const BALL = Math.round(170 * scale);
  const [going, setGoing] = useState(false);
  // pixel Alex blinks (his eyes go flat for a moment) every few seconds, and winks once on his way down
  const [shut, setShut] = useState(false);

  const head = useSharedValue(1); // headline: 1 shown → 0 gone
  const bub = useSharedValue(0); // bubble: 0 out → 1 tucked into Alex
  const hop = useSharedValue(0); // Alex: translateY, pt
  const gulpX = useSharedValue(1);
  const gulpY = useSharedValue(1);
  const label = useSharedValue(1);

  useEffect(() => {
    if (reduced || going) return;
    const id = setInterval(() => {
      setShut(true);
      setTimeout(() => setShut(false), 140);
    }, 4000);
    return () => clearInterval(id);
  }, [reduced, going]);

  const go = () => {
    if (going) return;
    setGoing(true);
    if (reduced) {
      head.value = withTiming(0, { duration: 200 });
      setTimeout(onNext, 220);
      return;
    }
    head.value = withTiming(0, { duration: 340, easing: EASE_OUT });
    bub.value = withTiming(1, { duration: 200, easing: Easing.bezier(0.5, 0, 0.9, 0.5) });
    hop.value = withDelay(140, withSequence(withTiming(-20, { duration: 135, easing: Easing.out(Easing.quad) }), withTiming(BALL + 90, { duration: 385, easing: Easing.bezier(0.55, 0, 0.9, 0.45) })));
    setTimeout(() => setShut(true), 200);
    setTimeout(() => setShut(false), 440);
    label.value = withDelay(440, withTiming(0, { duration: 200 }));
    gulpX.value = withDelay(500, withSequence(withTiming(1.035, { duration: 120 }), withTiming(0.99, { duration: 120 }), withTiming(1, { duration: 100 })));
    gulpY.value = withDelay(500, withSequence(withTiming(1.2, { duration: 120 }), withTiming(0.96, { duration: 120 }), withTiming(1, { duration: 100 })));
    // the haptic lands with Alex, not when the animation ends
    setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}), 500);
    setTimeout(onNext, 760);
  };

  const headStyle = useAnimatedStyle(() => ({ opacity: head.value, transform: [{ translateY: (head.value - 1) * 12 }] }));
  const bubStyle = useAnimatedStyle(() => ({ opacity: 1 - bub.value, transform: [{ translateY: bub.value * 22 }, { scale: 1 - 0.9 * bub.value }] }));
  const hopStyle = useAnimatedStyle(() => ({ transform: [{ translateY: hop.value }] }));
  const ctaStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: gulpX.value }, { scaleY: gulpY.value }] }));
  const labelStyle = useAnimatedStyle(() => ({ opacity: label.value }));

  return (
    <WelcomeFrame>
      {/* the sticker and the two lines sit in the middle of the space between the top and Alex's bubble */}
      <Animated.View style={[{ flex: 1, alignItems: 'center', justifyContent: 'center' }, headStyle]}>
        <View style={[styles.sticker, d.up]}>
          <Text allowFontScaling={false} style={[dotText(68 * scale, true), { color: d.ink, includeFontPadding: false, lineHeight: 80 * scale }]}>ZYX</Text>
          <View style={[styles.stickerDot, { backgroundColor: d.red }]} />
        </View>
        <Text allowFontScaling={false} style={[dotText(34 * scale, true), { color: d.ink, textAlign: 'center', lineHeight: 38 * scale, marginTop: 22, letterSpacing: 2 }]}>
          {'YOUR MUSIC\n'}
          <Text style={{ color: d.t2 }}>YOUR WAY</Text>
        </Text>
      </Animated.View>

      {/* Alex and his bubble: clipped at the button's top edge, so he drops out of sight "into" the button */}
      <View pointerEvents="none" style={{ height: BALL + 76, paddingTop: 24, alignItems: 'center', overflow: 'hidden' }}>
        <Animated.View style={[{ alignItems: 'center' }, hopStyle]}>
          <Animated.View style={[{ marginBottom: 14 }, bubStyle]}>
            <View style={[styles.bubble, d.up]}>
              <Text style={[dotText(15, true), { color: d.ink }]}>Make it yours.</Text>
            </View>
          </Animated.View>
          <AlexPixel size={BALL} mood={shut ? 'blink' : 'open'} dark={d.dark} />
        </Animated.View>
      </View>

      <Animated.View style={ctaStyle}>
        <Pressable onPress={go} accessibilityRole="button" accessibilityLabel="Get started" style={({ pressed }) => [styles.cta, { backgroundColor: d.ink, transform: [{ scale: pressed && !going ? 0.97 : 1 }] }]}>
          <Animated.Text style={[dotText(18, true), { color: d.bg }, labelStyle]}>Get started</Animated.Text>
        </Pressable>
      </Animated.View>
    </WelcomeFrame>
  );
}

// ---- Language (always in English: nothing is chosen yet) --------------------------------------------------------

const deviceLanguage = (): Language => {
  try {
    return /^vi\b/i.test(Intl.DateTimeFormat().resolvedOptions().locale) ? 'vi' : 'en';
  } catch {
    return 'en';
  }
};

export function LanguageStep({ onNext, first }: { onNext: () => void; first?: boolean }) {
  const { theme, setLanguage } = useTheme();
  const scale = useWelcomeScale();
  const reduced = useReducedMotion();
  const phone = useMemo(deviceLanguage, []);
  const d = useDot();
  const [lang, setLang] = useState<Language>(first ? phone : theme.language);
  // the app speaks the chosen language from this tap on
  useEffect(() => {
    if (theme.language !== lang) setLanguage(lang);
  }, [lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const opts: { id: Language; title: string; sub: string }[] = [
    { id: 'vi', title: 'Tiếng Việt', sub: 'Vietnamese' },
    { id: 'en', title: 'English', sub: 'English' },
  ];
  return (
    <WelcomeFrame>
      <Animated.View entering={reduced ? FadeIn.duration(150) : FadeInDown.duration(360).easing(EASE_OUT)} style={{ flex: 1 }}>
        <FlowTop at={0} />
        <DotTitle size={46 * scale}>{'Pick your\nlanguage'}</DotTitle>
        <Text style={[styles.sub, dotText(14), { color: d.t2 }]}>You can change it later in Settings.</Text>
        <DotTray>
          {opts.map((o) => (
            <DotChoice key={o.id} lead={o.id.toUpperCase()} title={o.title} sub={o.id === phone ? `${o.sub} · matches your phone` : o.sub} on={lang === o.id} onPress={() => setLang(o.id)} />
          ))}
        </DotTray>
      </Animated.View>
      <Cta label="Continue" onPress={onNext} />
    </WelcomeFrame>
  );
}

// ---- Country, age group, occupation -----------------------------------------------------------------------------

type AboutStep = 'country' | 'age' | 'job';
const fold = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// base: how many steps came before on the dashes (2 after language + sign-in, 0 when an existing user is asked alone).
// preview (admin): nothing is saved.
export function AboutFlow({ onDone, base = 2, preview }: { onDone: () => void; base?: number; preview?: boolean }) {
  const t = useT();
  const { theme } = useTheme();
  const scale = useWelcomeScale();
  const reduced = useReducedMotion();
  const count = base + 3;
  const [step, setStep] = useState<AboutStep>('country');
  const [back, setBack] = useState(false);
  const phone = useMemo(() => deviceCountry() ?? getCountry(), []);
  const [country, setCountryCode] = useState(() => (COUNTRIES.some((c) => c.code === phone) ? phone : 'US'));
  const [age, setAge] = useState<AgeGroup | null>(null);
  const [job, setJob] = useState<Occupation | null>(null);
  const [q, setQ] = useState('');
  const d = useDot();

  const move = (to: AboutStep, backwards = false) => {
    setBack(backwards);
    setStep(to);
  };
  const finish = (a: AgeGroup | null, j: Occupation | null) => {
    if (!preview) saveAbout({ country, age: a, job: j, language: theme.language });
    onDone();
  };

  const list = useMemo(() => {
    const k = fold(q.trim());
    return k ? COUNTRIES.filter((c) => fold(c.name).includes(k) || c.code.toLowerCase() === k) : COUNTRIES;
  }, [q]);

  const enter = reduced ? FadeIn.duration(150) : (back ? FadeInLeft : FadeInRight).duration(300).easing(EASE_OUT);
  const exit = reduced ? undefined : FadeOut.duration(140);

  return (
    <WelcomeFrame>
      {step === 'country' && (
        <Animated.View key="country" entering={enter} exiting={exit} style={{ flex: 1 }}>
          <FlowTop at={base} count={count} />
          <DotTitle size={44 * scale}>{t('flow.country.title')}</DotTitle>
          <Text style={[styles.sub, dotText(14), { color: d.t2 }]}>{t('flow.country.sub')}</Text>
          <View style={[styles.field, d.well]}>
            <Ionicons name="search" size={18} color={d.t2} />
            <TextInput value={q} onChangeText={setQ} placeholder={t('flow.country.search')} placeholderTextColor={d.t2} autoCorrect={false} autoCapitalize="none" style={[styles.input, dotText(16), { color: d.ink }]} />
            {!!q && (
              <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityLabel="Clear">
                <Ionicons name="close" size={18} color={d.ink} />
              </Pressable>
            )}
          </View>
          {!q && (
            <>
              <Text style={[styles.sectText, dotText(12), { color: d.t2 }]}>{(country === phone ? t('flow.country.detected') : countryName(country)).toUpperCase()}</Text>
              <DotTray>
                <DotChoice lead={country} title={countryName(country)} on onPress={() => {}} />
              </DotTray>
            </>
          )}
          <View style={styles.sect}>
            <Text style={[dotText(12), { color: d.t2 }]}>{t('flow.country.all').toUpperCase()}</Text>
            <Text style={[dotText(12), { color: d.t2 }]}>{list.length}</Text>
          </View>
          <View style={[styles.list, d.well]}>
            <FlatList
              data={list}
              keyExtractor={(c) => c.code}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              initialNumToRender={12}
              getItemLayout={(_, index) => ({ length: 46, offset: 46 * index, index })}
              renderItem={({ item }) => {
                const on = item.code === country;
                return (
                  <Pressable
                    onPress={() => {
                      setCountryCode(item.code);
                      setQ('');
                      Haptics.selectionAsync().catch(() => {});
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    style={[styles.row, on && d.up]}
                  >
                    <Text style={[dotText(14), { color: d.t2, width: 26 }]}>{item.code}</Text>
                    <Text numberOfLines={1} style={[dotText(15, true), { color: d.ink, flex: 1 }]}>{item.name}</Text>
                    {on && <View style={[styles.red, { backgroundColor: d.red }]} />}
                  </Pressable>
                );
              }}
            />
          </View>
          <View style={{ height: 12 }} />
          <Cta label={t('auth.continue')} onPress={() => move('age')} />
        </Animated.View>
      )}

      {step === 'age' && (
        <Animated.View key="age" entering={enter} exiting={exit} style={{ flex: 1 }}>
          <FlowTop at={base + 1} count={count} onBack={() => move('country', true)} onSkip={() => { setAge(null); move('job'); }} />
          <DotTitle size={46 * scale}>{t('flow.age.title')}</DotTitle>
          <Text style={[styles.sub, dotText(14), { color: d.t2 }]}>{t('flow.age.sub')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {AGE_GROUPS.map((a, i) => {
              const on = age === a;
              return (
                <Animated.View key={a} entering={reduced ? undefined : FadeInDown.duration(300).delay(i * 40).easing(EASE_OUT)} style={{ width: '46%', flexGrow: 1 }}>
                  {/* each age is a well; the chosen one holds a raised block with a red dot (16/12) */}
                  <Pressable onPress={() => setAge(a)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={t(`flow.age.${a}` as StringKey)} style={({ pressed }) => [styles.tile, d.well, { transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
                    <View style={[styles.tileIn, on && d.up]}>
                      {on && <View style={[styles.red, { position: 'absolute', top: 12, right: 12, backgroundColor: d.red }]} />}
                      <Text numberOfLines={1} adjustsFontSizeToFit style={[dotText(26 * scale, true), { color: d.ink }]}>{t(`flow.age.${a}` as StringKey)}</Text>
                    </View>
                  </Pressable>
                </Animated.View>
              );
            })}
          </View>
          <View style={{ flex: 1 }} />
          <Cta label={t('auth.continue')} disabled={!age} onPress={() => move('job')} />
        </Animated.View>
      )}

      {step === 'job' && (
        <Animated.View key="job" entering={enter} exiting={exit} style={{ flex: 1 }}>
          <FlowTop at={base + 2} count={count} onBack={() => move('age', true)} onSkip={() => finish(age, null)} />
          <DotTitle size={46 * scale}>{t('flow.job.title')}</DotTitle>
          <Text style={[styles.sub, dotText(14), { color: d.t2 }]}>{t('flow.job.sub')}</Text>
          <DotTray>
            {OCCUPATIONS.map((o) => (
              <DotChoice key={o} title={t(`flow.job.${o}` as StringKey)} sub={o === 'na' ? undefined : t(`flow.job.${o}.sub` as StringKey)} on={job === o} onPress={() => setJob(o)} />
            ))}
          </DotTray>
          <View style={{ flex: 1 }} />
          <Cta label={t('flow.start')} disabled={!job} onPress={() => finish(age, job)} />
        </Animated.View>
      )}
    </WelcomeFrame>
  );
}

const styles = StyleSheet.create({
  top: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  pip: { width: 8, height: 8, borderRadius: 5 },
  sub: { lineHeight: 20, marginTop: 10, marginBottom: 18 },
  cta: { height: 58, borderRadius: 29, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  sticker: { paddingHorizontal: 26, paddingTop: 6, paddingBottom: 8, borderRadius: 22, borderCurve: 'continuous', transform: [{ rotate: '-4deg' }] },
  stickerDot: { position: 'absolute', top: 12, right: 12, width: 10, height: 10, borderRadius: 5 },
  bubble: { borderRadius: 18, borderBottomLeftRadius: 6, paddingHorizontal: 16, paddingVertical: 9 },
  field: { height: 52, borderRadius: 18, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 16, marginBottom: 14 },
  input: { flex: 1, paddingVertical: 0 },
  sect: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: 4, marginTop: 16, marginBottom: 8 },
  sectText: { marginHorizontal: 4, marginBottom: 8, letterSpacing: 0.6 },
  list: { flex: 1, minHeight: 0, borderRadius: 24, borderCurve: 'continuous', padding: 6, overflow: 'hidden' },
  row: { height: 46, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderRadius: 16, borderCurve: 'continuous' },
  red: { width: 9, height: 9, borderRadius: 5 },
  tile: { height: 104, borderRadius: 22, borderCurve: 'continuous', padding: 6 },
  tileIn: { flex: 1, borderRadius: 17, borderCurve: 'continuous', justifyContent: 'flex-end', paddingHorizontal: 12, paddingBottom: 12 },
});
