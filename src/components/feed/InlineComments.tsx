// Comments right under a post (Feed redesign 07/12, like Facebook): a comment bar, the two best threads, then
// Show more (+5 threads) / Show all (n) / Show less. The page just gets longer; no popup.
//  - threads are ranked by the most liked comment anywhere in them, newest first on a tie
//  - replies are indented; past the third level they stay at the third level with a "Replying to X" chip
//  - Reply puts "Replying to X" over the comment bar
// Threads and comment likes need supabase/018_comment_threads.sql; without it the comments show flat, no likes.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Image } from '../kit/Img';
import { Text, TextInput } from '../T';
import { Ionicons } from '@expo/vector-icons';
import { skinMode, mono } from '../../theme/skin';
import { useT } from '../../i18n';
import { useTheme } from '../../theme/ThemeProvider';
import { popMode } from '../../theme/pop';
import { addReply, emitPostPatch, fetchCommentTree, NeedAccount, setCommentLike, ThreadComment } from '../../data/community';
import { Post, timeAgo } from '../../data/social';
import { useActionSheet } from '../ActionSheet';
import { Tap } from '../Tap';

const cache = new Map<string, { list: ThreadComment[]; threads: boolean }>();
const STEP = 5;

export type InlineHandle = { showAll: () => void; focus: () => void };

