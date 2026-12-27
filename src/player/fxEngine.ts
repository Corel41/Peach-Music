import { useSyncExternalStore } from 'react';
import { bgStats, flushLog, log as appLog } from '../data/applog';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { audio } from '../music/lazy';
import { showToast } from '../components/toastBridge';

// ---- Chế độ âm thanh: 8D (tiếng xoay quanh đầu) và Phòng hoà nhạc (tiếng vang như trong khán phòng lớn)
//
// expo-audio (trình phát chính) không có hiệu ứng, nên dùng thêm react-native-audio-api (Web Audio cho React Native).
// Cách làm: trình phát chính VẪN chạy như cũ (hàng đợi, màn hình khoá, chạy nền, tự chuyển bài, tua...),
// chỉ là bị vặn nhỏ về 0. Bộ hiệu ứng ở đây phát CÙNG bài đó, bám theo thời gian của trình phát chính:
//   - đổi bài → tải file bài mới về (bài đã tải sẵn trong máy thì dùng luôn), giải mã, rồi phát qua chuỗi hiệu ứng
//   - dừng / phát / tua / lặp → mỗi lần trình phát chính báo trạng thái (0,5s một lần) thì so thời gian, lệch là theo lại
//   - trong lúc đang tải bài mới, tiếng vẫn ra từ trình phát chính (không bị im), tải xong thì chuyển dần sang bộ hiệu ứng
// Bản app cũ chưa có thư viện này (cần cài bản build mới): fxSupported() = false, nút chọn chế độ báo cần cập nhật app.

export type FxMode = 'off' | '8d' | 'hall' | 'water';
export const FX_MODES: FxMode[] = ['off', '8d', 'hall', 'water'];
// Tốc độ: chậm / nhanh đổi luôn cao độ (giống bản slowed / sped up trên mạng). Slowed + reverb thêm tiếng vang dài
// 23/12 (Tyson): any speed from 0.5x to 2x in steps of 0.05, no longer four fixed ones. The four keep their names on the
// scale (DeckSheet.tsx). The old "slowed + reverb" is now 0.85x with Reverb on
export const SPEED_MIN = 0.5;
export const SPEED_MAX = 2;
export const SPEED_STEP = 0.05;
export const SPEED_NAMES = [[0.85, 'slowed'], [1, 'normal'], [1.15, 'spedUp'], [1.25, 'nightcore']] as const;
export const roundSpeed = (v: number) => Math.round(Math.max(SPEED_MIN, Math.min(SPEED_MAX, v)) * 100) / 100;

type Api = typeof import('react-native-audio-api');
type Ctx = InstanceType<Api['AudioContext']>;
type Buf = InstanceType<Api['AudioBuffer']>;
type Src = ReturnType<Ctx['createBufferSource']>;
type Node = ReturnType<Ctx['createGain']>;

let api: Api | null | undefined;
function lib(): Api | null {
  if (api !== undefined) return api;
  try {
    api = Platform.OS === 'web' ? null : (require('react-native-audio-api') as Api);
  } catch {
    api = null; // bản app cài trên máy chưa có thư viện native này
  }
  return api;
}
export const fxSupported = () => lib() != null;

// ---------- Chế độ đang chọn (nhớ giữa các lần mở app) ----------
const MODE_KEY = 'zyx:fxMode';
let mode: FxMode = 'off';
const modeListeners = new Set<() => void>();
AsyncStorage.getItem(MODE_KEY)
  .then((v) => {
    // 'hall' was taken out of the sound sheet (05/12, kept in the engine): a saved 'hall' starts as off
    // 20/12: 'hall' is back in the sheet as Concert hall
    if (v === '8d' || v === 'hall' || v === 'water') {
      mode = v;
      uiMode = v;
      modeListeners.forEach((l) => l());
    }
  })
  .catch(() => {});

// ---------- Tốc độ (Slowed / Sped up), áp cho mọi bài tới khi tắt ----------
const SPEED_KEY = 'zyx:fxRate';
const OLD_SPEED_KEY = 'zyx:fxSpeed'; // until 23/12: the name of one of the four
let speed = 1;
// Concert hall (mode 'hall') is heard alone: while it is on, speed plays at 1× and the equalizer is flat. Both keep
// their picks and come back when it is turned off (Tyson 20/12)
// 23/12: Underwater (mode 'water') is heard alone too
const alone = (m: FxMode) => m === 'hall' || m === 'water';
// The library (1.0.0) makes sound in blocks of 128 frames and rounds the speed up to a whole number of them: a picked 1.1x
// really ran at 1.1016x. The effects crept ahead of the main player by 0.1 s a minute or so, and were pulled back 0.36 s,
// a jump in the song (Tyson's log 23/12 18:06:25). Both now run at the speed the library can really play
const rate = () => (alone(mode) ? 1 : Math.round(speed * 128) / 128);
let reverb = false; // Reverb is on (its own switch since 23/12, at any speed); silent while Hall or Underwater is on
const reverbOn = () => reverb && !alone(mode);
// Bộ hiệu ứng chạy khi có chế độ âm thanh HOẶC đang đổi tốc độ
// (20/12) ... or the equalizer changes the sound (eqLive, further down)
export const engineOn = () => mode !== 'off' || speed !== 1 || reverb || eqLive;
AsyncStorage.multiGet([SPEED_KEY, OLD_SPEED_KEY])
  .then(([[, now], [, old]]) => {
    const v = now != null ? roundSpeed(Number(now)) : old === 'slowedReverb' ? 0.85 : (SPEED_NAMES.find(([, n]) => n === old)?.[0] ?? 1);
    if (now == null && old === 'slowedReverb') oldReverb();
    if (v !== 1 && Number.isFinite(v) && fxSupported()) {
      speed = v;
      uiSpeed = speed;
      liveRate = rate();
      audio().setRate(rate());
      modeListeners.forEach((l) => l());
    }
  })
  .catch(() => {});
// ---------- What the user picked vs what the engine runs ----------
// Spamming 8D / Slowed / Sped up / Nightcore made the sound crackle (user report 05/12): every tap built a new effect chain
// (reverb impulses computed on the JS thread, a few hundred ms each) and started a morph on top of the one still running.
// Now the sheet shows the pick at once (uiMode / uiSpeed), and the engine follows only once the taps settle (latest wins)
let uiMode: FxMode = 'off';
let uiSpeed = 1;
// 08/12 (Tyson: "spam the 4 speeds, then with 8D on"): wait a little longer for the taps to stop, and never start a
// change while a speed glide is still running; wait for it (at most ~1 s) and then apply only the latest pick
const SETTLE_MS = 300;
const GLIDE_WAIT_MS = 120;
let settleTimer: ReturnType<typeof setTimeout> | null = null;
let settleSince = 0;
function scheduleCommit() {
  if (settleTimer) clearTimeout(settleTimer);
  settleSince = Date.now();
  const run = () => {
    settleTimer = null;
    if (gliding && Date.now() - settleSince < 1300) {
      settleTimer = setTimeout(run, GLIDE_WAIT_MS);
      return;
    }
    if (uiSpeed !== speed) engineSetSpeed(uiSpeed);
    if (uiMode !== mode) engineSetMode(uiMode);
    if (room.on !== reverb) engineSetReverb(room.on);
  };
  settleTimer = setTimeout(run, SETTLE_MS);
}

export function getFxSpeed() {
  return uiSpeed;
}
export function setFxSpeed(to: number) {
  const s = roundSpeed(to);
  if (s !== 1 && !fxSupported()) {
    showToast('fx.needBuild');
    return;
  }
  if (s === uiSpeed) return;
  uiSpeed = s;
  AsyncStorage.setItem(SPEED_KEY, String(s)).catch(() => {});
  modeListeners.forEach((l) => l());
  scheduleCommit();
}
// The song is heard through the effects right now. Asking engineOn() here was wrong: back to Original and then a new pick
// within about a second found the engine "off" while its sound was still playing, so the new speed was never applied and
// the dip that was running stopped half way: 12 s at 30 % volume (Tyson's log 23/12 16:49:17)
const heard = () => wantMix === 1 && mix > 0.5 && !!source && source.id === curId;
// Stop a dip that is on its way and bring the volume back. A dip that has only just begun still reads 1
function cancelDip() {
  transTok++;
  if (duck !== 1 || duckTimer) rampDuck(1, 0.5);
  // that dip was the one that hands the sound over to the effects: let the next look start it again, or the effects
  // stay silent while everything says they are on
  if (wantMix === 1 && mix < 0.5) wantMix = 0;
}
function engineSetSpeed(s: number) {
  if (s === speed) return;
  const wasLive = heard();
  speed = s;
  flog(`speed set to ${s}x${alone(mode) && s !== 1 ? ' (plays at 1x in this mode)' : ''} · src/player/fxEngine.ts (engineSetSpeed)`);
  if (!wasLive) {
    stopGlide();
    cancelDip();
    swellNext = engineOn();
    quickSwell = swellNext;
    // From the plain player: the song keeps its speed until the effects source is running, the sound moves over at the
    // same speed, and only then the speed glides to the pick. Setting the main player's rate here (until 23/12) gave
    // three steps in two seconds: the tempo jumped at the old pitch, the volume dipped, then the pitch jumped
    if (engineOn() && last.playing && curId && failedId !== curId) waitForSource();
    else settleRate();
    applyMode();
    return;
  }
  if (!engineOn()) {
    // Về tốc độ gốc và không còn chế độ nào: trượt tốc độ về 1× rồi trả tiếng về trình phát chính
    glideTo(1, () => transition(() => applyMode(true), QUICK));
    return;
  }
  // Đang nghe qua bộ hiệu ứng: tốc độ (và cao độ) trượt dần như bàn xoay đĩa; bật / tắt vang thì morph
  glideTo(rate());
  applyMode();
}

// The picked speed at once, without a glide: nothing is heard through the effects yet, or they could not start. A source
// that is already open just takes the new rate (it used to be closed and opened again)
function settleRate() {
  if (rateTimer) clearTimeout(rateTimer);
  rateTimer = null;
  stopGlide();
  const r = rate();
  liveRate = r;
  audio().setRate(r);
  if (source && Math.abs(source.rate - r) > 0.001 && source.setRate(r)) source.rate = r;
}
// The file of a song that is not on the phone yet has to come first: past this the speed no longer waits for it
const RATE_WAIT_MS = 2500;
let rateTimer: ReturnType<typeof setTimeout> | null = null;
let warmTimer: ReturnType<typeof setInterval> | null = null;
function waitForSource() {
  if (rateTimer) clearTimeout(rateTimer);
  // Getting ready takes three looks (context running, source started, source moving). The main player reports only every
  // 0.5 s, so that alone was 1.5 s: look more often until the sound has moved over
  if (warmTimer) clearInterval(warmTimer);
  warmTimer = setInterval(() => {
    if (rateTimer && wantMix !== 1 && engineOn()) {
      if (source && source.id === curId) sync();
      return;
    }
    if (warmTimer) clearInterval(warmTimer);
    warmTimer = null;
  }, 150);
  rateTimer = setTimeout(() => {
    rateTimer = null;
    if (gliding || Math.abs(liveRate - rate()) < 0.001) return;
    if (heard()) {
      glideTo(rate()); // the sound has moved over but the speed did not follow
      return;
    }
    flog(`speed: effects not ready after ${RATE_WAIT_MS} ms, the main player takes ${rate()}x`);
    settleRate();
  }, RATE_WAIT_MS);
}

