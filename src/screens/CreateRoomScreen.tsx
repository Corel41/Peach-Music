// Opening a room (redesign 10/12, Tyson's approved mock): one page, no steps.
//   - the room's name (30 characters; it shows on the Live lobby cards, not inside the room)
//   - the room's cover: a square, taken from a playlist, a saved album, a song, the phone's photos or the Files app
//   - who can join (everyone / code only); the 4-digit code is always shown, with copy
//   - the playlists to play from, as a grid of square covers
//   - the red LIVE button at the top right starts the room; sideways the page is two columns under the header
// Earlier note (07/12): starting a live room is a page of its own, not a popup.
//   - a preview of the room card exactly as others will see it on Home (cover of the first picked playlist, your name,
//     LIVE); the room name is typed right on the card
//   - who can join (everyone / code only), the 4-digit room code with copy, the playlists to play as a 2-column grid
//   - Go live (red) → the room page
// While you are already in a live room (one per person) the page offers to go back to it instead.
import { GlassFill } from '../components/Glass';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Modal } from '../components/kit/Modal';
import { AText, Text, TextInput } from '../components/T';
import { useAnimatedBack } from '../nav/SwipeBack';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from '../components/vibrate';
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeProvider';
import { useT } from '../i18n';
import { useNav } from '../nav/Nav';
import { useContentInsets } from '../components/FloatingDock';
import { useActionSheet } from '../components/ActionSheet';
import { useProfile } from '../data/profile';
import { createRoom, reserveRoomCode, setRoomCover, useActiveRoom, type RoomPrivacy } from '../data/rooms';
import { RoomCoverPicker, pickRoomFile, pickRoomPhoto } from '../components/RoomCoverPicker';
import { popMode } from '../theme/pop';
import { kvGet, kvSet } from '../data/db';
import { deleteAppFile, saveToApp } from '../data/images';
import { rebaseAppFile } from '../data/files';
import { log } from '../data/applog';
import { myPlaylists } from '../components/CreateRoomPopup';
import { LIVE_RED, LiveArt, LiveBadge } from '../components/RoomsPanel';
import { SegmentSwitch } from '../components/kit/LibrarySwitch';
import { SmartImage } from '../components/Cover';
import { Avatar, canCopy, copyText } from '../components/PopKit';
import { Tap } from '../components/Tap';

// each countdown number grows in from 70 % (never from nothing) and settles without overshoot
const countIn = () => {
  'worklet';
  const ease = Easing.bezier(0.23, 1, 0.32, 1);
  return {
    initialValues: { opacity: 0, transform: [{ scale: 0.7 }] },
    animations: { opacity: withTiming(1, { duration: 180, easing: ease }), transform: [{ scale: withTiming(1, { duration: 320, easing: ease }) }] },
  };
};

const PAD = 16;
const NAME_MAX = 30;
const BG_KEY = 'room.cover';

