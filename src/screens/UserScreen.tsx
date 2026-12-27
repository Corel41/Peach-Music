import React, { useEffect, useState } from 'react';
import { FrostFill } from '../components/kit/FrostFill';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from '../components/kit/Img';
import { Text } from '../components/T';
import { Ionicons } from '@expo/vector-icons';
import { isMat, mono } from '../theme/skin';
import { LinearGradient } from 'expo-linear-gradient';
import RNMaskedView from '@react-native-masked-view/masked-view';
import { useTheme } from '../theme/ThemeProvider';
import { useT } from '../i18n';
import { UserPage, useNav } from '../nav/Nav';
import { useAnimatedBack } from '../nav/SwipeBack';
import { useContentInsets } from '../components/FloatingDock';
import { useActionSheet } from '../components/ActionSheet';
import { LoopPost } from '../components/feed/LoopPost';
import { applyPatch, fetchPosts, fetchSharedPlaylists, getProfileCard, NeedAccount, onPostPatch, ProfileCard, setFollow, SharedPlaylist } from '../data/community';
import { currentAccount } from '../data/auth';
import type { Post } from '../data/social';
import { GlassFill, glassShadow } from '../components/Glass';
import { SegmentSwitch } from '../components/kit/LibrarySwitch';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { Tap } from '../components/Tap';
import { ProfileHeroCard } from '../components/kit/ProfileHeroCard';
import { getMutuals, useListening } from '../data/presence';
import { userLink } from '../data/shareLink';
import { usePlayerPick } from '../player/PlayerProvider';
import { Share } from 'react-native';

const MaskedView = RNMaskedView as unknown as React.ComponentType<any>;
// (the old cover + identity block below is kept unused until the new card has been tried on phones)

