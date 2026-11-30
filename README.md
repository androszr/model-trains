# Model trains

A model railway game in the browser, built with three.js. The first milestone
is the map itself: a tabletop baseboard carrying a closed loop of track and a
little scenery, which you can orbit and zoom around. A small locomotive runs
round the loop, and you drive it. The track kit is straights, quarter curves
and left and right turnouts; the sample map has three stations (Northfield, Eastgate, Southmoor) on one long loop, with a passing loop on its east side.

- `pnpm install` — install dependencies (Node 24, pnpm 11)
- `pnpm dev` — run it locally and open the address it prints
- `pnpm test` — run the unit tests
- `pnpm build` — build the static site into `dist/`; `pnpm preview` serves it
- The on-screen controls sit in four labelled panels (Driving, Train, View, Timetable), each button with a small picture and, when a mouse is in use, its keyboard shortcut on a key cap.
- Driving: up arrow or W is a notch faster, down arrow or S a notch slower, Space stops, R reverses (while moving, the engine stops first); the same four buttons are on screen. With wagons coupled the train is heavier, so it takes longer to get going and longer to stop. H or the Whistle button blows the whistle; M or the Mute button silences the sound, which starts only after the first click, tap or key. The Freight and Passenger buttons under the throttle choose which train the engine pulls: open goods wagons or closed passenger coaches (the coaches are longer than the wagons, so the passenger train reaches further back). A − / + row under the buttons sets how long the train is (none to eight wagons or coaches) while it is stopped.
- Stopping alongside a station scores the stop against a mark half a square before the platform's end; a line under the speed readout says how it went, with the best score of the visit.
- A small red board on a post stands on the platform beside the rails at the stopping point for each direction, so there is something to aim the front of the train at.
- The timetable at the top-left says when the next train is due, how many people are waiting on the platform and how many you have carried. Stop the passenger train with the whole train beside the platform and, after a few seconds, some get off and as many as the coaches seat get on; the panel says On time or how late the stop was. A "Next stop" line at its start names the station the timetable is waiting for (Northfield first); the waiting people stand on that platform, and after a completed stop it moves on to the next station in the direction you were travelling. Nothing is saved between visits.
- The road crosses the railway at three working level crossings: as the train approaches, the red lamps flash and the barriers lower, and they lift once the last wagon has cleared. Six small cars drive the road, three each way in their own lanes, pull up in a line on both sides of the barriers while they are down and drive on when they lift.
- Looking around: drag to move the view, right-drag or Shift-drag to turn it, scroll to zoom. On a touchpad, with no keys: two fingers move the view, a pinch zooms and (in Safari) a twist turns it; Chrome and Firefox never pass on the twist, so there a two-finger click-drag (or Shift with a scroll) turns it. On a touch screen it works like a phone: one finger slides the table, and two fingers pinch to zoom, twist to turn and move together to slide. From the keyboard + and − zoom, Q and E turn, I J K L move the view and 0 focuses the board again, as does the Focus board button or a double-click, and 9 or the Look at desk button glides over to the person at the desk. The board sits on a table in a pixel-art room (a person typing at a laptop under a window); zooming out shows it, and the camera stays inside its walls.
