// "Glass is heavy for this phone" (23/12, Tyson; approved mock "ZYX popups", board WeakPick). Android only, once per install:
//  - the first start of v1.5.0 or later with the Glass theme on, or
//  - the first tap on Use Glass in Appearance, before the theme changes
// and only on a phone that is likely to struggle: little memory, or stutters measured earlier (glass/autoLens.ts).
// Three themes without glass can be picked right in the popup.
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Image, Platform, StyleSheet, View } from 'react-native';
import { kvGet, kvSet } from '../data/db';
import { log } from '../data/applog';
import { useT } from '../i18n';
import { useTheme } from '../theme/ThemeProvider';
import { useScreenSize } from './ScreenSize';
import { Tap } from './Tap';
import { Text } from './T';
import { PopButtons, PopTitle, PopupSheet, usePopLook } from './kit/Popup';

const KEY = 'zyx.glassWarned';
// Phones sold as 6 GB report about 5.6 of them, 8 GB ones about 7.3
const ENOUGH_GB = 6.5;
const START_MS = 2500; // the opening screen is over and Home stands still

// No library for this: Android lists its memory in a file that every app may read
function memoryGb(): number | null {
  try {
    const { File } = require('expo-file-system') as typeof import('expo-file-system');
    const kb = Number(/MemTotal:\s+(\d+)/.exec(new File('file:///proc/meminfo').textSync())?.[1]);
    return kb > 0 ? kb / 1024 / 1024 : null;
  } catch {
    return null;
  }
}

function shouldWarn(when: 'start' | 'tap'): boolean {
  if (Platform.OS !== 'android') return false;
  try {
    if (kvGet<boolean>(KEY)) return false;
    const gb = memoryGb();
    const stutters = kvGet<string>('zyx.lensAuto') === 'off';
    const weak = stutters || gb == null || gb < ENOUGH_GB;
    log('ui', `glass warning (${when}): memory ${gb == null ? 'unknown' : `${gb.toFixed(1)} GB`}, stutters before: ${stutters ? 'yes' : 'no'} → ${weak ? 'shown' : 'not needed'} · src/components/GlassWarning.tsx (shouldWarn)`);
    return weak;
  } catch {
    return false;
  }
}

type Ask = { keep: (() => void) | null }; // keep: what the tap wanted to do; null = Glass is already on
let show: ((a: Ask) => void) | null = null;
function open(a: Ask) {
  try {
    kvSet(KEY, true); // once means once, whatever is picked
  } catch {}
  show?.(a);
}

// Appearance: goes on at once, or after the popup when this phone should be warned first
export function beforeGlass(use: () => void) {
  if (show && shouldWarn('tap')) open({ keep: use });
  else use();
}

export function GlassWarningHost() {
  const { theme } = useTheme();
  const [ask, setAsk] = useState<Ask | null>(null);
  useEffect(() => {
    show = setAsk;
    return () => {
      show = null;
    };
  }, []);
  const style = useRef(theme.style);
  style.current = theme.style;
  useEffect(() => {
    const id = setTimeout(() => style.current === 'glass' && AppState.currentState === 'active' && shouldWarn('start') && open({ keep: null }), START_MS);
    return () => clearTimeout(id);
  }, []);
  return ask ? <Sheet ask={ask} onClose={() => setAsk(null)} /> : null;
}

const PICKS = [
  { id: 'minimal', light: require('../../assets/themes/minimal-light.webp'), dark: require('../../assets/themes/minimal-dark.webp') },
  { id: 'dot', light: require('../../assets/themes/dot-light.webp'), dark: require('../../assets/themes/dot-dark.webp') },
  { id: 'material', light: require('../../assets/themes/material-light.webp'), dark: require('../../assets/themes/material-dark.webp') },
] as const;
const RATIO = 1039 / 480;

function Sheet({ ask, onClose }: { ask: Ask; onClose: () => void }) {
  const t = useT();
  const look = usePopLook();
  const { setStyle } = useTheme();
  const { width: W, height: H } = useScreenSize();
  const [on, setOn] = useState(0);
  const nameOf = (i: number) => (PICKS[i].id === 'minimal' ? t('settings.playerMinimal') : PICKS[i].id === 'dot' ? 'Dot' : 'Material');
  const w = W > H ? 62 : Math.min(100, Math.floor((W - 16 - 48 - 28) / 3));
  const h = Math.round(w * Math.min(RATIO, 1.92));
  return (
    <PopupSheet name="GlassWarning" onClose={onClose} head={<PopTitle look={look} title={t('glassWarn.title')} sub={t('glassWarn.sub')} style={{ paddingTop: W > H ? 28 : 36 }} />}>
      {(close) => (
        <>
          <View accessibilityRole="radiogroup" style={[styles.row, { paddingVertical: W > H ? 14 : 22 }]}>
            {PICKS.map((p, i) => (
              <Tap key={p.id} kind="button" radius={20} haptic="select" onPress={() => setOn(i)} accessibilityRole="radio" accessibilityState={{ selected: on === i }} accessibilityLabel={nameOf(i)} style={{ alignItems: 'center' }}>
                <View style={{ padding: 3, borderRadius: 21, borderCurve: 'continuous', borderWidth: 2.5, borderColor: on === i ? look.ink : 'transparent' }}>
                  <View style={[styles.phone, { width: w, height: h, borderColor: `${look.soft.slice(0, 7)}55` }]}>
                    <Image source={look.dark ? p.dark : p.light} resizeMode="cover" fadeDuration={0} style={{ width: w, height: Math.round(w * RATIO) }} />
                  </View>
                </View>
                <Text numberOfLines={1} style={{ color: on === i ? look.ink : look.soft, fontSize: 14, lineHeight: 20, fontWeight: '600', marginTop: 8 }}>{nameOf(i)}</Text>
              </Tap>
            ))}
          </View>
          <PopButtons
            look={look}
            quiet={{ label: t(ask.keep ? 'studio.use' : 'glassWarn.keep', { name: 'Glass' }), onPress: () => close(() => ask.keep?.()) }}
            main={{ label: t('studio.use', { name: nameOf(on) }), onPress: () => close(() => setStyle(PICKS[on].id)) }}
          />
        </>
      )}
    </PopupSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  phone: { borderRadius: 16, borderCurve: 'continuous', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
});