// ---------- Trượt tốc độ kiểu đĩa than ----------
// Tốc độ thật lúc này (đang trượt thì nằm giữa tốc độ cũ và mới). Trình phát chính trượt theo để thời gian vẫn khớp
let liveRate = 1;
export const getLiveRate = () => liveRate;
let glideTimer: ReturnType<typeof setInterval> | null = null;
let gliding = false;
function stopGlide() {
  if (glideTimer) clearInterval(glideTimer);
  glideTimer = null;
  gliding = false;
}
function glideTo(target: number, done?: () => void) {
  stopGlide();
  const src = source && source.id === curId ? source : null;
  const from = liveRate;
  if (!src || Math.abs(from - target) < 0.001) {
    liveRate = target;
    audio().setRate(target);
    done?.();
    return;
  }
  const MS = 800;
  const STEP = 32;
  const steps = Math.max(1, Math.round(MS / STEP));
  const mid = Math.ceil(steps / 2);
  let k = 0;
  gliding = true;
  glideTimer = setInterval(() => {
    k++;
    const x = k / steps;
    const e = x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; // chậm - nhanh - chậm
    const r = from + (target - from) * e;
    liveRate = r;
    // Trình phát chính (đang tắt tiếng) chỉ đổi tốc độ một lần lúc trượt xong: đổi 25 lần liên tục làm luồng JS đứng
    // cả giây (trình phát chính chặn mỗi lần đổi), trượt 0,8 giây thành 12 giây
    const ok = src.setRate(r);
    if (!ok) {
      // Máy không trượt tốc độ được: crossfade sang bản mở lại ở tốc độ mới
      stopGlide();
      liveRate = target;
      audio().setRate(target);
      flog('không trượt tốc độ được → crossfade');
      crossfadeSource().finally(() => done?.());
      return;
    }
    if (k === mid) {
      // The main player takes the new speed half way: the glide is even on both sides of its middle, so the two end up at
      // the same place in the song. Taking it at the end left them up to 0.4 s apart (1x to 2x), and catching up is a cut
      last = { ...last, time: last.playing ? last.time + ((Date.now() - last.at) / 1000) * from : last.time, at: Date.now() };
      audio().setRate(target);
    }
    if (k >= steps) {
      stopGlide();
      liveRate = target;
      src.rate = target;
      flog(`speed glide done, now ${target.toFixed(4)}x · src/player/fxEngine.ts (glideTo)`);
      done?.();
    }
  }, STEP);
}

// Mở bản mới của bài ở tốc độ hiện tại rồi hoà dần sang (~0,6s): bản cũ nhỏ dần, bản mới to dần
async function crossfadeSource() {
  const c = ctx;
  const old = source;
  const id = curId;
  if (!c || !old || !id || old.id !== id) {
    reopen();
    return;
  }
  try {
    const uri = await fileFor(id);
    const s = streamSource(c, id, uri);
    if (!s || curId !== id) {
      s?.close();
      reopen();
      return;
    }
    const FADE = 0.6;
    const t0 = c.currentTime;
    s.gain.gain.setValueAtTime(0, t0);
    s.play(expected());
    // it reports 0 until the jump has landed: without these two the next sync took that for a drift and jumped again
    lastSeekAt = Date.now();
    prog = { src: s, p: s.pos(), ok: false };
    s.gain.gain.linearRampToValueAtTime(1, t0 + FADE);
    old.gain.gain.cancelScheduledValues(t0);
    old.gain.gain.setValueAtTime(old.gain.gain.value, t0);
    old.gain.gain.linearRampToValueAtTime(0, t0 + FADE);
    source = s;
    stuck = { p: -1, at: Date.now() };
    setTimeout(() => old.close(), FADE * 1000 + 200);
  } catch (e) {
    flog(`crossfade lỗi: ${String(e)}`);
    reopen();
  }
}
export function useFxSpeed(): number {
  return useSyncExternalStore(
    (l) => {
      modeListeners.add(l);
      return () => {
        modeListeners.delete(l);
      };
    },
    () => uiSpeed
  );
}

export function getFxMode() {
  return uiMode;
}
export function setFxMode(m: FxMode) {
  if (m !== 'off' && !fxSupported()) {
    showToast('fx.needBuild');
    return;
  }
  if (m === uiMode) return;
  uiMode = m;
  AsyncStorage.setItem(MODE_KEY, m).catch(() => {});
  modeListeners.forEach((l) => l());
  scheduleCommit();
}
function engineSetMode(m: FxMode) {
  if (m === mode) return;
  const live = heard();
  const hallEdge = alone(m) || alone(mode);
  mode = m;
  flog(`chế độ → ${m}`);
  if (hallEdge) {
    applyEq();
    const r = rate();
    if (liveRate !== r || gliding) { // a speed picked together with the mode has only just begun to glide
      if (live) glideTo(r);
      else {
        stopGlide();
        liveRate = r;
        audio().setRate(r);
      }
    }
  }
  // Đổi chế độ do người dùng bấm: nhạc nhỏ xuống một chút, đổi, rồi to dần lên trong ~1,5 giây
  // (vào 8D thì tiếng còn từ từ lan dần ra hai bên tai)
  if (!live) {
    // Đang nghe tiếng thường (chưa có bộ hiệu ứng chạy): bật lên thì đợi bộ hiệu ứng sẵn sàng rồi mới nhỏ xuống - to lên
    swellNext = engineOn();
    cancelDip(); // huỷ lần nhỏ xuống - to lên đang dở (nếu có) và trả âm lượng về bình thường
    applyMode();
    return;
  }
  // Đang nghe qua bộ hiệu ứng: morph sang chế độ mới (tắt hẳn về Bình thường thì vẫn chuyển êm về trình phát chính)
  if (!engineOn()) {
    transition(() => applyMode(true));
    return;
  }
  // 08/12: 8D on / off while a speed is running: dip the volume, swap, swell back (was an instant swap, it clicked)
  transition(() => applyMode());
}
export function useFxMode(): FxMode {
  return useSyncExternalStore(
    (l) => {
      modeListeners.add(l);
      return () => {
        modeListeners.delete(l);
      };
    },
    () => uiMode
  );
}

// ---------- Concert hall (20/12, replaces the old plain hall; Tyson's approved mock) ----------
// Three levels, each 0…1, drawn as one curve in the sheet: the music, the voice, the room.
export interface HallState { music: number; voice: number; reverb: number }
export type HallKey = keyof HallState;
export const HALL_KEYS: HallKey[] = ['music', 'voice', 'reverb'];
const HALL_KEY = 'zyx:hall';
let hall: HallState = { music: 0.22, voice: 0.85, reverb: 0.5 };
let hallApply: (() => void) | null = null; // set by the hall chain that is playing
const hallListeners = new Set<() => void>();
let hallSave: ReturnType<typeof setTimeout> | null = null;
AsyncStorage.getItem(HALL_KEY)
  .then((v) => {
    if (!v) return;
    const d = JSON.parse(v) as Partial<HallState>;
    const ok = (x: unknown): x is number => typeof x === 'number' && x >= 0 && x <= 1;
    if (ok(d.music) && ok(d.voice) && ok(d.reverb)) {
      hall = { music: d.music, voice: d.voice, reverb: d.reverb };
      hallListeners.forEach((l) => l());
      hallApply?.();
    }
  })
  .catch(() => {});
export const getHall = () => hall;
export function useHall(): HallState {
  return useSyncExternalStore(
    (l) => {
      hallListeners.add(l);
      return () => {
        hallListeners.delete(l);
      };
    },
    () => hall
  );
}
export function setHallLevel(key: HallKey, v: number) {
  const x = Math.max(0, Math.min(1, Math.round(v * 20) / 20));
  if (hall[key] === x) return;
  hall = { ...hall, [key]: x };
  hallListeners.forEach((l) => l());
  hallApply?.();
  if (hallSave) clearTimeout(hallSave);
  hallSave = setTimeout(() => {
    hallSave = null;
    AsyncStorage.setItem(HALL_KEY, JSON.stringify(hall)).catch(() => {});
    flog(`concert hall: music ${Math.round(hall.music * 100)} · voice ${Math.round(hall.voice * 100)} · reverb ${Math.round(hall.reverb * 100)}`);
  }, 400);
}

// ---------- Reverb (23/12, Tyson's mock A: a room that gets deeper) ----------
// One control, how big the room is: 0 = a studio (0.5 s of tail) … 1 = a cathedral (4.5 s, wide, with more bass).
export interface RoomState { on: boolean; size: number }
const ROOM_KEY = 'zyx:reverb';
let room: RoomState = { on: false, size: 0.62 };
let roomApply: ((now: boolean) => void) | null = null; // set by the reverb stage that is playing
const roomListeners = new Set<() => void>();
let roomSave: ReturnType<typeof setTimeout> | null = null;
export const roomSeconds = (size: number) => 0.5 * Math.pow(9, size);
function roomChanged(next: RoomState) {
  room = next;
  roomListeners.forEach((l) => l());
  if (roomSave) clearTimeout(roomSave);
  roomSave = setTimeout(() => {
    roomSave = null;
    AsyncStorage.setItem(ROOM_KEY, JSON.stringify(room)).catch(() => {});
  }, 400);
}
AsyncStorage.getItem(ROOM_KEY)
  .then((v) => {
    const d = v ? (JSON.parse(v) as Partial<RoomState>) : null;
    if (!d || typeof d.size !== 'number' || !(d.size >= 0 && d.size <= 1)) return;
    room = { on: !!d.on && fxSupported(), size: d.size };
    reverb = room.on;
    roomListeners.forEach((l) => l());
  })
  .catch(() => {});
