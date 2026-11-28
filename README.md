# Model trains

A model railway game in the browser, built with three.js. The first milestone
is the map itself: a tabletop baseboard carrying a closed loop of track and a
little scenery, which you can orbit and zoom around. A small locomotive runs
round the loop, and you drive it.

- `pnpm install` — install dependencies (Node 24, pnpm 11)
- `pnpm dev` — run it locally and open the address it prints
- `pnpm test` — run the unit tests
- `pnpm build` — build the static site into `dist/`; `pnpm preview` serves it
- Driving: up arrow or W is a notch faster, down arrow or S a notch slower, Space stops, R reverses (while moving, the engine stops first); the same four buttons are on screen. With wagons coupled the train is heavier, so it takes longer to get going and longer to stop. A − / + row under the buttons sets how many wagons are coupled (none to eight) while the train is stopped.
