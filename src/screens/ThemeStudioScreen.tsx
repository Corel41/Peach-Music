import { BLUR_PICKS, HAS_LIVE_BLUR, setBlurPick, useBlurPick } from '../components/glass/blurLevel';
import React, { useRef, useState } from 'react';
import { FrostFill } from '../components/kit/FrostFill';
import { hasLiquidGlass } from '../components/Glass';
import { GLASS_MATERIALS, GLASS_TYPES, type LensMaterial } from '../components/glass/materials';
import { ActivityIndicator, Alert, GestureResponderEvent, ScrollView, StyleSheet, useColorScheme, View, Platform } from 'react-native';
import { Text } from '../components/T';
import { Ionicons } from '@expo/vector-icons';
import { systemPreset, themeUsesCover, useTheme } from '../theme/ThemeProvider';
import { ACCENT_IDS, ACCENTS, isLightBg } from '../theme/accents';
import { useThemeTransition } from '../theme/ThemeTransition';
import { AMBIENT_PRESETS, AmbientPresetId, Palette, PRESET_ORDER, PRESETS, ThemePresetId } from '../theme/presets';
import type { BackgroundType } from '../theme/types';
import { useContentInsets } from '../components/FloatingDock';
import { Slider } from '../components/Slider';
import { useNav } from '../nav/Nav';
import { useAnimatedBack } from '../nav/SwipeBack';
import { useT } from '../i18n';
import { copyIntoApp, deleteAppFile } from '../data/files';
import { useScreenSize } from '../components/ScreenSize';
import { useRenderProbe } from '../components/JankMonitor';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { SMOKE_COLORS, SMOKE_TONES, type SmokeTone } from '../theme/smokeTones';
import { Group, GROUP_COLORS, PageHeader, Row, Seg, Toggle } from '../components/SettingsUI';
import { GlassFill, glassShadow } from '../components/Glass';
import { POP_LINES, POP_PATTERNS, POP_SHADOW_COLORS, POP_SHADOWS, POP_THEME_NAMES, POP_THEME_ORDER, POP_THEMES, popSystemTheme, type PopThemeId } from '../theme/pop';
import { Tap } from '../components/Tap';
import { ThemeShelf } from '../components/ThemeShelf';
import { ThemeArt } from '../components/ThemeArt';
import { CenterMenu } from '../components/CenterMenu';
import { requireOptionalNativeModule } from 'expo-modules-core';

// Files as a source for the Photo / Video background (09/12): the picker is a native module added with that build;
// an older build does not have it, so the menu entry only shows where the module exists
const hasFiles = !!requireOptionalNativeModule('ExpoDocumentPicker');
import { Image } from 'react-native';
import { TOON_ACCENTS, TOON_BANDS, toonEdge, type ToonAccent } from '../theme/skin';
import { SnowLayer } from '../components/kit/ToonSnow';
import type { CartoonBg } from '../theme/types';

const PAD = 16;
// 22/12 (Tyson): only light and dark (and the phone's own setting) are offered, next to your photo or video. The other
// colour themes are hidden, not removed: a phone already on one keeps it until another tile is picked
const SHOWN_PRESETS = PRESET_ORDER.filter((id) => id === 'dark' || id === 'light');

// Gọi fn nhiều nhất mỗi `ms` một lần trong lúc kéo thanh trượt (đổi theme làm cả app vẽ lại, gọi liên tục sẽ giật);
// lần cuối (khi nhả tay) luôn được áp dụng
function useThrottle<T>(fn: (v: T) => void, ms = 120) {
  const last = useRef(0);
  return {
    change: (v: T) => {
      const now = Date.now();
      if (now - last.current >= ms) {
        last.current = now;
        fn(v);
      }
    },
    commit: (v: T) => fn(v),
  };
}


// Theme tile (28/11, same size and layout as the Pop tiles): the theme's background, its accent as a dot and a glass bar
// like the dock. id = 'system': left half Dark, right half Light (follows the phone)
function GlassTile({ id, selected, size, onPress }: { id: ThemePresetId | 'system'; selected: boolean; size: number; onPress: (e: GestureResponderEvent) => void }) {
  const { theme } = useTheme();
  const t = useT();
  const face = (p: Palette, art?: ThemePresetId) => (
    <>
      {/* 07/12: no accent dot any more (the button colour is picked below the tiles); a small drawing of the theme */}
      {art && <ThemeArt id={art} size={size} />}
      <View style={{ position: 'absolute', left: '18%', right: '18%', bottom: '16%', height: '24%', borderRadius: 99, backgroundColor: p.glass, borderWidth: 1, borderColor: p.border }} />
    </>
  );
  return (
    <Tap kind="button" radius={14} onPress={onPress} style={{ width: size, alignItems: 'center' }} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={t(`preset.${id}`)}>
      <View
        style={[
          { width: size, height: size, borderRadius: 16, borderCurve: 'continuous', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border },
          selected && { outlineWidth: 3, outlineColor: theme.colors.text, outlineOffset: 2 },
        ]}
      >
        {id === 'system' ? (
          <>
            <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '50%', backgroundColor: PRESETS.dark.bg }} />
            <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '50%', backgroundColor: PRESETS.light.bg }} />
            <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
              <View style={[styles.systemBadge, { position: 'relative', left: 0, top: 0, marginLeft: 0, backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
                <Ionicons name="phone-portrait-outline" size={14} color={theme.colors.text} />
              </View>
            </View>
          </>
        ) : id === 'cover' ? (
          <View style={{ flex: 1, backgroundColor: PRESETS.cover.bg }}>
            {face(PRESETS.cover, 'cover')}
          </View>
        ) : (
          <View style={{ flex: 1, backgroundColor: PRESETS[id].bg }}>{face(PRESETS[id], id)}</View>
        )}
      </View>
      <Text numberOfLines={1} style={{ color: theme.colors.text, fontSize: 12, fontWeight: '800', marginTop: 6 }}>{t(`preset.${id}`)}</Text>
    </Tap>
  );
}

