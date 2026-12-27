# ZYX polish audit — 08/12/2026

One pass over the whole app: Liquid Glass, motion, press feedback, transitions, lists, startup, small effects.
Scope rule for this pass: polish and optimise only — no new features, no changes to approved layouts or flows.

How this was checked: by reading the code (38 screens, 59 shared components, 26 page types, 20 modal hosts), by
static checks (`tsc`, an iOS export), and by computing contrast from the palettes. **Nothing here was run on a
phone**, so there are no frame-time numbers; see "Not measured" at the end.

## 1. What the app already does well (left alone)

- Press feel is in one place (`components/Tap.tsx`): feedback starts on press-in, runs on the UI thread, haptics
  fire on commit only, rows wait 110 ms so a scroll does not light them.
- Player state is split from playback progress (`usePlayerPick`, `ProgressContext`); no screen subscribes to the
  whole player context (0 uses of `usePlayer()` outside the provider). Hidden tabs are frozen.
- Sheets, the queue, the account drawer, page swipe-back and the player transition are velocity-aware and
  interruptible, with overshoot clamped.
- Core `Animated` is only used for things no finger drives (toasts, theme cross-fade, sheet show/hide).
- All 12 glass palettes pass contrast on their solid colours (worst case: secondary text 5.5:1, accent text
  4.5:1 on Light).

## 2. Findings, ranked (and what was done)

| # | Where | Issue | Status |
|---|-------|-------|--------|
| 1 | All tabs (header) | Content scrolled under the floating header with no edge treatment: section titles and cards collided with Alex, the Song/Feed switch, the avatar and the status-bar clock | Fixed — scroll-edge blur + fade behind the header (`TabHeader` `y` prop) |
| 2 | Glass everywhere | No fallback for iOS Reduce Transparency / Increase Contrast on self-drawn glass (the Skia refraction ignores both) | Fixed — solid surface sheet / stronger edge (`theme/a11y.ts`, `GlassFill`) |
| 3 | Alex in 4 tab headers | Each mounted tab kept decoding the animated smoke WebP and running float + blink loops while hidden | Fixed — loops stop when the tab's opacity is 0 (`tabFade.ts`) |
| 4 | Alex popup | Bouncy entrance, no exit (Modal vanished), host re-rendered on every track change, timers not cleared | Fixed |
| 5 | App start | 10 rarely opened pages (Log, Museum, Theme Studio, App icon, Support, Import, Alex, Borders, Dock settings, Room) were evaluated at launch | Fixed — loaded on first open (`nav/lazyScreen.tsx`) |
| 6 | Tab headers | Header sat at a different height on each tab (+16 / +10 / +8 / +4) | Fixed — one `HEADER_GAP` |
| 7 | Motion values | The same curve was declared in 10 files; 8 different beziers; three entrances grew from scale 0; two popups overshot on their own | Fixed — `theme/motion.ts`; see §4 |
| 8 | Mini player (portrait + landscape) | Play / next were bare `Pressable`s: no press feedback, no labels for VoiceOver, 6 pt slop on a 38 pt target | Fixed — `Tap`, labels, 8 pt slop |
| 9 | Collection list | Separator was an inline component (new type each render, so every separator was rebuilt on each re-render); default 21-screen window on 200-song lists | Fixed |
| 10 | Feed page | Inline `renderItem` defeated `LoopPost`'s memo; no render budget | Fixed |
| 11 | Streak readers | Streak snapshot was a new object on every kv write anywhere, re-rendering the header avatar | Fixed — snapshot kept when equal |
| 12 | Live, Notifications, Home "For right now" | Spinner in an empty area although the layout is known | Fixed — skeletons (`components/Skeleton.tsx`) |
| 13 | Borders / Alex pages | Secondary text on glass tiles was hard to read over bright backdrops | Fixed — more tint under text, labels in the main text colour |
| 14 | Cover cropper, comments retry | Bare `Pressable` buttons without feedback | Fixed |
| 15 | Several buttons | Hard-coded English accessibility labels ("back", "Shuffle", "layout", "clear", "close", "Cover") | Partly fixed (back, shuffle); rest listed in §6 |
| 16 | Toast | Left more slowly than it arrived (260 ms out vs 180 ms in) | Fixed — 150 ms out |
| 17 | Counts (streak, listeners) | Numbers jump-cut when they change | Fixed — `components/Count.tsx` |

