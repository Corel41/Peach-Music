// The Live tab (redesign 10/12, Tyson's approved direction B "a lobby to pick a room"):
//  - header: "Live", then two round buttons: a key (enter a room code) and a plus (open a room; red while on air)
//  - friends on air: a row of avatars with a red ring
//  - everyone: a grid of room cards (the room's cover as a square with a red dot, the room's name on up to two
//    lines, the song playing, the host and the listener count); two columns upright, more columns sideways
//  - nothing live: a short invitation and the button to open a room
// Pull down to refresh. Colours come from the active theme; red is only the "live" mark.
import { mono, skinMode } from '../theme/skin';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from '../components/kit/Img';
import { Text } from '../components/T';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '../components/vibrate';
import Animated, { FadeIn, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeProvider';
import { useT, type StringKey } from '../i18n';
import { useNav } from '../nav/Nav';
import { useContentInsets } from '../components/FloatingDock';
import { useActionSheet } from '../components/ActionSheet';
import { joinRoomByCode, listPublicRooms, useActiveRoom, type Room } from '../data/rooms';
import { getFollowingIds } from '../data/community';
import { LIVE_RED } from '../components/RoomsPanel';
import { SmartImage } from '../components/Cover';
import { Avatar } from '../components/PopKit';
import { popMode } from '../theme/pop';
import { Tap } from '../components/Tap';
import { HEADER_GAP, HEADER_H, TabHeader } from '../components/TabHeader';
import { Bone, Pulse } from '../components/Skeleton';
import { log } from '../data/applog';
import { useDockCollapse } from '../components/dockCollapse';
import Svg, { Path, Rect, Text as SvgText } from 'react-native-svg';
import { SnowLayer } from '../components/kit/ToonSnow';

// 22/12 (Tyson): Live is closed in every style while the listening rooms are rebuilt. The tab shows a "closed" sign
// and loads nothing; set to false to bring the lobby back
export const LIVE_CLOSED = true;

const PAD = 16;
const GAP = 14;
const cover = (r: Room) => r.coverUrl ?? r.nowPlaying?.track.thumb ?? r.playlists.find((p) => p.thumb)?.thumb;
const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));

