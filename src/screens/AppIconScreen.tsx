import React from 'react';
import { Image, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/T';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { useContentInsets } from '../components/FloatingDock';
import { useT } from '../i18n';
import { Group, GROUP_COLORS, PageHeader } from '../components/SettingsUI';
import { showToast } from '../components/toastBridge';
import { LinearGradient } from 'expo-linear-gradient';
import { APP_ICONS, PARTNER_ICONS, SEASONAL_ICONS, WORD_COLORS, WORD_PREVIEWS, WORD_SHAPES, appIconPending, currentAppIcon, parseWordIcon, setAppIcon, wordIconId } from '../data/appIcons';
import type { AppIcon, WordColor, WordShape } from '../data/appIcons';
import { Tap } from '../components/Tap';

// Settings → App icon: pick the home screen icon from the collection built into the app (30/11/2026)
export function AppIconScreen() {
  const { theme } = useTheme();
  const t = useT();
  const pad = useContentInsets();
  const [current, setCurrent] = React.useState<string | null>(() => currentAppIcon());
  const [busy, setBusy] = React.useState(false);
  const [waiting, setWaiting] = React.useState(() => appIconPending());
  const pop = theme.style === 'pop';
  const nameOf = (icon: AppIcon) => (icon.labelKey ? t(icon.labelKey) : icon.label);
  // Wordmark icons: the shape and the colour are picked apart, the icon is the pair
  const word = parseWordIcon(current);
  const ring = pop ? '#111111' : theme.colors.accent;
  const pickShape = (shape: WordShape) => pick(wordIconId(shape, word?.color ?? 'Indigo'));
  const pickColor = (color: WordColor) => pick(wordIconId(word?.shape ?? 'Zxal', color));
  const shapeInfo = word ? WORD_SHAPES.find((x) => x.key === word.shape) : undefined;
  // The app's own icon has no id (null): it is ZX / AL in Teal. Reading the previews with the null id crashed this
  // screen on every phone still on the default icon (12/12)
  const looks = WORD_PREVIEWS[current ?? 'ZxalTeal'] ?? WORD_PREVIEWS.ZxalTeal;
  const iconTile = (icon: AppIcon) => {
    const on = icon.id === current;
    return (
      <Tap
        kind="row"
        radius={12}
        key={icon.id ?? 'default'}
        onPress={() => pick(icon.id)}
        disabled={busy}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        accessibilityLabel={nameOf(icon)}
        style={[styles.tile]}
      >
        <View style={[styles.frame, { borderColor: on ? ring : 'transparent' }]}>
          <Image source={icon.preview} style={styles.icon} />
          {on && (
            <View style={[styles.check, { backgroundColor: theme.colors.accent }]}>
              <Ionicons name="checkmark" size={14} color="#FFFFFF" />
            </View>
          )}
        </View>
        <Text numberOfLines={1} style={[styles.label, { color: on ? theme.colors.text : theme.colors.textSecondary }]}>
          {nameOf(icon)}
        </Text>
        {icon.by ? (
          <Text numberOfLines={1} style={{ marginTop: 1, fontSize: 11.5, color: theme.colors.textSecondary }}>
            by {icon.by}
          </Text>
        ) : null}
      </Tap>
    );
  };

  const pick = async (id: string | null) => {
    if (busy || id === current) return;
    setBusy(true);
    const r = await setAppIcon(id);
    setBusy(false);
    if (r === 'failed') return showToast('appIcon.failed');
    setCurrent(id);
    setWaiting(r === 'pending');
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: pad.top + 8, paddingBottom: pad.bottom + pad.endPadding, paddingHorizontal: 16, width: '100%', maxWidth: 560, alignSelf: 'center' }}
      >
        <PageHeader title={t('settings.appIcon')} />
        {/* A wordmark icon is in use: its three looks (light, dark, clear) side by side. Only iOS has the three looks. */}
        {word && shapeInfo && Platform.OS === 'ios' && (
          <View style={styles.looks}>
            <View style={styles.look}>
              <Image source={looks.light} style={styles.lookIcon} />
              <Text style={[styles.lookLabel, { color: theme.colors.textSecondary }]}>{t('appIcon.light')}</Text>
            </View>
            <View style={styles.look}>
              <Image source={looks.dark} style={[styles.lookIcon, styles.lookEdge]} />
              <Text style={[styles.lookLabel, { color: theme.colors.textSecondary }]}>{t('appIcon.dark')}</Text>
            </View>
            <View style={styles.look}>
              <LinearGradient colors={['#3B2A78', '#B0457A', '#F0A04B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.lookIcon}>
                <Image source={shapeInfo.clear} style={styles.lookFill} />
              </LinearGradient>
              <Text style={[styles.lookLabel, { color: theme.colors.textSecondary }]}>{t('appIcon.clear')}</Text>
            </View>
          </View>
        )}
        <Group label={t('appIcon.shape')} color={GROUP_COLORS.sky}>
          <View style={styles.shapes}>
            {WORD_SHAPES.map((sh) => {
              const on = word?.shape === sh.key;
              const preview = WORD_PREVIEWS[wordIconId(sh.key, word?.color ?? 'Indigo') ?? 'ZxalTeal'].light;
              return (
                <Tap
                  kind="row"
                  radius={16}
                  key={sh.key}
                  onPress={() => pickShape(sh.key)}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={sh.label}
                  style={[styles.shape, { borderColor: on ? ring : 'transparent' }]}
                >
                  <Image source={preview} style={styles.icon} />
                  <Text style={[styles.shapeLabel, { color: on ? theme.colors.text : theme.colors.textSecondary }]}>{sh.label}</Text>
                </Tap>
              );
            })}
          </View>
        </Group>
        <Group label={t('appIcon.colour')} color={GROUP_COLORS.pink}>
          <View style={styles.dots}>
            {WORD_COLORS.map((c) => {
              const on = word?.color === c.key;
              return (
                <Tap
                  kind="row"
                  radius={24}
                  key={c.key}
                  onPress={() => pickColor(c.key)}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={c.key}
                  style={[styles.dotHit, { borderColor: on ? ring : 'transparent' }]}
                >
                  <LinearGradient colors={c.swatch} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.dot} />
                </Tap>
              );
            })}
          </View>
        </Group>
        <Group label={t('appIcon.partner')} color={GROUP_COLORS.sky}>
          <View style={styles.grid}>{PARTNER_ICONS.map(iconTile)}</View>
        </Group>
        <Group label={t('appIcon.seasonal')} color={GROUP_COLORS.mint}>
          <View style={styles.grid}>{SEASONAL_ICONS.map(iconTile)}</View>
        </Group>
        <Group label={t('appIcon.classic')} color={GROUP_COLORS.yellow}>
          <View style={styles.grid}>{APP_ICONS.map(iconTile)}</View>
        </Group>
        {/* Android: the new icon is applied when the user leaves the app (see appIcons.ts) */}
        {waiting && (
          <View style={[styles.pending, { backgroundColor: theme.colors.accent }]}>
            <Ionicons name="time-outline" size={16} color={theme.colors.onAccent} />
            <Text style={{ flex: 1, color: theme.colors.onAccent, fontWeight: '700', fontSize: 13 }}>{t('appIcon.pending')}</Text>
          </View>
        )}
        <Text style={[styles.note, { color: theme.colors.textSecondary }]}>
          {t(Platform.OS === 'ios' ? 'appIcon.noteIos' : 'appIcon.noteAndroid')}
        </Text>
      </ScrollView>
    </View>
  );
}