## 3. Per screen

Tabs
- **Home** — header collision (#1), header height (#6), streak avatar re-renders (#11), "For right now" spinner (#12). Song/Feed switch, bento, sections: fine.
- **Search** — header height (#6). Skeleton pulse already there. Fine otherwise.
- **Library** — header collision (#1), header height (#6). Reorder list, profile card: fine.
- **Live** — header collision (#1), spinner (#12), listener counts (#17).
- **Settings** — nothing found.

Pages
- **Collection** — list issues (#9). Stretchy cover, buttons (10 pt slop): fine.
- **Artist, Genre, Section, User** — spinners remain where the layout depends on the response; labels (#15). User has a retry on failure.
- **Feed** — #10.
- **Notifications** — #12. Empty and failed states already have guidance.
- **Room, Create room** — countdown number grew from scale 0 (#7). Room page itself not changed (approved design pending a redesign).
- **Alex, Borders** — #13, counts (#17).
- **Now Playing, Vinyl player** — owner-tuned; curves left as they are (see §4). No issue found by reading.
- **Museum, Stats, Log, Theme Studio, Admin, Import, Support, App icon, Dock settings, Home edit** — only #5 (load on first open).
- **Onboarding, Auth** — one sticker spring calmed (#7). Always Pop Lilac by design.

Sheets, popups, chrome
- **Action sheet / toast** — #16; sheet curve now from the shared tokens.
- **Account drawer** — spring now the shared settle spring (same values as before).
- **Alex popup** — #4.
- **Queue sheet, Audio mode, Sound, Comments, Composer, QR, Room popups, Cover picker, Profile edit** — Profile edit left with an ease-in (fixed: ease-out, 180 ms); Comments retry (#14). Others fine.
- **Dock (Apple / Zyx / landscape), mini player** — #8.

## 4. Motion system (`src/theme/motion.ts`)

- `EASE_OUT` (0.23, 1, 0.32, 1) — entering, leaving, state changes. `EASE_IN_OUT` (0.77, 0, 0.175, 1) — moving on
  screen. `EASE_SHEET` (0.32, 0.72, 0, 1) — sheets and pages.
- `DUR` press 120 / small 180 / enter 240 / exit 160. `SPRING_SETTLE` (300 ms, no overshoot), `SPRING_FLICK`
  (400 ms, ratio 0.8, takes the release velocity). `popIn` / `popOut` for things that appear on their own.
- Ten files now import these instead of declaring their own copy.
- Changed: Alex popup (in 220 ms, out 150 ms, no bounce); reaction picker opens without overshoot; live-setup
  check mark and countdown no longer grow from nothing; onboarding like sticker ratio 0.45 → 0.7; profile sheet
  and toast leave faster than they arrive.
- Left alone on purpose: the heart "pop" after a like, the ticket-post press, the room reaction bump — these answer
  a finger and are the app's delight moments. Player-screen curves (0.25, 0.8, 0.25, 1), the vinyl tonearm, the dock
  springs and the player open/close spring were tuned on devices over many rounds; changing them blind would be a
  regression risk.

## 5. Glass

- Reduce Transparency: every `GlassFill` becomes a solid sheet in the palette's surface colour with a thin edge.
  The system blur and real Liquid Glass already fall back by themselves.
- Increase Contrast: glass keeps its look, gets more tint under text and a clear 1 pt edge.
- Popups over a `Modal` (Alex popup) no longer ask for refraction (`lens={false}`), as the kit intends.
- Header buttons, the Song/Feed switch, dock and mini player share one material call (`solid 0.5, slab, dock`).

## 6. Proposals (need the owner's approval — not done)

1. **Glass on content.** HIG keeps glass for the floating layer; ZYX also uses it for content tiles (Notifications
   rows, Borders/Alex tiles, Library cards). It is the app's approved look, so it stays. Proposal: try a standard
   frosted material (no refraction, no rim light) for content tiles so the floating layer stands out more — needs a
   mockup first.
2. **Live tab genre chips** from the approved mockup need a genre on rooms (a DB column + a picker at go-live).
3. **Host room page** and the **go-live setup as a popup** (approved mockups) are still the older page.
4. **Remaining hard-coded accessibility labels** ("layout", "clear", "close", "Cover", "prev/next" in the room) —
   need new vi/en strings; small, but it adds strings, so listed rather than done.
5. **Tap shrink amount.** The brief asked for ~0.97; the app's approved Tap shrinks buttons to 0.94 and cards to
   0.98. Left as approved; say the word and it is a one-line change.
6. **Streak on the server.** The streak lives on the phone only; reinstalling loses it.
7. **`useDraggable` merge fade** uses an ease-in on opacity (the item stays visible while it flies, then fades).
   It reads as intentional; flagged only because the motion rule says no ease-in.
8. **`FlashList` / `LegendList`** for Collection and Feed would cut list memory further, but needs a new library.

## 7. Not measured

No device was available in this session, so there are **no before/after numbers**. What to check on the lab build,
ideally on the slowest supported Android and a ProMotion iPhone:

- Scroll Home / Library / Live past the header: the edge blur should fade in within the first 24 pt and cost nothing
  visible while scrolling (if it does on Android, the Pop-style gradient fallback can be used there instead).
- Switch tabs quickly: Alex should be still on hidden tabs and resume at once on return (check in the Log's motion
  section that tab switches did not get slower).
- Cold start time before/after (Log → start-up lines): pages moved to first-open should shave module set-up time.
- Open a 200-song playlist and scroll fast: no blank rows with `windowSize 9`; raise it if blanks show.
- Settings → Accessibility → Reduce Transparency and Increase Contrast: every glass surface readable.
- Reduce Motion: popups fade only; Alex does not float or blink; skeletons do not pulse.

## 8. Final report

| Task | Commit | What changed |
|------|--------|--------------|
| 1 Audit | 2c8b557 | This document |
| 2 Liquid Glass | 616633a | Reduce Transparency / Increase Contrast fallbacks in `GlassFill`; Alex page labels readable |
| 3 Tab header | f619dfe | `HEADER_GAP` on all four tabs; scroll-edge blur (`ScrollEdge`); Home's fade sits under the Song/Feed switch |
| 4 Motion | cfbac73 | `theme/motion.ts`; 10 files share it; calmer popups; no scale-from-zero entrances |
| 5 Press feedback | a92213e | Mini player play/next, cropper Cancel/Done, comments retry → `Tap`; labels; new strings `player.pause/next/prev` |
| 6 Transitions | 20eef11 | Sheet curve and drawer spring from the tokens; toast and profile sheet exits |
| 7 Lists | 4da70f3 | Collection separators + window; Feed renderer + budget; stable streak snapshot |
| 8 Startup / memory | 0405c97 | 10 pages load on first open; Alex paused on hidden tabs; Alex popup timers cleared |
| 9 Small effects | 96f4d29 | `Skeleton.tsx`, `Count.tsx`; Live / Notifications / For right now placeholders; border tiles legibility |

Skipped, and why
- Task 6 deeper changes (player open/close, dock collapse, swipe-back): read through, already interruptible and
  velocity-aware; no defect found by reading, and they cannot be re-tuned responsibly without a device.
- Task 7 measurements: no device, so no numbers (see §7).
- Glass off content tiles, 0.97 press shrink, FlashList: design or dependency decisions — proposals in §6.
- No library was installed or upgraded.

Checks run: `npx tsc --noEmit` clean; `npx expo export --platform ios` succeeds. Not run on a phone.