export function LiveTabScreen() {
  const { theme } = useTheme();
  const t = useT();
  const { push } = useNav();
  const sheet = useActionSheet();
  const pad = useContentInsets();
  const active = useActiveRoom();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const { text, textSecondary, accent, onAccent, surface } = theme.colors;
  const pop = popMode.on;
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [following, setFollowing] = useState<Set<string>>(new Set());
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const scrollY = useSharedValue(0); // for the header's scroll-edge fade and the dock collapse
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  useDockCollapse(scrollY);

  const load = useCallback(async () => {
    try {
      setRooms(await listPublicRooms());
    } catch {
      setRooms((r) => r ?? []);
    }
  }, []);
  useEffect(() => {
    if (LIVE_CLOSED) return;
    load();
    getFollowingIds(300).then((ids) => setFollowing(new Set(ids))).catch(() => {});
  }, [load]);
  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const join = async (code: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const room = await joinRoomByCode(code);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      push({ type: 'room', id: room.id });
    } catch (e: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      const known = ['not_found', 'too_many_attempts', 'ended', 'full', 'hosting'].includes(e?.message);
      sheet.toast(t(known ? (`room.err.${e?.message}` as StringKey) : 'room.err.generic'));
      load();
    }
    setBusy(false);
  };
  const open = (r: Room) => (active?.id === r.id ? push({ type: 'room', id: r.id }) : join(r.code));
  const askCode = () => sheet.openInput({ title: t('live.joinCode'), placeholder: t('live.codeHint'), numeric: true, onSubmit: (c) => /^\d{4}$/.test(c.trim()) && join(c.trim()) });
  const goLive = () => {
    log('ui', 'live tab: go live');
    if (active) push({ type: 'room', id: active.id });
    else push({ type: 'goLive' });
  };

  const list = [...(rooms ?? [])].sort((a, b) => b.listenerCount - a.listenerCount);
  const friends = list.filter((r) => following.has(r.hostId));

  // the grid: two columns upright; sideways as many ~170 pt columns as fit
  const inner = width - (pad.left ?? 0) - (pad.right ?? 0) - 2 * PAD;
  const cols = landscape ? Math.max(3, Math.floor((inner + GAP) / (170 + GAP))) : 2;
  const cardW = Math.floor((inner - GAP * (cols - 1)) / cols);

  const popEdge = pop ? { borderWidth: 2, borderColor: popMode.ink } : null;
  const headerRight = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Tap kind="button" radius={18} onPress={askCode} hitSlop={6} accessibilityLabel={t('live.joinCode')} style={[styles.keyBtn, { backgroundColor: surface }, popEdge]}>
        {busy ? <ActivityIndicator color={textSecondary} /> : <Ionicons name="key-outline" size={17} color={text} />}
      </Tap>
      {/* icon only (10/12): with its label the button reached the title in the middle of the header */}
      <Tap kind="button" radius={18} haptic="light" onPress={goLive} hitSlop={6} accessibilityLabel={active ? t('live.myRoom') : t('live.open')} style={[styles.keyBtn, { backgroundColor: active ? LIVE_RED : accent }, popEdge]}>
        <Ionicons name={active ? 'radio' : 'add'} size={20} color={active ? '#FFFFFF' : onAccent} />
      </Tap>
    </View>
  );

  const card = (r: Room) => (
    <Tap key={r.id} kind="card" radius={16} onPress={() => open(r)} accessibilityLabel={r.name} style={{ width: cardW }}>
      <View style={[{ width: cardW, height: cardW, borderRadius: 16, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: surface }, popEdge]}>
        {cover(r) ? (
          <SmartImage url={cover(r)!} size={Math.round(cardW * 2.5)} style={StyleSheet.absoluteFill} />
        ) : (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
            <Ionicons name="musical-notes" size={32} color={textSecondary} />
          </View>
        )}
        <View style={styles.liveDot} />
      </View>
      <Text numberOfLines={2} style={{ color: text, fontSize: 14, fontWeight: '600', lineHeight: 18, marginTop: 8 }}>{r.name}</Text>
      {!!r.nowPlaying && (
        <Text numberOfLines={1} style={{ color: textSecondary, fontSize: 12, marginTop: 2 }}>{`${r.nowPlaying.track.title}, ${r.nowPlaying.track.artist}`}</Text>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
        <Avatar name={r.hostName} uri={r.hostAvatar} size={18} />
        <Text numberOfLines={1} style={{ flex: 1, color: text, fontSize: 12, opacity: 0.85 }}>{r.hostName}</Text>
        <Ionicons name="people-outline" size={13} color={textSecondary} />
        <Text style={{ color: textSecondary, fontSize: 12, fontVariant: ['tabular-nums'] }}>{fmt(r.listenerCount)}</Text>
      </View>
    </Tap>
  );

  if (LIVE_CLOSED) {
    return (
      <View style={{ flex: 1 }}>
        <View style={[styles.empty, { paddingTop: pad.top + HEADER_GAP + HEADER_H, paddingBottom: pad.bottom + pad.endPadding }]}>
          <ClosedSign />
          <Text style={{ color: text, fontSize: 22, fontWeight: '900', textAlign: 'center', marginTop: 40 }}>{t('live.closedTitle')}</Text>
          <Text style={{ color: textSecondary, fontSize: 15, lineHeight: 22, textAlign: 'center', marginTop: 8, maxWidth: 300 }}>{t('live.closedMsg')}</Text>
        </View>
        <TabHeader top={pad.top + HEADER_GAP} title={t('tab.live')} y={scrollY} />
      </View>
    );
  }
  const empty = rooms !== null && list.length === 0;
  return (
    <View style={{ flex: 1 }}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={textSecondary} progressViewOffset={pad.top + HEADER_H} />}
        contentContainerStyle={{ flexGrow: 1, paddingTop: pad.top + HEADER_GAP + HEADER_H + 10, paddingBottom: pad.bottom + pad.endPadding + 8, paddingLeft: pad.left ?? 0, paddingRight: pad.right ?? 0 }}
      >
        {friends.length > 0 && (
          <View style={{ marginBottom: 18 }}>
            <Text style={[styles.section, { color: textSecondary }]}>{t('live.friends')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: PAD, gap: 14 }}>
              {friends.map((r) => (
                <Tap key={r.id} kind="card" radius={32} onPress={() => open(r)} accessibilityLabel={r.hostName} style={{ width: 64, alignItems: 'center' }}>
                  <View style={styles.friendRing}>
                    <View style={[styles.friendAv, { backgroundColor: surface }]}>
                      {r.hostAvatar ? <Image source={{ uri: r.hostAvatar }} style={StyleSheet.absoluteFill} /> : <Text style={{ color: text, fontSize: 20, fontWeight: '600' }}>{r.hostName.slice(0, 1).toUpperCase()}</Text>}
                    </View>
                  </View>
                  <Text numberOfLines={1} style={{ color: textSecondary, fontSize: 12, marginTop: 4 }}>{r.hostName}</Text>
                </Tap>
              ))}
            </ScrollView>
          </View>
        )}

        {rooms === null ? (
          <Pulse style={{ paddingHorizontal: PAD }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>
              {Array.from({ length: cols * 2 }, (_, i) => (
                <View key={i} style={{ width: cardW }}>
                  <Bone w={cardW} h={cardW} r={16} />
                  <Bone w={cardW * 0.8} h={14} style={{ marginTop: 10 }} />
                  <Bone w={cardW * 0.55} h={12} style={{ marginTop: 6 }} />
                </View>
              ))}
            </View>
          </Pulse>
        ) : empty ? (
          <Animated.View entering={FadeIn.duration(220)} style={styles.empty}>
            <Text style={{ color: text, fontSize: 18, fontWeight: '600', textAlign: 'center' }}>{t('live.emptyTitle')}</Text>
            <Text style={{ color: textSecondary, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 8, maxWidth: 280 }}>{t('live.emptyMsg')}</Text>
            <Tap kind="button" radius={16} haptic="light" onPress={goLive} style={[styles.bigBtn, { backgroundColor: accent }, popEdge]}>
              <Ionicons name="add" size={18} color={onAccent} />
              <Text style={{ color: onAccent, fontSize: 14, fontWeight: '600' }}>{t('live.openMine')}</Text>
            </Tap>
          </Animated.View>
        ) : (
          <>
            <Text style={[styles.section, { color: textSecondary }]}>{t('live.everyone')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP, rowGap: 20, paddingHorizontal: PAD }}>{list.map(card)}</View>
          </>
        )}
      </Animated.ScrollView>
      <TabHeader top={pad.top + HEADER_GAP} title={t('tab.live')} right={headerRight} y={scrollY} />
    </View>
  );
}