// "Slowed + reverb" picked before 23/12
function oldReverb() {
  if (!fxSupported() || room.on) return;
  reverb = true;
  roomChanged({ on: true, size: 0.85 });
}
export function useReverb(): RoomState {
  return useSyncExternalStore(
    (l) => {
      roomListeners.add(l);
      return () => {
        roomListeners.delete(l);
      };
    },
    () => room
  );
}
export function setReverbOn(on: boolean) {
  if (on && !fxSupported()) {
    showToast('fx.needBuild');
    return;
  }
  if (on === room.on) return;
  roomChanged({ ...room, on });
  scheduleCommit();
}
let roomTimer: ReturnType<typeof setTimeout> | null = null;
export function setRoomSize(v: number) {
  const size = Math.max(0, Math.min(1, Math.round(v * 100) / 100));
  if (size === room.size) return;
  roomChanged({ ...room, size });
  roomApply?.(false);
  if (roomTimer) clearTimeout(roomTimer);
  roomTimer = setTimeout(() => {
    roomTimer = null;
    roomApply?.(true); // the finger rests: now the tail takes its new length
    flog(`reverb: room ${Math.round(room.size * 100)} (${roomSeconds(room.size).toFixed(1)} s) · src/player/fxEngine.ts (setRoomSize)`);
  }, 350);
}
function engineSetReverb(on: boolean) {
  const live = heard();
  reverb = on;
  flog(`reverb ${on ? `on (room ${Math.round(room.size * 100)})` : 'off'} · src/player/fxEngine.ts (engineSetReverb)`);
  if (alone(mode)) return; // not heard now; it comes in when that mode is turned off
  if (!live) {
    cancelDip();
    swellNext = engineOn();
    applyMode();
    return;
  }
  transition(() => applyMode(!engineOn()));
}

// ---------- Underwater (23/12, Tyson's mock) ----------
// One control: how deep, 0 (just under the surface) … 1 (the bottom)
const WATER_KEY = 'zyx:water';
export const WATER_DEFAULT = 0.45;
let depth = WATER_DEFAULT;
let waterApply: (() => void) | null = null; // set by the water chain that is playing
let waterSave: ReturnType<typeof setTimeout> | null = null;
AsyncStorage.getItem(WATER_KEY)
  .then((v) => {
    const x = v == null ? NaN : Number(v);
    if (!(x >= 0 && x <= 1)) return;
    depth = x;
    hallListeners.forEach((l) => l());
    waterApply?.();
  })
  .catch(() => {});
export const getDepth = () => depth;
export function useDepth(): number {
  return useSyncExternalStore(
    (l) => {
      hallListeners.add(l);
      return () => {
        hallListeners.delete(l);
      };
    },
    () => depth
  );
}
export function setDepth(v: number) {
  const x = Math.max(0, Math.min(1, Math.round(v * 100) / 100));
  if (x === depth) return;
  depth = x;
  hallListeners.forEach((l) => l());
  waterApply?.();
  if (waterSave) clearTimeout(waterSave);
  waterSave = setTimeout(() => {
    waterSave = null;
    AsyncStorage.setItem(WATER_KEY, String(depth)).catch(() => {});
    flog(`underwater: depth ${Math.round(depth * 100)}`);
  }, 400);
}
export function resetHall() {
  setHallLevel('music', 0.2);
  setHallLevel('voice', 0.85);
  setHallLevel('reverb', 0.5);
}

// ---------- Equalizer (20/12, asked for by users; Tyson's approved mock) ----------
// Two looks over one set of filters: Simple = 6 wide bands (drawn as a curve), Advanced = 10 octave bands (columns).
// Each look keeps its own preset and its own Custom gains; only the look that is picked is heard.
// Where it sits: sources → input → [10 peaking filters] → eqPre → every effect chain (8D, reverb) → master. It is in front
// of the chains and outside them, so turning 8D on or off (a chain rebuild and morph) never touches it, and speed (the
// source's own playback rate) is upstream of it. A band at 0 dB passes the sound unchanged.
// eqPre turns the whole signal down by the largest boost, so a +12 dB band cannot push loud passages into clipping.
// The engine runs for the equalizer only while it is on AND some band is not 0 (Flat = the main player alone, no cost).
export type EqKind = 'simple' | 'advanced';
export type EqPreset = 'flat' | 'bass' | 'vocal' | 'custom';
export const EQ_PRESETS: EqPreset[] = ['flat', 'bass', 'vocal', 'custom'];
export const EQ_FREQS: Record<EqKind, number[]> = {
  simple: [60, 150, 400, 1000, 2400, 15000],
  advanced: [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000],
};
export const EQ_MAX = 12; // dB either way
const EQ_Q: Record<EqKind, number> = { simple: 0.9, advanced: 1.4 };
const EQ_READY: Record<EqKind, Record<Exclude<EqPreset, 'custom'>, number[]>> = {
  simple: { flat: [0, 0, 0, 0, 0, 0], bass: [6, 4, 1, 0, 0, 0], vocal: [-2, -1, 1, 3, 3, 1] },
  advanced: { flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], bass: [7, 6, 4, 2, 0, 0, 0, 0, 0, 0], vocal: [-2, -2, -1, 0, 2, 3, 3, 2, 1, 0] },
};
export interface EqState {
  on: boolean;
  kind: EqKind;
  preset: Record<EqKind, EqPreset>;
  custom: Record<EqKind, number[]>;
}
const EQ_KEY = 'zyx:eq';
let eq: EqState = { on: false, kind: 'simple', preset: { simple: 'flat', advanced: 'flat' }, custom: { simple: [...EQ_READY.simple.flat], advanced: [...EQ_READY.advanced.flat] } };
let eqLive = false; // what engineOn() reads; follows the picks once they settle
export const eqGains = (st: EqState, kind: EqKind = st.kind): number[] => {
  const p = st.preset[kind];
  return p === 'custom' ? st.custom[kind] : EQ_READY[kind][p];
};
const eqWanted = () => eq.on && eqGains(eq).some((v) => v !== 0);
AsyncStorage.getItem(EQ_KEY)
  .then((v) => {
    if (!v) return;
    const o = JSON.parse(v) as Partial<EqState>;
    const kinds: EqKind[] = ['simple', 'advanced'];
    const ok = kinds.every((k) => Array.isArray(o.custom?.[k]) && o.custom![k].length === EQ_FREQS[k].length && o.custom![k].every((n) => typeof n === 'number' && Math.abs(n) <= EQ_MAX) && EQ_PRESETS.includes(o.preset?.[k] as EqPreset));
    if (!ok || (o.kind !== 'simple' && o.kind !== 'advanced')) return;
    eq = { on: !!o.on && fxSupported(), kind: o.kind, preset: o.preset as EqState['preset'], custom: o.custom as EqState['custom'] };
    eqLive = eqWanted();
    applyEq();
    modeListeners.forEach((l) => l());
  })
  .catch(() => {});

type EqNode = ReturnType<Ctx['createBiquadFilter']>;
let eqNodes: EqNode[] = [];
let eqPre: Node | null = null;
function buildEq(c: Ctx, from: Node): Node {
  eqNodes = [];
  let prev: Node = from;
  for (let i = 0; i < EQ_FREQS.advanced.length; i++) {
    const f = c.createBiquadFilter();
    f.type = 'peaking';
    f.frequency.value = EQ_FREQS.advanced[i];
    f.Q.value = EQ_Q.advanced;
    f.gain.value = 0;
    prev.connect(f);
    prev = f;
    eqNodes.push(f);
  }
  eqPre = c.createGain();
  prev.connect(eqPre);
  return eqPre;
}
// Set the filters to the current picks. Gains glide (~0.1 s) so dragging a band never clicks
function applyEq() {
  const c = ctx;
  if (!c || !eqNodes.length || !eqPre) return;
  const freqs = EQ_FREQS[eq.kind];
  const g = eqGains(eq);
  const now = c.currentTime;
  const glide = (p: { value: number; setTargetAtTime?: (v: number, t: number, k: number) => unknown }, v: number) => {
    try {
      if (p.setTargetAtTime) p.setTargetAtTime(v, now, 0.03);
      else p.value = v;
    } catch {
      p.value = v;
    }
  };
  let peak = 0;
  eqNodes.forEach((n, i) => {
    const used = i < freqs.length;
    const db = eq.on && used && !alone(mode) ? g[i] : 0;
    if (used) {
      n.frequency.value = freqs[i];
      n.Q.value = EQ_Q[eq.kind];
    }
    glide(n.gain, db);
    if (db > peak) peak = db;
  });
  glide(eqPre.gain, Math.pow(10, -peak / 20));
}
let eqTimer: ReturnType<typeof setTimeout> | null = null;
function eqChanged(next: EqState) {
  eq = next;
  applyEq();
  modeListeners.forEach((l) => l());
  if (eqTimer) clearTimeout(eqTimer);
  // once the taps / the drag settle: remember the picks, and start or stop the engine if that is now needed
  eqTimer = setTimeout(() => {
    eqTimer = null;
    AsyncStorage.setItem(EQ_KEY, JSON.stringify(eq)).catch(() => {});
    const want = eqWanted();
    if (want === eqLive) return;
    const wasOn = engineOn();
    eqLive = want;
    flog(want ? `equalizer bật (${eq.kind} · ${eq.preset[eq.kind]})` : 'equalizer tắt');
    if (wasOn === engineOn()) return; // 8D or a speed keeps the engine running either way
    const live = heard();
    if (!live) {
      swellNext = engineOn();
      cancelDip();
      applyMode();
      return;
    }
    transition(() => applyMode(true)); // back to the main player, smoothly
  }, SETTLE_MS);
}
export const getEq = () => eq;
export function useEq(): EqState {
  return useSyncExternalStore(
    (l) => {
      modeListeners.add(l);
      return () => {
        modeListeners.delete(l);
      };
    },
    () => eq
  );
}
export function setEqOn(on: boolean) {
  if (on && !fxSupported()) {
    showToast('fx.needBuild');
    return;
  }
  if (on !== eq.on) eqChanged({ ...eq, on });
}
export function setEqKind(kind: EqKind) {
  if (kind !== eq.kind) eqChanged({ ...eq, kind });
}
export function setEqPreset(preset: EqPreset) {
  if (preset !== eq.preset[eq.kind]) eqChanged({ ...eq, preset: { ...eq.preset, [eq.kind]: preset } });
}
// Dragging a band of a ready-made preset starts Custom from that preset's shape (Tyson 20/12)
export function setEqBand(i: number, db: number) {
  const k = eq.kind;
  const v = Math.max(-EQ_MAX, Math.min(EQ_MAX, Math.round(db * 2) / 2));
  const cur = eqGains(eq);
  if (cur[i] === v) return;
  const custom = [...cur];
  custom[i] = v;
  eqChanged({ ...eq, preset: { ...eq.preset, [k]: 'custom' }, custom: { ...eq.custom, [k]: custom } });
}

