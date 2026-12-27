// Live room background picker (Tyson 07/12). A popup in the middle of the screen:
//   1. choose where the picture comes from: a song cover, a playlist cover, or a photo from the phone (+ Cancel;
//      "Use the playing song's cover" appears once a picture has been chosen)
//   2. song / playlist: a second popup with a search field and the list (liked songs and the songs of my playlists,
//      or my playlists); tapping one picks its cover
// The card fades in and grows from 96% (never from 0); the backdrop fades. Steps cross-fade.
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Modal } from './kit/Modal';
import { Text, TextInput } from './T';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn, FadeOut, Keyframe, useReducedMotion } from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeProvider';
import { useT } from '../i18n';
import { FrostFill } from './kit/FrostFill';
import { popupFill } from './kit/popupFill';
import { SmartImage } from './Cover';
import { Tap } from './Tap';
import { popMode } from '../theme/pop';
import { getLikedTracks, getPlaylists, getPlaylistTracks, getSaved } from '../data/db';

type Item = { id: string; title: string; sub: string; thumb: string };
type Step = 'menu' | 'songs' | 'playlists' | 'albums';

// A picture from the phone's photos, cropped square (the room's cover is a square since 10/12). null = cancelled
export async function pickRoomPhoto(): Promise<string | null> {
  try {
    const ImagePicker = require('expo-image-picker') as typeof import('expo-image-picker');
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85, allowsEditing: true, aspect: [1, 1] });
    return !res.canceled && res.assets?.[0] ? res.assets[0].uri : null;
  } catch {
    return null;
  }
}
// A picture chosen in the Files app. null = cancelled
export async function pickRoomFile(): Promise<string | null> {
  try {
    const DocumentPicker = require('expo-document-picker') as typeof import('expo-document-picker');
    const res = await DocumentPicker.getDocumentAsync({ type: 'image/*', copyToCacheDirectory: true, multiple: false });
    return !res.canceled && res.assets?.[0] ? res.assets[0].uri : null;
  } catch {
    return null;
  }
}

const CARD_IN = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.96 }] },
  100: { opacity: 1, transform: [{ scale: 1 }] },
}).duration(220);

// every song that has a cover: liked songs first, then the songs of my playlists (no duplicates)
function songItems(): Item[] {
  const out: Item[] = [];
  const seen = new Set<string>();
  const add = (t: { id: string; title: string; artist: string; thumb?: string }) => {
    if (!t.thumb || seen.has(t.id)) return;
    seen.add(t.id);
    out.push({ id: t.id, title: t.title, sub: t.artist, thumb: t.thumb });
  };
  try {
    getLikedTracks().forEach(add);
    for (const p of getPlaylists()) getPlaylistTracks(p.id).forEach(add);
  } catch {}
  return out;
}
function playlistItems(): Item[] {
  try {
    const liked = getLikedTracks();
    const out: Item[] = liked[0]?.thumb ? [{ id: 'liked', title: 'Liked Songs', sub: `${liked.length}`, thumb: liked[0].thumb }] : [];
    for (const p of getPlaylists()) if (p.thumb) out.push({ id: p.id, title: p.title, sub: `${p.count}`, thumb: p.thumb });
    return out;
  } catch {
    return [];
  }
}

// albums saved to the library that have a cover
function albumItems(): Item[] {
  try {
    return getSaved().filter((x) => x.kind === 'album' && x.thumb).map((x) => ({ id: x.id, title: x.title, sub: x.subtitle, thumb: x.thumb! }));
  } catch {
    return [];
  }
}