// The wooden "CLOSED" sign (Tyson approved the cartoon mock 22/12: no ropes; in Cartoon the card snow lies on it)
function ClosedSign() {
  return (
    <View style={{ width: 240, height: 126 }}>
      <Svg width={240} height={126} viewBox="0 0 240 126">
        <Rect x={0} y={6} width={240} height={120} rx={22} fill={mono('#A86D3F')} />
        <Rect x={0} y={0} width={240} height={120} rx={22} fill={mono('#C9874F')} />
        <Path d="M16 34h208M16 66h208M16 98h208" stroke={mono('#B97A45')} strokeWidth={3} strokeLinecap="round" />
        <SvgText x={120} y={78} textAnchor="middle" fontSize={44} fontWeight="900" fontFamily={skinMode.id === 'cartoon' ? 'ZyxToon-Black' : undefined} fill={mono('#FFF6E6')}>CLOSED</SvgText>
      </Svg>
      <SnowLayer depth={1.4} />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { fontSize: 13, fontWeight: '600', marginBottom: 10, paddingHorizontal: PAD },
  keyBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  friendRing: { width: 56, height: 56, borderRadius: 28, borderWidth: 2, borderColor: LIVE_RED, alignItems: 'center', justifyContent: 'center' },
  friendAv: { width: 46, height: 46, borderRadius: 23, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  liveDot: { position: 'absolute', left: 9, top: 9, width: 9, height: 9, borderRadius: 5, backgroundColor: LIVE_RED, boxShadow: '0px 0px 0px 2px rgba(0,0,0,0.35)' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, paddingBottom: 40 },
  bigBtn: { height: 46, paddingHorizontal: 22, borderRadius: 16, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 18 },
});
