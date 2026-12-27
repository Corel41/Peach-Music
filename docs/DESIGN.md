# ZYX design rules — direction A

Approved by Tyson on 07/12/2026 (Library first, then the other screens). Applies to the Default (glass) style in light and
dark. The Pop style keeps its own look.

## Principles

- Content first. Covers, names and numbers carry the screen; frames, borders and shadows do not.
- Glass (GlassFill) on fields, switches, buttons and cards, so they stay readable over photo / video backgrounds
  (changed 07/12: the flat fills vanished over a photo background). Pop keeps its own outlined look.
- One thing per screen gets the attention (Library: the profile card). Everything under it is quiet.

## Surfaces

| Use | Light | Dark |
| --- | --- | --- |
| Field / switch track / small button / card | `GlassFill` (solid 0.4–0.5) | `GlassFill` (solid 0.4–0.5) |
| Chosen side of a switch | `#FFFFFF` + `0 1px 3px rgba(0,0,0,0.10)` | text colour at 22% |
| Sheet backdrop | black 16% | black 40% |

No drop shadows on in-flow content. Cover art has no frame.

## Shape

- Corner radius: covers and tiles 16, sheets and big cards 34, pills = height / 2.
- Heights: fields and switches 40–42, icon buttons 44 × 44 (touch target), main buttons 46–52.

## Type

- Two weights only: 700 for titles and names, 600 for everything else. No 800 / 900 outside Pop.
- Sentence case everywhere (no ALL CAPS labels). The LIVE tag is the one exception.
- Sizes: screen title 28–30, section title 18–20, card title 14, secondary 12–13.

## Colour

- Buttons, switches and the chosen tab use the button colour picked in Appearance (`src/theme/accents.ts`, green by
  default).
- Live is always red `#E5484D`, never the button colour.
- Secondary text is the theme's `textSecondary`; never grey on grey.

## Motion (Reanimated only, no extra libraries)

- Press: cards shrink to 0.98, buttons to 0.94, on press-in (`Tap`). Rows wait 110 ms before lighting up.
- Grids: cells fade + rise in one after another, 40 ms apart, 260 ms each, first 8 cells only.
- Switches: the chosen pill slides in 200 ms, strong ease-out `bezier(0.23, 1, 0.32, 1)`.
- Anything a finger drags uses a spring and keeps its velocity.
- Reduce Motion: no movement, only fades.

## Library (reference screen)

1. Profile card with the cover photo (kept as is).
2. Profile / Playlists switch, 40 pt.
3. Flat search field, then "downloaded only" and layout as plain icons.
4. Two-column grid of big covers, name and count under each; the last cell is a dashed "New playlist" tile.
