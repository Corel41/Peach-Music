// Music room page (redesign 10/12, Tyson's approved mock "6 with panes"):
//   - background: the playing cover, blurred (glass themes) or the theme's flat colour (Pop); the cover itself stays a
//     sharp square and is never zoomed to fill the screen
//   - the song's progress runs round the cover: it starts at the middle of the bottom edge, goes left, then up and on
//     round. The host can hold it to see the time and drag to seek; listeners only watch it
//   - top row: back, the LIVE chip (the host taps it to end the room), the listeners at the top right
//   - host only: three tiles under the title (previous, play / pause, next)
//   - three panes: Chat (the only one with the message box and the heart), Lyrics, Queue
//   - landscape: cover and controls on the left, the panes on the right with the pane switch on the top row
// The room's name is not shown in here (it is on the Live lobby cards). Colours come from the active theme.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { PopButtons, PopFace, PopTitle, PopupSheet, usePopLook } from '../components/kit/Popup';
import { Text, TextInput } from '../components/T';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '../components/vibrate';
import Animated, { cancelAnimation, Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { HostChip, LIVE_RED, LiveArt } from '../components/RoomsPanel';
import { SmartImage } from '../components/Cover';
import { getFollowingIds } from '../data/community';
import { useTheme } from '../theme/ThemeProvider';
import { useT } from '../i18n';
import { useNav } from '../nav/Nav';
import { useAnimatedBack } from '../nav/SwipeBack';
import { useContentInsets } from '../components/FloatingDock';
import { useScreenSize } from '../components/ScreenSize';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { landDockStrip } from '../components/layout';
import { useActionSheet } from '../components/ActionSheet';
import { popMode, POP_ACCENTS } from '../theme/pop';
import { skinMode } from '../theme/skin';
import { currentAccount } from '../data/auth';
import { type RoomMember, endLive, hostControl, leaveRoom, onReaction, roomPlaylistTracks, sendMessage, useRoom, type Room, type RoomPlaylist } from '../data/rooms';
import type { Track } from '../data/mock';
import { playClock, usePlayerPick } from '../player/PlayerProvider';
import { useLyrics } from '../music/lyrics';
import { LyricsView } from '../components/LyricsView';
import { ReactButton } from '../components/ReactButton';
import { ReactionGlyph } from '../components/ReactIcons';
import { Avatar } from '../components/PopKit';
import { PeoplePopup } from '../components/RoomPopups';
import { Reorderable } from '../components/Reorderable';
import { ReorderableScrollView } from '../components/ReorderableScrollView';
import { Tap } from '../components/Tap';

const fmtTime = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// The line round the cover: a rounded square that starts at the middle of the bottom edge and runs clockwise
// (left along the bottom, up the left side, across the top, down the right side)
function ringOf(cover: number, radius: number, gap: number, sw: number) {
  const S = cover + 2 * gap + sw;
  const R = radius + gap;
  const o = sw / 2;
  const a = S - sw;
  const x0 = o;
  const y0 = o;
  const x1 = o + a;
  const y1 = o + a;
  const d = `M${S / 2},${y1} H${x0 + R} A${R},${R} 0 0 1 ${x0},${y1 - R} V${y0 + R} A${R},${R} 0 0 1 ${x0 + R},${y0} H${x1 - R} A${R},${R} 0 0 1 ${x1},${y0 + R} V${y1 - R} A${R},${R} 0 0 1 ${x1 - R},${y1} Z`;
  const st = a - 2 * R;
  const arc = (Math.PI * R) / 2;
  const segs: [('l' | 'a'), number, number, number][] = [
    ['l', st / 2, -1, 0], ['a', arc, 0, 0], ['l', st, 0, -1], ['a', arc, 1, 0], ['l', st, 1, 0], ['a', arc, 2, 0], ['l', st, 0, 1], ['a', arc, 3, 0], ['l', st / 2, -1, 0],
  ];
  const corners: [number, number, number][] = [[x0 + R, y1 - R, 90], [x0 + R, y0 + R, 180], [x1 - R, y0 + R, 270], [x1 - R, y1 - R, 0]];
  const perim = segs.reduce((n, s) => n + s[1], 0);
  const pointAt = (frac: number) => {
    let t = Math.max(0, Math.min(1, frac)) * perim;
    let px = S / 2;
    let py = y1;
    for (const [k, L, vx, vy] of segs) {
      const u = Math.min(t, L);
      if (k === 'l') {
        px += vx * u;
        py += vy * u;
      } else {
        const [cx, cy, a0] = corners[vx];
        const ang = ((a0 + (90 * u) / L) * Math.PI) / 180;
        px = cx + R * Math.cos(ang);
        py = cy + R * Math.sin(ang);
      }
      t -= u;
      if (t <= 0) break;
    }
    return { x: px, y: py };
  };
  return { S, d, perim, pointAt, inset: gap + sw / 2 };
}

// One emoji floating up and away, then removed by the parent
function FloatingEmoji({ emoji, x, onDone }: { emoji: string; x: number; onDone: () => void }) {
  const reduced = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withTiming(1, { duration: reduced ? 500 : 1700, easing: Easing.out(Easing.quad) }));
    const id = setTimeout(onDone, reduced ? 520 : 1750);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const style = useAnimatedStyle(() => {
    const v = p.get();
    return {
      opacity: v < 0.7 ? 1 : 1 - (v - 0.7) / 0.3,
      transform: [{ translateY: reduced ? 0 : -v * 210 }, { translateX: reduced ? 0 : Math.sin(v * 7 + x) * 14 }, { scale: reduced ? 1 : 0.7 + 0.5 * Math.min(1, v * 4) }],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', bottom: 0, left: x }, style]}>
      <ReactionGlyph emoji={emoji} size={30} />
    </Animated.View>
  );
}

// The blinking red dot of the LIVE chip (the room is live, so this one loop means something)
function LiveDot() {
  const reduced = useReducedMotion();
  const v = useSharedValue(1);
  useEffect(() => {
    if (reduced) return;
    v.set(withRepeat(withTiming(0.25, { duration: 700 }), -1, true));
    return () => cancelAnimation(v);
  }, [reduced, v]);
  const style = useAnimatedStyle(() => ({ opacity: v.get() }));
  return <Animated.View style={[{ width: 7, height: 7, borderRadius: 4, backgroundColor: LIVE_RED }, style]} />;
}

type Pane = 'chat' | 'lyrics' | 'queue';
type Skin = { ink: string; soft: string; tile: object; tileOn: object; onTile: string; pop: boolean };

export function RoomScreen({ id }: { id: string }) {
  const { theme } = useTheme();
  const t = useT();
  const { push, pop: popPage } = useNav();
  const goBack = useAnimatedBack() ?? popPage;
  const sheet = useActionSheet();
  const insets = useContentInsets();
  const safe = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // the page's own width: sideways it is narrower than the window (notch strip + dock column, App.tsx ContentArea)
  const pageW = useScreenSize().width;
  const landscape = width > height;
  const { room, members, messages, status } = useRoom(id);
  const myId = currentAccount()?.id ?? 'me';
  const isHost = !!room && room.hostId === myId;

  // colours follow the active theme: white ink over the blurred cover on dark glass themes, the theme's own text
  // colours on light glass themes, outlined tiles on Pop
  const pop = popMode.on;
  const darkGlass = theme.colors.glassTint === 'dark';
  // Dot / Material: the room lies on the palette's flat background (no blurred cover), with the palette's own ink
  const flat = !!skinMode.id && !pop;
  const mat = flat && skinMode.id === 'material';
  const onDark = !pop && !flat && darkGlass;
  const skin: Skin = useMemo(
    () => ({
      pop,
      ink: onDark ? '#FFFFFF' : theme.colors.text,
      soft: onDark ? 'rgba(255,255,255,0.7)' : theme.colors.textSecondary,
      tile: pop ? { backgroundColor: theme.colors.surface, borderWidth: 2, borderColor: popMode.ink } : flat ? { backgroundColor: skinMode.look.dn } : { backgroundColor: onDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)' },
      tileOn: pop ? { backgroundColor: POP_ACCENTS.lime, borderWidth: 2, borderColor: popMode.ink } : flat ? { backgroundColor: skinMode.look.knob } : { backgroundColor: onDark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.13)' },
      onTile: pop ? '#111111' : onDark ? '#FFFFFF' : theme.colors.text,
    }),
    [pop, flat, onDark, theme.colors.text, theme.colors.textSecondary, theme.colors.surface, theme.colors.bg],
  );

  const [pane, setPane] = useState<Pane>('chat');
  const [people, setPeople] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const { track: playerTrack, duration: playerDuration, seekTo, isPlaying } = usePlayerPick('track', 'duration', 'seekTo', 'isPlaying');
  const lyr = useLyrics(playerTrack, pane === 'lyrics', playerDuration);

  const [seen, setSeen] = useState(0); // chat messages already read
  const [floats, setFloats] = useState<{ k: number; emoji: string; x: number }[]>([]);
  const floatKey = useRef(0);
  const [now, setNow] = useState(Date.now());
  const [followsHost, setFollowsHost] = useState(true);
  const hostIdNow = room?.hostId;
  useEffect(() => {
    if (!hostIdNow) return;
    getFollowingIds(300).then((ids) => setFollowsHost(ids.includes(hostIdNow))).catch(() => {});
  }, [hostIdNow]);

  const [draft, setDraft] = useState('');
  const send = () => {
    const v = draft.trim();
    if (!v) return;
    setDraft('');
    sendMessage(id, v).catch(() => sheet.toast(t('community.failed')));
  };

  // leave the room when this page closes
  useEffect(() => () => leaveRoom(id), [id]);

  // the progress line moves twice a second
  useEffect(() => {
    const tm = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(tm);
  }, []);

  // hearts from everyone (including me) float up at the right, only while the Chat pane is showing
  useEffect(
    () =>
      onReaction(id, (emoji) => {
        const k = ++floatKey.current;
        setFloats((f) => [...f.slice(-14), { k, emoji, x: pageW - 64 - (insets.right ?? 0) + Math.random() * 22 }]);
      }),
    [id, pageW, insets.right],
  );

  const textCount = messages.filter((m) => m.kind === 'text').length;
  useEffect(() => {
    if (pane === 'chat') setSeen(textCount);
  }, [pane, textCount]);
  const unread = pane !== 'chat' && textCount > seen;

  // when the room ended, for the summary line
  const ended = status === 'ended';
  const endedAt = useRef<number | null>(null);
  if (ended && endedAt.current === null) endedAt.current = Date.now();

  const control = (a: 'play' | 'pause' | 'next' | 'prev') => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    hostControl(id, a);
  };
  const doEnd = useCallback(() => {
    setConfirmEnd(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    endLive(id).catch(() => sheet.toast(t('community.failed')));
  }, [id, sheet, t]);

  if (!room && status === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={theme.colors.textSecondary} />
      </View>
    );
  }
  if (!room) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 }}>
        <Text style={{ color: theme.colors.text, fontSize: 18, fontWeight: '600' }}>{t('room.loadFailed')}</Text>
        <Tap kind="button" radius={16} onPress={goBack} style={[styles.textBtn, skin.tile]}>
          <Text style={{ color: skin.onTile, fontSize: 14, fontWeight: '600' }}>{t('room.back')}</Text>
        </Tap>
      </View>
    );
  }

  const np = room.nowPlaying;
  // The host's page reads this phone's own player (10/12): the room row only changes after the server has it, so the
  // button and the line lagged behind the mini player, and "play" pressed on a stale "paused" did nothing.
  // Listeners read the room.
  const mine = isHost && playerTrack.id !== 'none';
  const shownTrack = mine ? playerTrack : np?.track;
  const paused = mine ? !isPlaying : !!np?.paused;
  const pos = mine ? (playClock.t + (playClock.playing ? (now - playClock.at) / 1000 : 0)) * 1000 : np ? np.positionMs + (np.paused ? 0 : now - np.at) : 0;
  // the song's length: this phone's player for the host, the room's song otherwise
  const durMs = mine ? (playerDuration || playerTrack.duration || 0) * 1000 : (np ? np.track.duration * 1000 : 0) || (playerDuration ? playerDuration * 1000 : 0);
  const frac = durMs ? Math.min(1, pos / durMs) : 0;
  const padL = 16 + (insets.left ?? 0);
  const padR = 16 + (insets.right ?? 0);

  // Sideways the page sits between the notch strip and the dock column (App.tsx ContentArea); the room's art reaches
  // past both edges so the whole screen is the room (10/12: the sides showed the app background)
  const bleedL = landscape ? safe.left : 0;
  const bleedR = landscape ? safe.right + landDockStrip(theme.dock.mode) + theme.dock.style.margin * 2 : 0;
  const background = (
    <View style={{ position: 'absolute', top: 0, bottom: 0, left: -bleedL, right: -bleedR }} pointerEvents="none">
      {pop || flat ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.bg }]} />
      ) : (
        <>
          <LiveArt uri={(isHost && playerTrack.id !== 'none' ? playerTrack.thumb : np?.track.thumb) ?? room.coverUrl} color={np?.track.color ?? '#1C1C24'} blurOnly />
          {onDark ? (
            <LinearGradient colors={['rgba(0,0,0,0.5)', 'rgba(0,0,0,0.3)', 'rgba(0,0,0,0.72)']} locations={[0, 0.4, 1]} style={StyleSheet.absoluteFill} />
          ) : (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(255,255,255,0.62)' }]} />
          )}
        </>
      )}
    </View>
  );

  // ------------------------------------------------------------------------------------------ ended (both roles)
  if (ended) {
    const min = Math.max(1, Math.round(((endedAt.current ?? now) - room.createdAt) / 60000));
    return (
      <View style={{ flex: 1 }}>
        {background}
        <Animated.View entering={FadeIn.duration(200)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingLeft: padL + 8, paddingRight: padR + 8, paddingBottom: insets.bottom }}>
          <View style={{ width: landscape ? 84 : 104, height: landscape ? 84 : 104, borderRadius: 16, borderCurve: 'continuous', overflow: 'hidden', opacity: 0.6, backgroundColor: theme.colors.surface }}>
            {!!(np?.track.thumb ?? room.coverUrl) && <SmartImage url={(np?.track.thumb ?? room.coverUrl)!} size={320} style={StyleSheet.absoluteFill} />}
          </View>
          <Text style={{ color: skin.ink, fontSize: 20, fontWeight: '600', marginTop: landscape ? 12 : 18 }}>{t('room.ended')}</Text>
          <Text style={{ color: skin.soft, fontSize: 13, marginTop: 6, textAlign: 'center' }}>{t('room.summary', { name: room.hostName, min: String(min), n: String(room.listenerCount) })}</Text>
          {!isHost && (
            <View style={{ marginTop: landscape ? 10 : 18 }}>
              <HostChip room={room} following={followsHost} onFollowed={() => setFollowsHost(true)} dark={onDark} />
            </View>
          )}
          <Tap kind="button" radius={16} onPress={goBack} hitSlop={8} accessibilityLabel={t('room.toLobby')} style={[styles.textBtn, { marginTop: landscape ? 6 : 14 }]}>
            <Text style={{ color: skin.ink, fontSize: 14, fontWeight: '600' }}>{t('room.toLobby')}</Text>
          </Tap>
        </Animated.View>
      </View>
    );
  }

  // ------------------------------------------------------------------------------------------ pieces
  const topLeft = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Tap kind="button" radius={18} onPress={goBack} hitSlop={10} accessibilityLabel={t('room.back')} style={styles.backBtn}>
        <Ionicons name="chevron-back" size={24} color={skin.ink} />
      </Tap>
      <Tap kind="button" radius={14} disabled={!isHost} onPress={() => setConfirmEnd(true)} hitSlop={8} accessibilityLabel={isHost ? t('room.endLive') : t('room.live')} style={[styles.liveChip, skin.tile]}>
        <LiveDot />
        <Text style={{ color: skin.onTile, fontSize: 11, fontWeight: '600', letterSpacing: 0.3 }}>LIVE</Text>
      </Tap>
    </View>
  );
  const viewers = (
    <Tap kind="button" radius={16} onPress={() => setPeople(true)} hitSlop={8} accessibilityLabel={t('room.peopleTitle', { n: room.listenerCount })} style={{ flexDirection: 'row', alignItems: 'center' }}>
      {members.slice(0, 3).map((m, i) => (
        <View key={m.userId} style={{ marginLeft: i ? -7 : 0 }}>
          <Avatar name={m.name} uri={m.avatar} size={22} />
        </View>
      ))}
      <Text style={{ color: skin.ink, fontSize: 14, fontWeight: '500', marginLeft: 6, fontVariant: ['tabular-nums'] }}>{room.listenerCount}</Text>
    </Tap>
  );
  const song = (small: boolean) => (
    <View style={{ alignItems: 'center', marginTop: small ? 8 : 12, alignSelf: 'stretch' }}>
      <Text numberOfLines={1} style={{ color: skin.ink, fontSize: small ? 15 : 18, fontWeight: '600', letterSpacing: -0.2 }}>{shownTrack?.title ?? '—'}</Text>
      <Text numberOfLines={1} style={{ color: skin.soft, fontSize: small ? 12 : 13, marginTop: 1 }}>{shownTrack?.artist ?? room.hostName}</Text>
    </View>
  );
  const hostTiles = (h: number) =>
    isHost && (
      <View style={{ flexDirection: 'row', gap: 8, alignSelf: 'stretch', marginTop: h >= 50 ? 14 : 10 }}>
        <Tap kind="button" radius={Math.round(h / 3)} onPress={() => control('prev')} accessibilityLabel="prev" style={[styles.tile, { height: h, width: h + 4, borderRadius: Math.round(h / 3) }, skin.tile]}>
          <Ionicons name="play-skip-back" size={h >= 50 ? 20 : 17} color={skin.onTile} />
        </Tap>
        <Tap kind="button" radius={Math.round(h / 3)} onPress={() => control(paused ? 'play' : 'pause')} accessibilityLabel={paused ? 'play' : 'pause'} style={[styles.tile, { height: h, flex: 1, borderRadius: Math.round(h / 3) }, skin.tile]}>
          <Ionicons name={paused ? 'play' : 'pause'} size={h >= 50 ? 24 : 20} color={skin.onTile} />
        </Tap>
        <Tap kind="button" radius={Math.round(h / 3)} onPress={() => control('next')} accessibilityLabel="next" style={[styles.tile, { height: h, width: h + 4, borderRadius: Math.round(h / 3) }, skin.tile]}>
          <Ionicons name="play-skip-forward" size={h >= 50 ? 20 : 17} color={skin.onTile} />
        </Tap>
      </View>
    );
  const segment = (
    <View style={[styles.seg, skin.tile]}>
      {(['chat', 'lyrics', 'queue'] as Pane[]).map((p) => (
        <Tap key={p} kind="button" radius={10} haptic="select" onPress={() => setPane(p)} accessibilityState={{ selected: pane === p }} style={[styles.segItem, pane === p && skin.tileOn, pane === p && pop && { borderWidth: 0 }]}>
          <Text style={{ color: pane === p ? skin.onTile : skin.soft, fontSize: 13, fontWeight: '500' }}>{t(p === 'chat' ? 'room.chat' : p === 'lyrics' ? 'room.tab.lyrics' : 'room.queueShort')}</Text>
          {p === 'chat' && unread && <View style={styles.newDot} />}
        </Tap>
      ))}
    </View>
  );

  const chatRows = messages.filter((m) => m.kind === 'text' || m.kind === 'join').slice(-80).reverse();
  const paneBody =
    pane === 'chat' ? (
      <View style={{ flex: 1, minHeight: 0 }}>
        {chatRows.length === 0 ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: skin.soft, fontSize: 13 }}>{t('room.noChat')}</Text>
          </View>
        ) : (
          <FlatList
            inverted
            data={chatRows}
            keyExtractor={(m) => m.id}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingVertical: 8, paddingRight: 44 }}
            renderItem={({ item: m }) =>
              m.kind === 'join' ? (
                <Text numberOfLines={1} style={{ color: skin.soft, fontSize: 12, paddingVertical: 4, paddingLeft: 32 }}>{t('room.joined', { name: m.name })}</Text>
              ) : (
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingVertical: 5 }}>
                  <Avatar name={m.name} uri={m.avatar} size={24} />
                  <Text style={[{ flex: 1, color: skin.ink, fontSize: 14, lineHeight: 19 }, mat && { flex: 0, flexShrink: 1, backgroundColor: m.userId === myId ? skinMode.look.tint : skinMode.look.up, borderRadius: 16, borderTopLeftRadius: 6, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 8 }]}>
                    <Text style={{ color: skin.soft, fontSize: 12.5, fontWeight: '600' }}>{m.name}  </Text>
                    {m.text}
                  </Text>
                </View>
              )
            }
          />
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 6 }}>
          <View style={[styles.input, skin.tile]}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder={t('room.chatPlaceholder')}
              placeholderTextColor={skin.soft}
              returnKeyType="send"
              onSubmitEditing={send}
              maxLength={300}
              style={{ flex: 1, color: skin.onTile, fontSize: 15, paddingVertical: 0 }}
            />
          </View>
          <ReactButton roomId={id} size={44} />
        </View>
      </View>
    ) : pane === 'lyrics' ? (
      <View style={{ flex: 1, minHeight: 0 }}>
        <LyricsView scale={landscape ? 0.6 : 0.72} status={lyr.status} lyrics={lyr.lyrics} onSeek={isHost ? seekTo : () => {}} ink={onDark ? undefined : theme.colors.text} mark={pop ? '#D4F25A' : undefined} />
      </View>
    ) : isHost ? (
      <HostQueue skin={skin} lift={pop ? { color: theme.colors.surface, border: popMode.ink, scale: 1, shadow: false } : { color: onDark ? '#2C2C30' : '#FFFFFF', border: 'transparent', scale: 1, shadow: false }} />
    ) : (
      <ListenerQueue room={room} skin={skin} />
    );

  const coverBlock = (size: number) => (
    <CoverRing
      size={size}
      radius={Math.round(size * 0.11)}
      thumb={shownTrack?.thumb}
      frac={frac}
      posMs={pos}
      durMs={durMs}
      ink={skin.ink}
      soft={onDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.12)'}
      surface={theme.colors.surface}
      host={isHost}
      onSeek={(f) => durMs > 0 && seekTo((f * durMs) / 1000)}
    />
  );

  // ------------------------------------------------------------------------------------------ portrait
  const usableH = height - insets.top - insets.bottom - insets.endPadding;
  const coverP = Math.round(Math.max(120, Math.min(width * 0.46, usableH * (isHost ? 0.24 : 0.28), 220)));
  const portrait = (
    <View style={{ flex: 1, paddingTop: insets.top + 6, paddingBottom: insets.bottom + insets.endPadding, paddingLeft: padL, paddingRight: padR }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {topLeft}
        {viewers}
      </View>
      <View style={{ alignItems: 'center', marginTop: 10 }}>{coverBlock(coverP)}</View>
      {song(false)}
      {hostTiles(52)}
      <View style={{ marginTop: 14 }}>{segment}</View>
      <View style={{ flex: 1, minHeight: 0, marginTop: 6 }}>{paneBody}</View>
    </View>
  );

  // ------------------------------------------------------------------------------------------ landscape
  const leftW = Math.round(Math.min(width * 0.38, 340));
  // everything stays above the mini player, which floats along the bottom sideways too (endPadding)
  const roomH = height - insets.top - insets.bottom - insets.endPadding;
  const coverL = Math.round(Math.max(72, Math.min(leftW - 70, roomH - (isHost ? 152 : 104))));
  const landscapeView = (
    <View style={{ flex: 1, flexDirection: 'row', gap: 16, paddingTop: insets.top + 6, paddingBottom: insets.bottom + insets.endPadding, paddingLeft: padL, paddingRight: padR }}>
      <View style={{ width: leftW }}>
        {topLeft}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          {coverBlock(coverL)}
          {song(true)}
          {hostTiles(36)}
        </View>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>{segment}</View>
          {viewers}
        </View>
        <View style={{ flex: 1, minHeight: 0, marginTop: 4 }}>{paneBody}</View>
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      {background}
      {landscape ? landscapeView : portrait}

      {pane === 'chat' && (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + insets.endPadding + 56, height: 240 }}>
          {floats.map((f) => (
            <FloatingEmoji key={f.k} emoji={f.emoji} x={f.x} onDone={() => setFloats((l) => l.filter((x) => x.k !== f.k))} />
          ))}
        </View>
      )}

      {people && <PeoplePopup members={members} myId={myId} onOpenUser={(uid) => push({ type: 'user', id: uid })} onClose={() => setPeople(false)} />}

      {confirmEnd ? <EndLivePopup members={members} count={room.listenerCount} onEnd={doEnd} onClose={() => setConfirmEnd(false)} /> : null}
    </KeyboardAvoidingView>
  );
}

