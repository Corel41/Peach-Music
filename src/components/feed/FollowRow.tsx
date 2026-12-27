// "New from people you follow" (Feed redesign 07/12): a row of the people I follow who posted in the last 24 hours.
// A ring = something I haven't seen yet; it goes once I open them. Tapping opens a floating card over a blurred
// screen with their last-24-hours posts in the Loop layout (header fades to blur, bottom fades out), with Profile and
// close buttons. The first tile writes a new post.
import { FrostFill } from '../kit/FrostFill';
import { skinMode, mono } from '../../theme/skin';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Image } from '../kit/Img';
import { Modal } from '../kit/Modal';
import { Text } from '../T';
import { BlurView } from '../kit/Blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '../../i18n';
import { useTheme } from '../../theme/ThemeProvider';
import { popMode } from '../../theme/pop';
import { useNav } from '../../nav/Nav';
import { currentAccount } from '../../data/auth';
import { kvGet, kvSet } from '../../data/db';
import { applyPatch, fetchFollowing24h, onPostPatch } from '../../data/community';
import type { Post } from '../../data/social';
import { openComposer } from '../PostComposer';
import { useProfile } from '../../data/profile';
import { isLightBg } from '../../theme/accents';
import { Tap } from '../Tap';
import { LoopPost } from './LoopPost';

type Person = Awaited<ReturnType<typeof fetchFollowing24h>>[number];
const SEEN = 'feed:seen24';
const W = 64;
const H = 84;

