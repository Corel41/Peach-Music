// Home › Live (redesign 07/12, from Tyson's reference): friends who are live now (round-cornered faces with a green dot,
// a + tile to start your own), the live rooms as tall cards (now-playing cover, host + Follow, room name, LIVE · time ·
// listeners), then the most-listened rooms as small tilted cards. Joining with a 4-digit code stays at the bottom.
import { mono } from '../theme/skin';
import { FrostFill } from './kit/FrostFill';
import { GlassFill } from './Glass';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from './kit/Img';
import { Text, TextInput } from './T';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from './vibrate';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeProvider';
import { useT, type StringKey } from '../i18n';
import { useNav } from '../nav/Nav';
import { POP_ACCENTS, popMode } from '../theme/pop';
import { joinRoomByCode, listPublicRooms, useActiveRoom, type Room } from '../data/rooms';
import { getFollowingIds, NeedAccount, setFollow } from '../data/community';
import { currentAccount } from '../data/auth';
import { useActionSheet } from './ActionSheet';
import { Avatar, PopButton, PopCard, PopInput } from './PopKit';
import { CreateRoomPopup } from './CreateRoomPopup';
import { Tap } from './Tap';
import { requestTab } from '../nav/homeEvents';
import { RoomIcon } from './ZyxIcons';
import { SmartImage } from './Cover';

export const LIVE_RED = '#E5484D'; // Live's own colour (Tyson 07/12: red by default, not the button colour)
const CARD_W = 236;
const CARD_H = 300;
const POP_W = 112;

// Live background (07/12): the cover at full resolution, never cropped. Where it doesn't fill the space (a wide YouTube
// video frame, a square cover on a tall card) a heavily blurred copy of the same picture spreads its colours to the edges.
export function LiveArt({ uri, color, blurOnly }: { uri?: string; color?: string; blurOnly?: boolean /* the room page: colours only, the cover sits in its glass card */ }) {
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: mono(color ?? '#2A2A33') }]}>
      {!!uri && (
        <>
          <SmartImage url={uri} size={120} blurRadius={40} style={[StyleSheet.absoluteFill, { transform: [{ scale: 1.25 }] }]} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.12)' }]} />
          {!blurOnly && <SmartImage url={uri} size={900} fit="contain" style={StyleSheet.absoluteFill} />}
        </>
      )}
    </View>
  );
}

