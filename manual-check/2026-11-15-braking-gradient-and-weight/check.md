# Watch a loaded train start and stop more slowly

- **Card:** Make braking depend on the gradient and the train's weight
- **Project:** model-trains
- **Check:** with three wagons behind it, the train visibly takes longer to reach full speed and longer to stop than the engine alone would
- **Created:** 2026-11-15T20:30:00+01:00
- **Status:** open
- **Outcome:** none
- **Checked at:** none

## Steps

1. In a terminal in the project folder, run `pnpm dev` and open the address it prints in a browser.
2. Expect the table, the track, the engine with three wagons behind it, and the throttle panel along the bottom reading "Stopped".
3. Press the up arrow five times quickly: the readout says "Forward · notch 5 of 5" and the train keeps gathering speed for roughly four seconds before it settles, not the two and a half the engine alone would take.
4. Press the space bar: the readout says "Braking", the train runs on for roughly three seconds, slowing all the way, and halts smoothly with the wagons still behind it.
5. Press R, then the up arrow five times: the train sets off the other way just as gradually.

## Why not automated

The suite runs in Node and never draws a frame, so only a person can watch the train slowing on a real screen; the frame counts behind "roughly four" and "roughly three" are pinned by the timing tests in the load suite.