// Photo / Video tiles (09/12): your own picture or clip as the app's background sits among the themes, not in a
// separate row further down. The photo tile shows the picture in use.
function MediaTile({ kind, selected, size, uri, busy, onPress }: { kind: 'image' | 'video'; selected: boolean; size: number; uri?: string; busy: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  const t = useT();
  const label = t(kind === 'image' ? 'studio.tilePhoto' : 'studio.tileVideo');
  return (
    <Tap kind="button" radius={14} onPress={onPress} style={{ width: size, alignItems: 'center' }} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={label}>
      <View
        style={[
          { width: size, height: size, borderRadius: 16, borderCurve: 'continuous', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border, backgroundColor: '#16161C', alignItems: 'center', justifyContent: 'center' },
          selected && { outlineWidth: 3, outlineColor: theme.colors.text, outlineOffset: 2 },
        ]}
      >
        {selected && kind === 'image' && !!uri && <Image source={{ uri }} resizeMode="cover" style={[StyleSheet.absoluteFill, { opacity: 0.7 }]} />}
        {busy ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name={kind === 'image' ? 'image-outline' : 'videocam-outline'} size={Math.round(size * 0.34)} color="#FFFFFF" />}
      </View>
      <Text numberOfLines={1} style={{ color: theme.colors.text, fontSize: 12, fontWeight: '800', marginTop: 6 }}>{label}</Text>
    </Tap>
  );
}

// Trang Giao diện: bộ màu, nền (màu / ảnh / GIF / video), độ tối nền, độ mờ kính
// Màu đèn neon cho loại kính Neon ('' = theo màu nhấn của theme)
const NEON_COLORS = ['', '#7EF0FF', '#FF5FD2', '#B78CFF', '#6CFF9E', '#FFD15C', '#FF8A3D', '#FF4D6D'];

export function ThemeStudioScreen() {
  const { theme, setCartoon, setDotDark, setMinimalDark, setMaterial, setAccent, setBackground, setGlassBlur, setGlassMaterial, setGlassLens, setGlassRim, setGlassCards, setGlassCardLook, setButtonShape, setGlassNeon, setAmbient, setMeteorLevel, setSmokeTone, setSmokeSpeed } = useTheme();
  const { changePreset } = useThemeTransition();
  const scheme = useColorScheme();
  const t = useT();
  const pad = useContentInsets();
  const { width, height } = useScreenSize();
  const { pop } = useNav();
  const goBack = useAnimatedBack() ?? pop;
  const [picking, setPicking] = useState<BackgroundType | null>(null);
  const appDark = theme.colors.glassTint === 'dark';
  const [shelf, setShelfDark] = useState<boolean | null>(null); // null = as the app is
  const shelfDark = shelf ?? appDark;
  const [mediaMenu, setMediaMenu] = useState<'image' | 'video' | null>(null); // the Photo / Video tile's source menu
  const { text, textSecondary, accent, border } = theme.colors;
  const bg = theme.background;
  const blurPick = useBlurPick();
  const haze = theme.style === 'haze'; // light / dark and the button colour; no photo behind, no glass to tune
  const hasMedia = bg.type !== 'preset' && !!bg.uri;
  useRenderProbe('Giao diện (studio)', { theme, width, picking, pad });

  const dimS = useThrottle((v: number) => setBackground({ dim: Math.round(v * 0.8 * 100) / 100 }));
  const blurS = useThrottle((v: number) => setGlassBlur(Math.round(v * 100)));
  // thanh 0..1 ↔ tốc độ khói 0.3..2
  const smokeS = useThrottle((v: number) => setSmokeSpeed(0.3 + v * 1.7));
  const smokeSpeed = theme.effects.smokeSpeed ?? 1;

  const tile = Math.floor((Math.min(width, 520) - PAD * 2 - 10 * 3) / 4); // 4 tiles a row, same as the Pop side

  // Chọn ảnh / GIF / video làm nền: chép vào thư mục của app, xoá file nền cũ
  const pickBg = async (kind: 'image' | 'video', source: 'library' | 'camera' | 'files' = 'library') => {
    try {
      setPicking(kind);
      const ImagePicker = require('expo-image-picker') as typeof import('expo-image-picker');
      // iOS: the source menu has to be gone before the system picker opens
      await new Promise((ok) => setTimeout(ok, 350));
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) return Alert.alert(t('profile.takePhoto'), t('profile.cameraDenied'));
      }
      const options = {
        mediaTypes: [kind === 'image' ? 'images' : 'videos'] as ('images' | 'videos')[],
        quality: 1, // giữ nguyên chất lượng (và giữ GIF chuyển động)
        allowsEditing: false,
        videoMaxDuration: 120,
      };
      const res =
        source === 'files'
          ? await (require('expo-document-picker') as typeof import('expo-document-picker')).getDocumentAsync({ type: kind === 'image' ? 'image/*' : 'video/*', copyToCacheDirectory: true, multiple: false })
          : source === 'camera'
            ? await ImagePicker.launchCameraAsync(options)
            : await ImagePicker.launchImageLibraryAsync(options);
      if (res.canceled || !res.assets?.[0]) return;
      const uri = await copyIntoApp(res.assets[0].uri, 'background', kind);
      const old = bg.uri;
      setBackground({ type: kind, uri });
      if (theme.style === 'cartoon') setCartoon({ bg: kind });
      if (old && old !== uri) deleteAppFile(old);
    } catch (e) {
      console.warn('[studio] pick', e);
      Alert.alert(t('studio.background'), t('studio.bgFailed'));
    } finally {
      setPicking(null);
    }
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      <ScrollView showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: pad.top + 8,
          paddingBottom: pad.bottom + pad.endPadding,
          paddingHorizontal: PAD,
          width: '100%',
          maxWidth: 520,
          alignSelf: 'center',
        }}
      >
        {/* light or dark pictures on the shelf; the app itself does not change */}
        <PageHeader
          title={t('studio.title')}
          right={
            <Tap kind="button" radius={21} haptic="select" hitSlop={8} onPress={() => setShelfDark(!shelfDark)} accessibilityLabel={t(shelfDark ? 'studio.previewLight' : 'studio.previewDark')} style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: theme.style === 'pop' ? 12 : 21, borderCurve: 'continuous', overflow: 'hidden' }}>
              <FrostFill radius={theme.style === 'pop' ? 12 : 21} />
              <Ionicons name={shelfDark ? 'sunny-outline' : 'moon-outline'} size={21} color={text} />
            </Tap>
          }
        />

        {/* 23/12: the styles stand on a shelf (it replaced a one-row switch that five styles no longer fitted). Each style
            keeps its own options, and only the one in use shows them */}
        <ThemeShelf bleed={PAD} dark={shelfDark} room={height - pad.top - 8 - 42 - pad.bottom - pad.endPadding}>
        {theme.style === 'pop' ? (
          <PopPane />
        ) : theme.style === 'cartoon' ? (
          <CartoonPane onMedia={setMediaMenu} picking={picking} />
        ) : theme.style === 'dot' ? (
          // Dot has its own light / dark and nothing else to pick: no background, no glass, one red accent
          <View style={{ marginTop: 18 }}>
            <Row title="Dark" hint="Dot keeps its own light or dark look, apart from the Default themes" right={<Toggle value={theme.dot.dark} onChange={setDotDark} />} />
          </View>
        ) : theme.style === 'minimal' ? (
          // Minimal: light or dark, nothing else to pick
          <View style={{ marginTop: 18 }}>
            <Row title="Dark" hint="Minimal keeps its own light or dark look" right={<Toggle value={theme.minimal?.dark === true} onChange={setMinimalDark} />} />
          </View>
        ) : theme.style === 'material' ? (
          // Material is its own theme too: light or dark, and one colour the whole palette grows from
          <View style={{ marginTop: 18 }}>
            <Row title="Dark" hint="Material keeps its own light or dark look" right={<Toggle value={theme.material.dark} onChange={(dark) => setMaterial({ dark })} />} />
            <Text style={[styles.section, { color: text, marginTop: 28 }]}>{t('studio.accent')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10 }}>
              {ACCENT_IDS.map((id) => (
                <Tap key={id} kind="button" radius={22} haptic="select" onPress={() => setMaterial({ accent: id })} accessibilityRole="radio" accessibilityState={{ selected: theme.material.accent === id }} accessibilityLabel={t(`studio.accent.${id}`)} style={[styles.accentDot, { borderColor: theme.material.accent === id ? text : 'transparent' }]}>
                  <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: ACCENTS[id].dark.accent, borderWidth: StyleSheet.hairlineWidth, borderColor: border }} />
                </Tap>
              ))}
            </View>
          </View>
        ) : (
        <>
        {/* Themes: compact tiles like the Pop side (28/11). First tile = follow the phone (Dark / Light) */}
        <Text style={[styles.section, { color: text }]}>{t('studio.presets')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 }}>
          <GlassTile
            id="system"
            size={tile}
            selected={(!hasMedia || haze) && theme.followSystem}
            onPress={(e) => {
              if (hasMedia && !haze) setBackground({ type: 'preset' });
              changePreset(systemPreset(scheme), { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }, true);
            }}
          />
          {SHOWN_PRESETS.map((id) => (
            <GlassTile
              key={id}
              id={id}
              size={tile}
              selected={(!hasMedia || haze) && !theme.followSystem && (haze ? (id === 'dark') === appDark : theme.preset === id)}
              onPress={(e) => {
                if (hasMedia && !haze) setBackground({ type: 'preset' }); // a colour theme takes the place of your photo / video
                changePreset(id, { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY });
              }}
            />
          ))}
          {theme.style === 'haze' ? null : <>
          <MediaTile kind="image" size={tile} selected={hasMedia && bg.type === 'image'} uri={bg.uri} busy={picking === 'image'} onPress={() => setMediaMenu('image')} />
          <MediaTile kind="video" size={tile} selected={hasMedia && bg.type === 'video'} uri={bg.uri} busy={picking === 'video'} onPress={() => setMediaMenu('video')} />
          </>}
        </View>
        {!haze && theme.preset === 'cover' && <Text style={{ color: textSecondary, fontSize: 12, marginTop: 10 }}>{t('studio.coverHint')}</Text>}

        {/* Button colour (07/12): one row of dots under the themes; green until the user picks another */}
        {!themeUsesCover(theme) && (
          <>
            <Text style={[styles.section, { color: text, marginTop: 28 }]}>{t('studio.accent')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10 }}>
              {ACCENT_IDS.map((id) => {
                const on = theme.accent === id;
                const c = ACCENTS[id][isLightBg(theme.colors.bg) ? 'light' : 'dark'].accent;
                return (
                  <Tap
                    key={id}
                    kind="button"
                    radius={22}
                    haptic="select"
                    onPress={() => setAccent(id)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={t(`studio.accent.${id}`)}
                    style={[styles.accentDot, { borderColor: on ? text : 'transparent' }]}
                  >
                    <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: c, borderWidth: StyleSheet.hairlineWidth, borderColor: border }} />
                  </Tap>
                );
              })}
            </View>
          </>
        )}

        {/* Android: the only style with a live blur there; Auto measures the phone (glass/blurLevel.ts) */}
        {haze && HAS_LIVE_BLUR && (
          <Group label={t('studio.popLook')} color={GROUP_COLORS.yellow} style={{ marginTop: 34 }}>
            <Row first title={t('studio.blurLevel')} hint={t('studio.blurLevel.hint')} />
            <View style={[styles.block, { alignItems: 'flex-start' }]}>
              <Seg
                options={BLUR_PICKS}
                value={blurPick}
                onSelect={setBlurPick}
                labels={{ auto: t('studio.blurLevel.auto'), high: t('studio.blurLevel.high'), low: t('studio.blurLevel.low'), off: t('studio.blurLevel.off') }}
              />
            </View>
          </Group>
        )}

        {haze ? null : (
        <>
        {/* Look: background effect, glass type, glass blur — rows like the Pop side */}
        <Group label={t('studio.popLook')} color={GROUP_COLORS.yellow} style={{ marginTop: 34 }}>
          {(AMBIENT_PRESETS as ThemePresetId[]).includes(theme.preset) && (
            <Row
              first
              title={t('studio.ambient')}
              hint={`${t(`studio.ambient.${theme.preset as AmbientPresetId}`)}${theme.preset !== 'latte' ? ` ${t('studio.ambientPause')}` : ''}`}
              right={<Toggle value={theme.effects.ambient[theme.preset as AmbientPresetId]} onChange={(on) => setAmbient(theme.preset as AmbientPresetId, on)} />}
            />
          )}
          {theme.preset === 'meteor' && theme.effects.ambient.meteor && (
            <Row
              title={t('studio.meteorLevel')}
              right={
                <Seg
                  options={['0', '1', '2', '3'] as const}
                  value={String(theme.effects.meteorLevel ?? 1) as '0' | '1' | '2' | '3'}
                  onSelect={(v) => setMeteorLevel(Number(v) as 0 | 1 | 2 | 3)}
                  labels={{ '0': t('studio.meteorLevel.0'), '1': t('studio.meteorLevel.1'), '2': t('studio.meteorLevel.2'), '3': t('studio.meteorLevel.3') }}
                />
              }
            />
          )}
          {theme.preset === 'smoke' && (
            <View style={styles.block}>
              <Text style={[styles.label, { color: text }]}>{t('studio.smokeTone')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
                {SMOKE_TONES.map((tone) => (
                  <ToneChip
                    key={tone}
                    tone={tone}
                    label={t(`studio.smokeTone.${tone}`)}
                    on={(theme.effects.smokeTone ?? 'coffee') === tone}
                    ring={accent}
                    text={text}
                    dim={textSecondary}
                    onPress={() => setSmokeTone(tone)}
                  />
                ))}
              </View>
              {(theme.effects.smokeTone ?? 'coffee') === 'cover' && <Text style={{ color: textSecondary, fontSize: 12, marginTop: 8 }}>{t('studio.coverHint')}</Text>}
              {theme.effects.ambient.smoke && (
                <>
                  <View style={styles.sliderHead}>
                    <Text style={[styles.label, { color: text }]}>{t('studio.smokeSpeed')}</Text>
                    <Text style={{ color: textSecondary, fontSize: 13 }}>{smokeSpeed.toFixed(1)}×</Text>
                  </View>
                  <Slider value={(smokeSpeed - 0.3) / 1.7} thickness={6} fill={accent} track={border} onChange={smokeS.change} onCommit={smokeS.commit} />
                </>
              )}
            </View>
          )}
          <Row
            first={!(AMBIENT_PRESETS as ThemePresetId[]).includes(theme.preset) && theme.preset !== 'smoke'}
            title={t('studio.material')}
            hint={t(`studio.material.${theme.glass.material ?? 'glow'}.hint`)}
          />
          {/* 9 looks don't fit a segmented control: a wrapping set of chips, the chosen one filled */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 12 }}>
            {GLASS_TYPES.map((m) => {
              const on = (theme.glass.material ?? 'liquid') === m;
              return (
                <Tap
                  key={m}
                  kind="button"
                  radius={16}
                  haptic="select"
                  onPress={() => setGlassMaterial(m)}
                  accessibilityState={{ selected: on }}
                  style={{ minHeight: 36, paddingHorizontal: 14, borderRadius: 16, justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border, backgroundColor: on ? accent : 'transparent' }}
                >
                  <Text style={{ color: on ? theme.colors.onAccent : text, fontWeight: '800', fontSize: 13 }}>{t(`studio.material.${m}`)}</Text>
                </Tap>
              );
            })}
          </View>
          {theme.glass.material === 'liquid' && (
            <>
              {hasLiquidGlass && <Row title={t('studio.rim')} hint={t('studio.rim.hint')} right={<Toggle value={theme.glass.rim !== false} onChange={setGlassRim} />} />}
              {hasLiquidGlass && <Row title={t('studio.liquidCards')} hint={t('studio.liquidCards.hint')} right={<Toggle value={theme.glass.cardsIos === true} onChange={setGlassCards} />} />}
              {(theme.glass.cardsIos !== true || !hasLiquidGlass) && (
                <>
                  <Row title={t('studio.cardLook')} hint={t('studio.cardLook.hint')} />
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 12 }}>
                    {GLASS_MATERIALS.filter((m): m is LensMaterial => m !== 'liquid' && m !== 'neon').map((m) => {
                      const on = (theme.glass.cardLook ?? 'ios') === m;
                      return (
                        <Tap
                          key={m}
                          kind="button"
                          radius={16}
                          haptic="select"
                          onPress={() => setGlassCardLook(m)}
                          accessibilityState={{ selected: on }}
                          style={{ minHeight: 36, paddingHorizontal: 14, borderRadius: 16, justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border, backgroundColor: on ? accent : 'transparent' }}
                        >
                          <Text style={{ color: on ? theme.colors.onAccent : text, fontWeight: '800', fontSize: 13 }}>{t(`studio.material.${m}`)}</Text>
                        </Tap>
                      );
                    })}
                  </View>
                </>
              )}
            </>
          )}
          {/* 07/12: shown in Liquid (iOS) too (it is the cards' refraction there); Neon has no refraction */}
          {theme.glass.material !== 'neon' && (
            <Row title={t('studio.lens')} hint={t('studio.lens.hint')} right={<Toggle value={theme.glass.lens !== false} onChange={setGlassLens} />} />
          )}
          <Row
            title={t('studio.buttonShape')}
            right={
              <Seg
                options={['square', 'round'] as const}
                value={theme.buttonShape}
                onSelect={setButtonShape}
                labels={{ square: t('studio.buttonShape.square'), round: t('studio.buttonShape.round') }}
              />
            }
          />
          {/* Neon: light colour (first = the theme's accent). Each dot glows in its own colour */}
          {theme.glass.material === 'neon' && (
            <View style={[styles.block, { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }]}>
              {NEON_COLORS.map((c) => {
                const col = c || accent;
                const on = (theme.glass.neon ?? '') === c;
                return (
                  <Tap
                    kind="button"
                    radius={14}
                    haptic="select"
                    key={c || 'auto'}
                    onPress={() => setGlassNeon(c)}
                    hitSlop={6}
                    accessibilityLabel={c || t('studio.neon.auto')}
                    style={{
                      width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center',
                      backgroundColor: 'rgba(8,8,20,0.6)', borderWidth: on ? 2 : 1, borderColor: col,
                      boxShadow: `0px 0px ${on ? 14 : 7}px ${col}`,
                    }}
                  >
                    {c === '' ? <Text style={{ color: col, fontSize: 11, fontWeight: '800' }}>A</Text> : <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: col, boxShadow: `0px 0px 6px ${col}` }} />}
                  </Tap>
                );
              })}
            </View>
          )}
          <View style={[styles.block, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: border }]}>
            <View style={[styles.sliderHead, { marginTop: 0 }]}>
              <Text style={[styles.label, { color: text }]}>{t('studio.blur')}</Text>
              <Text style={{ color: textSecondary, fontSize: 13 }}>{Math.round(theme.glass.blur)}</Text>
            </View>
            <Slider value={theme.glass.blur / 100} thickness={6} fill={accent} track={border} onChange={blurS.change} onCommit={blurS.commit} />
            <Text style={{ color: textSecondary, fontSize: 12, marginTop: 6 }}>{t('studio.blurHint')}</Text>
          </View>
        </Group>

        {/* Background (09/12): choosing a photo / video moved up among the themes; what stays here are its adjustments */}
        {hasMedia && (
        <Group label={t('studio.background')} color={GROUP_COLORS.sky}>
          {hasMedia && (
            <View style={[styles.block]}>
              <View style={[styles.sliderHead, { marginTop: 0 }]}>
                <Text style={[styles.label, { color: text }]}>{t('studio.dim')}</Text>
                <Text style={{ color: textSecondary, fontSize: 13 }}>{Math.round((bg.dim / 0.8) * 100)}%</Text>
              </View>
              <Slider value={bg.dim / 0.8} thickness={6} fill={accent} track={border} onChange={dimS.change} onCommit={dimS.commit} />
            </View>
          )}
        </Group>
        )}
        </>
        )}
        </>
        )}
        </ThemeShelf>
      </ScrollView>
      <CenterMenu
        visible={!!mediaMenu}
        title={t(mediaMenu === 'video' ? 'studio.tileVideo' : 'studio.tilePhoto')}
        sub={t('profile.addFrom')}
        onClose={() => setMediaMenu(null)}
        items={[
          { label: t(mediaMenu === 'video' ? 'studio.recordVideo' : 'profile.takePhoto'), run: () => mediaMenu && pickBg(mediaMenu, 'camera') },
          { label: t('profile.fromPhotos'), run: () => mediaMenu && pickBg(mediaMenu, 'library') },
          ...(hasFiles ? [{ label: t('studio.fromFiles'), run: () => mediaMenu && pickBg(mediaMenu, 'files') }] : []),
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  circle: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '800' },
  section: { fontSize: 18, fontWeight: '800', marginTop: 26, marginBottom: 6 },
  thumb: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' }, // a bundled picture keeps its own pixel size unless told otherwise
  accentDot: { width: 42, height: 42, borderRadius: 21, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  systemBadge: {
    position: 'absolute', left: '50%', top: '42%', marginLeft: -14, width: 28, height: 28, borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center',
  },
  sliderHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22 },
  label: { fontSize: 15, fontWeight: '700' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18 },
  block: { paddingHorizontal: 16, paddingVertical: 14 },
});