// memo (08/12): it has no props, so a Home tab switch has no reason to draw it again
export const FollowRow = React.memo(function FollowRow() {
  const t = useT();
  const { theme } = useTheme();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [seen, setSeen] = useState<string[]>(() => kvGet<string[]>(SEEN) ?? []);
  const [open, setOpen] = useState<Person | null>(null);
  useEffect(() => {
    if (!currentAccount()) return setPeople([]);
    fetchFollowing24h().then(setPeople).catch(() => setPeople([]));
  }, []);
  useEffect(() => onPostPatch((p) => setPeople((l) => l && l.map((x) => ({ ...x, posts: applyPatch(x.posts, p) })))), []);
  const markSeen = (p: Person) => {
    const next = Array.from(new Set([...p.posts.map((x) => x.id), ...seen])).slice(0, 400);
    setSeen(next);
    kvSet(SEEN, next);
  };
  const pop = popMode.on;
  const toon = skinMode.id === 'cartoon';
  const ink = popMode.ink;
  const { text, textSecondary, accent, surface } = theme.colors;
  const me = useProfile();
  const light = isLightBg(theme.colors.bg);
  return (
    <View style={{ marginBottom: 18 }}>
      {/* direction A (07/12): post from the top of the Feed — a glass "What's new?" field with a Post pill */}
      {!pop && (
        <Tap kind="card" radius={24} onPress={() => openComposer()} accessibilityLabel={t('social.publish')} style={[styles.compose, toon && { height: 62, paddingTop: 13, marginTop: 8, marginBottom: 30 }]}>
          {/* light frost like the posts (11/12, Tyson) */}
          <FrostFill radius={24} sunk={skinMode.id !== 'cartoon'} />
          <View style={[styles.me, { backgroundColor: mono(me.avatarColor) }]}>
            {me.avatar ? <Image source={{ uri: me.avatar }} style={StyleSheet.absoluteFill} /> : <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>{me.name.slice(0, 1).toUpperCase()}</Text>}
          </View>
          <Text numberOfLines={1} style={{ flex: 1, color: textSecondary, fontSize: 14, fontWeight: '600' }}>{t('feed.whatsNew')}</Text>
          <View style={[styles.postPill, toon ? { backgroundColor: accent, borderRadius: 11 } : light ? { backgroundColor: '#FFFFFF', boxShadow: '0px 1px 3px rgba(0,0,0,0.10)' } : { backgroundColor: 'rgba(255,255,255,0.14)' }]}>
            <Text style={{ color: toon ? '#FFFFFF' : text, fontSize: 13, fontWeight: '700' }}>{t('social.publish')}</Text>
          </View>
        </Tap>
      )}
      <Text style={pop ? { color: textSecondary, fontSize: 13, fontWeight: '600', marginBottom: 10, marginHorizontal: 2 } : { color: text, fontSize: 18, fontWeight: '700', marginBottom: 10, marginHorizontal: 2 }}>{t('feed.newFromFollowing')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
        {/* Pop keeps the New post tile; Default posts from the field above (07/12) */}
        {pop && (
        <Tap kind="card" radius={20} onPress={() => openComposer()} style={{ width: W, alignItems: 'center', gap: 6 }}>
            <View style={[styles.tile, { backgroundColor: surface, alignItems: 'center', justifyContent: 'center' }, pop && { borderWidth: 2.5, borderColor: ink, borderStyle: 'dashed' }]}>
              <Ionicons name="add" size={28} color={text} />
            </View>
            <Text style={{ color: text, fontSize: 11.5, fontWeight: '600' }}>{t('feed.newPost')}</Text>
          </Tap>
          )}
        {(people ?? []).map((p) => {
          const fresh = p.posts.some((x) => !seen.includes(x.id));
          return (
            <Tap
              key={p.user.id}
              kind="card"
              radius={20}
              onPress={() => {
                markSeen(p);
                setOpen(p);
              }}
              style={{ width: W, alignItems: 'center', gap: 6 }}
            >
              <View style={[styles.tile, { padding: 3, backgroundColor: fresh ? (pop ? accent : '#E5484D') : 'transparent' }, !fresh && { borderWidth: 1, borderColor: theme.colors.border }]}>
                <View style={[styles.inner, { backgroundColor: mono(p.user.color) }]}>
                  {p.user.avatar ? <Image source={{ uri: p.user.avatar }} style={StyleSheet.absoluteFill} /> : <Text style={{ color: '#fff', fontSize: 22, fontWeight: '800' }}>{p.user.name.slice(0, 1).toUpperCase()}</Text>}
                </View>
              </View>
              <Text numberOfLines={1} style={{ color: text, fontSize: 11.5, fontWeight: '600', maxWidth: W, opacity: fresh ? 1 : 0.6 }}>{p.user.name}</Text>
            </Tap>
          );
        })}
      </ScrollView>
      <PersonPopup person={open} onClose={() => setOpen(null)} />
    </View>
  );
});

function PersonPopup({ person, onClose }: { person: Person | null; onClose: () => void }) {
  const t = useT();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { push } = useNav();
  const pop = popMode.on;
  const ink = popMode.ink;
  const bg = theme.colors.bg;
  const [posts, setPosts] = useState<Post[]>([]);
  useEffect(() => setPosts(person?.posts ?? []), [person]);
  useEffect(() => onPostPatch((p) => setPosts((l) => applyPatch(l, p))), []);
  return (
    <Modal name="FollowRow" supportedOrientations={['portrait', 'landscape']} visible={!!person} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      {person && (
        <View style={StyleSheet.absoluteFill}>
          <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
          <Tap kind="row" radius={0} onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.35)' }]} accessibilityLabel={t('common.close')}>
            <View />
          </Tap>
          <View style={[styles.card, { top: insets.top + 24, bottom: insets.bottom + 24, backgroundColor: bg }, pop ? { borderWidth: 2.5, borderColor: ink, boxShadow: `5px 5px 0px ${ink}` } : { boxShadow: '0px 24px 60px rgba(0,0,0,0.5)' }]}>
            <View style={[StyleSheet.absoluteFill, { borderRadius: 32, overflow: 'hidden' }]}>
              <ScrollView contentContainerStyle={{ paddingTop: 76, paddingHorizontal: 14, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
                {posts.map((p) => (
                  <LoopPost key={p.id} post={p} />
                ))}
              </ScrollView>
              <LinearGradient pointerEvents="none" colors={[bg, bg + 'E6', bg + '00']} locations={[0, 0.55, 1]} style={styles.headFade} />
              <LinearGradient pointerEvents="none" colors={[bg + '00', bg]} style={styles.footFade} />
              <View style={styles.head}>
                <Text numberOfLines={1} style={{ flex: 1, color: theme.colors.text, fontSize: 18, fontWeight: '800' }}>{person.user.name}</Text>
                <Tap
                  kind="button"
                  radius={17}
                  onPress={() => {
                    onClose();
                    push({ type: 'user', id: person.user.id });
                  }}
                  style={[styles.headBtn, { paddingHorizontal: 14, backgroundColor: theme.colors.surface }, pop && { borderWidth: 2, borderColor: ink }]}
                >
                  <Text style={{ color: theme.colors.text, fontSize: 13, fontWeight: '700' }}>{t('feed.profile')}</Text>
                </Tap>
                <Tap kind="button" radius={17} onPress={onClose} accessibilityLabel={t('common.close')} style={[styles.headBtn, { width: 34, backgroundColor: theme.colors.surface }, pop && { borderWidth: 2, borderColor: ink }]}>
                  <Ionicons name="close" size={18} color={theme.colors.text} />
                </Tap>
              </View>
            </View>
          </View>
        </View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  tile: { width: W, height: H, borderRadius: 20 },
  compose: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, paddingLeft: 8, borderRadius: 24, marginBottom: 20 },
  me: { width: 34, height: 34, borderRadius: 17, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  postPill: { height: 32, paddingHorizontal: 14, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  inner: { flex: 1, borderRadius: 17, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  card: { position: 'absolute', left: 12, right: 12, borderRadius: 32, borderCurve: 'continuous' },
  headFade: { position: 'absolute', left: 0, right: 0, top: 0, height: 96 },
  footFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 40 },
  head: { position: 'absolute', top: 16, left: 18, right: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  headBtn: { height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