export function InlineComments({ post, onOpenUser, handle }: { post: Post; onOpenUser: (id: string) => void; handle?: React.MutableRefObject<InlineHandle | null> }) {
  const t = useT();
  const { theme } = useTheme();
  const sheet = useActionSheet();
  const { text, textSecondary, accent, accentText, onAccent, surface } = theme.colors;
  const [data, setData] = useState(cache.get(post.id) ?? null);
  const [shown, setShown] = useState(2);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ThreadComment | null>(null);
  const [sending, setSending] = useState(false);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const load = () =>
    fetchCommentTree(post.id)
      .then((d) => {
        cache.set(post.id, d);
        setData(d);
      })
      .catch(() => {});
  useEffect(() => {
    if (post.remote && (post.comments ?? 0) > 0 && !cache.has(post.id)) load();
  }, [post.id, post.comments]); // eslint-disable-line react-hooks/exhaustive-deps

  const { roots, kids } = useMemo(() => {
    const list = data?.list ?? [];
    const byId = new Map(list.map((c) => [c.id, c]));
    const kids = new Map<string, ThreadComment[]>();
    const roots: ThreadComment[] = [];
    for (const c of list) {
      if (c.parentId && byId.has(c.parentId)) kids.set(c.parentId, [...(kids.get(c.parentId) ?? []), c]);
      else roots.push(c);
    }
    const best = (c: ThreadComment): number => Math.max(c.likes, ...(kids.get(c.id) ?? []).map(best));
    roots.sort((a, b) => best(b) - best(a) || b.createdAt - a.createdAt);
    for (const [k, v] of kids) kids.set(k, [...v].sort((a, b) => a.createdAt - b.createdAt));
    return { roots, kids };
  }, [data]);
  const total = data?.list.length ?? post.comments ?? 0;
  if (handle) handle.current = { showAll: () => setShown(Number.MAX_SAFE_INTEGER), focus: () => input.current?.focus() };

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      await addReply(post.id, body, replyTo?.id ?? null);
      setDraft('');
      setReplyTo(null);
      emitPostPatch({ id: post.id, comments: (post.comments ?? 0) + 1 });
      await load();
    } catch (e) {
      sheet.toast(t(e instanceof NeedAccount ? 'community.needAccount' : 'community.failed'));
    } finally {
      setSending(false);
    }
  };
  const like = (c: ThreadComment) => {
    const next = !c.liked;
    const patch = (list: ThreadComment[]) => list.map((x) => (x.id === c.id ? { ...x, liked: next, likes: Math.max(0, x.likes + (next ? 1 : -1)) } : x));
    setData((d) => (d ? { ...d, list: patch(d.list) } : d));
    setCommentLike(c.id, next).catch((e) => {
      setData((d) => (d ? { ...d, list: d.list.map((x) => (x.id === c.id ? c : x)) } : d));
      sheet.toast(t(e instanceof NeedAccount ? 'community.needAccount' : 'community.failed'));
    });
  };

  const row = (c: ThreadComment, depth: number, parent?: ThreadComment): React.ReactNode => {
    const d = Math.min(depth, 3);
    const flatReply = depth > 3 && parent; // past the third level: stays at 3, says whom it answers
    return (
      <View key={c.id}>
        <View style={[styles.comment, { marginLeft: d === 0 ? 0 : 14 + (d - 1) * 22 }]}>
          <Tap kind="button" radius={13} onPress={() => onOpenUser(c.author.id)} style={[styles.avatar, { backgroundColor: mono(c.author.color) }]}>
            {c.author.avatar ? <Image source={{ uri: c.author.avatar }} style={StyleSheet.absoluteFill} /> : <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{c.author.name.slice(0, 1).toUpperCase()}</Text>}
          </Tap>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ color: text, fontSize: 13, fontWeight: '700' }}>
              {c.author.name}
              <Text style={{ color: textSecondary, fontWeight: '500', fontSize: 12 }}>{` · ${timeAgo(c.createdAt, theme.language)}`}</Text>
            </Text>
            {flatReply && (
              <View style={[styles.replyChip, { backgroundColor: surface }]}>
                <Text numberOfLines={1} style={{ color: textSecondary, fontSize: 11, fontWeight: '600' }}>{t('cm.replyingTo', { name: parent.author.name })}</Text>
              </View>
            )}
            <Text style={{ color: text, fontSize: 14, lineHeight: 19, marginTop: 2 }}>{c.text}</Text>
            <View style={styles.cActions}>
              {data?.threads && (
                <Tap kind="button" radius={12} haptic="select" onPress={() => like(c)} hitSlop={8} style={styles.cAct}>
                  <Ionicons name={c.liked ? 'heart' : 'heart-outline'} size={14} color={c.liked ? mono('#E5484D') : textSecondary} />
                  {c.likes > 0 && <Text style={{ color: textSecondary, fontSize: 12, fontWeight: '700' }}>{c.likes}</Text>}
                </Tap>
              )}
              <Tap kind="button" radius={12} onPress={() => { setReplyTo(c); input.current?.focus(); }} hitSlop={8}>
                <Text style={{ color: textSecondary, fontSize: 12, fontWeight: '700' }}>{t('cm.reply')}</Text>
              </Tap>
            </View>
          </View>
        </View>
        {(kids.get(c.id) ?? []).map((k) => row(k, depth + 1, c))}
      </View>
    );
  };

  const visible = roots.slice(0, shown);
  const pop = popMode.on;
  return (
    <View style={{ marginTop: 10 }}>
      {replyTo && (
        <View style={[styles.replyBar, { backgroundColor: surface }]}>
          <Text numberOfLines={1} style={{ flex: 1, color: textSecondary, fontSize: 12, fontWeight: '600' }}>{t('cm.replyingTo', { name: replyTo.author.name })}</Text>
          <Tap kind="button" radius={12} onPress={() => setReplyTo(null)} hitSlop={8}>
            <Ionicons name="close" size={14} color={textSecondary} />
          </Tap>
        </View>
      )}
      <View style={[styles.bar, { backgroundColor: surface }, pop && { borderWidth: 2, borderColor: popMode.ink }]}>
        <TextInput
          ref={input}
          value={draft}
          onChangeText={setDraft}
          placeholder={t('cm.add')}
          placeholderTextColor={textSecondary}
          maxLength={500}
          style={{ flex: 1, color: text, fontSize: 14, paddingVertical: 8 }}
          onSubmitEditing={send}
          returnKeyType="send"
        />
        {!!draft.trim() && (
          <Tap kind="button" radius={15} onPress={send} disabled={sending} accessibilityLabel={t('cm.send')} style={[styles.send, { backgroundColor: accent }, skinMode.id === 'material' && { borderRadius: 10 }]}>
            {sending ? <ActivityIndicator size="small" color={onAccent} /> : <Ionicons name="arrow-up" size={16} color={onAccent} />}
          </Tap>
        )}
      </View>
      {visible.map((c) => row(c, 0))}
      {roots.length > 2 && (
        <View style={styles.more}>
          {shown < roots.length && (
            <Tap kind="button" radius={12} onPress={() => setShown((n) => n + STEP)} hitSlop={6}>
              <Text style={{ color: accentText, fontSize: 13, fontWeight: '700' }}>{t('sec.showMore')}</Text>
            </Tap>
          )}
          {shown < roots.length && (
            <Tap kind="button" radius={12} onPress={() => setShown(Number.MAX_SAFE_INTEGER)} hitSlop={6}>
              <Text style={{ color: accentText, fontSize: 13, fontWeight: '700' }}>{t('cm.showAll', { n: total })}</Text>
            </Tap>
          )}
          {shown > 2 && (
            <Tap kind="button" radius={12} onPress={() => setShown(2)} hitSlop={6}>
              <Text style={{ color: textSecondary, fontSize: 13, fontWeight: '700' }}>{t('sec.showLess')}</Text>
            </Tap>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 20, paddingLeft: 14, paddingRight: 4, minHeight: 40 },
  send: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  replyBar: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 6, alignSelf: 'flex-start', maxWidth: '100%' },
  comment: { flexDirection: 'row', gap: 8, marginTop: 10 },
  avatar: { width: 26, height: 26, borderRadius: 13, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  replyChip: { alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1, marginTop: 2 },
  cActions: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 4 },
  cAct: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  more: { flexDirection: 'row', gap: 16, marginTop: 10, paddingLeft: 34 },
});