const roomCover = (r: Room) => r.coverUrl ?? r.nowPlaying?.track.thumb ?? r.playlists.find((p) => p.thumb)?.thumb;
export function liveFor(createdAt: number, now = Date.now()) {
  const m = Math.max(1, Math.round((now - createdAt) / 60000));
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h`;
}
const fmtCount = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));

export function LiveBadge({ small }: { small?: boolean }) {
  return (
    <View style={{ backgroundColor: LIVE_RED, borderRadius: 99, paddingHorizontal: small ? 7 : 10, paddingVertical: small ? 2 : 3 }}>
      <Text style={{ color: '#FFFFFF', fontSize: small ? 10 : 11.5, fontWeight: '900', letterSpacing: 0.4 }}>LIVE</Text>
    </View>
  );
}

// Host + Follow on a dark glass chip (cards and the room page). Follow hides once followed or when it is you
export function HostChip({ room, following, onFollowed, dark = true, sub }: { room: Room; following: boolean; onFollowed: () => void; dark?: boolean; sub?: string }) {
  const t = useT();
  const sheet = useActionSheet();
  const { push } = useNav();
  const mine = room.hostId === currentAccount()?.id;
  const follow = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onFollowed();
    setFollow(room.hostId, true).catch((e) => sheet.toast(t(e instanceof NeedAccount ? 'community.needAccount' : 'community.failed')));
  };
  return (
    <View style={[styles.chip, { backgroundColor: dark ? 'rgba(0,0,0,0.38)' : 'rgba(255,255,255,0.18)' }]}>
      <Tap kind="button" radius={16} onPress={() => push({ type: 'user', id: room.hostId })} accessibilityLabel={room.hostName} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
        <Avatar name={room.hostName} uri={room.hostAvatar} size={30} />
        <View style={{ flexShrink: 1 }}>
          <Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>{room.hostName}</Text>
          {!!sub && <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.7)', fontSize: 10.5, fontWeight: '600' }}>{sub}</Text>}
        </View>
      </Tap>
      {!mine && !following && (
        <Tap kind="button" radius={14} haptic="light" onPress={follow} accessibilityLabel={t('community.follow')} style={styles.follow}>
          <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800' }}>{t('community.follow')}</Text>
        </Tap>
      )}
    </View>
  );
}

function RoomCard({ room, following, onFollowed, onOpen }: { room: Room; following: boolean; onFollowed: () => void; onOpen: () => void }) {
  const t = useT();
  const cover = roomCover(room);
  const np = room.nowPlaying;
  return (
    <Tap kind="card" radius={26} onPress={onOpen} accessibilityLabel={room.name} style={[styles.card, { backgroundColor: mono(np?.track.color ?? '#2A2A33') }]}>
      <LiveArt uri={cover} color={np?.track.color} />
      <LinearGradient colors={['rgba(0,0,0,0.25)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.78)']} locations={[0, 0.35, 1]} style={StyleSheet.absoluteFill} />
      {/* who is live, first thing you see (Tyson's reference 07/12): host, how long, Follow; a lock for private rooms */}
      <View style={{ padding: 10, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <HostChip room={room} following={following} onFollowed={onFollowed} sub={t('room.liveFor', { t: liveFor(room.createdAt) })} />
        </View>
        {room.privacy === 'private' && (
          <View style={styles.lock}>
            <Ionicons name="lock-closed" size={13} color="#FFFFFF" />
          </View>
        )}
      </View>
      <View style={{ position: 'absolute', left: 14, right: 14, bottom: 14, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name="headset" size={14} color="#FFFFFF" />
          <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>{fmtCount(room.listenerCount)}</Text>
        </View>
        <Text numberOfLines={2} style={styles.cardTitle}>{room.name}</Text>
        {!!np && <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12, fontWeight: '600' }}>♪ {np.track.title} · {np.track.artist}</Text>}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
          <LiveBadge />
        </View>
      </View>
    </Tap>
  );
}

export function RoomsPanel() {
  const { theme } = useTheme();
  const t = useT();
  const { push } = useNav();
  const reduced = useReducedMotion();
  const pop = popMode.on;
  const { text, textSecondary } = theme.colors;
  const active = useActiveRoom();
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [following, setFollowing] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRooms(await listPublicRooms());
    } catch {
      setRooms((r) => r ?? []);
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    load();
    getFollowingIds(300).then((ids) => setFollowing(new Set(ids))).catch(() => {});
  }, [load]);

  const open = async (c: string, fromList?: boolean) => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const room = await joinRoomByCode(c);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      push({ type: 'room', id: room.id });
      if (!fromList) setCode('');
    } catch (e: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      const key = `room.err.${e?.message}` as StringKey;
      const known = ['not_found', 'too_many_attempts', 'ended', 'full', 'hosting'].includes(e?.message);
      setErr(t(known ? key : 'room.err.generic'));
      if (fromList) load(); // the list was out of date
    }
    setBusy(false);
  };
  const openRoom = (r: Room) => (active?.id === r.id ? push({ type: 'room', id: r.id }) : open(r.code, true));
  const followed = (id: string) => setFollowing((s) => new Set(s).add(id));

  const list = rooms ?? [];
  const friends = list.filter((r) => following.has(r.hostId));
  const popular = [...list].sort((a, b) => b.listenerCount - a.listenerCount).slice(0, 6);
  const section = (a: string, b: string) => (
    <Text style={{ color: text, fontSize: pop ? 15 : 18, fontWeight: pop ? '800' : '700', marginBottom: 10 }}>
      {a} <Text style={{ color: textSecondary, fontWeight: pop ? '600' : '500' }}>{b}</Text>
    </Text>
  );

  const empty = rooms !== null && list.length === 0;
  // approved mockup 07/12: with no room on air, an aurora block invites you to go live instead of an empty box
  const hero = (
    <Animated.View entering={reduced ? undefined : FadeIn.duration(220)} style={styles.hero}>
      <LinearGradient colors={['#5A1420', '#1A0E1E', '#2E1A5A']} locations={[0, 0.5, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <LiveBadge small />
        <Text style={{ flex: 1, color: 'rgba(255,255,255,0.8)', fontSize: 12.5, fontWeight: '600' }}>{t('room.emptyTitle')}</Text>
        <Tap kind="button" radius={14} onPress={load} disabled={loading} hitSlop={8} accessibilityLabel={t('room.refresh')}>
          {loading ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="refresh" size={18} color="rgba(255,255,255,0.8)" />}
        </Tap>
      </View>
      <Text style={{ color: '#FFFFFF', fontSize: 22, fontWeight: '700', lineHeight: 27, marginTop: 10 }}>{t('room.emptyLine')}</Text>
      <Tap kind="button" radius={22} onPress={() => (active ? push({ type: 'room', id: active.id }) : requestTab('live'))} accessibilityLabel={t('room.goLive')} style={styles.heroBtn}>
        <RoomIcon size={18} color="#FFFFFF" />
        <Text style={{ color: '#FFFFFF', fontSize: 14.5, fontWeight: '700' }}>{active ? t('room.openRoom') : t('room.goLive')}</Text>
      </Tap>
    </Animated.View>
  );
  const codeInput = React.useRef<React.ComponentRef<typeof TextInput>>(null);

  return (
    <View style={{ gap: 22 }}>
      {!pop && empty && hero}
      {/* Friends live now + start your own */}
      <View>
        {section(t('room.friends'), t('room.liveNow'))}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingRight: 8 }} style={{ marginHorizontal: -4, paddingHorizontal: 4 }}>
          {pop && !active && (
            <Tap kind="button" radius={20} onPress={() => requestTab('live')} accessibilityLabel={t('room.createBtn')} style={[styles.face, { backgroundColor: 'rgba(127,127,127,0.2)', alignItems: 'center', justifyContent: 'center' }]}>
              <Ionicons name="add" size={28} color={text} />
            </Tap>
          )}
          {friends.map((r) => (
            <Tap key={r.id} kind="button" radius={20} onPress={() => openRoom(r)} accessibilityLabel={r.hostName}>
              <View style={[styles.face, { overflow: 'hidden', backgroundColor: '#444' }]}>
                {r.hostAvatar ? <Image source={{ uri: r.hostAvatar }} style={StyleSheet.absoluteFill} /> : <Avatar name={r.hostName} size={60} />}
              </View>
              <View style={[styles.dot, { borderColor: theme.colors.bg }]} />
            </Tap>
          ))}
        </ScrollView>
        {friends.length === 0 && rooms !== null && <Text style={{ color: textSecondary, fontSize: 12.5, marginTop: pop ? 8 : 0 }}>{t(pop ? 'room.noFriendsLive' : 'room.followHint')}</Text>}
      </View>

      {/* Rooms on live (Default: only when there are some; the hero block covers the empty case) */}
      {(pop || !empty) && (
      <View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          {section(t('room.rooms'), t('room.onLive'))}
          <Tap kind="button" radius={14} onPress={load} disabled={loading} hitSlop={8} accessibilityLabel={t('room.refresh')}>
            {loading ? <ActivityIndicator color={textSecondary} /> : <Ionicons name="refresh" size={19} color={textSecondary} />}
          </Tap>
        </View>
        {rooms === null ? (
          <ActivityIndicator color={textSecondary} style={{ marginTop: 20 }} />
        ) : list.length === 0 ? (
          <Animated.View entering={FadeIn.duration(reduced ? 80 : 200)}>
            <PopCard radius={22} solid={0.45} innerStyle={{ padding: 18, gap: 6, alignItems: 'center' }}>
              <Ionicons name="radio-outline" size={30} color={textSecondary} />
              <Text style={{ color: text, fontSize: 15, fontWeight: '800', textAlign: 'center' }}>{t('room.noPublic')}</Text>
              <Text style={{ color: textSecondary, fontSize: 13, textAlign: 'center' }}>{t('room.noPublicHint')}</Text>
            </PopCard>
          </Animated.View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={CARD_W + 12} contentContainerStyle={{ gap: 12, paddingRight: 8 }}>
            {list.map((r) => (
              <RoomCard key={r.id} room={r} following={following.has(r.hostId)} onFollowed={() => followed(r.hostId)} onOpen={() => openRoom(r)} />
            ))}
          </ScrollView>
        )}
      </View>
      )}

      {/* Popular rooms: most listeners first, small tilted cards with the listener count on a tag */}
      {popular.length > 1 && (
        <View>
          {section(t('room.popular'), t('room.rooms').toLowerCase())}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingTop: 12, paddingBottom: 6, paddingHorizontal: 4 }}>
            {popular.map((r, i) => {
              const cover = roomCover(r);
              return (
                <Tap key={r.id} kind="card" radius={20} onPress={() => openRoom(r)} accessibilityLabel={r.name} style={{ transform: [{ rotate: `${i % 3 === 0 ? -4 : i % 3 === 2 ? 4 : 0}deg` }] }}>
                  <View style={[styles.popCard, { backgroundColor: mono(r.nowPlaying?.track.color ?? '#2A2A33') }]}>
                    <LiveArt uri={cover} color={r.nowPlaying?.track.color} />
                    <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.7)']} locations={[0.45, 1]} style={StyleSheet.absoluteFill} />
                    <Text numberOfLines={2} style={{ position: 'absolute', left: 8, right: 8, bottom: 8, color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' }}>{r.name}</Text>
                  </View>
                  <View style={styles.tag}>
                    <Ionicons name="headset" size={11} color="#FFFFFF" />
                    <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>{fmtCount(r.listenerCount)}</Text>
                  </View>
                </Tap>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Have a room code? (private rooms). Default: a flat field and a red Join (direction A); Pop keeps its card */}
      {pop ? (
      <PopCard radius={22} solid={0.55} innerStyle={{ padding: 12, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <PopInput
            value={code}
            onChangeText={(v) => {
              setCode(v.replace(/\D/g, '').slice(0, 4));
              if (err) setErr(null);
            }}
            keyboardType="number-pad"
            maxLength={4}
            height={48}
            placeholder={t('room.joinPlaceholder')}
            placeholderTextColor={textSecondary}
            returnKeyType="go"
            onSubmitEditing={() => code.length === 4 && open(code)}
            boxStyle={{ flex: 1 }}
          />
          <PopButton height={48} fill={POP_ACCENTS.lime} label={t('room.join')} disabled={code.length !== 4 || busy} onPress={() => open(code)} icon={busy ? <ActivityIndicator color={pop ? '#111111' : text} /> : undefined} />
        </View>
        {!!err && (
          <Animated.View entering={FadeIn.duration(reduced ? 80 : 160)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="alert-circle" size={16} color={LIVE_RED} />
            <Text style={{ flex: 1, color: LIVE_RED, fontSize: 13, fontWeight: '700' }}>{err}</Text>
          </Animated.View>
        )}
      </PopCard>
      ) : (
        <View style={{ gap: 8 }}>
          {section(t('room.haveCode'), '')}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {/* 4 digit boxes over one hidden field (tap anywhere on them to type) */}
            <Tap kind="button" radius={14} onPress={() => codeInput.current?.focus()} accessibilityLabel={t('room.joinPlaceholder')} style={{ flex: 1, flexDirection: 'row', gap: 6 }}>
              {[0, 1, 2, 3].map((k) => (
                <View key={k} style={[styles.digit, code.length === k && { borderWidth: 1.5, borderColor: LIVE_RED }]}>
                  <FrostFill radius={14} />
                  <Text style={{ color: text, fontSize: 20, fontWeight: '700' }}>{code[k] ?? ''}</Text>
                </View>
              ))}
              <TextInput
                ref={codeInput}
                value={code}
                onChangeText={(v) => {
                  setCode(v.replace(/\D/g, '').slice(0, 4));
                  if (err) setErr(null);
                }}
                keyboardType="number-pad"
                maxLength={4}
                returnKeyType="go"
                onSubmitEditing={() => code.length === 4 && open(code)}
                caretHidden
                style={styles.hiddenInput}
              />
            </Tap>
            <Tap kind="button" radius={21} disabled={code.length !== 4 || busy} onPress={() => open(code)} accessibilityLabel={t('room.join')} style={[styles.join, { opacity: code.length === 4 && !busy ? 1 : 0.45 }]}>
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '700' }}>{t('room.join')}</Text>}
            </Tap>
          </View>
          {!err && <Text style={{ color: textSecondary, fontSize: 12, marginHorizontal: 2 }}>{t('room.privateCodeHint')}</Text>}
          {!!err && (
            <Animated.View entering={FadeIn.duration(reduced ? 80 : 160)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: 4 }}>
              <Ionicons name="alert-circle" size={16} color={LIVE_RED} />
              <Text style={{ flex: 1, color: LIVE_RED, fontSize: 13, fontWeight: '700' }}>{err}</Text>
            </Animated.View>
          )}
        </View>
      )}
      {creating && <CreateRoomPopup onClose={() => setCreating(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 4, paddingRight: 6, borderRadius: 22, alignSelf: 'flex-start', maxWidth: '100%' },
  follow: { paddingHorizontal: 12, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: LIVE_RED },
  card: { width: CARD_W, height: CARD_H, borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden' },
  cardTitle: { color: '#FFFFFF', fontSize: 26, fontWeight: '900', lineHeight: 28, letterSpacing: -0.4, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 8 },
  meta: { color: 'rgba(255,255,255,0.85)', fontSize: 12, fontWeight: '700' },
  face: { width: 60, height: 60, borderRadius: 20, borderCurve: 'continuous' },
  dot: { position: 'absolute', right: -3, bottom: -3, width: 16, height: 16, borderRadius: 8, borderWidth: 3, backgroundColor: '#3BD16F' },
  popCard: { width: POP_W, height: 128, borderRadius: 20, borderCurve: 'continuous', overflow: 'hidden' },
  codeField: { flex: 1, height: 42, borderRadius: 21, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 },
  lock: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.38)', alignItems: 'center', justifyContent: 'center' },
  digit: { flex: 1, height: 48, borderRadius: 14, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  hiddenInput: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  hero: { borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden', padding: 18 },
  heroBtn: { marginTop: 14, height: 46, borderRadius: 23, backgroundColor: LIVE_RED, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  join: { height: 48, paddingHorizontal: 20, borderRadius: 21, backgroundColor: LIVE_RED, alignItems: 'center', justifyContent: 'center' },
  tag: { position: 'absolute', top: -10, left: 8, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#3D7BE0', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 },
});
