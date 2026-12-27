// My QR code (Museum / profile card, redesign 07/12): a card with my avatar, Name #tag and a QR code of my profile
// link (zyx://u/<id>). Another phone scans it with "Scan" (added with the camera in the next build) and gets
// "Add friend" (= follow; following each other makes you friends) and then "Go to profile".
// 10/12 (Tyson): the popup is the place to share now — under the code sits the profile link (tap it to copy) with a
// Share button beside it; the Share tile in the account panel is gone.
// 11/12 (Tyson): the friend code. Under the QR code sits "zyx/<username>" (tap to copy, Share beside it) and a field
// to enter a friend's code: it shows who that is with Add friend, as the scanner does. The QR code itself still
// holds zyx://u/<id> so older builds keep scanning it.
// Drawn with react-native-qrcode-svg (MIT, on top of react-native-svg which the app already has); no native code.
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import * as Clipboard from 'expo-clipboard';
import { BackHandler, Pressable, Share, StyleSheet, View } from 'react-native';
import { PopButtons, PopFace, PopTitle, PopupSheet, usePopLook } from './kit/Popup';
import { TextInput } from './T';
import QRCode from 'react-native-qrcode-svg';
import { useT } from '../i18n';
import { currentAccount } from '../data/auth';
import { useProfile } from '../data/profile';
import { userLink } from '../data/shareLink';
import { findByCode, NeedAccount, setFollow, type ProfileCard } from '../data/community';
import { useNav } from '../nav/Nav';
import { log } from '../data/applog';

let open = false;
let onScan: (() => void) | null = null;
const subs = new Set<() => void>();
const set = (v: boolean) => {
  open = v;
  subs.forEach((f) => f());
};
export const openMyQr = () => {
  log('ui', 'my QR: open');
  set(true);
};
// straight to the camera scanner (Library's avatar menu); false when this build has no camera module
export const scanQr = () => {
  if (!onScan) return false;
  onScan();
  return true;
};
// the camera scanner registers itself here once it exists in the build
export const setQrScanner = (fn: (() => void) | null) => {
  onScan = fn;
  subs.forEach((f) => f());
};
const useOpen = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => open);

// 11/12: a plain layer over the whole app, not a Modal. Opened from the account panel (itself a Modal that is still
// closing at that moment) the Modal never came up on iOS: one Modal cannot be presented while another is going away.
export function QrSheetHost() {
  const shown = useOpen();
  useEffect(() => {
    if (!shown) return;
    log('ui', 'my QR: on screen');
    const sub = BackHandler.addEventListener('hardwareBackPress', () => (set(false), true));
    return () => sub.remove();
  }, [shown]);
  if (!shown) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 1000, elevation: 1000 }]}>
      <QrCard />
    </View>
  );
}

function QrCard() {
  const t = useT();
  const { push } = useNav();
  const profile = useProfile();
  const acc = currentAccount();
  const look = usePopLook();
  const link = acc?.id ? userLink(acc.id) : '';
  const code = acc ? `zyx/${acc.username}` : '';
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(id);
  }, [copied]);
  const copy = () => {
    Clipboard.setStringAsync(code).then(() => setCopied(true)).catch(() => {});
  };

  // ---- a friend's code
  const [entry, setEntry] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<'qr.notFound' | 'qr.codeFailed' | 'community.needAccount' | null>(null);
  const [found, setFound] = useState<ProfileCard | null>(null);
  const [added, setAdded] = useState(false);
  const find = async () => {
    const v = entry.trim();
    if (!v || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const card = await findByCode(v);
      if (!card) setNote('qr.notFound');
      else {
        setAdded(card.id === acc?.id || card.isFollowing);
        setFound(card);
      }
    } catch (e) {
      setNote(e instanceof NeedAccount ? 'community.needAccount' : 'qr.codeFailed');
    }
    setBusy(false);
  };
  const add = async () => {
    if (!found || busy) return;
    setBusy(true);
    try {
      await setFollow(found.id, true);
      setAdded(true);
    } catch {
      setNote('qr.codeFailed');
    }
    setBusy(false);
  };
  const back = () => {
    setFound(null);
    setNote(null);
    setEntry('');
  };

  const share = () => Share.share({ message: t('profile.shareText', { name: profile.name, link: code }) }).catch(() => {});
  const head = found ? (
    // the person behind the code just entered
    <View style={{ paddingTop: 44, alignItems: 'center' }}>
      <PopFace uri={found.avatar ?? undefined} name={found.name} color={found.color} size={112} />
      <PopTitle look={look} title={found.tag ? `${found.name} #${found.tag}` : found.name} sub={note ? t(note) : added && found.id !== acc?.id ? t('qr.added') : undefined} style={{ paddingTop: 16 }} />
    </View>
  ) : (
    <View style={{ paddingTop: 42, alignItems: 'center' }}>
      {acc ? (
        <View style={[{ backgroundColor: '#FFFFFF', borderRadius: 34, borderCurve: 'continuous', padding: 24 }, !look.dark && !look.edge && { borderWidth: 1, borderColor: look.fill }, look.edge]}>
          <QRCode value={link} size={196} color="#111111" backgroundColor="#FFFFFF" ecl="M" />
        </View>
      ) : null}
      {/* tap the code to copy it */}
      {acc ? (
        <Pressable onPress={copy} accessibilityRole="button" accessibilityLabel={`${t('qr.code')}: ${code}. ${t('qr.copyHint')}`}>
          <PopTitle look={look} title={code} sub={t(note ?? (copied ? 'qr.copied' : 'qr.hint'))} style={{ paddingTop: 18 }} />
        </Pressable>
      ) : (
        <PopTitle look={look} title={profile.name} sub={t('community.needAccount')} />
      )}
    </View>
  );
  return (
    <PopupSheet name="QrSheet" inline head={head} onClose={() => set(false)}>
      {(close) =>
        found ? (
          <View style={{ paddingTop: 24 }}>
            <PopButtons look={look} quiet={{ label: t('qr.back'), onPress: back }} main={added ? { label: t('qr.goProfile'), onPress: () => close(() => push({ type: 'user', id: found.id })) } : { label: t('qr.addFriend'), onPress: add, disabled: busy }} />
          </View>
        ) : (
          <View style={{ paddingTop: 20, gap: 14 }}>
            {acc ? (
              <View style={[{ height: 52, borderRadius: look.btnR, borderCurve: 'continuous', backgroundColor: look.fill, marginHorizontal: 20, paddingHorizontal: 22, justifyContent: 'center' }, look.edge]}>
                <TextInput value={entry} onChangeText={(v) => (setEntry(v), setNote(null))} placeholder={t('qr.enter')} placeholderTextColor={look.soft} autoCapitalize="none" autoCorrect={false} returnKeyType="search" onSubmitEditing={find} accessibilityLabel={t('qr.enter')} style={{ color: look.ink, fontSize: 17, fontWeight: '500', paddingVertical: 0 }} />
              </View>
            ) : null}
            {/* once a code is typed, the main button looks it up */}
            <PopButtons
              look={look}
              quiet={onScan ? { label: t('popup.scanCode'), onPress: () => close(() => setTimeout(() => onScan?.(), 50)) } : null}
              main={!acc ? { label: t('common.close'), onPress: () => close() } : entry.trim() ? { label: t('qr.find'), onPress: find, disabled: busy } : { label: t('popup.shareCode'), onPress: share }}
            />
          </View>
        )
      }
    </PopupSheet>
  );
}
