// Where the sound goes (iPhone only, react-airplay 2.0.1, MIT): names the current output ("AirPods", "Living room") and
// opens the phone's own picker. An app can't send sound to two Bluetooth devices itself; the picker offers iOS's Share
// Audio and several AirPlay speakers. Hidden on Android and on builds made before the library was added.
import React, { useEffect, useState } from 'react';
import { Platform, TurboModuleRegistry } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../T';
import { Tap } from '../Tap';
import { useT } from '../../i18n';
import type { DeckLook } from './look';

const hasAirplay = Platform.OS === 'ios' && !!TurboModuleRegistry.get('NativeAirplay');
type Airplay = typeof import('react-airplay');
type Route = ReturnType<Airplay['getAvAudioSessionRoutes']>[number];
const airplay = (): Airplay | null => {
  if (!hasAirplay) return null;
  try {
    return require('react-airplay') as Airplay;
  } catch {
    return null;
  }
};

export function OutputChip({ look }: { look: DeckLook }) {
  const t = useT();
  const ap = airplay();
  const [routes, setRoutes] = useState<Route[]>(() => (ap ? ap.getAvAudioSessionRoutes() : []));
  useEffect(() => (ap ? ap.onAvAudioSessionRoutesChanged(setRoutes) : undefined), []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ap) return null;
  const phone = (r: Route) => /BuiltIn/i.test(String(r.portType));
  const names = Array.from(new Set(routes.map((r) => (phone(r) ? t('am.phone') : r.portName)))).filter(Boolean);
  const name = names.join(' + ') || t('am.phone');
  return (
    <Tap kind="row" radius={12} haptic="select" onPress={() => ap.showRoutePicker({ prioritizesVideoDevices: false })} accessibilityRole="button" accessibilityLabel={`${t('am.output')}: ${name}`} style={{ height: 44, flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 170 }}>
      <Text numberOfLines={1} style={{ color: look.ink, fontSize: 15, fontWeight: look.bold, flexShrink: 1 }}>{name}</Text>
      <Ionicons name="chevron-down" size={16} color={look.ink} />
    </Tap>
  );
}