// The square cover with the progress line round it. The host holds the line to see "1:23 / 3:24" and drags along it
// to seek; a listener's line has no knob and takes no touches.
function CoverRing({ size, radius, thumb, frac, posMs, durMs, ink, soft, surface, host, onSeek }: {
  size: number; radius: number; thumb?: string; frac: number; posMs: number; durMs: number; ink: string; soft: string; surface: string; host: boolean; onSeek: (frac: number) => void;
}) {
  const gap = size >= 130 ? 7 : 6;
  const sw = 3;
  const ring = useMemo(() => ringOf(size, radius, gap, sw), [size, radius, gap]);
  // points along the line, to turn a touch into "how far round"
  const samples = useMemo(() => Array.from({ length: 241 }, (_, i) => ring.pointAt(i / 240)), [ring]);
  const [scrub, setScrub] = useState<number | null>(null);
  const [held, setHeld] = useState(false);
  const moved = useRef(false);
  const scrubAt = useRef<number | null>(null); // the latest drag position, read when the finger lifts
  const nearest = (x: number, y: number) => {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < samples.length; i++) {
      const dx = samples[i].x - x;
      const dy = samples[i].y - y;
      const dd = dx * dx + dy * dy;
      if (dd < bd) {
        bd = dd;
        best = i;
      }
    }
    return { frac: best / 240, dist: Math.sqrt(bd) };
  };
  const shown = scrub ?? frac;
  const knob = ring.pointAt(shown);
  return (
    <View style={{ width: ring.S, height: ring.S }}>
      {/* the drawing is 8 pt larger on every side than the ring: the knob is wider than the line, and where the line
          runs along the edge of the drawing the knob was cut flat (12/12) */}
      <Svg width={ring.S + 16} height={ring.S + 16} viewBox={`-8 -8 ${ring.S + 16} ${ring.S + 16}`} style={{ position: 'absolute', left: -8, top: -8 }}>
        <Path d={ring.d} fill="none" stroke={soft} strokeWidth={sw} />
        <Path d={ring.d} fill="none" stroke={ink} strokeWidth={sw} strokeLinecap="round" strokeDasharray={[Math.max(0.01, shown * ring.perim), ring.perim * 2]} />
        {host && <Circle cx={knob.x} cy={knob.y} r={held ? 7 : 5} fill={ink} />}
      </Svg>
      <View style={{ position: 'absolute', left: ring.inset, top: ring.inset, width: size, height: size, borderRadius: radius, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: surface, boxShadow: '0px 14px 32px rgba(0,0,0,0.4)' }}>
        {thumb ? (
          <SmartImage url={thumb} size={Math.round(size * 3)} style={StyleSheet.absoluteFill} />
        ) : (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
            <Ionicons name="musical-notes" size={36} color={soft} />
          </View>
        )}
        {held && durMs > 0 && (
          <View style={styles.timeChip}>
            <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{`${fmtTime(scrub !== null ? scrub * durMs : posMs)} / ${fmtTime(durMs)}`}</Text>
          </View>
        )}
      </View>
      {host && (
        <View
          style={StyleSheet.absoluteFill}
          // only a touch that starts on (or close to) the line takes over
          onStartShouldSetResponder={(e) => nearest(e.nativeEvent.locationX, e.nativeEvent.locationY).dist < 22}
          onResponderGrant={() => {
            moved.current = false;
            setHeld(true);
            Haptics.selectionAsync().catch(() => {});
          }}
          onResponderMove={(e) => {
            moved.current = true;
            scrubAt.current = nearest(e.nativeEvent.locationX, e.nativeEvent.locationY).frac;
            setScrub(scrubAt.current);
          }}
          onResponderRelease={() => {
            if (moved.current && scrubAt.current !== null) onSeek(scrubAt.current);
            scrubAt.current = null;
            setHeld(false);
            setScrub(null);
          }}
          onResponderTerminate={() => {
            setHeld(false);
            setScrub(null);
          }}
        />
      )}
    </View>
  );
}

