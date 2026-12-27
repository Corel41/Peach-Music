// Lab-only scroll benchmark (11/12). Scrolling by hand gave numbers that could not be compared (each run a different
// speed and length). This scrolls a page by itself, the same way every time — down and up, one sweep every 2 s, for 6 s —
// once per configuration: everything on, then each fps-hunt switch off in turn, then all off. It counts the frames the
// UI thread lost in each run, shows the table in the fps meter and writes it to the log. Temporary, like perfFlags.
import { useSyncExternalStore } from 'react';
import { makeMutable } from 'react-native-reanimated';
import { log } from '../data/applog';
import { PERF_FLAGS, getPerfFlags, setPerfFlagsQuiet, type PerfFlag } from './perfFlags';

export const lostFrames = makeMutable(0); // counted by the fps meter on the UI thread

type Target = (y: number) => void;
const targets: Record<string, Target> = {};
export function registerBenchScroll(name: string, fn: Target) {
  targets[name] = fn;
  return () => {
    if (targets[name] === fn) delete targets[name];
  };
}

export type BenchState = { phase: 'idle' | 'wait' | 'run' | 'done'; note: string; rows: { name: string; lost: number; pct: number }[] };
let state: BenchState = { phase: 'idle', note: '', rows: [] };
const subs = new Set<() => void>();
const set = (s: Partial<BenchState>) => {
  state = { ...state, ...s };
  subs.forEach((f) => f());
};
export function useBench(): BenchState {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => state
  );
}
export const clearBench = () => set({ phase: 'idle', note: '', rows: [] });

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const RUN_MS = 6000;
const SWEEP_MS = 2000;
const RANGE = 700; // points; a shorter page simply stops at its end

function sweep(target: Target): Promise<void> {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const tick = () => {
      const t = performance.now() - t0;
      if (t >= RUN_MS) {
        target(0);
        resolve();
        return;
      }
      target((RANGE * (1 - Math.cos((2 * Math.PI * t) / SWEEP_MS))) / 2);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

let running = false;
export async function runBench(name: 'library' | 'home', label: string) {
  if (running) return;
  running = true;
  const before = getPerfFlags();
  try {
    setPerfFlagsQuiet({ meter: true });
    for (let s = 8; s > 0; s--) {
      set({ phase: 'wait', note: `Mở ${label} · ${s}s`, rows: [] });
      await sleep(1000);
    }
    const allOn = Object.fromEntries(PERF_FLAGS.map(([k]) => [k, true])) as Record<PerfFlag, boolean>;
    const allOff = Object.fromEntries(PERF_FLAGS.map(([k]) => [k, false])) as Record<PerfFlag, boolean>;
    const configs: [string, Partial<Record<PerfFlag, boolean>>][] = [
      ['Bật hết', allOn],
      ...PERF_FLAGS.map(([k, n]) => [`− ${n.split(' (')[0]}`, { ...allOn, [k]: false }] as [string, Partial<Record<PerfFlag, boolean>>]),
      ['Tắt hết', allOff],
    ];
    const rows: BenchState['rows'] = [];
    for (let i = 0; i < configs.length; i++) {
      const [cname, flags] = configs[i];
      const target = targets[name];
      if (!target) {
        set({ phase: 'done', note: `Không thấy trang ${label} để cuộn`, rows });
        return;
      }
      setPerfFlagsQuiet({ ...flags, meter: true });
      set({ phase: 'run', note: `Đo ${i + 1}/${configs.length}: ${cname}`, rows });
      target(0);
      await sleep(1500); // let the switch settle (views mount / unmount)
      const l0 = lostFrames.value;
      await sweep(target);
      const lost = lostFrames.value - l0;
      rows.push({ name: cname, lost, pct: Math.round((lost * 1000) / ((RUN_MS / 1000) * 120)) / 10 });
      await sleep(300);
    }
    log('perf', `đo tự động ${label} (6s mỗi lượt, khung rớt): ${rows.map((r) => `${r.name} = ${r.lost} (${r.pct}%)`).join(' · ')}`);
    set({ phase: 'done', note: `Xong: ${label}`, rows });
  } finally {
    setPerfFlagsQuiet({ ...before });
    running = false;
  }
}