// Hồ sơ của một người dùng khác: ảnh bìa, avatar, Tên#tag, số bài / người theo dõi / đang theo dõi,
// nút Theo dõi, và các bài đăng của họ (thích, bình luận được)
export function UserScreen({ page }: { page: UserPage }) {
  const { theme, landscape } = useTheme();
  const t = useT();
  const { pop } = useNav();
  const goBack = useAnimatedBack() ?? pop;
  const pad = useContentInsets();
  const sheet = useActionSheet();
  const { text, textSecondary, accent, accentText, onAccent, surface, border } = theme.colors;
  const reduced = useReducedMotion();
  const me = currentAccount()?.id;
  const isMe = me === page.id;
  // Màu nền để cuối ảnh bìa hoà vào (nền ảnh / video thì dùng màu nền chính, vẫn hoà đẹp)
  const bgHex = (theme.background.color || theme.colors.bg).slice(0, 7);
  const fadeEnd = theme.background.type === 'preset' ? bgHex : bgHex + '00';

  const [card, setCard] = useState<ProfileCard | null | 'missing'>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  // 3 tab: Bài đăng / Đăng lại / Playlist (playlist công khai của họ)
  const [tab, setTab] = useState<'posts' | 'reposts' | 'playlists'>('posts');
  const [reposts, setReposts] = useState<Post[] | null>(null);
  const [lists, setLists] = useState<SharedPlaylist[] | null>(null);
  useEffect(() => {
    if (tab === 'reposts' && reposts === null) fetchPosts(page.id, undefined, 'reposts').then(setReposts).catch(() => setReposts([]));
    if (tab === 'playlists' && lists === null) fetchSharedPlaylists(page.id).then(setLists).catch(() => setLists([]));
  }, [tab, page.id, reposts, lists]);
  useEffect(() => onPostPatch((p) => setReposts((l) => (l ? applyPatch(l, p) : l))), []);
  const { push } = useNav();

  const load = () => {
    setFailed(false);
    getProfileCard(page.id)
      .then((c) => setCard(c ?? 'missing'))
      .catch(() => setFailed(true));
    fetchPosts(page.id)
      .then(setPosts)
      .catch(() => setFailed(true));
  };
  useEffect(load, [page.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onPostPatch((p) => setPosts((l) => (l ? applyPatch(l, p) : l))), []);

  const toggleFollow = async () => {
    if (!card || card === 'missing' || busy) return;
    const next = !card.isFollowing;
    setCard({ ...card, isFollowing: next, followers: Math.max(0, card.followers + (next ? 1 : -1)) });
    setBusy(true);
    try {
      await setFollow(card.id, next);
    } catch (e) {
      setCard(card);
      sheet.toast(t(e instanceof NeedAccount ? 'community.needAccount' : 'community.failed'));
    } finally {
      setBusy(false);
    }
  };

  const c = card && card !== 'missing' ? card : null;
  // Profile card (redesign 07/12): Listening now + green dot, Followers / Following / Mutuals, Follow + Listen together + Share
  const listening = useListening(c?.id);
  const [mutuals, setMutuals] = useState<number | null>(null);
  useEffect(() => {
    if (!isMe) getMutuals(page.id).then(setMutuals).catch(() => {});
  }, [page.id, isMe]);
  const { playTrack } = usePlayerPick('playTrack');
  const shareProfile = () => c && Share.share({ message: t('profile.shareText', { name: c.name, link: userLink(c.id) }) }).catch(() => {});
  const listenTogether = () => {
    if (!listening) return sheet.toast(t('profile.notListening'));
    const tr = { id: listening.trackId, title: listening.title, artist: listening.artist, thumb: listening.thumb, color: '#2A2A2A', duration: 0 };
    playTrack(tr, [tr]);
  };
  const heroCard = c && (
    <ProfileHeroCard
      cover={c.cover}
      wall={c.wall}
      avatar={c.avatar}
      avatarColor={c.color}
      name={c.name}
      tag={c.tag}
      status={listening ? t('profile.listeningNow', { title: listening.title, artist: listening.artist }) : undefined}
      online={!!listening?.online}
      stats={[
        { value: String(c.followers), label: t('community.followers') },
        { value: String(c.following), label: t('community.followingCount') },
      ]}
      sub={isMe || mutuals === null ? `${c.posts} ${t('community.postsCount').toLowerCase()}` : `${mutuals} ${t('profile.mutuals').toLowerCase()}`}
      main={
        isMe
          ? { label: t('profile.share'), icon: 'share-outline', onPress: shareProfile }
          : { label: t(c.isFollowing ? 'community.following' : 'community.follow'), icon: c.isFollowing ? 'checkmark' : 'person-add-outline', on: c.isFollowing, onPress: toggleFollow }
      }
      rounds={isMe ? [] : [
        { icon: 'headset-outline', label: t('profile.listenTogether'), onPress: listenTogether },
        { icon: 'share-outline', label: t('profile.share'), onPress: shareProfile },
      ]}
    />
  );

  // a round glass back button, like Library's buttons (08/12)
  const backBtn = (
    <Tap kind="button" radius={22} onPress={goBack} hitSlop={10} accessibilityLabel={t('common.back')} style={styles.roundBtn}>
      <FrostFill radius={22} />
      <Ionicons name="chevron-back" size={24} color={text} />
    </Tap>
  );

  // Ảnh bìa: rõ ở phía trên, mờ dần xuống dưới, rồi hoà vào nền
  const cover = (h: number | '100%') => (
    <View style={{ height: h as any, width: '100%', overflow: 'hidden' }}>
      {/* Cả khối tan dần (trong suốt) ở đáy, không phủ dải màu nền → nền có hoạ tiết (trời sao...) không lộ đường viền */}
      <MaskedView style={StyleSheet.absoluteFill} maskElement={<LinearGradient colors={['#000', '#000', 'transparent']} locations={[0, 0.5, 1]} style={{ flex: 1 }} />}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: c?.wall ?? surface }]} />
      {c?.cover ? (
        <>
          <Image source={{ uri: c.cover }} resizeMode="cover" style={StyleSheet.absoluteFill} />
          {Platform.OS !== 'web' && (
            <MaskedView style={StyleSheet.absoluteFill} maskElement={<LinearGradient colors={['transparent', '#000']} locations={[0.3, 0.8]} style={{ flex: 1 }} />}>
              <Image source={{ uri: c.cover }} resizeMode="cover" blurRadius={22} style={StyleSheet.absoluteFill} />
            </MaskedView>
          )}
        </>
      ) : null}
      <LinearGradient colors={['rgba(0,0,0,0.25)', 'rgba(0,0,0,0)']} locations={[0, 0.4]} style={StyleSheet.absoluteFill} />
      </MaskedView>
    </View>
  );

  const identity = c && (
    <>
      <View style={[styles.avatar, { backgroundColor: mono(c.color) }]}>
        {c.avatar ? <Image source={{ uri: c.avatar }} style={StyleSheet.absoluteFill} /> : <Text style={{ color: '#fff', fontSize: 34, fontWeight: '800' }}>{c.name.slice(0, 1).toUpperCase()}</Text>}
      </View>
      <Text numberOfLines={1} style={{ color: text, fontSize: 26, fontWeight: '800', marginTop: 10 }}>
        {c.name}
        <Text style={{ color: textSecondary, fontWeight: '600' }}>{c.tag ? ` #${c.tag}` : ''}</Text>
      </Text>
      <View style={styles.stats}>
        {[
          [c.posts, t('community.postsCount')],
          [c.followers, t('community.followers')],
          [c.following, t('community.followingCount')],
        ].map(([n, label]) => (
          <Text key={String(label)} style={{ color: textSecondary, fontSize: 14 }}>
            <Text style={{ color: text, fontWeight: '800' }}>{n}</Text> {label}
          </Text>
        ))}
      </View>
      {!isMe && (
        <Tap
          kind="button"
          radius={20}
          haptic="light"
          onPress={toggleFollow}
          style={[styles.followBtn, c.isFollowing ? { backgroundColor: 'transparent', borderColor: border, borderWidth: 1 } : { backgroundColor: accent }, isMat() && !c.isFollowing && { borderRadius: 16 }, isMat() && c.isFollowing && { borderColor: 'rgba(128,128,128,0.45)', flexDirection: 'row', gap: 6 }]}
        >
          {isMat() && c.isFollowing && <Ionicons name="checkmark" size={16} color={text} />}
          <Text style={{ color: c.isFollowing ? text : onAccent, fontWeight: '800', fontSize: 15 }}>{t(c.isFollowing ? 'community.following' : 'community.follow')}</Text>
        </Tap>
      )}
    </>
  );

  void cover;
  void identity;
  const tabBtn = (k: typeof tab, label: string) => {
    const on = tab === k;
    return (
      <Tap kind="row" radius={14} haptic="select" key={k} onPress={() => setTab(k)} style={[styles.tab, { borderBottomColor: on ? text : border }]}>
        <Text style={{ color: on ? text : textSecondary, fontWeight: on ? '800' : '600', fontSize: 15 }}>{label}</Text>
      </Tap>
    );
  };
  void tabBtn;
  // the same switch as Library's Profile / Playlists (08/12), with Reposts in the middle
  const TABS = ['posts', 'reposts', 'playlists'] as const;
  const tabs = (
    <View style={{ marginBottom: 12 }}>
      <SegmentSwitch options={[t('community.tabPosts'), t('community.tabReposts'), t('community.tabPlaylists')]} index={TABS.indexOf(tab)} onChange={(i) => setTab(TABS[i])} />
    </View>
  );
  const repostList =
    reposts === null ? (
      <ActivityIndicator color={accentText} style={{ marginTop: 30 }} />
    ) : reposts.length === 0 ? (
      <Text style={{ color: textSecondary, marginTop: 24 }}>{t('community.noReposts')}</Text>
    ) : (
      reposts.map((p) => <LoopPost key={p.id} post={{ ...p, repostedBy: undefined }} />)
    );
  const playlistList =
    lists === null ? (
      <ActivityIndicator color={accentText} style={{ marginTop: 30 }} />
    ) : lists.length === 0 ? (
      <Text style={{ color: textSecondary, marginTop: 24 }}>{t('community.noShared')}</Text>
    ) : (
      // two columns of covers, like Library's Covers layout (radius 16, title + count under)
      <View style={styles.grid}>
        {lists.map((l, i) => (
          <Animated.View key={l.id} entering={reduced || i > 7 ? undefined : FadeInDown.duration(260).delay(i * 40)} style={styles.cell}>
            <Tap kind="card" radius={16} onPress={() => push({ type: 'collection', source: 'shared', kind: 'playlist', id: l.id, title: l.title, thumb: l.cover })} accessibilityLabel={l.title}>
              <View style={[styles.cellCover, { backgroundColor: surface }]}>{!!l.cover && <Image source={{ uri: l.cover }} style={StyleSheet.absoluteFill} />}</View>
              <Text numberOfLines={1} style={{ color: text, fontSize: 14, fontWeight: '700', marginTop: 8 }}>{l.title}</Text>
              <Text numberOfLines={1} style={{ color: textSecondary, fontSize: 12.5, marginTop: 2 }}>{t('community.songsCount', { n: l.count })}</Text>
            </Tap>
          </Animated.View>
        ))}
      </View>
    );

  const postsOnly =
    posts === null ? (
      failed ? null : <ActivityIndicator color={accentText} style={{ marginTop: 30 }} />
    ) : posts.length === 0 ? (
      <Text style={{ color: textSecondary, marginTop: 24 }}>{t('community.noUserPosts')}</Text>
    ) : (
      posts.map((p) => <LoopPost key={p.id} post={p} />)
    );
  const postList = (
    <>
      {tabs}
      {tab === 'posts' ? postsOnly : tab === 'reposts' ? repostList : playlistList}
    </>
  );

  const status =
    card === 'missing' ? (
      <Text style={{ color: textSecondary, marginTop: 30, textAlign: 'center' }}>{t('community.notFound')}</Text>
    ) : failed ? (
      <Tap kind="button" radius={12} onPress={load} style={{ marginTop: 30, alignItems: 'center' }}>
        <Text style={{ color: textSecondary }}>{t('community.loadFailed')}</Text>
      </Tap>
    ) : !c ? (
      <ActivityIndicator color={accentText} style={{ marginTop: 40 }} />
    ) : null;

  // Màn hình ngang: trái là thẻ hồ sơ (cố định), phải là các bài đăng (cuộn riêng)
  if (landscape) {
    return (
      <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
        <ScrollView style={{ flex: 0.42 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: pad.top + 10, paddingBottom: pad.bottom + pad.endPadding, paddingHorizontal: 16 }}>
          {backBtn}
          <View style={{ marginTop: 12 }}>{heroCard}</View>
          {status}
        </ScrollView>
        <ScrollView style={{ flex: 0.58 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: pad.top + 10, paddingBottom: pad.bottom + pad.endPadding, paddingHorizontal: 16 }}>
          {c && postList}
        </ScrollView>
      </View>
    );
  }

  return (
    <ScrollView style={StyleSheet.absoluteFill} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: pad.bottom + pad.endPadding }}>
      <View style={{ paddingTop: pad.top + 6, paddingHorizontal: 16 }}>
        {backBtn}
        <View style={{ marginTop: 12 }}>{heroCard}</View>
        {status}
        <View style={{ marginTop: 18 }}>{c && postList}</View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  roundBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 },
  cell: { width: '48%' },
  cellCover: { width: '100%', aspectRatio: 1, borderRadius: 16, borderCurve: 'continuous', overflow: 'hidden' },
  avatar: { width: 96, height: 96, borderRadius: 48, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: 'rgba(255,255,255,0.9)' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10 },
  followBtn: { marginTop: 14, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, alignSelf: 'flex-start', minWidth: 150 },
  landCard: { height: 190, borderRadius: 22, overflow: 'hidden' },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1.5 },
});
