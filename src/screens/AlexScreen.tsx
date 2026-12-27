// Alex customizer (08/12 design): big Alex on a coloured stage, a line he says about the choice, then three tabs —
// Colour (smoke / solid, palette, seasonal auto-dress), Accessories (owned + locked by streak) and Moods (preview).
// Opened by tapping Alex in any tab header.
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/T';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { useT } from '../i18n';
import { useNav } from '../nav/Nav';
import { useAnimatedBack } from '../nav/SwipeBack';
import { useContentInsets } from '../components/FloatingDock';
import { FrostFill } from '../components/kit/FrostFill';
import { GlassFill, glassShadow } from '../components/Glass';
import { SegmentSwitch } from '../components/kit/LibrarySwitch';
import { showToast } from '../components/toastBridge';
import { Tap } from '../components/Tap';
import { Alex } from '../components/Alex';
import { useActionSheet } from '../components/ActionSheet';
import {
  ALEX_ACCESSORIES,
  ALEX_PALETTES,
  ALEX_SOLIDS,
  alexGlow,
  effectiveLook,
  setAlexLook,
  useAlexLook,
  type AlexAccessory,
  type AlexMood,
  type AlexPalette,
  type AlexSolid,
} from '../data/alex';
import { useStreak } from '../data/streak';
import type { StringKey } from '../i18n';

// accessories still to come, unlocked by the listening streak (days)
const LOCKED: { icon: React.ComponentProps<typeof Ionicons>['name']; key: StringKey; days: number }[] = [
  { icon: 'gift-outline', key: 'alex.acc.bow', days: 7 },
  { icon: 'trophy-outline', key: 'alex.acc.crown', days: 14 },
  { icon: 'glasses-outline', key: 'alex.acc.glasses', days: 30 },
  { icon: 'happy-outline', key: 'alex.acc.ears', days: 60 },
];
const MOODS: AlexMood[] = ['open', 'happy', 'sad', 'sleepy', 'asleep', 'blink'];