// Ô chọn dải màu khói: chấm tròn tô chuyển màu của dải (Theo ảnh bìa: ba màu mẫu), vòng màu nhấn hiện / tắt êm khi chọn
const rgbHex = (c: number[]) => '#' + c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
function ToneChip({ tone, label, on, ring, text, dim, onPress }: { tone: SmokeTone; label: string; on: boolean; ring: string; text: string; dim: string; onPress: () => void }) {
  const colors: [string, string, string] =
    tone === 'cover' ? ['#E2574C', '#F2B134', '#3E8EDE'] : [rgbHex(SMOKE_COLORS[tone].c[3]), rgbHex(SMOKE_COLORS[tone].c[1]), rgbHex(SMOKE_COLORS[tone].c[2])];
  const ringStyle = useAnimatedStyle(() => ({
    opacity: withTiming(on ? 1 : 0, { duration: 180 }),
    transform: [{ scale: withTiming(on ? 1 : 0.86, { duration: 220 }) }],
  }));
  return (
    <Tap kind="button" radius={24} onPress={onPress} hitSlop={4} style={{ width: 58, alignItems: 'center' }}>
      <View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 24, borderWidth: 2, borderColor: ring }, ringStyle]} />
        <LinearGradient colors={colors} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={{ width: 38, height: 38, borderRadius: 19 }} />
      </View>
      <Text numberOfLines={1} style={{ color: on ? text : dim, fontSize: 11, fontWeight: on ? '700' : '500', marginTop: 4 }}>
        {label}
      </Text>
    </Tap>
  );
}