// ---------- Nhật ký (để dò lỗi "đang nghe thì mất tiếng") ----------
// Ghi lại trạng thái bộ hiệu ứng khoảng 2 giây một lần + các sự kiện; người dùng gửi từ bảng Chế độ âm thanh
const LOG: string[] = [];
export function flog(msg: string, tag: 'fx' | 'music' = 'fx') {
  const d = new Date();
  const hh = `${d.getHours()}`.padStart(2, '0');
  const mm = `${d.getMinutes()}`.padStart(2, '0');
  const ss = `${d.getSeconds()}`.padStart(2, '0');
  LOG.push(`${hh}:${mm}:${ss} [${AppState.currentState}] ${msg}`);
  if (LOG.length > 400) LOG.shift();
  appLog(tag, msg);
}
export const fxLogText = () => LOG.join('\n');
AppState.addEventListener('change', (st) => {
  flog(`app → ${st}; mode=${mode} ctx=${ctx?.state ?? '-'}`);
  if (st !== 'active' && engineOn() && ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
});

// ---------- Lấy file bài để giải mã ----------
// Link phát của bài (giống trình phát chính đang dùng); PlayerProvider gắn vào lúc khởi động
let resolver: ((id: string) => Promise<string>) | null = null;
export function setFxResolver(r: (id: string) => Promise<string>) {
  resolver = r;
}

function fs() {
  return require('expo-file-system') as typeof import('expo-file-system');
}
let dirReady = false;
function cacheDir() {
  const { Directory, Paths } = fs();
  const d = new Directory(Paths.cache, 'fx');
  if (!dirReady) {
    // Mỗi lần mở app dọn file cũ của lần trước (chỉ là bản tạm, file nhạc đã tải nằm chỗ khác)
    try {
      if (d.exists) d.delete();
    } catch {}
    dirReady = true;
  }
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}
const KEEP_FILES = 4; // giữ vài file gần nhất (bài trước / bài sau) cho khỏi tải lại
const fileOrder: string[] = [];
const filePending = new Map<string, Promise<string>>();
const safeName = (id: string) => `${id.replace(/[^a-zA-Z0-9_-]/g, '_')}.mp4`;

function fileFor(id: string): Promise<string> {
  const pending = filePending.get(id);
  if (pending) return pending;
  const job = (async () => {
    if (!resolver) throw new Error('no resolver');
    const uri = await resolver(id);
    if (uri.startsWith('file:')) return uri; // bài đã tải về máy
    const { File } = fs();
    const target = new File(cacheDir(), safeName(id));
    if (!(target.exists && (target.size ?? 0) > 0)) {
      // tải từng khúc: xin cả file một lần thì máy chủ nhạc YouTube trả 403
      const { rangeDownload } = require('../data/rangeDownload') as typeof import('../data/rangeDownload');
      await rangeDownload(uri, target);
    }
    const k = fileOrder.indexOf(id);
    if (k >= 0) fileOrder.splice(k, 1);
    fileOrder.push(id);
    while (fileOrder.length > KEEP_FILES) {
      const old = fileOrder.shift()!;
      try {
        const f = new File(cacheDir(), safeName(old));
        if (f.exists) f.delete();
      } catch {}
    }
    return target.uri;
  })().finally(() => filePending.delete(id));
  filePending.set(id, job);
  return job;
}

// Tải trước file bài kế tiếp (chỉ khi đang bật chế độ), để sang bài là có hiệu ứng ngay
export function fxPrefetch(id: string | null) {
  if (!id || !engineOn() || !fxSupported()) return;
  // Đợi file bài đang nghe tải xong rồi mới tải bài sau (tải cùng lúc dễ làm nghẽn mạng của trình phát chính)
  setTimeout(async () => {
    const cur = curId ? filePending.get(curId) : undefined;
    if (cur) await cur.catch(() => {});
    if (engineOn()) fileFor(id).catch(() => {});
  }, 4000);
}

// ---------- Âm thanh ----------
let ctx: Ctx | null = null;
let input: Node | null = null; // nguồn → input → equalizer → feed → (chuỗi hiệu ứng) → master → duckNode → loa
let feed: Node | null = null; // what every effect chain reads from: the equalizer's output
let master: Node | null = null;
let duckNode: Node | null = null;
let chain: { key: string; exit: Node; stop: () => void } | null = null;
const chainKey = () => `${mode}|${reverbOn() ? 'reverb' : ''}`;

// Loud songs through an effect can go over full scale. The library answers that by turning each block of 128 samples down
// on its own (AudioPlayer.h, renderNormalizedQuantum), and a volume that jumps 375 times a second is a crackle: Tyson's
// report 23/12, bass-heavy song under water, 156 % measured. Here the peaks are rounded off sample by sample instead:
// nothing changes below 85 %, and the output never gets past 100 %
function limiter(c: Ctx): Node {
  try {
    const N = 4097;
    const RANGE = 4; // the curve covers −4 … 4
    const KNEE = 0.85;
    const curve = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const x = ((2 * i) / (N - 1) - 1) * RANGE;
      const a = Math.abs(x);
      curve[i] = a <= KNEE ? x : Math.sign(x) * (KNEE + (1 - KNEE) * 0.995 * Math.tanh((a - KNEE) / (1 - KNEE)));
    }
    const pre = c.createGain();
    pre.gain.value = 1 / RANGE;
    const shaper = c.createWaveShaper();
    shaper.curve = curve;
    pre.connect(shaper);
    shaper.connect(c.destination);
    limit = [pre, shaper];
    return pre;
  } catch (e) {
    flog(`no limiter: ${String(e)} · src/player/fxEngine.ts (limiter)`);
    return c.destination as unknown as Node;
  }
}
let limit: unknown[] = []; // kept referenced for as long as the context lives
function context(): Ctx | null {
  const A = lib();
  if (!A) return null;
  if (ctx) return ctx;
  try {
    // iPhone: để expo-audio tự lo phiên âm thanh (chạy nền, màn hình khoá, ngắt khi có cuộc gọi). Thư viện này không đụng vào
    if (Platform.OS === 'ios') A.AudioManager.disableSessionManagement();
    ctx = new A.AudioContext();
    input = ctx.createGain();
    feed = buildEq(ctx, input);
    applyEq();
    master = ctx.createGain();
    master.gain.value = mix * audio().getUserVolume() * audio().getSleepFade(); // already 1 when the first song waits for the effects
    duckNode = ctx.createGain();
    duckNode.gain.value = duck;
    master.connect(duckNode);
    duckNode.connect(limiter(ctx));
    audio().onUserVolume(() => setMix(mix, 0.05));
  } catch (e) {
    console.warn('[fx] AudioContext', e);
    ctx = null;
  }
  return ctx;
}

// Tiếng vang giả lập: tiếng ồn tắt dần theo hàm mũ, tiếng cao tắt nhanh hơn tiếng trầm (giống phòng thật),
// cộng vài tiếng dội sớm từ tường trong 80ms đầu. Hai kênh khác nhau một chút cho tiếng rộng ra hai bên
// Built once per audio context and reused: generating one took a few hundred ms on the JS thread, on every mode change
const impulses = new Map<string, Buf>();
let impulseCtx: Ctx | null = null;
function impulse(c: Ctx, seconds: number, early: number, damp: number): Buf {
  if (impulseCtx !== c) {
    impulses.clear();
    impulseCtx = c;
  }
  const key = `${seconds}|${early}|${damp}`;
  const hit = impulses.get(key);
  if (hit) return hit;
  const b = makeImpulse(c, seconds, early, damp);
  impulses.set(key, b);
  return b;
}
function makeImpulse(c: Ctx, seconds: number, early: number, damp: number): Buf {
  const rate = c.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = c.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = new Float32Array(len);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / rate;
      const env = Math.exp((-6.9 * t) / seconds); // -60dB ở cuối
      // hệ số lọc giảm dần theo thời gian: đuôi vang tối dần
      const a = Math.max(0.04, 1 - damp * (t / seconds));
      lp += a * (Math.random() * 2 - 1 - lp);
      data[i] = lp * env;
    }
    // Tiếng dội sớm
    for (let k = 0; k < 9; k++) {
      const at = Math.floor(rate * (0.008 + Math.random() * 0.075));
      if (at < len) data[at] += (Math.random() > 0.5 ? 1 : -1) * early * (1 - k / 10);
    }
    buf.copyToChannel(data, ch);
  }
  return buf;
}

// The tail of a room, up to 200 000 samples a side. Made in short slices: in one go it holds the JS thread for a few
// hundred ms. The last few sizes are kept. It ends at −45 dB, where it can no longer be heard under the song
const roomBufs = new Map<number, Buf>();
let roomBufCtx: Ctx | null = null;
async function roomImpulse(c: Ctx, sec: number): Promise<Buf | null> {
  if (roomBufCtx !== c) {
    roomBufs.clear();
    roomBufCtx = c;
  }
  const hit = roomBufs.get(sec);
  if (hit) return hit;
  try {
    const sr = c.sampleRate;
    const len = Math.floor(sr * sec * 0.75);
    const buf = c.createBuffer(2, len, sr);
    const SLICE = 6000;
    for (let ch = 0; ch < 2; ch++) {
      const data = new Float32Array(len);
      let lp = 0;
      for (let from = 0; from < len; from += SLICE) {
        const to = Math.min(len, from + SLICE);
        for (let i = from; i < to; i++) {
          const t = i / sr / sec;
          const bright = t < 0.96 ? 1 - 0.92 * t : 0.1;
          lp += bright * (Math.random() * 2 - 1 - lp);
          data[i] = lp * Math.exp(-6.9 * t) * (i > len * 0.9 ? (len - i) / (len * 0.1) : 1);
        }
        await new Promise((ok) => setTimeout(ok, 0));
      }
      // the first echoes off the walls: later in a bigger room
      const wall = 0.03 + 0.02 * sec;
      for (let k = 0; k < 9; k++) data[Math.floor(sr * (0.006 + Math.random() * wall))] += (Math.random() > 0.5 ? 1 : -1) * 0.35 * (1 - k / 10);
      buf.copyToChannel(data, ch);
    }
    roomBufs.set(sec, buf);
    if (roomBufs.size > 4) roomBufs.delete(roomBufs.keys().next().value as number);
    return buf;
  } catch (e) {
    flog(`reverb: no room made: ${String(e)} · src/player/fxEngine.ts (roomImpulse)`);
    return null;
  }
}

