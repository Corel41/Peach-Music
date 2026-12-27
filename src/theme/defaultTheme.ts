import { Theme } from './types';
import { PRESETS } from './presets';

export const defaultTheme: Theme = {
  version: 1,
  name: 'Default Dark',
  language: 'en',
  preset: 'dark',
  accent: 'green', // buttons are green until the user picks another colour (Appearance)
  followSystem: true, // người dùng mới: theo sáng/tối của điện thoại
  background: { type: 'preset', color: PRESETS.dark.bg, uri: '', dim: 0.25 },
  colors: PRESETS.dark,
  // Mọi trường tuỳ chọn (?:) trong Theme đều phải có giá trị ở đây: merge() khi mở app chỉ giữ các trường có trong bản mặc định
  style: 'glass', // Apple Music: frosted glass + minimal player
  dot: { dark: false },
  minimal: { dark: false },
  cartoon: { bg: 'plain', dark: false, tone: 2, accent: 'purple' },
  material: { dark: false, accent: 'green' },
  pop: { theme: 'paper', followSystem: false, line: 'bold', shadow: 'short', shadowColor: 'ink', pattern: 'plain' },
  glass: { blur: 20, material: 'frosted', neon: '', lens: true }, // Apple Music: frosted glass, iOS-style on dock/cards (06/12)
  buttonShape: 'square',
  effects: { ambient: { snow: true, green: true, ocean: true, latte: true, sakura: true, meteor: true, starry: true, aurora: true, smoke: true }, meteorLevel: 1, smokeTone: 'coffee', smokeSpeed: 1 },
  dock: {
    position: 'bottom',
    items: ['home', 'search', 'library', 'live'],
    labels: true,
    rimLight: true,
    mode: 'apple', // the dock of the approved Haze mock; whoever has a saved theme keeps their own
    style: { background: '#242424F2', radius: 28, margin: 12 },
  },
  miniPlayer: {
    anchor: { edge: 'bottom', t: 0.5 },
    collapsed: false,
    merged: false,
    style: { background: '#0000001A', rectRadius: 16 },
  },
  // look phải có sẵn ở đây: merge() chỉ giữ các trường có trong theme mặc định, thiếu là kiểu player đã chọn bị mất mỗi lần mở app
  // 23/12 (Tyson): new installs open songs in the Frame player (Lab; where it is not offered yet the classic one shows)
  player: { lyricLook: 'glow', look: 'minimal', before: 'frame' },
  library: { layout: 'covers2', order: [], dirA: true }, // direction A (07/12): big covers by default
  home: {
    sections: ['myPlaylists', 'recent', 'moments', 'trending', 'topArtists', 'recommended', 'playlistPicks'],
    hidden: [],
    trendingRange: 'week',
    trendingRegion: 'ZZ',
  },
};