// Cartoon side (22/12): the background (light, dark, Fable's ice and night snow, a colour band, your photo or video),
// light / dark for the scenes and bands, and the button colour. Each tile is a cartoon card with snow on it
const TOON_SCENE_THUMBS = {
  ice: [require('../../assets/cartoon/bg-ice-light.jpg'), require('../../assets/cartoon/bg-ice-dark.jpg')],
  night: [require('../../assets/cartoon/bg-night-light.jpg'), require('../../assets/cartoon/bg-night-dark.jpg')],
} as const;
function ToonMini({ dark, bg }: { dark: boolean; bg?: string }) {
  const card = dark ? '#2D3558' : '#FFFFFF';
  const lip = dark ? '#161B33' : '#C3CFE0';
  const line = dark ? '#4A5480' : '#C9D3E3';
  const box = (w: number | `${number}%`, c: string) => (
    <View style={{ width: w, height: 30, borderRadius: 9, backgroundColor: card, boxShadow: `0px 3px 0px ${lip}`, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, gap: 6 }}>
      <View style={{ width: 16, height: 16, borderRadius: 4, backgroundColor: c }} />
      <View style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: line }} />
    </View>
  );
  return (
    <View style={{ flex: 1, alignSelf: 'stretch', padding: 10, gap: 8, backgroundColor: bg ?? (dark ? '#1D2440' : '#E2EFFB') }}>
      <View style={{ width: '40%', height: 6, borderRadius: 3, backgroundColor: line }} />
      {box('100%', '#8F7BF2')}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>{box('100%', '#FF9A3D')}</View>
        <View style={{ flex: 1 }}>{box('100%', '#2FB37F')}</View>
      </View>
    </View>
  );
}
function CartoonPane({ onMedia, picking }: { onMedia: (k: 'image' | 'video') => void; picking: BackgroundType | null }) {
  const { theme, setCartoon, setBackground } = useTheme();
  const t = useT();
  const { width } = useScreenSize();
  const c = theme.cartoon ?? { bg: 'plain' as CartoonBg, dark: false, tone: 2, accent: 'purple' };
  const dark = c.dark === true;
  const { text, textSecondary } = theme.colors;
  const tileW = Math.floor((Math.min(width, 520) - PAD * 2 - 16) / 2);
  const plainBg = (patch: Partial<NonNullable<typeof theme.cartoon>>) => {
    if (theme.background.type !== 'preset') setBackground({ type: 'preset' });
    setCartoon(patch);
  };
  const tile = (key: string, label: string, on: boolean, onPress: () => void, inner: React.ReactNode) => (
    <Tap key={key} kind="button" radius={22} haptic="select" onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={label}
      style={{ width: tileW, padding: 8, paddingBottom: 14, borderRadius: 22, backgroundColor: theme.colors.card, boxShadow: on ? `0px 6px 0px ${toonEdge(theme.colors.accent)}` : skinShadow(dark) }}>
      {/* the ring is a view of its own, drawn before the snow so the snow covers its top edge */}
      {on ? <View pointerEvents="none" style={{ position: 'absolute', left: -3, right: -3, top: -3, bottom: -3, borderRadius: 25, borderWidth: 3, borderColor: theme.colors.accent }} /> : null}
      <View style={{ height: 104, borderRadius: 16, overflow: 'hidden', backgroundColor: dark ? '#232A4A' : '#EEF3FA', alignItems: 'center', justifyContent: 'center' }}>{inner}</View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, paddingHorizontal: 6 }}>
        <Text style={{ color: text, fontSize: 16, fontWeight: '900' }}>{label}</Text>
        {on ? <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: theme.colors.accent, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="checkmark" size={15} color="#FFFFFF" /></View> : null}
      </View>
      <SnowLayer />
    </Tap>
  );
  const band = TOON_BANDS[c.tone ?? 2] ?? TOON_BANDS[2];
  return (
    <View style={{ marginTop: 22 }}>
      <Text style={[styles.section, { color: text }]}>{t('studio.toon.bg')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, rowGap: 28, marginTop: 18 }}>
        {tile('light', t('studio.toon.light'), c.bg === 'plain' && !dark, () => plainBg({ bg: 'plain', dark: false }), <ToonMini dark={false} />)}
        {tile('dark', t('studio.toon.dark'), c.bg === 'plain' && dark, () => plainBg({ bg: 'plain', dark: true }), <ToonMini dark />)}
        {tile('ice', t('studio.toon.ice'), c.bg === 'ice', () => plainBg({ bg: 'ice' }), <Image source={TOON_SCENE_THUMBS.ice[dark ? 1 : 0]} resizeMode="cover" style={styles.thumb} />)}
        {tile('night', t('studio.toon.night'), c.bg === 'night', () => plainBg({ bg: 'night' }), <Image source={TOON_SCENE_THUMBS.night[dark ? 1 : 0]} resizeMode="cover" style={styles.thumb} />)}
        {tile('palette', t('studio.toon.palette'), c.bg === 'palette', () => plainBg({ bg: 'palette' }), <ToonMini dark={dark} bg={band[dark ? 1 : 0]} />)}
        {tile('photo', t('studio.toon.photo'), c.bg === 'image', () => onMedia('image'), picking === 'image' ? <ActivityIndicator color={textSecondary} /> : <Ionicons name="image-outline" size={34} color={textSecondary} />)}
        {tile('video', t('studio.toon.video'), c.bg === 'video', () => onMedia('video'), picking === 'video' ? <ActivityIndicator color={textSecondary} /> : <Ionicons name="videocam-outline" size={34} color={textSecondary} />)}
      </View>
      {c.bg !== 'plain' ? (
        <View style={{ marginTop: 24 }}>
          <Row title={t('studio.toon.dark')} right={<Toggle value={dark} onChange={(d) => setCartoon({ dark: d })} />} />
        </View>
      ) : null}
      {c.bg === 'palette' ? (
        <>
          <Text style={[styles.section, { color: text }]}>{t('studio.toon.band')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10 }}>
            {TOON_BANDS.map((b, i) => (
              <Tap key={i} kind="button" radius={22} haptic="select" onPress={() => setCartoon({ tone: i })} accessibilityRole="radio" accessibilityState={{ selected: c.tone === i }} style={[styles.accentDot, { borderColor: c.tone === i ? text : 'transparent' }]}>
                <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: b[dark ? 1 : 0], boxShadow: '0px 3px 0px rgba(0,0,0,0.15)' }} />
              </Tap>
            ))}
          </View>
        </>
      ) : null}
      <Text style={[styles.section, { color: text, marginTop: 28 }]}>{t('studio.accent')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10 }}>
        {(Object.keys(TOON_ACCENTS) as ToonAccent[]).map((id) => (
          <Tap key={id} kind="button" radius={22} haptic="select" onPress={() => setCartoon({ accent: id })} accessibilityRole="radio" accessibilityState={{ selected: c.accent === id }} accessibilityLabel={t(`studio.accent.${id}`)} style={[styles.accentDot, { borderColor: c.accent === id ? TOON_ACCENTS[id] : 'transparent' }]}>
            <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: TOON_ACCENTS[id], boxShadow: '0px 3px 0px rgba(0,0,0,0.18)' }} />
          </Tap>
        ))}
      </View>
    </View>
  );
}
const skinShadow = (dark: boolean) => `0px 6px 0px ${dark ? '#161B33' : 'rgba(60,70,100,0.18)'}`;

