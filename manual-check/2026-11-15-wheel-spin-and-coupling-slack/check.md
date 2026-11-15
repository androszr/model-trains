# The train looks like it is rolling: wheels turn and couplings go taut on pull-away

- **Card:** Wheel-spin and coupling slack
- **Project:** model-trains
- **Check:** On a real screen the wheels visibly turn and the wagons go taut one after another when the engine sets off, then settle
- **Created:** 2026-11-15T09:42:43+01:00
- **Status:** open
- **Outcome:** none
- **Checked at:** none

## Steps

1. In a terminal in the project folder, type the start command from the readme and open the address it prints in a desktop browser.
2. Within the first second after the page appears, watch the three wagons: the gap right behind the engine opens a touch first, then the next, then the last.
3. Expect all three gaps to close back to their usual size within a few seconds, with no wagon ever touching its neighbour or twitching backwards.
4. Scroll in close to the train on a straight: each engine wheel and each wagon wheel carries a small light mark that goes round as the train moves, all turning the same way.
5. Expect the mark at the front of a wheel to move downward as the train goes forward.
6. Follow the train round a bend: the wheels keep turning at the same pace and the wagons still sit squarely on the rails.
7. Reload the page and watch the first second again: the same taut-then-settle ripple happens every time.
8. Open the same address on a phone held upright (or the browser's phone preview): the same marks turn, the same ripple shows, and the page itself does not scroll.

## Why not automated

The test suite builds the scene in Node and never draws a frame or runs the animation loop; whether the spinning marks and the brief stretch read as a rolling train on a real screen can only be judged by watching it.