function buildChain(c: Ctx, m: FxMode, reverb: boolean, startGain = 1) {
  // Mỗi chuỗi có cổng vào / ra riêng: hai chuỗi chạy chồng lên nhau được trong lúc chuyển chế độ (morph)
  const entry = c.createGain();
  const exit = c.createGain();
  exit.gain.value = startGain;
  feed!.connect(entry);
  exit.connect(master!);
  let inp: Node = entry;
  const out = exit;
  const nodes: { disconnect: () => void }[] = [];
  const sources: { stop: (when?: number) => void }[] = [];
  const keep = <T extends { disconnect: () => void }>(n: T) => (nodes.push(n), n);

  // Slowed + reverb: tầng vang dài, ấm (đuôi vang tối) đặt trước chế độ âm thanh
  if (reverb) {
    // song ─┬─ dry ───────────────────────────────────────┬─ bass ─→ the mode
    //       └─ delay → room (convolver) → dark → no bass → wet ─┘
    // The tail has no bass of its own (that is what makes a reverb muddy); the weight of a big room comes from "bass"
    const stage = keep(c.createGain());
    const dry = keep(c.createGain());
    const pre = keep(c.createDelay(0.2));
    const tone = keep(c.createBiquadFilter());
    tone.type = 'lowpass';
    const thin = keep(c.createBiquadFilter());
    thin.type = 'highpass';
    thin.frequency.value = 170;
    const wet = keep(c.createGain());
    const bass = keep(c.createBiquadFilter());
    bass.type = 'lowshelf';
    bass.frequency.value = 110;
    entry.connect(dry);
    dry.connect(stage);
    entry.connect(pre);
    tone.connect(thin);
    thin.connect(wet);
    wet.connect(stage);
    stage.connect(bass);
    const levels = (): [{ value: number; setTargetAtTime?: (v: number, t: number, k: number) => unknown }, number][] => {
      const a = room.size;
      return [
        // the tail adds to the song's peaks, so both come down as the room grows (measured on loud masters)
        [dry.gain, (0.9 - 0.36 * a) * (1 - 0.2 * a)],
        [wet.gain, (0.6 + 0.9 * a) * (1 - 0.2 * a)],
        [pre.delayTime, 0.012 + 0.036 * a],
        [tone.frequency, 7600 - 2800 * a],
        [bass.gain, 2 * a * a],
      ];
    };
    for (const [p, v] of levels()) p.value = v;
    let cur: { verb: ReturnType<Ctx['createConvolver']>; gain: Node; sec: number } | null = null;
    let gone = false;
    // The tail's length is in the convolver's buffer, so a new length is a new convolver, faded in over the old one
    const tail = async () => {
      const sec = Math.round(roomSeconds(room.size) * 10) / 10;
      if (cur?.sec === sec) return;
      const buf = await roomImpulse(c, sec);
      if (!buf || gone || sec !== Math.round(roomSeconds(room.size) * 10) / 10 || cur?.sec === sec) return;
      const verb = keep(c.createConvolver());
      verb.buffer = buf;
      const gain = keep(c.createGain());
      pre.connect(verb);
      verb.connect(gain);
      gain.connect(tone);
      const t = c.currentTime;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(1, t + 0.5);
      const old = cur;
      cur = { verb, gain, sec };
      if (!old) return;
      old.gain.gain.cancelScheduledValues(t);
      old.gain.gain.setValueAtTime(old.gain.gain.value, t);
      old.gain.gain.linearRampToValueAtTime(0, t + 0.5);
      setTimeout(() => {
        try {
          old.verb.disconnect();
          old.gain.disconnect();
        } catch {}
      }, 700);
    };
    const apply = (rest: boolean) => {
      const t = c.currentTime;
      for (const [p, v] of levels()) {
        try {
          if (p.setTargetAtTime) p.setTargetAtTime(v, t, 0.06);
          else p.value = v;
        } catch {
          p.value = v;
        }
      }
      if (rest) tail();
    };
    roomApply = apply;
    sources.push({
      stop: () => {
        gone = true;
        if (roomApply === apply) roomApply = null;
      },
    });
    tail();
    inp = bass;
  }

  if (m === '8d') {
    // Tiếng chạy vòng quanh đầu (khoảng 9 giây một vòng):
    //  - trái ↔ phải: StereoPanner lắc theo sóng sin
    //  - lúc vòng ra sau đầu: chuyển dần sang một nhánh đã lọc bớt tiếng cao (đục, nhỏ hơn), theo sóng cos (lệch 1/4 vòng).
    //    Bộ lọc đứng yên, chỉ đổi âm lượng giữa hai nhánh. (Bản trước kéo tần số bộ lọc liên tục → tiếng bị rè)
    //  - thêm chút vang phòng nhỏ cho có không gian
    //  - tổng âm lượng luôn dưới mức tối đa một khoảng (không bị vỡ tiếng ở đoạn nhạc to)
    const RATE = 1 / 9;
    const pan = keep(c.createStereoPanner());
    const sin = c.createOscillator();
    sin.frequency.value = RATE;
    const panDepth = keep(c.createGain());
    // Lan dần ra hai bên tai: độ xoay tăng từ 0 lên hết trong ~2,5 giây
    panDepth.gain.setValueAtTime(0, c.currentTime);
    panDepth.gain.linearRampToValueAtTime(0.9, c.currentTime + 2.5);
    sin.connect(panDepth);
    panDepth.connect(pan.pan);

    // Nhánh trước mặt (trong) và nhánh sau đầu (đục)
    const front = keep(c.createGain());
    const back = keep(c.createGain());
    const lp = keep(c.createBiquadFilter());
    lp.type = 'lowpass';
    lp.frequency.value = 3800;
    lp.Q.value = 0.6;
    front.gain.value = 0.42; // 0.42 ± 0.4 → 0.82 (trước) .. 0.02 (sau)
    back.gain.value = 0.32; // 0.32 ∓ 0.3 → 0.02 (trước) .. 0.62 (sau)
    const cos = c.createOscillator();
    cos.setPeriodicWave(c.createPeriodicWave(new Float32Array([0, 1]), new Float32Array([0, 0])));
    cos.frequency.value = RATE;
    const fDepth = keep(c.createGain());
    fDepth.gain.value = 0.4;
    const bDepth = keep(c.createGain());
    bDepth.gain.value = -0.3;
    cos.connect(fDepth);
    fDepth.connect(front.gain);
    cos.connect(bDepth);
    bDepth.connect(back.gain);
    keep(sin);
    keep(cos);
    sources.push(sin, cos);
    sin.start();
    cos.start();

    const mixBus = keep(c.createGain());
    mixBus.gain.value = 1;
    inp.connect(pan);
    pan.connect(front);
    pan.connect(lp);
    lp.connect(back);
    front.connect(mixBus);
    back.connect(mixBus);
    mixBus.connect(out);

    const room = keep(c.createConvolver());
    room.buffer = impulse(c, 0.8, 0.3, 0.75);
    const wet = keep(c.createGain());
    wet.gain.value = 0.12;
    mixBus.connect(room);
    room.connect(wet);
    wet.connect(out);
  } else if (m === 'hall') {
    // Concert hall: the singer close in front, the band behind, in a room.
    // A phone cannot pull a voice out of a finished recording, so this works on where things sit in the stereo picture:
    //   middle (what both ears get alike, usually the voice) above 160 Hz  → "voice": louder, a little presence
    //   middle below 160 Hz (bass, kick) + the sides (most instruments)    → "music": quieter, a little duller (far away),
    //                                                                         a little narrower (a stage in front)
    //   room: early echoes and a 2.1 s tail, fed mostly by the music and only lightly by the voice (dry voice = close)
    // Songs recorded in mono, or with drums and bass in the middle too, separate less.
    const g = (v: number) => {
      const n = keep(c.createGain());
      n.gain.value = v;
      return n;
    };
    const bq = (type: 'lowpass' | 'highpass' | 'peaking' | 'highshelf', f: number, q = 0.7071, db = 0) => {
      const n = keep(c.createBiquadFilter());
      n.type = type;
      n.frequency.value = f;
      n.Q.value = q;
      n.gain.value = db;
      return n;
    };
    const split = keep(c.createChannelSplitter(2));
    inp.connect(split);
    const mid = g(1); // (L + R) / 2
    const side = g(1); // (L − R) / 2
    const lM = g(0.5);
    const rM = g(0.5);
    const lS = g(0.5);
    const rS = g(-0.5);
    split.connect(lM, 0);
    split.connect(lS, 0);
    split.connect(rM, 1);
    split.connect(rS, 1);
    lM.connect(mid);
    rM.connect(mid);
    lS.connect(side);
    rS.connect(side);
    // the middle, cut in two at 160 Hz (two filters each way: the two halves add back up flat)
    const XO = 160;
    const hp1 = bq('highpass', XO);
    const hp2 = bq('highpass', XO);
    const presence = bq('peaking', 2800, 0.9, 2.5);
    const voiceG = g(1);
    mid.connect(hp1);
    hp1.connect(hp2);
    hp2.connect(presence);
    presence.connect(voiceG);
    const lp1 = bq('lowpass', XO);
    const lp2 = bq('lowpass', XO);
    const lowG = g(1);
    mid.connect(lp1);
    lp1.connect(lp2);
    lp2.connect(lowG);
    const far = bq('highshelf', 6000, 0.7071, -3);
    const sideG = g(1);
    const sideNeg = g(-1);
    side.connect(far);
    far.connect(sideG);
    sideG.connect(sideNeg);
    // back to left / right: L = middle + side, R = middle − side
    const merge = keep(c.createChannelMerger(2));
    voiceG.connect(merge, 0, 0);
    lowG.connect(merge, 0, 0);
    sideG.connect(merge, 0, 0);
    voiceG.connect(merge, 0, 1);
    lowG.connect(merge, 0, 1);
    sideNeg.connect(merge, 0, 1);
    const dry = g(0.8);
    merge.connect(dry);
    dry.connect(out);
    // the room
    const vSend = g(0.4);
    voiceG.connect(vSend);
    const send = keep(c.createChannelMerger(2));
    vSend.connect(send, 0, 0);
    sideG.connect(send, 0, 0);
    vSend.connect(send, 0, 1);
    sideNeg.connect(send, 0, 1);
    const pre = keep(c.createDelay(0.2));
    pre.delayTime.value = 0.022;
    const room = keep(c.createConvolver());
    room.buffer = impulse(c, 2.1, 0.7, 0.9);
    const tone = bq('lowpass', 6200);
    const wet = g(0.3);
    send.connect(pre);
    pre.connect(room);
    room.connect(tone);
    tone.connect(wet);
    wet.connect(out);

    const dB = (x: number) => Math.pow(10, x / 20);
    const set = () => {
      const vg = dB(-4 + 10 * hall.voice); // −4 … +6 dB
      const mg = dB(-12 + 14 * hall.music); // −12 … +2 dB
      const t = c.currentTime;
      const to = (n: Node, v: number) => {
        try {
          n.gain.setTargetAtTime(v, t, 0.04);
        } catch {
          n.gain.value = v;
        }
      };
      to(voiceG, vg);
      to(lowG, mg);
      to(sideG, mg * 0.85);
      to(wet, 0.9 * hall.reverb);
      to(dry, 0.85 / Math.max(1, vg, mg)); // a boosted voice must not push loud passages into clipping
    };
    {
      // start at the picked levels (no glide from 1)
      const vg = dB(-4 + 10 * hall.voice);
      const mg = dB(-12 + 14 * hall.music);
      voiceG.gain.value = vg;
      lowG.gain.value = mg;
      sideG.gain.value = mg * 0.85;
      wet.gain.value = 0.9 * hall.reverb;
      dry.gain.value = 0.85 / Math.max(1, vg, mg);
    }
    hallApply = set;
  } else if (m === 'water') {
    // Underwater: water swallows the high notes, more the deeper you go. Two soft low-pass filters in a row take them off;
    // a slow, small swell of loudness (one wave every 6 s) and a short dark room give the feeling of being inside it.
    // The filters stand still while the music plays and only glide when the depth is changed (a filter that is moved all
    // the time crackles, as the first 8D did).
    const lp1 = keep(c.createBiquadFilter());
    const lp2 = keep(c.createBiquadFilter());
    for (const f of [lp1, lp2]) f.type = 'lowpass';
    lp1.Q.value = 0.9; // a faint ring at the edge: the hollow sound of water
    lp2.Q.value = 0.55;
    const body = keep(c.createBiquadFilter()); // the ears hear mostly this region under water
    body.type = 'peaking';
    body.frequency.value = 220;
    body.Q.value = 0.8;
    const swell = keep(c.createGain());
    const osc = keep(c.createOscillator());
    osc.frequency.value = 1 / 6;
    const oscDepth = keep(c.createGain());
    osc.connect(oscDepth);
    oscDepth.connect(swell.gain);
    sources.push(osc);
    osc.start();
    inp.connect(lp1);
    lp1.connect(lp2);
    lp2.connect(body);
    body.connect(swell);
    swell.connect(out);
    const room = keep(c.createConvolver());
    room.buffer = impulse(c, 0.8, 0.3, 0.75); // the one 8D uses: already made, no wait
    const wet = keep(c.createGain());
    swell.connect(room);
    room.connect(wet);
    wet.connect(out);
    const now = (): [{ value: number; setTargetAtTime?: (v: number, t: number, k: number) => unknown }, number][] => {
      const f = 2600 * Math.pow(260 / 2600, depth); // 2.6 kHz at the surface … 260 Hz at the bottom
      return [
        [lp1.frequency, f],
        [lp2.frequency, f * 1.6],
        [body.gain, 1 + 3 * depth],
        // Taking the highs off a loud master makes its peaks taller, not lower, and the bass lift adds to that: measured
        // up to 1.6 at the surface and 2.3 at the bottom, so the level comes down with the depth
        [swell.gain, 0.57 - 0.19 * depth],
        [oscDepth.gain, 0.02 + 0.02 * depth],
        [wet.gain, 0.1 + 0.16 * depth],
      ];
    };
    for (const [p, v] of now()) p.value = v;
    waterApply = () => {
      const t = c.currentTime;
      for (const [p, v] of now()) {
        try {
          if (p.setTargetAtTime) p.setTargetAtTime(v, t, 0.06);
          else p.value = v;
        } catch {
          p.value = v;
        }
      }
    };
  } else {
    inp.connect(out);
  }

  return {
    key: `${m}|${reverb ? 'reverb' : ''}`,
    exit,
    stop: () => {
      sources.forEach((s) => {
        try {
          s.stop();
        } catch {}
      });
      try {
        (feed as any)?.disconnect(entry);
      } catch {}
      [entry, exit, inp].forEach((n) => {
        try {
          n.disconnect();
        } catch {}
      });
      nodes.forEach((n) => {
        try {
          n.disconnect();
        } catch {}
      });
    },
  };
}