// Pop side of Theme Studio: 8 Pop themes + look options (outline, shadow, shadow colour, background pattern, follow phone)
function PopPane() {
  const { theme, setPop } = useTheme();
  const t = useT();
  const scheme = useColorScheme();
  const { width } = useScreenSize();
  const p = theme.pop;
  const cols = 4;
  const tile = Math.floor((Math.min(width, 520) - PAD * 2 - 10 * (cols - 1)) / cols);
  const pick = (id: PopThemeId) => setPop({ theme: id, followSystem: false });
  return (
    <>
      <Text style={[styles.section, { color: theme.colors.text }]}>{t('studio.popThemes')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 }}>
        {POP_THEME_ORDER.map((id) => {
          const c = POP_THEMES[id];
          const on = p.theme === id;
          return (
            <Tap kind="button" radius={14} haptic="select" key={id} onPress={() => pick(id)} style={{ width: tile, alignItems: 'center' }}>
              <View
                style={[
                  { width: tile, height: tile, borderRadius: 14, borderCurve: 'continuous', backgroundColor: c.bg, borderWidth: 2.5, borderColor: '#111111', overflow: 'hidden' },
                  on && { outlineWidth: 3, outlineColor: theme.colors.text, outlineOffset: 2 },
                ]}
              >
                <View style={{ position: 'absolute', right: '12%', top: '12%', width: '26%', aspectRatio: 1, borderRadius: 99, backgroundColor: c.accent, borderWidth: 2, borderColor: '#111111' }} />
                <View style={{ position: 'absolute', left: '18%', right: '18%', bottom: '16%', height: '28%', borderRadius: 6, backgroundColor: c.surface, borderWidth: 2, borderColor: '#111111' }} />
              </View>
              <Text numberOfLines={1} style={{ color: theme.colors.text, fontSize: 12, fontWeight: '800', marginTop: 6 }}>{POP_THEME_NAMES[id]}</Text>
            </Tap>
          );
        })}
      </View>

      <Group label={t('studio.popLook')} color={GROUP_COLORS.yellow} style={{ marginTop: 34 }}>
        <Row
          first
          title={t('studio.pop.line')}
          right={<Seg options={POP_LINES} value={p.line} onSelect={(line) => setPop({ line })} labels={{ thin: t('studio.pop.line.thin'), bold: t('studio.pop.line.bold'), chunky: t('studio.pop.line.chunky') }} />}
        />
        <Row
          title={t('studio.pop.shadow')}
          right={<Seg options={POP_SHADOWS} value={p.shadow} onSelect={(shadow) => setPop({ shadow })} labels={{ none: t('studio.pop.shadow.none'), short: t('studio.pop.shadow.short'), long: t('studio.pop.shadow.long') }} />}
        />
        <Row
          title={t('studio.pop.shadowColor')}
          right={<Seg options={POP_SHADOW_COLORS} value={p.shadowColor} onSelect={(shadowColor) => setPop({ shadowColor })} labels={{ ink: t('studio.pop.shadowColor.ink'), accent: t('studio.pop.shadowColor.accent') }} />}
        />
        <Row
          title={t('studio.pop.pattern')}
          right={<Seg options={POP_PATTERNS} value={p.pattern} onSelect={(pattern) => setPop({ pattern })} labels={{ plain: t('studio.pop.pattern.plain'), dots: t('studio.pop.pattern.dots'), grid: t('studio.pop.pattern.grid') }} />}
        />
        <Row
          title={t('studio.pop.follow')}
          hint={t('studio.pop.followHint')}
          right={<Toggle value={p.followSystem} onChange={(v) => setPop(v ? { followSystem: true, theme: popSystemTheme(scheme) } : { followSystem: false })} />}
        />
      </Group>
    </>
  );
}
