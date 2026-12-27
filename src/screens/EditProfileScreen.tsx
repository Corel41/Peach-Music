import { skinMode, mono } from '../theme/skin';
// Edit profile: a page, not a sheet. Layout of 20/12 (Tyson's approved mock): Library's own header on top (cover, avatar,
// name) where a tap on a picture changes or removes it, one glass block with the text fields, then the streak rings.
// Pictures and ring apply at once; the name is saved with Save (the Name#tag pair must be free). The dock and mini
// player are hidden while this page is on top (App.tsx).
// Not here yet: the Workshop (shared banners / avatars) and ready-made colour banners — both need new data on the server.
// Look (unslop pass): one accent for "selected", hairlines, weights up to 700, spacing on the 4 pt grid.
import { FrostFill } from '../components/kit/FrostFill';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from '../components/kit/Img';
import { Text, TextInput } from '../components/T';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { popMode } from '../theme/pop';
import { useT, type StringKey } from '../i18n';
import { useNav } from '../nav/Nav';
import { useAnimatedBack } from '../nav/SwipeBack';
import { useContentInsets } from '../components/FloatingDock';
import { useFrame as useScreen } from '../components/layout';
import { GlassFill, glassShadow } from '../components/Glass';
import { Tap } from '../components/Tap';
import { RingAvatar } from '../components/StreakAvatar';
import { AvatarFrame } from '../components/AvatarFrame';
import { CoverCropper } from '../components/CoverCropper';
import { CenterMenu } from '../components/CenterMenu';
import { holdPortrait, releasePortrait } from '../data/images';
import { changeUsername, cleanUsername, currentAccount, USERNAME_RE } from '../data/auth';
import { checkNameTag, pickProfileImage, removeProfileImage, saveCroppedCover, updateProfile, useProfile, type ImageSlot, type PickedImage } from '../data/profile';
import { BORDERS, useStreak, wearBorder } from '../data/streak';
import { useFrame } from '../data/frames';

const NAME_MAX = 24;
const TAG_MAX = 20;
const COVER_H = 520; // the cover's crop shape, as in Library
const cleanTag = (v: string) => v.replace(/[^a-zA-Z0-9_À-ɏḀ-ỿ]/g, '').slice(0, TAG_MAX);