export function AlexScreen() {
  const { theme } = useTheme();
  const t = useT();
  const { pop: popPage } = useNav();
  const goBack = useAnimatedBack() ?? popPage;
  const pad = useContentInsets();
  const { openInput } = useActionSheet();
  const saved = useAlexLook();
  const shown = effectiveLook(saved);
  const streak = useStreak();
  const [tab, setTab] = useState(0);
  const [mood, setMood] = useState<AlexMood>('open');
  const { text, textSecondary } = theme.colors;
  const dark = theme.colors.glassTint === 'dark';

  const line = useMemo(() => {
    if (shown.accessory === 'phones') return t('alex.say.phones');
    if (shown.accessory === 'hat') return t('alex.say.hat');
    return t((shown.palette === 'noel' ? 'alex.say.noel2' : `alex.say.${shown.palette}`) as StringKey);
  }, [shown.accessory, shown.palette, t]);

  const circle = (icon: React.ComponentProps<typeof Ionicons>['name'], label: string, onPress: () => void) => (
    <Tap kind="button" radius={21} onPress={onPress} hitSlop={8} accessibilityLabel={label} style={styles.circle}>
      {/* 11/12 (Tyson): light frost (was glass) */}
      <FrostFill radius={21} />
      <Ionicons name={icon} size={21} color={text} />
    </Tap>
  );
  const pick = (patch: Parameters<typeof setAlexLook>[0]) => setAlexLook(patch);
  const rename = () =>
    openInput({
      title: t('alex.rename'),
      placeholder: 'Alex',
      initial: saved.name,
      onSubmit: (s) => {
        const n = s.trim().slice(0, 16);
        if (n) setAlexLook({ name: n });
      },
    });

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: pad.top + 8, paddingBottom: pad.bottom + pad.endPadding, paddingHorizontal: 16, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
      <View style={styles.head}>
        {circle('chevron-back', 'back', goBack)}
        <Tap kind="row" radius={14} onPress={rename} accessibilityLabel={t('alex.rename')} style={styles.nameBtn}>
          <Text numberOfLines={1} style={{ color: text, fontSize: 18, fontWeight: '700' }}>{saved.name}</Text>
          <Ionicons name="pencil" size={14} color={textSecondary} />
        </Tap>
        {/* 12/12 (Tyson): turn Alex's speech bubble on Home off or on */}
        {circle(saved.bubble === false ? 'chatbubble-outline' : 'chatbubble-ellipses', t('alex.bubble'), () => {
          const on = saved.bubble === false;
          pick({ bubble: on });
          showToast(on ? 'alex.bubbleOn' : 'alex.bubbleOff');
        })}
      </View>

      {/* stage: Alex and the line he says (09/12: the coloured floor light under him is gone — it read as a hard bar) */}
      <View style={styles.stage}>
        <Alex size={150} mood={tab === 2 ? mood : 'open'} />
      </View>
      <View style={styles.say}>
        <FrostFill radius={16} />
        <Text style={{ color: text, fontSize: 13 }}>{line}</Text>
      </View>

      <View style={{ marginTop: 18 }}>
        <SegmentSwitch options={[t('alex.tab.color'), t('alex.tab.acc'), t('alex.tab.mood')]} index={tab} onChange={setTab} />
      </View>

      {tab === 0 && (
        <View>
          <Text style={[styles.label, { color: text, opacity: 0.8 }]}>{t('alex.style')}</Text>
          {/* 3D ball or the flat 2D Alex (lighter on weak phones) */}
          <SegmentSwitch options={['3D', '2D']} index={saved.flat ? 1 : 0} onChange={(i) => pick({ flat: i === 1 })} />
          <View style={{ height: 10 }} />
          <SegmentSwitch options={[t('alex.smoke'), t('alex.solid')]} index={saved.solid ? 1 : 0} onChange={(i) => pick({ solid: i === 1 })} />
          {/* 09/12: Smoke shows the smoke colours, Solid its own plain colours. The Santa hat is an accessory (next tab):
              the "dress up for the season" switch that forced hat + red smoke is gone */}
          <Text style={[styles.label, { color: text, opacity: 0.8 }]}>{t(saved.solid ? 'alex.solidColors' : 'alex.colors')}</Text>
          {saved.solid ? (
            <View style={styles.swatches}>
              {ALEX_SOLIDS.map((c: AlexSolid) => {
                const on = (saved.solidColor ?? 'violet') === c;
                return (
                  <Tap key={c} kind="button" radius={32} onPress={() => pick({ solidColor: c, solid: true })} accessibilityLabel={c} accessibilityState={{ selected: on }} style={[styles.swatch, on && { borderColor: text }]}>
                    <Alex size={44} float={false} halo={false} look={{ ...saved, solid: true, solidColor: c, accessory: 'none' }} />
                  </Tap>
                );
              })}
            </View>
          ) : (
            <View style={styles.swatches}>
              {ALEX_PALETTES.map((p: AlexPalette) => {
                const on = shown.palette === p;
                return (
                  <Tap key={p} kind="button" radius={32} onPress={() => pick({ palette: p, solid: false })} accessibilityLabel={p} accessibilityState={{ selected: on }} style={[styles.swatch, on && { borderColor: text }]}>
                    <Alex size={44} float={false} halo={false} look={{ ...saved, palette: p, solid: false, accessory: 'none' }} />
                  </Tap>
                );
              })}
            </View>
          )}
        </View>
      )}

      {tab === 1 && (
        <View>
          <Text style={[styles.label, { color: text, opacity: 0.8 }]}>{t('alex.owned')}</Text>
          <View style={styles.grid}>
            {ALEX_ACCESSORIES.map((a: AlexAccessory) => {
              const on = shown.accessory === a;
              return (
                <Tap key={a} kind="card" radius={20} onPress={() => pick({ accessory: a })} accessibilityState={{ selected: on }} style={[styles.tile, on && { borderColor: alexGlow(shown), borderWidth: 1.5 }]}>
                  <GlassFill radius={20} solid={0.4} slab />
                  <Alex size={46} float={false} halo={false} look={{ ...shown, accessory: a }} />
                  <Text style={{ color: text, fontSize: 12, fontWeight: '600', marginTop: 10 }}>{t(`alex.acc.${a}` as StringKey)}</Text>
                </Tap>
              );
            })}
          </View>
          <Text style={[styles.label, { color: text, opacity: 0.8 }]}>{t('alex.lockedTitle')}</Text>
          <View style={styles.grid}>
            {LOCKED.map((x) => (
              <View key={x.key} style={[styles.tile, { opacity: 0.55 }]}>
                <GlassFill radius={20} solid={0.35} slab />
                <Ionicons name={x.icon} size={26} color={text} />
                <Text style={{ color: text, fontSize: 12, fontWeight: '600', marginTop: 6 }}>{t(x.key)}</Text>
                <Text style={{ color: textSecondary, fontSize: 11 }}>{t('alex.needDays', { n: x.days, have: streak.current })}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {tab === 2 && (
        <View style={[styles.grid, { marginTop: 14 }]}>
          {MOODS.map((m) => (
            <Tap key={m} kind="card" radius={20} onPress={() => setMood(m)} style={[styles.tile, mood === m && { borderColor: alexGlow(shown), borderWidth: 1.5 }]}>
              <GlassFill radius={20} solid={0.4} slab />
              <Alex size={46} float={false} halo={false} mood={m} />
              <Text style={{ color: text, fontSize: 12, fontWeight: '600', marginTop: 10 }}>{t(`alex.mood.${m}` as StringKey)}</Text>
            </Tap>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  circle: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  nameBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6 },
  stage: { height: 230, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  floor: { position: 'absolute', bottom: 18, width: 130, height: 18, borderRadius: 65, opacity: 0.35, shadowOpacity: 1, shadowRadius: 18, shadowOffset: { width: 0, height: 0 } },
  say: { alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, overflow: 'hidden' },
  label: { fontSize: 12.5, fontWeight: '700', marginTop: 16, marginBottom: 8, marginHorizontal: 2 },
  swatches: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  swatch: { width: 58, height: 58, borderRadius: 29, borderWidth: 2.5, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 20, overflow: 'hidden' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '31%', minWidth: 96, flexGrow: 1, paddingVertical: 14, alignItems: 'center', borderRadius: 20, overflow: 'hidden', borderWidth: 1.5, borderColor: 'transparent' },
});