// 08/12: opened as a page from the Live tab's red "Go live" button (asPage adds a back button); after the room is
// made a 3-2-1 countdown plays, then the room opens
export function CreateRoomScreen({ asPage }: { asPage?: boolean } = {}) {
  const { theme } = useTheme();
  const t = useT();
  const { push, pop: popPage } = useNav();
  const goBack = useAnimatedBack() ?? popPage;
  const [count, setCount] = useState(0); // 3, 2, 1 before the room opens; 0 = hidden
  const sheet = useActionSheet();
  const pad = useContentInsets();
  const profile = useProfile();
  const reduced = useReducedMotion();
  const active = useActiveRoom();
  const { text, textSecondary } = theme.colors;
  const list = useMemo(myPlaylists, []);
  const [name, setName] = useState(() => t('room.defaultName', { name: profile.name }).slice(0, NAME_MAX));
  const [privacy, setPrivacy] = useState<RoomPrivacy>('public');
  const [code, setCode] = useState('');
  const [codeFailed, setCodeFailed] = useState(false);
  const [picked, setPicked] = useState<string[]>(() => (list[0] ? [list[0].id] : []));
  const [busy, setBusy] = useState(false);
  // the room's background (07/12): null = the playing song's cover; else a cover link or a photo on this phone
  // kept until another one is picked (08/12): a photo is copied into the app's own folder, and once it has been
  // uploaded for a live, its web link is kept instead so it is not uploaded again
  const [bgPick, setBgPickState] = useState<string | null>(() => {
    // a photo kept in the app's folder: its full path changes when the app is installed again
    const v = kvGet<string>(BG_KEY) ?? null;
    return v && v.startsWith('file:') ? rebaseAppFile(v) : v;
  });
  const setBgPick = (uri: string | null) => {
    let keep = uri;
    try {
      if (uri && !uri.startsWith('https://')) keep = saveToApp('room', uri);
    } catch {}
    const old = kvGet<string>(BG_KEY);
    if (old && old !== keep) deleteAppFile(old);
    kvSet(BG_KEY, keep);
    setBgPickState(keep);
  };
  // which list of the cover picker is open (songs, playlists, saved albums); null = closed
  const [bgOpen, setBgOpen] = useState<null | 'songs' | 'playlists' | 'albums'>(null);
  const { width, height } = useWindowDimensions();
  const landscape = width > height;

  // a fresh code each time there is no room (after a live ends, the next one gets a new code)
  useEffect(() => {
    if (active) return;
    let alive = true;
    setCode('');
    setCodeFailed(false);
    reserveRoomCode()
      .then((c) => alive && setCode(c))
      .catch(() => alive && setCodeFailed(true));
    return () => {
      alive = false;
    };
  }, [!!active]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id: string) => {
    Haptics.selectionAsync().catch(() => {});
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };
  const ready = (!!code || codeFailed) && picked.length > 0 && name.trim().length > 0 && !busy;
  // Go live: a red ring spreads out from the button once (07/12)
  const wave = useSharedValue(0);
  const waveStyle = useAnimatedStyle(() => ({ opacity: wave.get() === 0 ? 0 : 0.55 * (1 - wave.get()), transform: [{ scaleX: 1 + wave.get() * 0.12 }, { scaleY: 1 + wave.get() * 0.5 }] }));
  const goLive = async () => {
    if (!ready) return;
    if (!reduced) {
      wave.set(0.001);
      wave.set(withTiming(1, { duration: 520, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
    }
    setBusy(true);
    try {
      const room = await createRoom({ code, name: name.trim(), privacy, playlists: list.filter((p) => picked.includes(p.id)) });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      // the background is set after the room exists (a photo is uploaded first); the room opens without waiting
      if (bgPick)
        setRoomCover(room.id, bgPick)
          .then((url) => {
            // remember the uploaded link for the next live (the photo on the phone is no longer needed)
            if (url && url !== bgPick && kvGet<string>(BG_KEY) === bgPick) {
              deleteAppFile(bgPick);
              kvSet(BG_KEY, url);
              setBgPickState(url);
            }
          })
          .catch((e: any) => {
            // say why in the log (10/12: it failed right after a room was made and the log had no reason)
            log('ui', `phòng nhạc: đặt ảnh bìa phòng lỗi: ${e?.message ?? e} · ${bgPick.startsWith('https://') ? 'link' : 'ảnh trong máy'}`);
            sheet.toast(t('room.cover.fail'));
          });
      if (reduced) push({ type: 'room', id: room.id });
      else {
        for (const n of [3, 2, 1]) {
          setCount(n);
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          await new Promise((r) => setTimeout(r, 750));
        }
        setCount(0);
        push({ type: 'room', id: room.id });
      }
    } catch {
      sheet.toast(t('room.createFail'));
    }
    setBusy(false);
  };
  const copyCode = async () => {
    if (code && (await copyText(code))) sheet.toast(t('room.copied'));
  };

  const cover = list.find((p) => p.id === picked[0])?.thumb;
  const shownCover = bgPick ?? cover;
  const { accent, onAccent, surface, bg } = theme.colors;
  const pop = popMode.on;
  const popEdge = pop ? { borderWidth: 2, borderColor: popMode.ink } : null;
  const fieldBg = pop ? { backgroundColor: surface, borderWidth: 2, borderColor: popMode.ink } : { backgroundColor: theme.colors.glassTint === 'dark' ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.06)' };
  const label = (s: string, right?: string) => (
    <View style={styles.labelRow}>
      <Text style={{ color: textSecondary, fontSize: 13, fontWeight: '600' }}>{s}</Text>
      {!!right && <Text style={{ color: textSecondary, fontSize: 13 }}>{right}</Text>}
    </View>
  );

  if (active) {
    return (
      <View style={{ flex: 1, paddingTop: pad.top + 10, paddingHorizontal: PAD, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
        <View style={[styles.liveDisc, { backgroundColor: LIVE_RED }]}>
          <Ionicons name="radio" size={34} color="#FFFFFF" />
        </View>
        <Text style={{ color: text, fontSize: 20, fontWeight: '600' }}>{t('room.youreLive')}</Text>
        <Tap kind="button" radius={18} onPress={() => push({ type: 'room', id: active.id })} accessibilityLabel={t('room.openRoom')} style={[styles.goLive, { alignSelf: 'stretch', marginTop: 8 }]}>
          <Text style={styles.goLiveText}>{t('room.openRoom')}</Text>
        </Tap>
      </View>
    );
  }

  const pickPhoto = async () => {
    const uri = await pickRoomPhoto();
    if (uri) setBgPick(uri);
  };
  const pickFile = async () => {
    const uri = await pickRoomFile();
    if (uri) setBgPick(uri);
  };
  const sources: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; run: () => void }[] = [
    { icon: 'list', label: t('room.src.playlist'), run: () => setBgOpen('playlists') },
    { icon: 'disc-outline', label: t('room.src.album'), run: () => setBgOpen('albums') },
    { icon: 'musical-note-outline', label: t('room.src.song'), run: () => setBgOpen('songs') },
    { icon: 'image-outline', label: t('room.src.photo'), run: pickPhoto },
    { icon: 'folder-outline', label: t('room.src.file'), run: pickFile },
  ];

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {asPage && (
        <Tap kind="button" radius={18} onPress={goBack} hitSlop={10} accessibilityLabel={t('common.back')} style={styles.back}>
          <Ionicons name="close" size={24} color={text} />
        </Tap>
      )}
      <Text numberOfLines={1} style={{ flex: 1, color: text, fontSize: 22, fontWeight: '700', letterSpacing: -0.3 }}>{t('live.open')}</Text>
      {/* the button that starts the room sits at the top right (Tyson 10/12), not floating over the page */}
      <Tap kind="button" radius={18} disabled={!ready} onPress={goLive} hitSlop={6} accessibilityLabel={t('room.goLive')} style={[styles.liveBtn, { opacity: ready ? 1 : 0.45 }, popEdge]}>
        {busy ? <ActivityIndicator color="#FFFFFF" size="small" /> : <View style={styles.startDot} />}
        <Text style={styles.goLiveText}>LIVE</Text>
      </Tap>
    </View>
  );
  const nameField = (
    <View>
      {label(t('room.name'))}
      <View style={[styles.field, fieldBg]}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={t('room.name')}
          placeholderTextColor={textSecondary}
          maxLength={NAME_MAX}
          returnKeyType="done"
          accessibilityLabel={t('room.name')}
          style={{ flex: 1, color: text, fontSize: 15, paddingVertical: 0 }}
        />
        <Text style={{ color: textSecondary, fontSize: 12, fontVariant: ['tabular-nums'], marginLeft: 8 }}>{`${name.length}/${NAME_MAX}`}</Text>
      </View>
    </View>
  );
  const coverField = (
    <View>
      {label(t('room.coverLabel'))}
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View style={[styles.coverBox, { backgroundColor: surface }, popEdge]}>
          {shownCover ? (
            <Animated.View key={shownCover} entering={reduced ? undefined : FadeIn.duration(220)} style={StyleSheet.absoluteFill}>
              <SmartImage url={shownCover} size={220} style={StyleSheet.absoluteFill} />
            </Animated.View>
          ) : (
            <Ionicons name="image-outline" size={22} color={textSecondary} />
          )}
          {!!bgPick && (
            <Tap kind="button" radius={11} onPress={() => setBgPick(null)} hitSlop={8} accessibilityLabel={t('room.cover.reset')} style={styles.coverClear}>
              <Ionicons name="close" size={13} color="#FFFFFF" />
            </Tap>
          )}
        </View>
        <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {sources.map((sc) => (
            <Tap key={sc.label} kind="button" radius={10} haptic="light" onPress={sc.run} accessibilityLabel={sc.label} style={[styles.srcChip, fieldBg]}>
              <Ionicons name={sc.icon} size={15} color={text} />
              <Text style={{ color: text, fontSize: 12.5 }}>{sc.label}</Text>
            </Tap>
          ))}
        </View>
      </View>
    </View>
  );
  const whoField = (
    <View>
      {label(t('room.privacy'))}
      <SegmentSwitch options={[t('room.who.all'), t('room.who.code')]} index={privacy === 'public' ? 0 : 1} onChange={(i) => setPrivacy(i === 0 ? 'public' : 'private')} />
    </View>
  );
  const codeField = (
    <View>
      {label(t('room.code'))}
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.digit, fieldBg]}>
            {code ? <Text style={{ color: text, fontSize: 20, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{code[i]}</Text> : codeFailed ? <Text style={{ color: textSecondary, fontSize: 18 }}>-</Text> : <ActivityIndicator color={textSecondary} />}
          </View>
        ))}
        <View style={{ flex: 1 }} />
        {canCopy() && (
          <Tap kind="button" radius={14} onPress={copyCode} disabled={!code} hitSlop={6} accessibilityLabel={t('room.copy')} style={[styles.digit, fieldBg]}>
            <Ionicons name="copy-outline" size={18} color={text} />
          </Tap>
        )}
      </View>
    </View>
  );
  const colW = landscape ? (width - (pad.left ?? 0) - (pad.right ?? 0) - 2 * PAD - 20) / 2 : Math.min(width, 560) - 2 * PAD;
  const plCols = landscape ? Math.max(3, Math.floor(colW / 96)) : 3;
  const plW = Math.floor((colW - 10 * (plCols - 1)) / plCols);
  const playlists = (
    <View>
      {label(t('room.playFrom'), t('room.selected', { n: picked.length }))}
      {list.length === 0 ? (
        <Text style={{ color: textSecondary, fontSize: 13 }}>{t('room.noPlaylists')}</Text>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, rowGap: 14 }}>
          {list.map((p) => {
            const on = picked.includes(p.id);
            return (
              <Tap key={p.id} kind="card" radius={14} onPress={() => toggle(p.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={p.title} style={{ width: plW }}>
                {/* picked = an outline round the cover, nothing else changes (Tyson 10/12) */}
                <View style={{ width: plW, height: plW }}>
                  <View style={{ flex: 1, borderRadius: 14, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: surface, alignItems: 'center', justifyContent: 'center' }}>
                    {p.id === 'liked' ? (
                      <Ionicons name="heart" size={26} color={textSecondary} />
                    ) : p.thumb ? (
                      <SmartImage url={p.thumb} size={Math.round(plW * 2.5)} style={StyleSheet.absoluteFill} />
                    ) : (
                      <Ionicons name="musical-notes" size={22} color={textSecondary} />
                    )}
                  </View>
                  {on && <View pointerEvents="none" style={[styles.pickRing, { borderColor: text }]} />}
                </View>
                <Text numberOfLines={1} style={{ color: text, fontSize: 12.5, fontWeight: '500', marginTop: 6 }}>{p.id === 'liked' ? t('lib.liked') : p.title}</Text>
                <Text numberOfLines={1} style={{ color: textSecondary, fontSize: 11.5 }}>{t('col.songs', { n: p.count })}</Text>
              </Tap>
            );
          })}
        </View>
      )}
    </View>
  );
  const bottomPad = pad.bottom + pad.endPadding;
  const overlays = (
    <>
      <RoomCoverPicker visible={bgOpen !== null} initial={bgOpen ?? undefined} hasCustom={!!bgPick} onClose={() => setBgOpen(null)} onPick={setBgPick} />
      <Modal name="CreateRoomScreen" visible={count > 0} transparent animationType="fade" statusBarTranslucent supportedOrientations={['portrait', 'landscape']}>
        <View style={styles.countWrap}>
          <AText key={count} entering={countIn} style={styles.countText}>
            {count}
          </AText>
          <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 15, fontWeight: '600', marginTop: 8 }}>{t('room.startingLive')}</Text>
        </View>
      </Modal>
    </>
  );

  if (landscape) {
    return (
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, paddingTop: pad.top + 8, paddingLeft: (pad.left ?? 0) + PAD, paddingRight: (pad.right ?? 0) + PAD }}>
        {header}
        <View style={{ flex: 1, flexDirection: 'row', gap: 20 }}>
        <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: bottomPad + 12 }}>
          {nameField}
          {whoField}
          {codeField}
        </ScrollView>
        <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottomPad + 12 }}>
          {coverField}
          {playlists}
        </ScrollView>
        </View>
        {overlays}
      </KeyboardAvoidingView>
    );
  }
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: pad.top + 10, paddingBottom: bottomPad + 16, paddingHorizontal: PAD, width: '100%', maxWidth: 560, alignSelf: 'center' }}
      >
        {header}
        {nameField}
        {coverField}
        {whoField}
        {codeField}
        {playlists}
      </ScrollView>
      {overlays}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  labelRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 18, marginBottom: 8, marginHorizontal: 2 },
  back: { width: 36, height: 36, marginLeft: -8, alignItems: 'center', justifyContent: 'center' },
  field: { height: 46, borderRadius: 14, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 },
  coverBox: { width: 72, height: 72, borderRadius: 14, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  coverClear: { position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  srcChip: { height: 32, paddingHorizontal: 10, borderRadius: 10, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 6 },
  digit: { width: 46, height: 46, borderRadius: 14, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  pickRing: { position: 'absolute', left: -4, top: -4, right: -4, bottom: -4, borderRadius: 18, borderCurve: 'continuous', borderWidth: 2.5 },
  liveBtn: { height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: LIVE_RED, flexDirection: 'row', alignItems: 'center', gap: 7 },
  countWrap: { flex: 1, backgroundColor: 'rgba(20,4,8,0.88)', alignItems: 'center', justifyContent: 'center' },
  countText: { color: '#FFFFFF', fontSize: 120, fontWeight: '900', textShadowColor: LIVE_RED, textShadowRadius: 40 },
  goLive: { height: 52, borderRadius: 18, borderCurve: 'continuous', backgroundColor: LIVE_RED, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  wave: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 52, borderRadius: 18, borderWidth: 3, borderColor: LIVE_RED },
  startDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FFFFFF' },
  goLiveText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', letterSpacing: 0.3 },
  liveDisc: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
});
