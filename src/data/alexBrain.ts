// What Alex is doing right now (08/12, Tyson): he follows the listener's day and taste.
//  - phase: the time of day, shaped by what the user does (onboarding job)
//      morning  5:00–8:00    "Good morning, <name>! Try [playlist]"
//      busy     8:00–11:30 and 13:30–17:00   "Working / studying? Here's some energy: [playlist]"
//      lunch    11:30–13:30  "Lunch break — [playlist]"
//      fun      17:00–22:00  "Time for some fun? [playlist]"
//      bed      22:00–24:00  drowsy eyes: "Still up? This helps you sleep: [playlist]"
//      asleep   0:00–5:00    eyes closed, snoring: "zzz… shh, keep it down"
//  - mood (his eyes): asleep / sleepy by the hour; otherwise by how much the user has listened in the last 3 days —
//    a lot = happy, almost nothing = sad, in between = normal
//  - the playlist: a YouTube Music playlist for the phase, steered by taste (a genre picked in onboarding, else the
//    most played artist of the last 30 days). Kept per day and phase so it does not change on every visit.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { getPlayCountSince, getTopArtists, kvGet, kvSet } from './db';
import { dayKey } from './streak';
import type { AlexMood } from './alex';
import { searchPlaylists, type Card } from '../music/ytmusic';
import { log } from './applog';
import { getCountry, queryFor, useCountry } from './country';

export type AlexPhase = 'morning' | 'busy' | 'lunch' | 'fun' | 'bed' | 'asleep';

export function phaseAt(d = new Date()): AlexPhase {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h < 5) return 'asleep';
  if (h < 8) return 'morning';
  if (h < 11.5) return 'busy';
  if (h < 13.5) return 'lunch';
  if (h < 17) return 'busy';
  if (h < 22) return 'fun';
  return 'bed';
}

const HAPPY_PLAYS = 15; // songs in the last 3 days
const SAD_PLAYS = 2;
let moodCache: { at: number; plays: number } | null = null;
export function moodAt(d = new Date()): AlexMood {
  const p = phaseAt(d);
  if (p === 'asleep') return 'asleep';
  if (p === 'bed') return 'sleepy';
  if (!moodCache || Date.now() - moodCache.at > 60_000) moodCache = { at: Date.now(), plays: getPlayCountSince(Date.now() - 3 * 86400000) };
  return moodCache.plays >= HAPPY_PLAYS ? 'happy' : moodCache.plays <= SAD_PLAYS ? 'sad' : 'open';
}

// ---- one clock for everyone who shows Alex: re-checks each minute and when the app comes back
let now = { phase: phaseAt(), mood: moodAt() };
const subs = new Set<() => void>();
let started = false;
function tick() {
  const next = { phase: phaseAt(), mood: moodAt() };
  if (next.phase === now.phase && next.mood === now.mood) return;
  now = next;
  subs.forEach((f) => f());
}
function start() {
  if (started) return;
  started = true;
  // app-lifetime, one of each
  setInterval(() => AppState.currentState === 'active' && tick(), 60_000);
  AppState.addEventListener('change', (s) => s === 'active' && tick());
}
export function useAlexNow() {
  return useSyncExternalStore(
    (f) => {
      start();
      subs.add(f);
      return () => subs.delete(f);
    },
    () => now
  );
}

// ---- the playlist he suggests
const isStudent = () => ['school', 'uni'].includes(kvGet<string>('onboard.job') ?? '');
// 09/12 (Tyson): the search follows the listener's country (data/country.ts). Vietnam keeps its Vietnamese searches;
// every other country searches in English with the country's name added, so the playlists come from there
// ("focus work music playlist Japan"). Countries where English is the everyday language get the plain English search.
const BASE_VI: Record<Exclude<AlexPhase, 'asleep'>, () => string> = {
  morning: () => 'playlist nhạc buổi sáng năng lượng',
  busy: () => (isStudent() ? 'playlist nhạc học bài tập trung' : 'playlist nhạc làm việc tập trung'),
  lunch: () => 'playlist nhạc chill nghỉ trưa',
  fun: () => 'playlist nhạc giải trí sôi động',
  bed: () => 'playlist nhạc dễ ngủ',
};
const BASE_EN: Record<Exclude<AlexPhase, 'asleep'>, () => string> = {
  morning: () => 'morning energy music playlist',
  busy: () => (isStudent() ? 'study focus music playlist' : 'focus work music playlist'),
  lunch: () => 'chill lunch break music playlist',
  fun: () => 'upbeat feel good music playlist',
  bed: () => 'sleep relaxing music playlist',
};
function baseFor(phase: Exclude<AlexPhase, 'asleep'>, country: string): string {
  return queryFor(country, BASE_VI[phase](), BASE_EN[phase]());
}
function taste(): string {
  const genres = kvGet<string[]>('zyx.favGenres') ?? [];
  if (genres.length) return genres[new Date().getDate() % genres.length]; // a different favourite each day
  return getTopArtists(30, 1)[0]?.artist ?? '';
}
const K_PICK = 'alex.pick'; // { day, phase, country, card }
const inflight = new Map<string, Promise<Card | null>>();
async function pickFor(phase: Exclude<AlexPhase, 'asleep'>): Promise<Card | null> {
  const day = dayKey();
  const country = getCountry();
  const saved = kvGet<{ day: string; phase: string; country?: string; card: Card }>(K_PICK);
  if (saved && saved.day === day && saved.phase === phase && (saved.country ?? '') === country) return saved.card;
  const key = `${day}:${phase}:${country}`;
  let p = inflight.get(key);
  if (!p) {
    p = (async () => {
      const base = baseFor(phase, country);
      const tt = taste();
      let list = tt ? await searchPlaylists(`${base} ${tt}`, country).catch(() => [] as Card[]) : [];
      if (!list.length) list = await searchPlaylists(base, country).catch(() => [] as Card[]);
      const card = list.find((c) => c.thumb) ?? list[0] ?? null;
      if (card) kvSet(K_PICK, { day, phase, country, card });
      log('ui', `alex: ${phase} → ${card ? card.title : 'no playlist'} (country: ${country || '?'}${tt ? `, taste: ${tt}` : ''})`);
      return card;
    })();
    inflight.set(key, p);
    p.finally(() => inflight.delete(key));
  }
  return p;
}

// What the bubble says: the phase, his mood, and the playlist once it is known (null while loading / when asleep)
export function useAlexSay(): { phase: AlexPhase; mood: AlexMood; card: Card | null } {
  const { phase, mood } = useAlexNow();
  const country = useCountry();
  const [card, setCard] = useState<Card | null>(() => {
    const s = kvGet<{ day: string; phase: string; country?: string; card: Card }>(K_PICK);
    return s && s.day === dayKey() && s.phase === phase && (s.country ?? '') === country ? s.card : null;
  });
  useEffect(() => {
    if (phase === 'asleep') return setCard(null);
    let alive = true;
    pickFor(phase).then((c) => alive && setCard(c));
    return () => {
      alive = false;
    };
  }, [phase, country]);
  return { phase, mood, card: phase === 'asleep' ? null : card };
}