// Host: the songs coming up in this phone's player (the room plays what the host's player plays). Hold a song and
// drag to change the order; tap one to jump to it.
// The lifted row needs room on both sides (its card reaches 8 pt past the row and grows 2%): the scroll area reaches
// PADX past the pane on each side and pads back in, so rows stay lined up and nothing is cut off while dragging (10/12)
const PADX = 14;
function HostQueue({ skin, lift }: { skin: Skin; lift: { color: string; border: string; scale: number; shadow?: boolean } }) {
  const t = useT();
  const { queue, index, jumpTo, reorderUpNext } = usePlayerPick('queue', 'index', 'jumpTo', 'reorderUpNext');
  const [w, setW] = useState(0);
  const items = useMemo(() => queue.slice(index + 1, index + 201).map((q) => ({ id: q.qid, q })), [queue, index]);
  return (
    <View style={{ flex: 1, minHeight: 0 }} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
      {items.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: skin.soft, fontSize: 13 }}>{t('room.queueEmpty')}</Text>
        </View>
      ) : (
        w > 0 && (
          <ReorderableScrollView bounces style={{ marginHorizontal: -PADX }} contentContainerStyle={{ paddingTop: 10, paddingBottom: 12, paddingHorizontal: PADX }}>
            <Text style={{ color: skin.soft, fontSize: 12, paddingBottom: 8 }}>{t('room.dragHint')}</Text>
            <Reorderable
              key={`rq:${w}`}
              data={items}
              enabled
              columns={1}
              cellWidth={w}
              lift={lift}
              gapX={0}
              gapY={0}
              estimatedHeight={56}
              windowed
              renderItem={(it) => (
                <Tap kind="row" radius={12} onPress={() => jumpTo(it.q.qid)} style={styles.qRow}>
                  <QueueThumb uri={it.q.thumb} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ color: skin.ink, fontSize: 14, fontWeight: '500' }}>{it.q.title}</Text>
                    <Text numberOfLines={1} style={{ color: skin.soft, fontSize: 12, marginTop: 1 }}>{it.q.artist}</Text>
                  </View>
                  <Ionicons name="reorder-two" size={20} color={skin.soft} />
                </Tap>
              )}
              onReorder={(ids) => reorderUpNext(ids)}
            />
          </ReorderableScrollView>
        )
      )}
    </View>
  );
}

