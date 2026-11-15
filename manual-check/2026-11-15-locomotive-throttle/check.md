# Drive the locomotive by hand on a desktop and a phone

- **Card:** Add a throttle for the locomotive
- **Project:** model-trains
- **Check:** the engine is driveable from the keys and the on-screen buttons on both shells, eases between speeds, and the controls never move the camera or the page
- **Created:** 2026-11-15T09:42:27+01:00
- **Status:** open
- **Outcome:** none
- **Checked at:** none

## Steps

1. In a terminal in the project folder, run `pnpm dev` and open the address it prints in a desktop browser.
2. Expect the table and track, a panel along the bottom with four buttons (Reverse, Slower, Stop, Faster) and a readout above them saying "Stopped"; the engine stands still.
3. Press the up arrow three times: the readout says "Forward · notch 3 of 5" and the engine gathers speed over a second or two rather than jumping.
4. Press R: the readout says "Stopping to reverse", the engine slows to a halt, sets off the other way, and the readout says "Reverse · notch 3 of 5".
5. Press the space bar: the readout says "Braking", the engine slows smoothly and stops, and the readout says "Stopped".
6. Press W, then S, then click Faster and Slower with the mouse: each changes the notch by one. Hold the up arrow for two seconds: the notch rises by one only. Then click Faster and press the space bar straight away: the readout says "Braking", not a higher notch.
7. Click into the address bar and press the up arrow and R: nothing happens to the engine. Press command-R (or control-R): the page reloads with the engine stopped and facing forward.
8. Drag on the table with the mouse, then press the arrow keys: the keys move only the engine, never the view.
9. Open the same address on a phone held upright: the same panel sits along the bottom, above the home-indicator strip, with buttons comfortable under a thumb and all four in a single row.
10. Tap Faster three times, then Reverse, then Stop: the engine does the same as in steps 3 to 5.
11. Double-tap a button quickly and pinch on the panel: the page does not zoom or scroll and the view does not move.

## Why not automated

The suite runs in Node with no DOM, no WebGL and no input devices, so a real key press, a real thumb and the smoothness of the motion on a real screen can only be seen by a person; every rule those inputs trigger is proved by the throttle and key tests.