// mix: 0 = tiếng ra từ trình phát chính, 1 = tiếng ra từ bộ hiệu ứng. Chuyển dần cho khỏi giật
let mix = 0;
let mixTimer: ReturnType<typeof setInterval> | null = null;
function setMix(target: number, seconds = 0.35) {
  const c = ctx;
  const vol = audio().getUserVolume() * audio().getSleepFade();
  if (c && master) {
    const now = c.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(vol * target, now + Math.max(0.01, seconds));
  }
  // Trình phát chính: đổi âm lượng theo từng bước nhỏ cùng lúc
  if (mixTimer) clearInterval(mixTimer);
  const from = mix;
  const steps = Math.max(1, Math.round(seconds / 0.04));
  let k = 0;
  mix = target;
  if (steps === 1) {
    audio().setFxMix(target);
    return;
  }
  mixTimer = setInterval(() => {
    k++;
    audio().setFxMix(from + ((target - from) * k) / steps);
    if (k >= steps && mixTimer) {
      clearInterval(mixTimer);
      mixTimer = null;
    }
  }, 40);
}

// ---------- Nhỏ xuống - to lên khi đổi chế độ ----------
let duck = 1;
let duckTimer: ReturnType<typeof setInterval> | null = null;
let transTok = 0;
let quickSwell = false; // ... with the short dip (a speed change), not the slow swell of 8D
const QUICK: [number, number] = [0.12, 0.4];
let swellNext = false; // bộ hiệu ứng sẵn sàng lần tới thì chuyển sang bằng kiểu nhỏ xuống - to lên
let wantMix = 0;

// Hạ / nâng âm lượng chung của cả hai đường tiếng (trình phát chính và bộ hiệu ứng) tới target trong seconds giây
function rampDuck(target: number, seconds: number): Promise<void> {
  if (duckTimer) clearInterval(duckTimer);
  duckTimer = null;
  const c = ctx;
  if (c && duckNode) {
    const now = c.currentTime;
    duckNode.gain.cancelScheduledValues(now);
    duckNode.gain.setValueAtTime(duck, now);
    duckNode.gain.linearRampToValueAtTime(target, now + seconds);
  }
  const from = duck;
  const steps = Math.max(1, Math.round(seconds / 0.04));
  let k = 0;
  return new Promise((resolve) => {
    duckTimer = setInterval(() => {
      k++;
      // to lên theo đường cong êm (chậm dần ở cuối), nhỏ xuống thì đều
      const x = k / steps;
      const e = target > from ? 1 - (1 - x) * (1 - x) : x;
      duck = from + (target - from) * e;
      audio().setDuck(duck);
      if (k >= steps) {
        if (duckTimer) clearInterval(duckTimer);
        duckTimer = null;
        duck = target;
        audio().setDuck(target);
        resolve();
      }
    }, 40);
  });
}

// Nhỏ xuống còn ~30% trong 0,3s → làm thay đổi (đổi chuỗi hiệu ứng / chuyển đường tiếng) → to dần lên trong 1,5s
// times: how long it goes down and up, in seconds
async function transition(change: () => void, [down, up]: [number, number] = [0.3, 1.5]) {
  const tok = ++transTok;
  await rampDuck(0.3, down);
  if (tok !== transTok) return;
  change();
  await rampDuck(1, up);
}

// ---------- Bám theo trình phát chính ----------
// Nguồn phát của bộ hiệu ứng. Ưu tiên ĐỌC DẦN file (giải mã từng đoạn khi phát, như thẻ <audio>): chỉ tốn vài MB.
// Trước đây giải mã cả bài vào bộ nhớ (~80-100MB một bài): chạy nền lâu, iPhone thấy app tốn RAM nên tắt luôn app
// → mất nhạc, mất cả trình phát trên Dynamic Island. Máy không đọc dần được định dạng này thì mới giải mã cả bài như cũ
interface FxSource {
  id: string;
  rate: number; // tốc độ nguồn đang chạy
  gain: Node; // âm lượng riêng của nguồn (để hoà hai nguồn khi crossfade)
  setRate(r: number): boolean; // đổi tốc độ ngay khi đang phát; false = không đổi được
  playing: boolean;
  pos(): number; // vị trí đang phát trong bài (giây)
  ended(): boolean; // đã phát tới cuối file (nguồn đọc dần hết file thì không tua / phát lại được nữa, phải mở lại)
  play(at: number): void; // phát từ vị trí at
  pause(): void;
  close(): void;
}