function QueueThumb({ uri }: { uri?: string }) {
  return (
    <View style={{ width: 40, height: 40, borderRadius: 8, overflow: 'hidden', backgroundColor: 'rgba(127,127,127,0.25)' }}>
      {!!uri && <SmartImage url={uri} size={120} style={StyleSheet.absoluteFill} />}
    </View>
  );
}

// Listener: the playlists the room plays from; tap one to see its songs (the host's exact order is not sent to
// listeners, only the song playing now)
function ListenerQueue({ room, skin }: { room: Room; skin: Skin }) {
  const t = useT();
  const [open, setOpen] = useState<string | null>(room.playlists.length === 1 ? room.playlists[0].id : null);
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 6, paddingBottom: 12 }}>
      {room.playlists.length === 0 && <Text style={{ color: skin.soft, fontSize: 13, textAlign: 'center', marginTop: 24 }}>{t('room.queueEmpty')}</Text>}
      {room.playlists.map((p) => (
        <ListenerPlaylist key={p.id} roomId={room.id} p={p} open={open === p.id} onToggle={() => setOpen((c) => (c === p.id ? null : p.id))} skin={skin} />
      ))}
    </ScrollView>
  );
}

function ListenerPlaylist({ roomId, p, open, onToggle, skin }: { roomId: string; p: RoomPlaylist; open: boolean; onToggle: () => void; skin: Skin }) {
  const t = useT();
  const [tracks, setTracks] = useState<Track[] | null>(null);
  useEffect(() => {
    if (!open || tracks) return;
    let alive = true;
    roomPlaylistTracks(roomId, p.id).then((r) => alive && setTracks(r)).catch(() => alive && setTracks([]));
    return () => {
      alive = false;
    };
  }, [open, tracks, roomId, p.id]);
  return (
    <View>
      <Tap kind="row" radius={12} haptic="select" onPress={onToggle} accessibilityState={{ expanded: open }} style={styles.qRow}>
        <QueueThumb uri={p.thumb} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: skin.ink, fontSize: 14, fontWeight: '600' }}>{p.title}</Text>
          <Text style={{ color: skin.soft, fontSize: 12, marginTop: 1 }}>{t('room.songs', { n: p.count })}</Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={skin.soft} />
      </Tap>
      {open && !tracks && <ActivityIndicator color={skin.soft} style={{ padding: 14 }} />}
      {open &&
        tracks?.slice(0, 100).map((tr, i) => (
          <View key={`${tr.id}:${i}`} style={[styles.qRow, { paddingLeft: 12 }]}>
            <QueueThumb uri={tr.thumb} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: skin.ink, fontSize: 14, fontWeight: '500' }}>{tr.title}</Text>
              <Text numberOfLines={1} style={{ color: skin.soft, fontSize: 12, marginTop: 1 }}>{tr.artist}</Text>
            </View>
          </View>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  backBtn: { width: 36, height: 36, marginLeft: -8, alignItems: 'center', justifyContent: 'center' },
  liveChip: { height: 28, paddingHorizontal: 10, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
  tile: { alignItems: 'center', justifyContent: 'center', borderCurve: 'continuous' },
  seg: { flexDirection: 'row', gap: 4, padding: 3, borderRadius: 13, borderCurve: 'continuous' },
  segItem: { flex: 1, height: 32, borderRadius: 10, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  newDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: LIVE_RED, marginLeft: 4, marginTop: -8 },
  input: { flex: 1, height: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 },
  qRow: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 56 },
  textBtn: { height: 44, paddingHorizontal: 20, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  timeChip: { position: 'absolute', alignSelf: 'center', bottom: 10, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center' },
  dim: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(6,6,10,0.55)' },
  dialog: { width: 280, borderRadius: 26, borderCurve: 'continuous', paddingTop: 20, paddingHorizontal: 16, paddingBottom: 14 },
  dialogBtn: { flex: 1, height: 44, borderRadius: 14, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
});

// Ending the live (23/12): the people still listening are what you see
const SPOTS = [[0.5, 30, 84], [0.24, 64, 64], [0.76, 58, 66], [0.37, 132, 56], [0.63, 128, 60], [0.09, 138, 46], [0.91, 140, 44]];
export function EndLivePopup({ members, count, onEnd, onClose }: { members: RoomMember[]; count: number; onEnd: () => void; onClose: () => void }) {
  const t = useT();
  const look = usePopLook();
  const n = Math.max(count, members.length);
  const few = members.length < 4;
  const head = (
    <View>
      <View pointerEvents="none" style={{ height: few ? 140 : 204 }}>
        {members.slice(0, 7).map((m, i) => (
          <View key={m.userId} style={{ position: 'absolute', left: `${SPOTS[i][0] * 100}%`, top: SPOTS[i][1] + 6, marginLeft: -SPOTS[i][2] / 2 }}>
            <PopFace uri={m.avatar} name={m.name} color={ENDS[i % ENDS.length]} size={SPOTS[i][2]} />
          </View>
        ))}
      </View>
      <PopTitle look={look} title={t('popup.endQ')} sub={n > 1 ? t('popup.endMsg', { n }) : t('room.endLiveSub')} style={{ paddingTop: 18 }} />
    </View>
  );
  return (
    <PopupSheet name="RoomScreen" head={head} onClose={onClose}>
      {(close) => <View style={{ paddingTop: 24 }}><PopButtons look={look} danger quiet={{ label: t('popup.keepGoing'), onPress: () => close() }} main={{ label: t('room.endLive'), onPress: () => close(onEnd) }} /></View>}
    </PopupSheet>
  );
}
const ENDS = ['#54452F', '#274B5A', '#6A2E4B', '#3F5A55', '#7A5A2A', '#453A6B', '#2F5D4A'];