const COVER2_H = 150; // Library's new header (20/12)
export function EditProfileScreen() {
  const { theme } = useTheme();
  const t = useT();
  const { pop: popPage } = useNav();
  const goBack = useAnimatedBack() ?? popPage;
  const pad = useContentInsets();
  const { width, height } = useScreen();
  const profile = useProfile();
  const streak = useStreak();
  const frame = useFrame();
  const { text, textSecondary, accent, onAccent } = theme.colors;
  const dark = theme.colors.glassTint === 'dark';
  const initial = profile.name.slice(0, 1).toUpperCase();
  const line = dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.1)';

  // ---- name
  const [name, setName] = useState(profile.name);
  const [tag, setTag] = useState(profile.tag);
  const [saving, setSaving] = useState(false);
  const n = name.trim();
  // friend code = username (11/12); also the sign-in name
  const acc = currentAccount();
  const [code, setCode] = useState(acc?.username ?? '');
  const codeDirty = !!acc && code !== acc.username;
  const nameDirty = n !== profile.name || tag !== profile.tag;
  const dirty = n.length > 0 && tag.length > 0 && (nameDirty || codeDirty);
  const save = async () => {
    if (!dirty || saving) return;
    if (codeDirty && !USERNAME_RE.test(code)) return Alert.alert(t('profile.codeInvalid'));
    setSaving(true);
    const r = nameDirty ? await checkNameTag(n, tag).catch(() => 'ok' as const) : 'ok';
    if (r === 'taken') {
      setSaving(false);
      return Alert.alert(t('profile.nameTagTaken'));
    }
    if (codeDirty) {
      const c = await changeUsername(code);
      if (c !== 'ok' && c !== 'same') {
        setSaving(false);
        return Alert.alert(t(c === 'taken' ? 'profile.codeTaken' : c === 'invalid' ? 'profile.codeInvalid' : 'profile.codeFailed'));
      }
    }
    setSaving(false);
    if (nameDirty) updateProfile({ name: n, tag });
  };

  // ---- pictures (the same flow as Library: pick, then the cover is cropped to the card's shape)
  const [menu, setMenu] = useState<ImageSlot | null>(null);
  const [cropImg, setCropImg] = useState<PickedImage | null>(null);
  const cropping = useRef(false);
  useEffect(() => {
    if (cropImg) return;
    if (cropping.current) {
      cropping.current = false;
      releasePortrait();
    }
  }, [cropImg]);
  const pick = (slot: ImageSlot, source: 'library' | 'camera') =>
    // iOS: wait until the menu is gone before the system picker opens, or it is refused
    new Promise((ok) => setTimeout(ok, Platform.OS === 'ios' ? 350 : 0))
      .then(() => holdPortrait())
      .then(() => pickProfileImage(slot, source, (img) => { cropping.current = !!img; setCropImg(img); }))
      .then((r) => {
        if (!cropping.current) releasePortrait();
        if (r === 'denied') Alert.alert(t('profile.takePhoto'), t('profile.cameraDenied'));
        else if (r === 'failed') Alert.alert(t(slot === 'avatar' ? 'profile.avatar' : 'profile.cover'), t('profile.failed'));
      });

  const check = (
    <View style={[styles.check, { backgroundColor: accent, borderColor: theme.colors.bg }]}>
      <Ionicons name="checkmark" size={13} color={onAccent} />
    </View>
  );
  return (
    <>
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: pad.top + 8, paddingBottom: pad.bottom + pad.endPadding + 24, paddingHorizontal: 16 }}>
        <View style={styles.head}>
          <Tap kind="button" radius={22} onPress={goBack} hitSlop={8} accessibilityLabel={t('common.back')} style={styles.circle}>
            <FrostFill radius={22} />
            <Ionicons name="chevron-back" size={22} color={text} />
          </Tap>
          <Text style={{ color: text, fontSize: 20, fontWeight: '700' }}>{t('profile.editProfile')}</Text>
          <Tap kind="button" radius={20} onPress={save} disabled={!dirty || saving} accessibilityLabel={t('profile.save')} style={[styles.save, { backgroundColor: accent, opacity: dirty && !saving ? 1 : 0.4 }]}>
            <Text style={{ color: onAccent, fontSize: 15, fontWeight: '700' }}>{t('profile.save')}</Text>
          </Tap>
        </View>

        {/* 20/12 (Tyson's approved mock): the header is Library's own (cover, avatar over its lower left, name beside it)
            and the pictures are changed right on it; the two picture rows that used to sit below are gone */}
        <View style={{ marginTop: 12 }}>
          <Tap kind="card" radius={28} onPress={() => setMenu('cover')} accessibilityLabel={t('profile.addCover')} style={[{ height: COVER2_H, borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: mono(profile.wallColor) }, popMode.on && { borderWidth: popMode.line, borderColor: popMode.ink, borderCurve: 'circular' }]}>
            {!!profile.cover && <Image source={{ uri: profile.cover }} resizeMode="cover" style={StyleSheet.absoluteFill} />}
          </Tap>
          <View pointerEvents="none" style={[styles.cam, { right: 12, top: 12, width: 40, height: 40, borderRadius: 20 }]}>
            <GlassFill radius={20} solid={0.5} slab />
            <Ionicons name="camera-outline" size={19} color={text} />
          </View>
          <Tap kind="button" radius={48} onPress={() => setMenu('avatar')} accessibilityLabel={t('profile.addAvatar')} style={{ position: 'absolute', left: 24, top: COVER2_H - 62, width: 96, height: 96 }}>
            <View style={[styles.avatar, { backgroundColor: mono(profile.avatarColor) }, popMode.on && { borderColor: popMode.ink }, frame ? { borderWidth: 0 } : null]}>
              <View style={[StyleSheet.absoluteFill, { borderRadius: 48, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }]}>
                {profile.avatar ? <Image source={{ uri: profile.avatar }} resizeMode="cover" style={StyleSheet.absoluteFill} /> : <Text style={{ color: '#FFFFFF', fontSize: 36, fontWeight: '800' }}>{initial}</Text>}
              </View>
              {frame && (
                <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: 96, height: 96 }}>
                  <AvatarFrame id={frame} size={96} animated />
                </View>
              )}
            </View>
          </Tap>
          <View pointerEvents="none" style={[styles.cam, { left: 24 + 64, top: COVER2_H - 62 + 64, width: 34, height: 34, borderRadius: 17 }]}>
            <GlassFill radius={17} solid={0.5} slab />
            <Ionicons name="camera-outline" size={16} color={text} />
          </View>
          <View style={{ minHeight: 44, marginTop: 8, paddingLeft: 24 + 96 + 12, justifyContent: 'center' }}>
            <Text numberOfLines={1} style={{ color: text, fontSize: 20, fontWeight: '800' }}>
              {n || profile.name} <Text style={{ color: textSecondary, fontSize: 20, fontWeight: '800' }}>#{tag || profile.tag}</Text>
            </Text>
            {!!acc && <Text numberOfLines={1} style={{ color: textSecondary, fontSize: 12, marginTop: 2 }}>zyx/{code}</Text>}
          </View>
        </View>

        {/* one glass block holds every text field */}
        <View style={[styles.group, skinMode.id === 'cartoon' && { marginTop: 26, paddingTop: 12 }]}>
          <GlassFill radius={22} solid={0.5} slab />
          <View style={{ flexDirection: 'row' }}>
            <View style={[styles.cell, { flex: 1 }]}>
              <View style={styles.cellTop}>
                <Text style={{ color: textSecondary, fontSize: 12 }}>{t('profile.displayName')}</Text>
                <Text style={{ color: textSecondary, fontSize: 12 }}>{`${n.length} / ${NAME_MAX}`}</Text>
              </View>
              <TextInput value={name} onChangeText={(v) => setName(v.slice(0, NAME_MAX))} maxLength={NAME_MAX} placeholder={t('profile.displayName')} placeholderTextColor={textSecondary} returnKeyType="done" onSubmitEditing={save} style={[styles.input, { color: text }]} />
            </View>
            <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: line }} />
            <View style={[styles.cell, { width: 124 }]}>
              <Text style={{ color: textSecondary, fontSize: 12 }}>{t('profile.hashtag')}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text style={{ color: textSecondary, fontSize: 16, fontWeight: '700' }}>#</Text>
                <TextInput value={tag} onChangeText={(v) => setTag(cleanTag(v))} maxLength={TAG_MAX} autoCapitalize="none" autoCorrect={false} returnKeyType="done" onSubmitEditing={save} style={[styles.input, { flex: 1, color: text }]} />
              </View>
            </View>
          </View>
          {acc && (
            <>
              <View style={{ height: StyleSheet.hairlineWidth, marginHorizontal: 16, backgroundColor: line }} />
              <View style={styles.cell}>
                <View style={styles.cellTop}>
                  <Text style={{ color: textSecondary, fontSize: 12 }}>{t('profile.code')}</Text>
                  <Text style={{ color: textSecondary, fontSize: 12 }}>{`${code.length} / 20`}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={{ color: textSecondary, fontSize: 16, fontWeight: '700' }}>zyx/</Text>
                  <TextInput value={code} onChangeText={(v) => setCode(cleanUsername(v))} maxLength={20} autoCapitalize="none" autoCorrect={false} returnKeyType="done" onSubmitEditing={save} style={[styles.input, { flex: 1, color: text }]} />
                </View>
              </View>
            </>
          )}
        </View>
        {acc && <Text style={{ color: textSecondary, fontSize: 12, lineHeight: 18, marginTop: 8, marginHorizontal: 16 }}>{t('profile.codeHint')}</Text>}

        {/* streak rings: bare avatars, no tile round each (the avatar frames row is hidden for now; a worn frame stays worn) */}
        <Text style={{ color: text, fontSize: 17, fontWeight: '800', marginTop: 28, marginBottom: 12, marginHorizontal: 4 }}>{t('profile.ring')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.stripIn}>
          {[null, ...BORDERS.map((b) => b.id)].map((id) => {
            const on = streak.border === id;
            const b = BORDERS.find((x) => x.id === id);
            const have = !id || streak.unlocked.includes(id);
            return (
              <Tap key={id ?? 'none'} kind="button" radius={16} disabled={!have} onPress={() => wearBorder(id)} accessibilityLabel={id ? t(`border.${id}` as StringKey) : t('alex.acc.none')} accessibilityState={{ selected: on, disabled: !have }} style={{ width: 76, alignItems: 'center' }}>
                <View style={{ width: 60, height: 60, alignItems: 'center', justifyContent: 'center' }}>
                  <View style={{ opacity: have ? 1 : 0.35 }}>
                    <RingAvatar size={56} ring={id} uri={profile.avatar} color={profile.avatarColor} initial={initial} />
                  </View>
                  {!have && <Ionicons name="lock-closed" size={16} color={text} style={{ position: 'absolute' }} />}
                  {on && check}
                </View>
                <Text numberOfLines={1} style={[styles.cap, { color: on ? text : textSecondary, fontWeight: on ? '700' : '500' }]}>{id ? t(`border.${id}` as StringKey) : t('alex.acc.none')}</Text>
                <Text numberOfLines={1} style={{ color: textSecondary, fontSize: 11, height: 14 }}>{!have && b ? t('streak.need', { n: b.days }) : ''}</Text>
              </Tap>
            );
          })}
        </ScrollView>
      </ScrollView>

      <CenterMenu
        visible={!!menu}
        title={t(menu === 'avatar' ? 'profile.addAvatar' : 'profile.addCover')}
        me={{ cover: profile.cover, wall: profile.wallColor, avatar: profile.avatar, name: profile.name, color: profile.avatarColor, big: true, noFace: menu === 'cover' }}
        onClose={() => setMenu(null)}
        items={[
          // removing a picture lives in the same menu now that the trash tiles are gone
          ...((menu === 'cover' ? !!profile.cover : menu === 'avatar' ? !!profile.avatar : false)
            ? [{ label: t('profile.remove'), destructive: true, run: () => { if (menu) removeProfileImage(menu); } }]
            : []),
        ]}
        buttons={[
          { label: t('profile.takePhoto'), run: () => menu && pick(menu, 'camera') },
          { label: t('popup.choosePhoto'), run: () => menu && pick(menu, 'library') },
        ]}
      />
      {cropImg && (
        <CoverCropper
          uri={cropImg.uri}
          imageWidth={cropImg.width}
          imageHeight={cropImg.height}
          aspect={Math.min(width, height) / COVER_H}
          onCancel={() => setCropImg(null)}
          onDone={async (rect) => {
            const r = await saveCroppedCover(cropImg, rect);
            setCropImg(null);
            if (r === 'failed') Alert.alert(t('profile.cover'), t('profile.failed'));
          }}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  circle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  save: { height: 40, paddingHorizontal: 20, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  cam: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 96, height: 96, borderRadius: 48, borderWidth: 3, borderColor: 'rgba(255,255,255,0.9)' },
  group: { marginTop: 16, borderRadius: 22, borderCurve: 'continuous' },
  cell: { minHeight: 64, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  cellTop: { flexDirection: 'row', justifyContent: 'space-between' },
  input: { fontSize: 16, fontWeight: '700', paddingVertical: 2, marginTop: 2 },
  strip: { marginHorizontal: -16 },
  stripIn: { paddingHorizontal: 12, paddingVertical: 4, gap: 4, alignItems: 'flex-start' },
  cap: { fontSize: 12, marginTop: 8, maxWidth: 76 },
  check: { position: 'absolute', right: -2, top: -2, width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