export function RoomCoverPicker({
  visible,
  hasCustom,
  onClose,
  onPick,
  initial,
}: {
  initial?: Exclude<Step, 'menu'>; // open straight on one list (the create page's source buttons)
  visible: boolean;
  hasCustom: boolean; // a picture is already chosen: offer going back to the playing song's cover
  onClose: () => void;
  onPick: (uri: string | null) => void; // a cover link, a local photo, or null = the playing song's cover
}) {
  const { theme } = useTheme();
  const t = useT();
  const reduced = useReducedMotion();
  const { height } = useWindowDimensions();
  const { text, textSecondary } = theme.colors;
  const pop = popMode.on;
  const [stepState, setStep] = useState<Step>('menu');
  // opened on a list from outside: that list is the first thing shown, and its back arrow closes the popup
  const step: Step = stepState === 'menu' && initial ? initial : stepState;
  const [q, setQ] = useState('');
  const songs = useMemo(() => (visible && step === 'songs' ? songItems() : []), [visible, step]);
  const lists = useMemo(() => (visible && step === 'playlists' ? playlistItems() : []), [visible, step]);
  const albums = useMemo(() => (visible && step === 'albums' ? albumItems() : []), [visible, step]);
  const source = step === 'songs' ? songs : step === 'albums' ? albums : lists;
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return k ? source.filter((i) => i.title.toLowerCase().includes(k) || i.sub.toLowerCase().includes(k)) : source;
  }, [source, q]);

  const close = () => {
    onClose();
    setStep('menu');
    setQ('');
  };
  const pick = (uri: string | null) => {
    onPick(uri);
    close();
  };
  const fromPhone = async () => {
    const uri = await pickRoomPhoto();
    if (uri) pick(uri);
  };
  const fromFile = async () => {
    const uri = await pickRoomFile();
    if (uri) pick(uri);
  };

  const option = (icon: React.ComponentProps<typeof Ionicons>['name'], label: string, onPress: () => void, color = text) => (
    <Tap kind="row" radius={16} onPress={onPress} accessibilityLabel={label} style={styles.option}>
      <View style={[styles.optionIcon, { backgroundColor: pop ? '#FFFFFF' : popupFill(theme.colors.glassTint !== 'dark') }, pop && { borderWidth: 2, borderColor: popMode.ink }]}>
        <Ionicons name={icon} size={20} color={color} />
      </View>
      <Text style={{ flex: 1, color, fontSize: 16, fontWeight: '700' }}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={textSecondary} />
    </Tap>
  );

  const menu = (
    <Animated.View key="menu" entering={reduced ? undefined : FadeIn.duration(160)} exiting={reduced ? undefined : FadeOut.duration(120)}>
      <Text style={[styles.title, { color: text }]}>{t('room.cover.title')}</Text>
      {option('musical-note', t('room.cover.song'), () => setStep('songs'))}
      {option('albums', t('room.cover.playlist'), () => setStep('playlists'))}
      {option('disc', t('room.cover.album'), () => setStep('albums'))}
      {option('image', t('room.cover.photo'), fromPhone)}
      {option('folder-open', t('room.cover.file'), fromFile)}
      {hasCustom && option('refresh', t('room.cover.reset'), () => pick(null), '#E5484D')}
      <Tap kind="button" radius={22} onPress={close} accessibilityLabel={t('common.cancel')} style={[styles.cancel, { backgroundColor: pop ? '#FFFFFF' : popupFill(theme.colors.glassTint !== 'dark') }, pop && { borderWidth: 2, borderColor: popMode.ink }]}>
        <Text style={{ color: text, fontSize: 16, fontWeight: '700' }}>{t('common.cancel')}</Text>
      </Tap>
    </Animated.View>
  );

  const list = (
    <Animated.View key={step} entering={reduced ? undefined : FadeIn.duration(160)} style={{ maxHeight: height * 0.68 }}>
      <View style={styles.listHead}>
        <Tap kind="button" radius={18} hitSlop={8} onPress={() => (initial ? close() : (setStep('menu'), setQ('')))} accessibilityLabel="back" style={styles.back}>
          <Ionicons name="chevron-back" size={22} color={text} />
        </Tap>
        <Text style={[styles.title, { color: text, marginBottom: 0, flex: 1 }]}>{step === 'songs' ? t('room.cover.song') : step === 'albums' ? t('room.cover.album') : t('room.cover.playlist')}</Text>
      </View>
      <View style={[styles.search, { backgroundColor: pop ? '#FFFFFF' : popupFill(theme.colors.glassTint !== 'dark') }, pop && { borderWidth: 2, borderColor: popMode.ink }]}>
        <Ionicons name="search" size={17} color={textSecondary} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={t('room.cover.search')}
          placeholderTextColor={textSecondary}
          autoCorrect={false}
          returnKeyType="search"
          style={{ flex: 1, color: text, fontSize: 15, paddingVertical: 0 }}
        />
      </View>
      <FlatList
        data={shown}
        keyExtractor={(i) => i.id}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={10}
        style={{ flexGrow: 0 }}
        ListEmptyComponent={<Text style={{ color: textSecondary, textAlign: 'center', paddingVertical: 24 }}>{t('room.cover.empty')}</Text>}
        renderItem={({ item }) => (
          <Tap kind="row" radius={14} onPress={() => pick(item.thumb)} accessibilityLabel={item.title} style={styles.item}>
            <View style={[styles.thumb, step === 'playlists' && { borderRadius: 10 }]}>
              <SmartImage url={item.thumb} size={120} style={StyleSheet.absoluteFill} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: text, fontSize: 15, fontWeight: '700' }}>{item.title}</Text>
              <Text numberOfLines={1} style={{ color: textSecondary, fontSize: 12.5, marginTop: 2 }}>
                {step === 'playlists' ? t('room.cover.songs', { n: item.sub }) : item.sub}
              </Text>
            </View>
          </Tap>
        )}
      />
    </Animated.View>
  );

  return (
    <Modal name="RoomCoverPicker" visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={close} supportedOrientations={['portrait', 'landscape-left', 'landscape-right']}>
      <View style={styles.wrap}>
        <Animated.View entering={reduced ? undefined : FadeIn.duration(180)} style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.glassTint === 'dark' ? 'rgba(0,0,0,0.45)' : 'rgba(0,0,0,0.2)' }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={t('common.cancel')} />
        </Animated.View>
        <Animated.View
          entering={reduced ? FadeIn.duration(150) : CARD_IN}
          style={[styles.card, pop && { backgroundColor: popMode.fill, borderWidth: popMode.line, borderColor: popMode.ink, boxShadow: `${popMode.offset}px ${popMode.offset}px 0px ${popMode.shadow}` }]}
        >
          {!pop && <FrostFill radius={28} wash={0.75} />}
          {step === 'menu' ? menu : list}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 420, borderRadius: 28, borderCurve: 'continuous', padding: 16, overflow: 'hidden' },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 10, marginLeft: 4 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 4 },
  optionIcon: { width: 40, height: 40, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  cancel: { marginTop: 10, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  listHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  back: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  search: { height: 42, borderRadius: 21, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, marginBottom: 8 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 4 },
  thumb: { width: 48, height: 48, borderRadius: 8, overflow: 'hidden', backgroundColor: 'rgba(127,127,127,0.2)' },
});
