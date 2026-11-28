# The Dusk button fades the scene to evening and back

- **Card:** Time of day — a Day/Dusk toggle
- **Project:** model-trains
- **Check:** pressing Dusk fades the whole picture to evening over about a second and a half, and pressing it again fades back to day
- **Created:** 2026-11-16T20:42:34+01:00
- **Status:** open
- **Outcome:** none
- **Checked at:** none

## Steps

1. In the project folder, run `pnpm dev` and open the address it prints in a browser.
2. Press the Dusk button at the top right, beside Reset view.
3. Expect, over about a second and a half: the sun swings low to the left, shadows stretch across the table, the sky darkens, both lamps on the station platform and every house window glow warm, and the button looks pressed.
4. Look at the grass at dusk; expect no stripes or banding in the shadows.
5. Press Dusk again; expect the day to fade back the same way and the button to stop looking pressed.
6. Click Dusk with the mouse, then press Space; expect the engine to stop and the scene not to change.

## Why not automated

Colours, shadow quality and the feel of a fade only exist on a real screen; the light values, glow levels and fade timing are all covered by the test suite.
