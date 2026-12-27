// Country picker (09/12): a searchable list of every country, opened from the account panel. "Same as phone" follows the
// phone's own region again. 23/12: in the shared popup frame; the map of the approved mock comes later.
import React, { useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { Text, TextInput } from './T';
import { Ionicons } from '@expo/vector-icons';
import { useT } from '../i18n';
import { COUNTRIES, countryPicked, setCountry, useCountry } from '../data/country';
import { useScreenSize } from './ScreenSize';
import { PopButtons, PopRow, PopTitle, PopupSheet, usePopLook } from './kit/Popup';

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function CountryPicker({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return visible ? <Picker onClose={onClose} /> : null; // a fresh one each time: the search starts empty
}

function Picker({ onClose }: { onClose: () => void }) {
  const look = usePopLook();
  const t = useT();
  const { height } = useScreenSize();
  const current = useCountry();
  const auto = !countryPicked();
  const [q, setQ] = useState('');
  // the country in use comes first, then the rest from A to Z
  const all = useMemo(() => [...COUNTRIES].sort((a, b) => Number(b.code === current) - Number(a.code === current)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => {
    const k = fold(q.trim());
    return k ? all.filter((c) => fold(c.name).includes(k) || c.code.toLowerCase() === k) : all;
  }, [q, all]);
  return (
    <PopupSheet name="CountryPicker" fixed onClose={onClose} head={<PopTitle look={look} title={t('country.title')} sub={t('country.hint')} style={{ paddingTop: 32 }} />}>
      {(close) => (
        <>
          <View style={[styles.search, { backgroundColor: look.fill, borderRadius: look.btnR }, look.edge]}>
            <TextInput value={q} onChangeText={setQ} placeholder={t('country.search')} placeholderTextColor={look.soft} autoCorrect={false} accessibilityLabel={t('country.search')} style={{ flex: 1, color: look.ink, fontSize: 16, fontWeight: '500', paddingVertical: 0 }} />
            <Ionicons name="search" size={18} color={look.soft} />
          </View>
          <FlatList
            data={list}
            keyExtractor={(c) => c.code}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            initialNumToRender={12}
            style={{ height: Math.round(height * 0.42), flexShrink: 1 }}
            ListEmptyComponent={<Text style={{ color: look.soft, fontSize: 15, padding: 24, textAlign: 'center' }}>{t('country.none')}</Text>}
            renderItem={({ item }) => <PopRow look={look} label={item.name} on={!auto && item.code === current} value={auto && item.code === current ? t('popup.samePhone') : undefined} onPress={() => (setCountry(item.code), close())} />}
          />
          <View style={{ paddingTop: 12 }}>
            <PopButtons look={look} quiet={{ label: t('popup.samePhone'), onPress: () => (setCountry(null), close()) }} main={{ label: t('common.done'), onPress: () => close() }} />
          </View>
        </>
      )}
    </PopupSheet>
  );
}

const styles = StyleSheet.create({
  search: { height: 52, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 22, marginHorizontal: 20, marginTop: 18, marginBottom: 6 },
});