const SIZE = 76;
const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingVertical: 14, paddingHorizontal: 6 },
  tile: { width: SIZE + 8, alignItems: 'center' },
  frame: { padding: 2, borderWidth: 2.5, borderRadius: 22, borderCurve: 'continuous' },
  icon: { width: SIZE - 6, height: SIZE - 6, borderRadius: 16, borderCurve: 'continuous' },
  check: { position: 'absolute', right: -4, bottom: -4, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  label: { marginTop: 6, fontSize: 12.5, fontWeight: '700' },
  looks: { flexDirection: 'row', justifyContent: 'center', gap: 20, marginTop: 16 },
  look: { alignItems: 'center', gap: 8 },
  lookIcon: { width: 64, height: 64, borderRadius: 16, borderCurve: 'continuous', overflow: 'hidden' },
  lookEdge: { borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.2)' },
  lookFill: { width: 64, height: 64 },
  lookLabel: { fontSize: 12, fontWeight: '600' },
  shapes: { flexDirection: 'row', gap: 12, padding: 12 },
  shape: { flex: 1, alignItems: 'center', gap: 8, paddingVertical: 12, borderWidth: 2.5, borderRadius: 16, borderCurve: 'continuous' },
  shapeLabel: { fontSize: 13, fontWeight: '700' },
  dots: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, paddingHorizontal: 12 },
  dotHit: { width: 48, height: 48, borderRadius: 24, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 36, height: 36, borderRadius: 18 },
  pending: { marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, borderCurve: 'continuous' },
  note: { marginTop: 12, marginHorizontal: 4, fontSize: 12.5, lineHeight: 17 },
});
