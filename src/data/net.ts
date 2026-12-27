// Trạng thái mạng (không cần thư viện native): hỏi thử một địa chỉ siêu nhẹ của Google khi có dấu hiệu mất mạng
// (không lấy được link bài, Home tải lỗi...). Đang offline thì cứ ~8 giây hỏi lại (chỉ khi app đang mở) để biết lúc có mạng lại.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { log } from './applog';
import { alexReact } from './alexEyes';

const PROBES = ['https://www.gstatic.com/generate_204', 'https://www.youtube.com/generate_204'];
let offline = false;
let probing: Promise<boolean> | null = null;
let askedAt = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function set(v: boolean) {
  if (offline === v) return;
  offline = v;
  if (v) alexReact('sad');
  log('ui', v ? 'mất mạng → chế độ offline (chỉ phát bài đã tải)' : 'có mạng lại');
  listeners.forEach((l) => l());
  schedule();
}

function schedule() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!offline || AppState.currentState !== 'active') return;
  timer = setTimeout(() => {
    isOnline().catch(() => {});
  }, 8000);
}

// Hỏi thử mạng (tối đa 6 giây). Gọi nhiều lần cùng lúc thì dùng chung một lần hỏi
export function isOnline(): Promise<boolean> {
  if (probing) return probing;
  askedAt = Date.now();
  probing = (async () => {
    // Two addresses at once and 6 seconds (was one, 3 seconds; 23/12): on a slow network, or where one address is
    // blocked, the app said "offline" and hid everything that is not downloaded while the network did work
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const ask = async (url: string) => {
      const r = await fetch(url, { method: 'HEAD', signal: ctrl.signal });
      if (!r.ok && r.status !== 204) throw new Error(`HTTP ${r.status}`);
      return true;
    };
    try {
      const ok = await new Promise<boolean>((resolve) => {
        let left = PROBES.length;
        for (const url of PROBES) ask(url).then(() => resolve(true), () => --left === 0 && resolve(false));
      });
      set(!ok);
      return ok;
    } finally {
      clearTimeout(t);
      ctrl.abort();
      probing = null;
      // Still offline: ask again in 8 seconds, as long as it takes. This used to be planned only when the state CHANGED, so
      // after one failed retry the app never asked again and stayed "offline" with the network back (found 23/12)
      schedule();
    }
  })();
  return probing;
}

// Có gì đó tải lỗi: kiểm tra xem có phải do mất mạng không
export function checkNetwork() {
  isOnline().catch(() => {});
}

export const getOffline = () => offline;
export function useOffline() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => offline
  );
}

// Runs `again` when the network comes back while `when` is true: a page that could not load tries again by itself instead
// of keeping its error until the user taps it (23/12)
export function useBackOnline(when: boolean, again: () => void) {
  const off = useOffline();
  const was = useRef(off);
  const f = useRef(again);
  f.current = again;
  useEffect(() => {
    if (was.current && !off && when) f.current();
    was.current = off;
  }, [off]); // eslint-disable-line react-hooks/exhaustive-deps
}

AppState.addEventListener('change', (s) => {
  // Coming back to the app asks too (at most once a minute): it only learned it was offline after something had failed
  if (s === 'active' && (offline || Date.now() - askedAt > 60000)) checkNetwork();
  else schedule();
});
