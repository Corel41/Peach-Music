// Sleep timer UI glue: the timer sheet (a ruler of minutes, end of song, turn off) and the entry for the song menu.
// The engine itself lives in src/player/sleepTimer.ts.
import { createElement, useCallback, useMemo } from 'react';
import { useT } from '../i18n';
import { cancelSleepTimer, getSleepTimer, sleepAtEndOfTrack, sleepMinutes, type SleepTimer } from '../player/sleepTimer';
import { ExtraAction, useActionSheet } from './ActionSheet';
import { SleepBody } from './kit/SleepRuler';

// Whole minutes left, never below 1 while the timer is on
export function sleepLeftMinutes(s: Extract<SleepTimer, { kind: 'at' }>, now = Date.now()) {
  return Math.max(1, Math.ceil((s.endsAt - now) / 60_000));
}

// The engine only clears an 'at' timer on a player status update, which does not come while paused:
// a timer that already ran out is shown as off
export function liveSleepTimer(s: SleepTimer, now = Date.now()): SleepTimer {
  return s.kind === 'at' && s.endsAt <= now ? { kind: 'off' } : s;
}

export function useSleepTimerSheet() {
  const t = useT();
  const { openCustom, toast } = useActionSheet();

  const pickMinutes = useCallback(
    (n: number) => {
      sleepMinutes(n);
      toast(t('sleep.toastMin', { n }));
    },
    [t, toast]
  );

  const open = useCallback(() => {
    const cur = liveSleepTimer(getSleepTimer());
    // SleepBody in kit/SleepRuler.tsx: the hour the music stops and a ruler of minutes (1 to 600)
    openCustom({ title: '' }, ({ close, look }) =>
      createElement(SleepBody, {
        look,
        start: cur.kind === 'at' ? sleepLeftMinutes(cur) : 30,
        running: cur.kind !== 'off',
        onStart: (n: number) => (close(), pickMinutes(n)),
        onEndOfSong: () => (close(), sleepAtEndOfTrack(), toast(t('sleep.toastEnd'))),
        onOff: () => (close(), cancelSleepTimer(), toast(t('sleep.toastOff'))),
      })
    );
  }, [t, openCustom, toast, pickMinutes]);

  // Entry for the song menu of the playing song. Built when the menu is opened, so the label shows the state at that moment
  const menuEntry = useCallback((): ExtraAction => {
    const cur = liveSleepTimer(getSleepTimer());
    const label =
      cur.kind === 'at'
        ? t('sleep.menuLeft', { n: sleepLeftMinutes(cur) })
        : cur.kind === 'endOfTrack'
          ? t('sleep.menuEnd')
          : t('sleep.title');
    return { label, icon: cur.kind === 'off' ? 'moon-outline' : 'moon', on: cur.kind !== 'off', run: open };
  }, [t, open]);

  return useMemo(() => ({ open, menuEntry }), [open, menuEntry]);
}