function streamSource(c: Ctx, id: string, uri: string): FxSource | null {
  const A = lib();
  if (!A || !input) return null;
  let path = uri.replace(/^file:\/\//, '');
  try {
    path = decodeURI(path);
  } catch {}
  const r = liveRate;
  const node: any = (c as any).context?.createFileSource?.({ source: path, loop: false, volume: 1, playbackRate: r, preservesPitch: false });
  if (!node) return null;
  // Đưa nguồn vào chuỗi hiệu ứng (không thì thư viện tự nối thẳng ra loa)
  const media = new A.MediaElementAudioSourceNode(c as any, { mediaElement: { getFileSourceNode: () => node } as any });
  const g = c.createGain();
  media.connect(g);
  g.connect(input);
  const src: FxSource = {
    id,
    rate: r,
    gain: g,
    setRate(v) {
      try {
        node.playbackRate = v;
        return Math.abs((node.playbackRate ?? v) - v) < 0.01;
      } catch {
        return false;
      }
    },
    playing: false,
    pos: () => (typeof node.currentTime === 'number' ? node.currentTime : -1),
    ended: () => typeof node.duration === 'number' && node.duration > 0 && node.currentTime >= node.duration - 0.3,
    play(at) {
      // tua tới sát / quá cuối file thì thôi (nguồn đọc dần có thể kẹt xoay vòng ở cuối file)
      if (typeof node.duration === 'number' && node.duration > 0 && at >= node.duration - 0.5) return;
      try {
        node.seekToTime(Math.max(0, at));
        node.start(c.currentTime);
        (c as any).markRunningOnSourceStart?.();
        src.playing = true;
      } catch (e) {
        console.warn('[fx] play', e);
      }
    },
    pause() {
      try {
        node.pause();
      } catch {}
      src.playing = false;
    },
    close() {
      src.pause();
      try {
        media.disconnect();
      } catch {}
      try {
        g.disconnect();
      } catch {}
      try {
        node.onended = '0';
        node.disconnect(undefined);
      } catch {}
      bury(node, media, g);
    },
  };
  return src;
}

// Sentry REACT-NATIVE-A: when Hermes garbage-collects a closed source, react-native-audio-api tears the
// node down on the GC thread while the audio graph is still running and crashes (EXC_BAD_ACCESS in
// AudioFileSourceNode::releaseMediaElementSource). Keep closed sources referenced for a while so they are
// not collected right after a track change; only the oldest ones are released.
// 23/12: the cause is fixed in patches/react-native-audio-api (the media node now keeps its file source alive). This
// stays for apps installed before that patch.
const graveyard: unknown[][] = [];
const GRAVEYARD_MAX = 30;
function bury(...objs: unknown[]) {
  graveyard.push(objs);
  if (graveyard.length > GRAVEYARD_MAX) graveyard.shift();
}

// Dự phòng: giải mã cả bài vào bộ nhớ (cách cũ)
async function bufferSource(c: Ctx, id: string, uri: string): Promise<FxSource> {
  const A = lib()!;
  const buffer: Buf = await A.decodeAudioData(uri);
  const r = liveRate;
  const g = c.createGain();
  g.connect(input!);
  let node: Src | null = null;
  let start = 0; // ctx.currentTime lúc bắt đầu
  let offset = 0; // vị trí trong bài lúc đó
  const stopNode = () => {
    if (!node) return;
    try {
      node.stop();
    } catch {}
    try {
      node.disconnect();
    } catch {}
    node = null;
  };
  const src: FxSource = {
    id,
    rate: r,
    gain: g,
    setRate: () => false, // nguồn giải mã cả bài: đổi tốc độ bằng cách mở lại (crossfade)
    playing: false,
    pos: () => (node ? offset + (c.currentTime - start) * r : -1),
    ended: () => !!node && offset + (c.currentTime - start) * r >= buffer.duration - 0.3,
    play(at) {
      stopNode();
      if (!input || at >= buffer.duration - 0.05) return;
      const n = c.createBufferSource();
      n.buffer = buffer;
      n.playbackRate.value = r; // đổi cả tốc độ lẫn cao độ
      n.connect(g);
      const when = c.currentTime + 0.03;
      n.start(when, Math.max(0, at + 0.03 * r));
      node = n;
      start = when;
      offset = Math.max(0, at + 0.03 * r);
      src.playing = true;
    },
    pause() {
      stopNode();
      src.playing = false;
    },
    close() {
      stopNode();
      try {
        g.disconnect();
      } catch {}
    },
  };
  return src;
}

let curId: string | null = null; // bài trình phát chính đang phát
let source: FxSource | null = null; // nguồn đã sẵn sàng (đúng bài curId thì mới dùng)
let loadToken = 0;
let failedId: string | null = null;
let driftCount = 0;
let stuck = { p: -1, at: 0 }; // vị trí nguồn hiệu ứng lần cuối còn nhích
let deadSince = 0;
let lastLog = 0; // lúc bộ âm thanh bắt đầu không chạy (0 = đang chạy bình thường)
let last = { playing: false, time: 0, at: 0 };
let lastSeekAt = 0;
let lastLagLog = 0; // lần báo gần nhất của trình phát chính
// Nguồn hiệu ứng đã thật sự chạy chưa (vị trí nhích lên đều, không phải nhảy do tua). Chưa chạy thì KHÔNG chuyển tiếng sang
// bộ hiệu ứng: trước đây (log 13/11 03:36) bấm phát lúc app đang chuyển xuống nền, nguồn mới mở đứng im ở 0s mà tiếng vẫn bị
// chuyển sang nó → im lặng ~10 giây cho tới khi mở lại nguồn quá 4 lần mới trả tiếng về trình phát chính
let prog: { src: FxSource | null; p: number; ok: boolean } = { src: null, p: -1, ok: false };

// Vị trí trong bài lúc này theo trình phát chính (đang đổi tốc độ thì thời gian trong bài chạy nhanh / chậm hơn đồng hồ)
const expected = () => (last.playing ? last.time + ((Date.now() - last.at) / 1000) * liveRate : last.time);

// ---------- Next song while a mode is on ----------
// The effects need a moment to open the next song. The main player used to be let through meanwhile, so every song began
// with about a second of plain, louder sound (Tyson 23/12, Underwater). Now the main player stays silent and the effects
// come in as soon as they run; only when they take longer than HOLD_MS is the plain sound let through.
// The equalizer alone does not need this: the plain sound is close to it
const HOLD_MS = 1200;
let holdId: string | null = null;
let holdTill = 0; // 0 = the song has not started to play yet
let holdTimer: ReturnType<typeof setInterval> | null = null;
function hold(id: string | null) {
  if (!id || wantMix !== 1 || (mode === 'off' && speed === 1 && !reverb)) return;
  holdId = id;
  holdTill = 0;
  if (holdTimer) clearInterval(holdTimer);
  // the main player reports only every 0.5 s: look more often until the effects run
  let looks = 0;
  holdTimer = setInterval(() => {
    if (!holdId || !engineOn()) endHold();
    else if (++looks > 50) {
      if (holdTimer) clearInterval(holdTimer); // paused or still loading: the regular reports go on from here
      holdTimer = null;
    } else if (holdId === curId && last.playing) sync();
  }, 100);
}
function endHold() {
  holdId = null;
  if (holdTimer) clearInterval(holdTimer);
  holdTimer = null;
}
function holding(): boolean {
  if (!holdId || holdId !== curId) return false;
  if (!last.playing) return true;
  if (!holdTill) holdTill = Date.now() + HOLD_MS;
  if (Date.now() < holdTill) return true;
  flog(`next song: effects not ready after ${HOLD_MS} ms, plain sound until they are · src/player/fxEngine.ts (hold)`);
  endHold();
  return false;
}

function dropSource() {
  source?.close();
  source = null;
}

let loadingId: string | null = null; // song whose source is being opened (spam taps must not restart it)
let loadingTok = -1; // its load token: a newer load or a cancel (loadToken++) makes the guard lapse by itself
async function loadTrack(id: string) {
  const token = ++loadToken;
  const c = context();
  if (!c) return;
  loadingId = id;
  loadingTok = token;
  try {
    const uri = await fileFor(id);
    if (token !== loadToken) return;
    let s: FxSource | null = null;
    try {
      s = streamSource(c, id, uri);
    } catch (e) {
      console.warn('[fx] stream', e);
      flog(`stream lỗi: ${String(e)}`);
    }
    flog(`mở bài ${id} bằng ${s ? 'stream' : 'buffer'}`);
    if (!s) {
      // Giải mã cả bài vào RAM chỉ dùng cho bài ngắn, khi app đang mở. Bài dài (mix 1-2 tiếng) mà giải mã cả bài thì
      // tốn hàng GB RAM và chặn luồng JS cả phút → iOS tắt app (cpu_resource_fatal). Không được thì nghe tiếng thường
      const dur = lastDuration;
      if (AppState.currentState !== 'active' || !(dur > 0) || dur > 600) {
        throw new Error(`không giải mã cả bài (${AppState.currentState}, dài ${Math.round(dur)}s)`);
      }
      flushLog();
      s = await bufferSource(c, id, uri);
    }
    if (token !== loadToken) {
      s.close();
      return;
    }
    dropSource();
    source = s;
    sync(true);
  } catch (e) {
    if (token !== loadToken) return;
    console.warn('[fx] không dựng được bài', id, e);
    flog(`không dựng được bài ${id}: ${String(e)}`);
    if (failedId !== id) showToast('fx.trackFail');
    failedId = id;
    endHold();
    if (Math.abs(liveRate - rate()) > 0.001) settleRate();
  } finally {
    if (loadingTok === token) loadingId = null;
  }
}

let morphUntil = 0; // a morph between two chains runs until then
let morphTimer: ReturnType<typeof setTimeout> | null = null;

// Đặt lại toàn bộ theo chế độ hiện tại
// instant: đổi ngay (không morph)
function applyMode(instant = false) {
  if (!engineOn()) {
    wantMix = 0;
    setMix(0, instant ? 0.05 : 0.35);
    const c = ctx;
    setTimeout(() => {
      if (engineOn()) return;
      dropSource();
      chain?.stop();
      chain = null;
      loadToken++;
      c?.suspend().catch(() => {});
    }, 450);
    return;
  }
  const c = context();
  if (!c) return;
  let morphed = false;
  if (chain?.key !== chainKey() && Date.now() < morphUntil) {
    // A morph is still running: never stack a third chain on it (its gain would jump mid-ramp → a click).
    // Come back when it ends; whatever is picked by then is what gets built
    if (!morphTimer) {
      morphTimer = setTimeout(() => {
        morphTimer = null;
        if (engineOn()) applyMode();
      }, morphUntil - Date.now() + 30);
    }
  } else if (chain?.key !== chainKey()) {
    const old = chain;
    const live = !!old && mix > 0.5 && !!source && source.id === curId && last.playing && !instant;
    if (old && live) {
      // Morph: chuỗi cũ tan dần, chuỗi mới hiện dần (~1,2s). 8D lan dần ra hai tai, đuôi vang cũ nhỏ dần chứ không bị cắt
      const MORPH = 1.2;
      const nw = buildChain(c, mode, reverbOn(), 0);
      const t0 = c.currentTime;
      old.exit.gain.cancelScheduledValues(t0);
      old.exit.gain.setValueAtTime(old.exit.gain.value, t0);
      old.exit.gain.linearRampToValueAtTime(0, t0 + MORPH);
      nw.exit.gain.setValueAtTime(0, t0);
      nw.exit.gain.linearRampToValueAtTime(1, t0 + MORPH);
      chain = nw;
      morphUntil = Date.now() + MORPH * 1000;
      flog(`morph ${old.key} → ${nw.key}`);
      morphed = true;
      setTimeout(() => old.stop(), MORPH * 1000 + 300);
    } else {
      old?.stop();
      chain = buildChain(c, mode, reverbOn());
    }
  }
  if (curId && source?.id !== curId && !(loadingId === curId && loadingTok === loadToken)) loadTrack(curId);
  // A morph keeps the same source playing and only crossfades two chains, so the source must not be restarted here:
  // the forced re-seek (log: "tua lại: lệch 0.03s" right after every morph) cut the waveform and crackled for a moment
  // each time 8D was switched (Tyson 20/12). A real drift is still caught by the regular 0.5 s sync
  sync(!morphed);
}

// Mở lại nguồn của bài đang phát (tiếng tạm về trình phát chính trong lúc mở)
// Giới hạn mở lại nguồn: quá 4 lần / phút cho cùng một bài thì thôi, nghe tiếng thường (tránh vòng lặp mở lại tốn CPU)
let reopenLog: number[] = [];
let reopenFor: string | null = null;
let deadOpens = 0; // sources in a row for this song that never moved at all
function reopen() {
  const now = Date.now();
  if (reopenFor !== curId) {
    reopenFor = curId;
    reopenLog = [];
    deadOpens = 0;
  }
  reopenLog = reopenLog.filter((t) => now - t < 60000);
  reopenLog.push(now);
  // A source that never played a single frame twice in a row will not start on a third try either: give up sooner
  deadOpens = source && prog.src === source && !prog.ok ? deadOpens + 1 : 0;
  if ((reopenLog.length > 4 || deadOpens >= 2) && curId) {
    flog(deadOpens >= 2 ? 'nguồn hiệu ứng không chạy được (2 lần liền đứng im ở đầu) → tạm nghe tiếng thường cho bài này' : 'mở lại nguồn quá nhiều lần → tạm nghe tiếng thường cho bài này');
    flushLog();
    failedId = curId;
    loadToken++;
    dropSource();
    if (Math.abs(liveRate - rate()) > 0.001) settleRate();
    if (wantMix !== 0) {
      wantMix = 0;
      setMix(0, 0.2);
    }
    return;
  }
  if (wantMix !== 0 && !holding()) {
    wantMix = 0;
    setMix(0, 0.15);
  }
  dropSource();
  if (curId) loadTrack(curId);
}

// Đồng bộ với trình phát chính. force: chạy lại ngay cả khi không lệch
function sync(force = false) {
  bgStats.sync++;
  if (!engineOn()) return;
  const c = ctx;
  if (!c || !chain) return;
  const src = source && source.id === curId ? source : null;
  if (!src) {
    // Bài mới chưa sẵn: tiếng trả về trình phát chính, nguồn cũ tắt
    if (source?.playing) source.pause();
    stuck = { p: -1, at: Date.now() };
    if (wantMix !== 0 && !holding()) {
      wantMix = 0;
      setMix(0, 0.15);
    }
    return;
  }
  if (!last.playing) {
    // Dừng: chỉ dừng nguồn, KHÔNG tắt bộ âm thanh (tắt rồi bật lại khi app đang chạy nền có thể không lên tiếng nữa)
    if (src.playing) src.pause();
    deadSince = 0;
    stuck = { p: -1, at: Date.now() };
    return;
  }
  // Bộ âm thanh không chạy (bị hệ thống dừng khi chạy nền, có cuộc gọi...): thử bật lại; quá 1,5 giây vẫn không chạy
  // thì trả tiếng về trình phát chính cho khỏi im lặng, chạy lại được thì tự chuyển về hiệu ứng
  if (c.state !== 'running') {
    c.resume().catch((e) => flog(`resume lỗi: ${String(e)}`));
    if (!deadSince) {
      deadSince = Date.now();
      flog(`ctx không chạy: ${c.state}`);
    }
    if (Date.now() - deadSince > 1500 && wantMix !== 0) {
      flog('→ trả tiếng về trình phát chính (ctx không chạy)');
      wantMix = 0;
      setMix(0, 0.2);
    }
    stuck = { p: -1, at: Date.now() };
    return;
  }
  deadSince = 0;
  // Vừa đổi tốc độ: nguồn đang mở với tốc độ cũ → mở lại với tốc độ mới
  if (gliding) return; // đang trượt tốc độ: đừng tua (thời gian hai bên đang đổi cùng nhịp)
  if (Math.abs(src.rate - liveRate) > 0.001) {
    flog(`nguồn đang ở ${src.rate}x, cần ${liveRate}x → crossfade`);
    src.rate = liveRate; // tránh gọi lại liên tục trong lúc chờ
    crossfadeSource();
    return;
  }
  const want = expected();
  const now = Date.now();
  // Nguồn đã phát hết file mà trình phát chính quay lại đầu bài (lặp lại bài, tua lùi sau khi hết...): nguồn đọc dần
  // không tua lại được nữa → mở lại nguồn từ file (đã có sẵn trong máy, rất nhanh). Lúc mở lại tiếng tạm về trình phát chính
  // Bài đã chạy tới cuối (trình phát chính đứng ở cuối bài, chờ sang bài sau): KHÔNG mở lại nguồn. File của nguồn thường dài hơn
  // số giây trình phát chính báo một chút (vd 261,4 so với 260,0) nên trước đây chỗ này tưởng là "quay lại đầu bài" → mở lại
  // nguồn rồi tua tới sát cuối file → luồng JS bận 100% gần một phút, iOS tắt app khi đang nghe nền (cpu_resource_fatal 13/11)
  const atEnd = lastDuration > 0 && want >= lastDuration - 2;
  if (atEnd && src.ended()) {
    if (src.playing) src.pause();
    return;
  }
  if (src.ended() && want < src.pos() - 1) {
    flog(`nguồn đã hết file (pos=${src.pos().toFixed(1)}) mà nhạc ở ${want.toFixed(1)}s → mở lại nguồn`);
    hold(curId); // the song starts over, or the player is already on the next one
    reopen();
    return;
  }
  const drift = Math.abs(src.pos() - want);
  // Lệch xa (tua, lặp lại bài) thì theo ngay; lệch ít thì phải lệch 2 lần liền mới theo (tránh giật vì số báo về bị trễ).
  // Lúc app chạy nền số báo về thưa và trễ hơn → chỉ theo khi lệch hẳn (tua từ màn hình khoá), tránh tua tới tua lui làm mất tiếng
  const bg = AppState.currentState !== 'active';
  driftCount = drift > (bg ? 2.5 : 0.35) ? driftCount + 1 : 0;
  // Vừa tua xong thì chờ ~0,6s cho nguồn kịp nhảy tới chỗ mới (trước đây hết bài quay lại đầu là tua liền 4 lần)
  const settling = now - lastSeekAt < 600;
  // Nguồn tụt lại phía sau (máy bận, thiếu dữ liệu → tiếng rè / giật): kể cả khi app ở nền, tụt quá 1,5s là kéo lên ngay
  const lag = want - src.pos();
  const hard = bg ? drift > 4 || lag > 1.5 : drift > 1.5;
  if (src.playing && lag > 0.6 && now - lastLagLog > 3000) {
    lastLagLog = now;
    // lệch vài chục giây ngay lúc mở bài = trình phát chính vừa nhảy tới chỗ nghe dở (không phải máy bận)
    flog(lag > 5 ? `nhạc vừa nhảy tới ${want.toFixed(1)}s (nghe tiếp chỗ cũ / tua) → nguồn hiệu ứng theo` : `nguồn chạy chậm hơn nhạc ${lag.toFixed(2)}s (máy bận / thiếu dữ liệu)`);
  }
  // The source was told to play but has not moved yet: seeking it again every tick does not help and blocks the JS
  // thread (iOS logs 27/11: stuck at 0.0 s, re-seeked every ~0.9 s for 13 s). Wait for the stuck check below instead
  const neverMoved = prog.src === src && !prog.ok;
  const reseekTooSoon = src.playing && neverMoved && now - lastSeekAt < 2500;
  if (!src.playing || force || ((hard || driftCount >= 2) && !settling && !reseekTooSoon)) {
    if (src.playing) flog(`tua lại: lệch ${drift.toFixed(2)}s`);
    driftCount = 0;
    lastSeekAt = now;
    src.play(want);
  }
  // Nguồn không nhích suốt 2,5 giây trong khi nhạc vẫn chạy (kể cả sau khi đã bảo nó phát / tua) → hỏng: mở lại nguồn.
  // (Bản trước mỗi lần tua lại là đặt lại mốc, nên nguồn kẹt cứng mà không bao giờ bị phát hiện)
  const p = src.pos();
  lookForHole(src, p, c.currentTime);
  if (prog.src !== src) prog = { src, p, ok: false };
  else {
    const dp = p - prog.p;
    if (dp > 0.02 && dp < 3) prog.ok = true;
    prog.p = p;
  }
  if (Math.abs(p - stuck.p) > 0.05) stuck = { p, at: now };
  else if (now - stuck.at > 2500) {
    flog(`nguồn đứng im ở ${p.toFixed(1)}s → mở lại nguồn`);
    stuck = { p, at: now };
    reopen();
    return;
  }
  if (now - lastLog > (bg ? 10000 : 2000)) { // app ở nền: ghi thưa hơn cho nhẹ máy
    lastLog = now;
    flog(`ctx=${c.state} t=${c.currentTime.toFixed(1)} pos=${p.toFixed(1)} want=${want.toFixed(1)} mix=${mix.toFixed(2)} duck=${duck.toFixed(2)} vol=${audio().getUserVolume().toFixed(2)} · ${audio().volumeDebug()}`);
  }
  if (holdId) {
    if (prog.ok) {
      endHold();
      swellNext = false; // already over
      quickSwell = false;
      catchUp();
    } else if (!holding()) {
      wantMix = 0;
      setMix(0, 0.15);
    }
  }
  if (wantMix !== 1 && !prog.ok) {
    // nguồn chưa chạy: tiếng vẫn ở trình phát chính (lần sau đồng bộ, nguồn nhích rồi mới chuyển)
    if (wantMix !== 0) {
      wantMix = 0;
      setMix(0, 0.15);
    }
    return;
  }
  if (wantMix !== 1) {
    flog('→ chuyển sang bộ hiệu ứng');
    wantMix = 1;
    if (swellNext) {
      // Vừa bật chế độ: nhỏ xuống, chuyển sang bộ hiệu ứng, to dần lên
      swellNext = false;
      const quick = quickSwell;
      quickSwell = false;
      transition(() => {
        setMix(1, 0.05);
        catchUp();
      }, quick ? QUICK : undefined);
    } else {
      setMix(1, 0.6); // sang bài mới: chuyển êm sang bộ hiệu ứng
      catchUp();
    }
  }
}

// The decoder did not keep up: the clock ran on but the song did not, so silence came out. Heard as a stutter, and until
// 23/12 nothing in the log said so. Measured over 2 s or more, as the position moves in steps
let holeAt = { src: null as FxSource | null, p: 0, t: 0, rate: 1, seek: 0 };
function lookForHole(src: FxSource, p: number, t: number) {
  if (holeAt.src !== src || holeAt.rate !== liveRate || holeAt.seek !== lastSeekAt || Date.now() - lastSeekAt < 1500) {
    holeAt = { src, p, t, rate: liveRate, seek: lastSeekAt };
    return;
  }
  if (t - holeAt.t < 2) return;
  const missing = t - holeAt.t - (p - holeAt.p) / liveRate;
  if (missing > 0.06) flog(`stutter: ${Math.round(missing * 1000)} ms of the song did not come out in the last ${(t - holeAt.t).toFixed(1)} s (decoder late) · src/player/fxEngine.ts (lookForHole)`);
  holeAt = { src, p, t, rate: liveRate, seek: lastSeekAt };
}

// The sound has just moved to the effects at the old speed (waitForSource): now the speed glides to the pick
function catchUp() {
  if (rateTimer) clearTimeout(rateTimer);
  rateTimer = null;
  if (engineOn() && !gliding && Math.abs(liveRate - rate()) > 0.001) setTimeout(() => engineOn() && !gliding && Math.abs(liveRate - rate()) > 0.001 && glideTo(rate()), 90);
}

// Gọi mỗi lần trình phát chính báo trạng thái (PlayerProvider)
let waitId: string | null = null; // bài đang chờ bấm phát mới mở
let lastDuration = 0; // độ dài bài đang phát (giây), theo trình phát chính
export function fxTick(id: string | null, playing: boolean, time: number, duration = 0) {
  last = { playing, time, at: Date.now() };
  if (duration > 0) lastDuration = duration;
  else if (id !== curId) lastDuration = 0;
  const changed = id !== curId;
  curId = id;
  if (!engineOn() || !fxSupported()) return;
  if (changed && id && source?.id !== id) hold(id);
  if (changed && id && source?.id !== id) dropSource(); // bỏ bài cũ trước khi mở bài mới
  // Chưa phát thì chưa mở file / dựng bộ hiệu ứng (vừa mở app mà đã mở stream → khựng ~1s lúc khởi động)
  // The first song after opening the app with a mode on: nothing has gone through the effects yet, so it used to start with
  // about a second of plain sound (Tyson's log 23/12 17:59:55). The main player is silenced before it starts, then as hold()
  if (changed && id && !chain && wantMix === 0 && mix === 0 && failedId !== id && (mode !== 'off' || speed !== 1 || reverb)) {
    wantMix = 1;
    setMix(1, 0.01);
    hold(id);
  }
  if (!playing && !chain) {
    if (id && source?.id !== id) waitId = id;
    return;
  }
  if (id && source?.id !== id && (changed || waitId === id)) {
    waitId = null;
    loadTrack(id);
  }
  if (!chain) applyMode();
  else sync();
}
