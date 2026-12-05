<!-- BEGIN DARK ARMY PACK — managed, edits here are overwritten -->
# Project context — model-trains

Ground truth for every agent in `.claude/agents/`. Read this first, before
exploring the tree. If something here contradicts the code, the code wins —
say so in your report rather than silently working around it.

Three sections here are read by machinery, not only by people, so keep their
shape: the **Identity** table (gates), the **Reviewers** table (which domain
reviewer fires on which paths) and the **Conventions** list (what the
preflight, the verifier and the reviewers enforce).

This file has been edited for the project, so a Dark Army resync leaves it
alone. To take a newer template later, delete the file and resync.

## Identity

| Field | Value |
|---|---|
| `src_dir` | `src/` |
| Framework | Vite + TypeScript (strict) + three.js — a static, client-only web app that runs entirely in the browser; no server, no sign-in, no database |
| Package manager | pnpm 11 (Node 24) |
| `lint_gate` | `pnpm lint` |
| `typecheck_gate` | `pnpm typecheck` |
| `test_gate` | `pnpm test` |
| `build_gate` | `pnpm build` |
| Plans | `plans/<YYYY-MM-DD>-<slug>.md` |
| Scout reports | `scout/<YYYY-MM-DD>-<slug>/report.md` |
| Manual checks | `manual-check/<YYYY-MM-DD>-<slug>/check.md` |
| Security audits | `security-audit/run-<N>/` (git-ignored) |
| Reference docs | `README.md`, then the newest file in `plans/` |

**Every gate must pass before any handoff.** Run them in the order listed —
the fast ones fail first. Agents read the commands from this table; none of
them hardcodes one. `pnpm test` is `vitest run` (Node environment, files
`src/**/*.test.ts`); one file runs with `pnpm exec vitest run <file>`.

## Reviewers

One row per domain reviewer. `/buildidea` Phase 6.8 greps the changed-file list
against each regex and spawns every reviewer that matches; `/review --deep`
hands the diff to the first one. The regex is a floor — a reviewer is also
spawned on judgment when the diff touches its domain through other files.

| Agent | Fires when a changed path matches |
|---|---|
| `mt-security-reviewer` | `package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|index\.html|vite\.config|\.github/workflows/|\.env` |
| `mt-integration-reviewer` | `package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|vite\.config|tsconfig|eslint\.config|\.nvmrc|index\.html|\.github/workflows/|src/track/types\.ts` |

`src/track/types.ts` is the layout's stored shape, which is what the
integration reviewer guards across versions.

## Architecture

A browser game: a model railway on a tabletop, drawn with three.js. Milestone 1
(plan `plans/2026-11-14-threejs-model-train-map.md`) built the map — a
baseboard, one closed loop of track and some scenery, viewed with an orbit
camera. On it a locomotive runs round the loop (plan
`plans/2026-11-15-locomotive-on-track.md`), driven by a throttle from the
keyboard and on-screen buttons (plan `plans/2026-11-15-locomotive-throttle.md`).

**Entry chain.** `index.html` (a `<canvas id="scene">`, a hidden
`<p id="message">` and the four labelled control panels — `#throttle` holding
`#driving` and `#train-panel`, `#view` and `#timetable` — with an inline SVG
icon sprite; each panel is a `.panel-head` over a `.panel-body`. Three zones: the cab (`#throttle`, one slim bar along the bottom, always open), the view toolbar (`#view`, icon buttons named by tooltip, the how-to behind a `<details class="view-help">`) and the objective card (`#timetable`, titled Objective: the next stop in its head, the instruction `#delivery-readout` in its body, and the only fold button, so folded it still names the next stop). The objective follows the chosen train (`src/drive/objective.ts`): freight works the delivery job and pauses the timetable, passenger keeps the timetable and pauses the delivery. Its only stylesheet is `styles/controls.css`, outside `src/` so
convention 4's grep stays empty; the older wording "a canvas and a hidden
message" was stale) → `src/main.ts` → `loadSavedLayout` → the saved layout, or `sampleLayout` when there is none or it cannot be used → `validateLayout` from
`src/track/validate.ts` → on issues, `formatIssues` text into `#message` and
stop → otherwise `startApp(canvas, layout)` in `src/app.ts` → `buildWorld`
from `src/render/world.ts`. When `WebGLRenderer` cannot be created (no WebGL),
`main.ts` shows one plain sentence in `#message` instead. `startApp` returns a
`dispose` that `main.ts` wires to `import.meta.hot?.dispose`.

**Three layers, one-way dependencies.**

- `src/track/` — pure logic, no rendering types: `types.ts` (the `Layout`
  shape), `constants.ts`, `pieces.ts` (headings, ports), `validate.ts`,
  `connectivity.ts` (`traceLoops`, `isSingleClosedLoop`), `geometry.ts`
  (centrelines, rails, sleepers, `pointAlong`), `issues.ts`, `path.ts`
  (`buildLoopPath`: the loop as one continuous path, `poseAt(distance)`),
  `motion.ts` (`advanceDistance`, `LOCOMOTIVE_SPEED`, `MAX_STEP_SECONDS`,
  `signedStep`),
  `goods.ts` (`GoodsKind`, `GOODS_KINDS`, `GOODS`, `Load`, `describeLoad`, `isGoodsKind`: the goods table the delivery rules and the wagon dresser share, so render needs no drive import),
  `wagons.ts` (`WagonKind` and `consistKinds`, which kind stands where in a goods train, then wagon placement over the track-path sampler, pure; optional
  per-coupling `extraGaps` and per-vehicle `sizes` (`VehicleSize`; coaches are `COACH_SIZE`, 0.8 long on a 0.56 bogie span; a missing entry is a wagon); `WAGON_COUNT` opens the game, `MAX_WAGON_COUNT` caps the row),
  `wheels.ts` (`advanceWheelAngle`: rolling without slipping, wrapped to a
  turn; `crankOffset`: where a pin on a wheel sits for a given roll and
  quartering phase), `mainRod.ts` (`mainRodPose`: the slider-crank — crosshead position, rod midpoint and tilt from the wheel angle, crank radius and rod length), `valveGear.ts` (`valveGearPose`: the return crank, eccentric rod and rocking expansion link from the wheel angle — a four-bar linkage about a fixed trunnion), `slack.ts` (`stepSlack`: per-coupling extra gap from the signed step
  and the frame time, capped, rippling down the train; `wagonSteps`: how far
  each wagon really rolled, which turns its wheels),
  `beats.ts` (`BEATS_PER_TURN`, `beatsCrossed`, `beatFractions`: one beat per
  quarter-turn of a wheel, shared by the smoke and the coming sounds),
  `smoke.ts` (`createSmoke`, `stepSmoke`, `puffLook`: the chimney's puffs as
  pure frame state, a fixed pool, no randomness; `SmokeInput.confine` is its one hook for obstacles),
  `tunnelBore.ts` (`tunnelBore`, `boreCoordinates`, `insideBore`, `boreCeiling`, `nearestMouth`: the tunnel's inside as geometry the smoke can test against),
  `tunnelSmoke.ts` (`confinePuff`, `tunnelConfiner`: puffs squash under the roof and gather at the mouths).
  `types.ts` also carries the optional `road` key (`RoadPiece[]`, read as `[]` when absent): `RoadPiece` is its own shape,
  a `straight`, `curve`, road-only `tee` (three ports: through pair, then stem; `roadPortsOf`, `teeStem`, `isRoadKind` in
  `pieces.ts`) or road-only `car-park` (one port, its entrance, `carParkEntrance`: W at rotation 0, turning clockwise; a whole square of tarmac, bay lines from `carParkBays` in `geometry.ts`, no kerb; `road-on-track` refuses it on the track as it does a tee; the drive crosses it along its entrance axis, a walk ends there) or its `car-park-annex` (no port; `isCarParkKind`, `carParkSides` in `pieces.ts`; joined to a car park or annex of the same rotation across a side edge, `carParkSquares` in `connectivity.ts`; drawn as a car park; never on the drive; `carParkBayCentres` in `geometry.ts` is the bay list, `carParkSquares(layout, id).flatMap(carParkBayCentres)` all of a car park's bays) with an optional `sidewalks` mark (absent or not `true` = plain road),
  `connectivity.ts` has `roadRoute` (the road's ids in driving order, through a tee) and `roadConnected` (every piece reachable by port-to-port joins in any direction), the checker refuses a road with a gap in it (`'road-disconnected'`, one issue per sound road piece `roadConnected` never reaches, so a side road off a tee is fine; skipped while a road piece is unreadable or shares a square, so one mistake is reported once) and sidewalks or a tee on the track (`'road-on-track'`), and a road piece on a station's platform square (`'road-on-platform'`, one issue per square, carrying the road piece's id and naming the station), and
  `geometry.ts` has `roadCenterline`/`roadEdges`/`scatterInCell`, `roadSurface` (a tee's two strips) and `sidewalkStrips` (two strips, or five on a tee); `src/render/road.ts` draws `asphalt`, `road-line` (a car park's bays go here) and, when any piece has sidewalks, a third `sidewalk` mesh. A street — every forecourt square one sidewalked straight running along the platform (`forecourtHasStreet` in `stations.ts`; anything less is not a street, so it blocks) — does not block a station's forecourt (`forecourtClear`): the station street runs along row 3 and the walkers keep to its station-side pavement (`pavementForecourt`, standing at `SIDEWALK_TOP`).
  `connectivity.ts` also has `traceSiding` (a turnout's branch walked to where
  it ends: `rejoins`, `main-port`, `self`, `loose`, `repeat`). `validate.ts`
  adds three issue codes for layouts holding a turnout — `main-route`,
  `siding` (also raised when a siding's two turnouts face the same way round
  the main line, which would send a train back the way it came),
  `stray-piece`; the one-main-loop rule applies only to such layouts
  (a turnout-free layout of two loops is still accepted).
  `turnouts.ts` (plan `plans/2026-11-15-switch-turnouts.md`): `TurnoutSettings` (in memory, never saved, every turnout starts `'through'`),
  `toggleTurnout`, and the routing rule `exitFor(piece, entry, settings)` (from its toe a turnout leaves by its setting; from its through or
  branch port it always leaves by the toe); `route.ts`: `createRoute` makes the `TrainRoute`, a window of segments worked out as the train goes
  (`advance`, `poseAt`, `pieceAt`, `occupiedPieceIds`; never wraps, stops the leading end at a dead end; what the train covers is committed,
  the margin beyond it is derived again from the settings every frame) and `loopDistanceAt` maps the engine back onto the main loop for the
  crossings and the station, and `trainOnLoop` says whether the whole train stands on the main loop; `motion.ts` has `advanceAlong` (the unwrapped step), `wagons.ts` has `trainSpan` (rear and front of the whole
  train) and a `PathSampler` may say `wraps: false`; `geometry.ts` has `pointAlongRoute`/`routeLength` (one route of a turnout).
  `crossings.ts` (plan `plans/2026-11-15-working-level-crossing.md`) finds the
  level crossings (a straight road over a straight track at right angles;
  `levelCrossings`, `crossingSpan`), decides when the barriers should be down
  (`barriersWanted`, `trainExtent`) and runs the lamp-then-arm sequence
  (`stepCrossing`, `lampLit`); `geometry.ts` places it (`crossingPlacement`).
  `roadPath.ts` (`buildRoadPath`: the road as one open drive, `poseAt(distance, lane)`, straight on past
  either end) and `cars.ts` (plan `plans/2026-11-21-cars-queue-at-level-crossing.md`: `stepCars`,
  `stopLines`, `crossingClosed`, `createCars`, `carPoses`; the cars queue at a closed crossing's stop line; `createTraffic`, `stepTraffic`, `trafficStops`, `trafficPoses`: two streams, the reverse one runs `stepCars` on the mirrored distance `length − d`),
  `hash.ts` is the FNV-1a `hashUnit` (moved from render; `src/render/hash.ts` re-exports it),
  `people.ts` is pure people placement and motion (`planPeople`, `walkerPose`, `idleYaw`; plan
  `plans/2026-11-15-people-at-the-station.md`), and `stations.ts` gains `forecourtCells`/`forecourtClear`.
  `hill.ts` holds the tunnel's span ordering (`orderedTunnelSpan`,
  `tunnelAxis`, and `footprintAxis`, the way a mound runs when its tunnel list cannot say: along its longer side), the hill's height profile (`hillBounds`, `hillHeightAt`)
  and the camera's `hillClearance`; `geometry.ts` places the tunnel mouths
  (`portalPlacements`) and the lining's walls (`tunnelLiningLines`).
- `src/edit/` (plan `plans/2026-11-21-in-browser-layout-editor.md`) — the layout editor, pure but for one adapter; imports `src/track/` and `src/drive/keys.ts` only, never `three` or `src/render/` (lint gate). `edit.ts`: `Tool`/`TOOLS` (straight, curve, tree, building, rotate, remove; keys 1–6) and `STROKE_TOOLS` (paint, erase; keys P and X, after the tap tools in the strip; Paint is chosen when editing opens; `applyTool` returns a Paint tap unchanged and hands an Erase tap to `eraseStroke`, before any branch can fall through to Remove; Turn on a turnout flips its hand keeping the toe; `trackIdAt` is exported), `Layer`/`LAYERS` (`'track' | 'road'`; the T key and the Track / Road buttons in the strip flip it; `applyTool(layout, tool, cell, origin?, layer = 'track')` → `{ layout, note }` (a new `Layout` of the unchanged stored shape, or the same object with a one-line note; never mutates; stations and the hill are left alone, and a turnout is refused by every tool but Turn, which flips its hand, and Erase, which lifts it; on the road layer it edits `layout.road` with the same rules, lifts only its own layer at a level crossing, never refuses road on track — the checker's `road-on-track` and `road-disconnected` lines show live — and lays a lifted piece back whole, id and `sidewalks`, from `origin`), `nextId` (smallest free `<kind>-<n>`), `checkLayout` (`validateLayout` plus whether the track is one closed loop: without turnouts `isSingleClosedLoop`, with them exactly one main loop), `canLeaveEditing`, `describeProblems`; `keys.ts`: B toggles, 1–6 pick a tool, P and X pick Paint and Erase, T flips the layer, `[` and `]` nudge the hill's height; `history.ts` (`pushEdit`/`undo`/`redo`, `HISTORY_LIMIT` 100, snapshots by reference; a road edit is one step like a track edit, while a layer flip is not an edit and is not recorded) and `historyKeys.ts` (`historyActionForKey`: Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y, edit mode only); `empty.ts` (`emptyLayout(layout, board?)`: the bare board, of the same size or a given one, `structures`, `road` and `hill` absent; `isBare`) and `boardSize.ts` (`MIN_BOARD_SIZE` 8 × 6, `MAX_BOARD_SIZE` 80 × 48, `stepBoardSize`, `clampBoardSize`, `sameBoardSize`: the editor's size rule; the checker still accepts any positive size); `resize.ts` (plan `plans/2026-12-05-editor-resize-built-layout.md`: `Trim`, `stepTrim`, `resizeLayout`: the table grown or shrunk one side at a time, every item shifted so the untouched edges stay put, what no longer fits dropped with its dependants — a station without its platform, a hill without its ground or its tunnel, an annex without its car park — and `describeRemoval`, the one sentence that says what will go; the checker then reports the loose ends); the loop wording is `edit.ts`'s `loopLine` (`EMPTY_BOARD_LINE` on a table with no track, `NO_LOOP_LINE` otherwise) and `leaveRefusal` (the Done editing note); `paint.ts` (plan `plans/2026-12-05-paint-track-and-road-in-editor.md`: `extendStroke` (4-connected, a skipped square filled, a back-step pops), `strokeCellAt` (a step onto a neighbour needs `EDGE_MARGIN` 0.15 of a square inside it), `strokeSides` (the sides and passes the stroke opened on each square), `resolveRail`/`resolveRoad` (search over the `pieces.ts` port tables; points need their toe), `paintStroke` and `eraseStroke` (pure, the whole stroke from the stroke-start layout, refused squares listed and left alone; a loose end the stroke does not use is turned rather than split; a station's straight never changes kind)); `hill.ts` (plan `plans/2026-12-01-shape-the-hill-in-the-editor.md`: `hillHandleAt`, `startHillDrag`, `dragHill`, `retunnel`, `shapeHill`, `clampHillHeight`, `setHillHeight`; whole squares, pure, imports `src/track/` only; the tunnel list is derived again as the straight run down the footprint's middle along its longer side, and when none fits the old list is kept so the checker explains it) and `dragListener.ts` (`attachDrag`: a capture-phase `pointerdown` that runs before the orbit controls' own, pointer capture, a second pointer ends the drag, never `preventDefault`/`stopPropagation`; `end` is told `'release'` or `'cancel'`); the paint stroke is a second `attachDrag` in `src/app.ts`, registered after the hill's, grabbing a primary press without Shift/Ctrl/Meta while Paint or Erase is chosen, the orbit controls off until it ends, a preview through `showDraft` per new square with the refused squares lit (`buildHighlights`' third argument), one `pushEdit` on release, the stroke-start layout back on cancel; `pickBoardPoint` in `src/render/pick.ts` gives it the grass-plane point; `controls.ts`: the one DOM adapter (the Edit layout toggle in `#view`, the `#edit` tool strip, the Hill height slider row, Clear board and Resize table and their in-page Yes / No prompts, and problems output; while either prompt is open Escape means No and every other editor key, tap, hill drag, stroke and button waits, and neither prompt opens during a stroke). In `src/app.ts` the edit mode puts the train away and hides `#throttle`; a tap (`attachTap`, the same classifier the turnouts use) picks a square with `pickCell` (`src/render/pick.ts`, the grass plane through `cellAt` in `geometry.ts`), applies the tool, redraws with `rebuildEditable` (`src/render/world.ts`: `road`, `track`, `scenery` and `hill`, or just the parts asked for; `rebuildAll` swaps every part but the board and the train, used when Clear board or its undo replaces the whole layout, each back in its own place among the children; `rebuildTable` beside it re-centres the world and swaps the board when the table changes size, and `fitSun` in `lights.ts` refits the sun's shadow camera; `pickHill` in `src/render/pick.ts` is the raycast over the drawn hill; `src/render/hill.ts` draws the mound alone, named `mound`, when the tunnel list cannot be read; the highlight lift follows the draft through `hillLift(draft)` and `refitClearance` in `src/app.ts` refits the camera's floor when the height changes; while editing the cars are hidden and not stepped) and lights the squares of every complaint (`issueCells` in `src/track/issues.ts`, drawn by `buildHighlights` in `src/render/highlight.ts`, `PALETTE.problem`). Done editing with a clean, single-loop layout calls `ui.edit.onLayout(layout, history)`, and `src/main.ts` disposes the app and starts a fresh one on it, handing the undo history on (`start(next, kept)`; `resumeHistory` in `history.ts` keeps it only when it ends on that layout, else a fresh one) (so the route, platforms, crossings and people are all rebuilt; the camera view is carried by the remembered-view slot; time of day, train kind and length start again). The undo history lives in memory for the visit only. Done editing also hands the layout to `ui.onLayoutSettled`, which `src/main.ts` saves (plan `plans/2026-11-21-save-load-layout-in-browser.md`): `src/track/savedLayout.ts` (`SAVED_LAYOUT_FORMAT`, `encodeSavedLayout`, `decodeSavedLayout`, `coerceLayout`: the pure defensive codec, a size cap before `JSON.parse`, fresh objects, every field type-checked, semantics left to `validateLayout`), `src/drive/layoutStore.ts` (`loadSavedLayout`, `saveLayout`, `clearSavedLayout`, key `model-trains.saved-layout`) over `src/drive/remembered.ts` (guarded read, write and remove that report success; the raw `localStorage` read stays in `storage.ts`). On open `main.ts` draws the saved layout when it is readable and passes `validateLayout`, else the shipped one, and loading never deletes: a copy it cannot use stays in storage; the `#shipped-layout` button (Back to the shipped layout, shown whenever a copy exists) clears it and restarts the app on the shipped layout.
- `src/layouts/` — data: `sample.ts`, the 40 × 24 board (`BOARD` in `src/layouts/sample.ts`; the 24 × 14 layout sits on it at `LAYOUT_OFFSET`) with a 114-piece loop
  (one long loop with a north-east and a south-west lobe, plan `plans/2026-11-28-rework-map-three-stations.md`) and a 66-piece road (it runs in from the north edge, over the north straight at a second level crossing, through a sidewalked tee at (15,7) (the pavement runs up the north leg from the corner to the crossing square's edge, clear of the ballast) whose stem is a short station lane west and south into the north-west wood, ending at the `car-park` at (13,9) with its `car-park-annex` at (14,9) on the open grass towards the station, eight bays in all (46 trees: two were felled for it), round the corner onto the sidewalked station street, a T-junction, the village street as a side road (with a back street: a closed block loop joined to it by two tees, a second block of the village), the N–S country road and a west leg off the board's west edge) with three stations (Northfield, Eastgate, Southmoor) and four level crossings, two of them reserved (`s-southeast-17`, `s-north-7`), plus a six-piece
  passing loop in column 29 beside the east run, whose end straights are the
  turnouts `t-east-n` and `t-east-s` — 120 pieces in all (the original block is written in a 24 × 14 numbering shifted by `LAYOUT_OFFSET`; the extension block is written in board coordinates) (plan
  `plans/2026-11-15-add-turnout-track-pieces.md`; ids in the `passingLoop`
  export); its `reservedZones`
  export names the station, tunnel and level-crossing cells the follow-up
  cards build on, plus `stationEast` and `stationSouth` for Eastgate and
  Southmoor and `yard` for the Goods Yard (board coordinates, not shifted). The sample has a fourth station, `station-4` the Goods Yard, on `s-west-link-3..6` just past the tunnel (platform row 13, side `'N'`); `goodsRun` (`{ stopIds: ['station-1', 'station-4', 'station-2'], yardId: 'station-4' }`) sits beside the layout, like `passingLoop`, naming the goods stops in job order (Northfield, the Goods Yard, Eastgate) and the one station the passenger timetable leaves out.
  `Layout.structures` (optional, default none) holds stations:
  `src/track/stations.ts` orders a station's pieces, lists its platform cells
  and measures its span along the loop; `src/render/station.ts` draws it
  (plan `plans/2026-11-15-railway-station.md`).
  `Layout.hill` (optional, plan `plans/2026-11-15-tunnel-through-hill.md`):
  absent means no hill and `version` stays 1. The sample's hill sits on the
  reserved tunnel stretch, its `tunnel.pieceIds` the very same value as
  `reservedZones.tunnel.pieceIds`; the checker refuses a hill that buries
  other track, a tree, a road or a platform, and one narrower than
  `MIN_HILL_WIDTH_CELLS` (3) squares across its tunnel.
- `src/render/` + `src/app.ts` — rendering. `src/render/*` builds the
  three.js scene graph (board, road, track, scenery, lights, viewport maths,
  `cameraKeys.ts` (the camera's key map and held-key maths, pure; imports only the type `KeyLike` and `isTypingTarget` from `src/drive/keys.ts`),
  `locomotive.ts`, the engine, its two quartered side rods (`placeRods`,
  pinned where the wheel marks are, with brass bosses), its two cylinders with slide bars, sliding crossheads and tilting main rods to the middle wheels (`placeMainRods`, the one rotating part), above each slide bar a return crank, eccentric rod and expansion link rocking on a fixed trunnion (`placeValveGear`, the first part pivoted on the frame), and the engine's placement on a pose; `wagons.ts`, the freight consist — coal wagon, tanker, brake van (`consistKinds`; `setConsistLength` re-dresses the pool so the brake van is last), one frame and wheel set shared by every kind, placed each frame; `coaches.ts`, passenger coaches on the wagons' underframe, longer than a wagon and sized from `COACH_LENGTH` (`placeWagons`/`spinWheels` place them); `wheels.ts` (`addWheelMark`, `spinWheels`: the
  one place that knows the wheel spin sign); `road.ts` draws the
  road under the ballast, `sweep.ts` holds the profile sweep the road, track
  and tunnel lining share; `hill.ts` draws the mound, the two stone portals
  and the unlit tunnel lining; `crossing.ts` draws the level crossing (deck, two barriers with
  lamps; `placeCrossing` moves the arms and lamps each frame); `cars.ts` draws six low-poly cars, three each way (`buildCars(2 * CAR_COUNT)`)
  (`buildCars`, `placeCars`, `carHeightAt`: they ride up onto the crossing's deck);
  `turnout.ts` (`buildTurnouts`: a `turnouts` child of the world holding one `turnout:<id>` group per turnout, a `pad` over its cell and a `blade`
  at its toe, `setTurnoutIndicator`), `pick.ts` (`pickTurnout`: the only raycast, over that group alone) and `viewport.ts`'s `pointerToNdc`;
  `viewport.ts` also holds the camera's
  `polarLimit`, `closeLimits` and `liftOffset`, which keep it above the hill;
  `daylight.ts` (plans `plans/2026-11-15-time-of-day-dusk.md` and
  `plans/2026-11-21-night-and-day-cycle.md`) holds the three-way `TimeOfDay`
  (`'day' | 'dusk' | 'night'`, in `TIME_OF_DAY_ORDER`) and its state: `blend`
  is a position in `[0, 2]` (0 day, 1 dusk, 2 night), `cycleTimeOfDay` steps
  the target, `startCycle`/`stopCycle` run the day by itself and
  `stepDaylight` moves either; `daylightAt(position)` blends every light value
  between the two neighbouring keyframes; `applyDaylight` moves the sun (the
  moon at night), recolours the sky light and background and sets
  `emissiveIntensity` on every mesh tagged with `markGlow` (`{ day, dusk,
  night? }`, night defaulting to dusk), and `intensity` on any `SpotLight` or `PointLight` so tagged (the two lamp lights per station, `station.ts` `LAMP_LIGHT`, cast no shadow) — the station lamp heads and the house
  and station windows are tagged, and `collectGlow` lists them once at
  start-up so the per-frame loop never walks the scene. The time-of-day
  button (the `.label` child = the setting shown, `data-time-of-day` picks its icon) and Run the day (`aria-pressed`) sit
  beside Focus board; `src/app.ts` steps the state each frame;
  the station lamp heads glow `stationLampGlow`, kept apart from the engine
  headlamp's `lampGlow`; `engineGlow.ts` holds the engine's glow levels, the
  deterministic `fireboxFlicker(seconds)` and `flickerFirebox`, the one glow
  part written every frame (plan
  `plans/2026-11-21-cab-glow-and-firebox-flicker.md`);
  `smoke.ts` (`buildSmoke`: a fixed pool of sprites sharing one generated
  `DataTexture`; `placeSmoke`, which draws each puff with its own width and height) and `locomotive.ts`'s `chimneyTop` (the puffs'
  birthplace);
  `people.ts` (`buildPeople`: three `InstancedMesh` per station for the people,
  `place(seconds)` each frame));
  `board.ts` (plan `plans/2026-11-29-realistic-table-edges.md`) builds the board as a slab the size of the grass, the grass, a `verge` of four earth strips on it and a `fascia` (four plank boards from the slab's underside to `LIP_HEIGHT` above the grass, plus four octagonal `corner-*` posts; the outer footprint is still `FRAME_MARGIN` beyond the grass); the fascia is in the shadow pass and is not given the night fill;
  the room (plan `plans/2026-11-28-pixel-art-room-around-board.md`), at toy
  scale (a cell is about 4 cm): `room.ts` builds a closed room 130 × 110 × 65
  around the board in world space, a sibling of the world — the board's table
  stands near the north-west corner (17 units of floor to the west and north,
  floor 19 below the grass; four legs joined by an apron of four rails under the slab) and the open east end has a desk against the east
  wall under a window, an office chair, a person typing at a laptop, a lamp, a
  rug, a door, a shelf and a poster, with striped wallpaper, a skirting board
  and a cornice. `person.ts` is the seated figure at real size and
  `animatePerson`, `idle.ts` its pure idle pose, `pixelTexture.ts` the tiny
  `DataTexture`s every room surface wears (`tiled(texture, w, h, texelSize)` takes an optional texel size, so the board tiles them finely), `roomCamera.ts` the pure room maths:
  `clampInsideRoom` keeps the camera inside the walls, floor and ceiling;
  `deskView(room, aspect, fov)` is the Look at desk view (a button beside Focus
  board, and key 9), lengthened on a narrow screen until the seated group fits;
  `clampViewTarget` lets the screen's centre rest anywhere over the room's
  floor in desk mode (until Focus board, 0 or Follow train) and holds it over
  the board otherwise. `daylight.ts` also has `markSkyPane`/`collectSkyPanes`,
  so the window pane takes the sky colour, and `markRoomSurface`/
  `collectRoomSurfaces`/`roomFillAt`, a dim moonlit emissive on every room
  surface so no wall goes black at night (the board is not lit by it).
  All of `src/render/*`
  constructs in plain Node, which is the seam the tests use; only `src/app.ts`
  touches `WebGLRenderer` and `OrbitControls`, and no test imports it.
  `trackpad.ts` (touchpad and touch-screen gestures, pure: `classifyWheel` tells a mouse wheel, a touchpad scroll and a pinch apart; `touchpadStep`/`gestureStep` turn a two-finger scroll, Shift/Option-scroll and a Safari pinch-twist into a camera-key step, and `twoFingerStep` does the same for two fingers on a touch screen (pinch, twist, slide, as on a phone; the orbit controls keep only one finger); `app.ts` adds them to the held keys' step each frame).
  `glyphs.ts` (plan `plans/2026-11-15-letter-station-name-sign.md`: the 5×7 block-letter glyph table and pure text-layout maths, no `three` import; `station.ts` letters the sign from it, one `InstancedMesh` per face).
  `station.ts` takes `StationOptions.yardIds`: a station whose id is listed is drawn as a goods yard (no `canopy`, no `bench-*`; a `crane` of `mast`/`jib`/`cable`/`hook` and `goods-1..3` stacks), `buildWorld` forwards the option, and `people.ts`/`waiting.ts` build nothing for those ids; `wagons.ts` has `showLoad(group, load)`, which dresses the first wagon as an open wagon with a `load-bed` and `crate-1..N`, `sack-1..N`, `log-1..N` (the fourth on top) or `churn-1..N` by the load's kind (visual only; the mass table still reads `consistKinds`).
  `station.ts` also stands a stop board at each of the station's two marks, read from `src/drive/stopScore.ts`'s `stopMark` (the one home of the mark) and placed by `besidePath` in `src/track/path.ts`.
  `follow.ts` (follow-the-train target maths and the F key; imports `isTypingTarget` from `src/drive/keys.ts`, pure, as `cameraKeys.ts` does; with `station.ts`'s `stopMark` import these are the only render → drive imports).
- `src/drive/` — pure driving logic (`tap.ts`: `classifyTap` tells a tap from a drag or a pinch, pointer type never read, and `tapListener.ts`
  is its DOM adapter on the canvas, which never calls `preventDefault`; `throttle.ts` state + `stepThrottle(dt)`,
  `keys.ts` key → action (and `THROTTLE_SHORTCUTS`, the one table the key caps and `aria-keyshortcuts` in `index.html` come from; `src/drive/shortcuts.test.ts` keeps them in step), `controls.ts` the throttle's DOM adapter, whose `data-phase` / `data-direction` on `#throttle` drive the readout tint (the panel's `--throttle-tint` sets the readout border) and the pressed look of the active button in `styles/controls.css` (pinned by `throttleStyles.test.ts`), `gauge.ts` (`gaugeReading`: the notch pips and speed-bar fractions the panel paints), `timetablePanel.ts` the timetable's; `panels.ts` the pure fold/peek state of the panels and `panelsSlot` (the page wires only the objective's; a fold remembered for another panel is ignored), `panelControls.ts` its DOM adapter); imports nothing
  from `src/render/` or `three`; `src/app.ts` joins `throttle.speed` to the
  locomotive once per frame (plan `plans/2026-11-15-locomotive-throttle.md`).
  `timetable.ts` (plan `plans/2026-11-15-timetable-and-passengers.md`): the pure timetable — `stepTimetable(state, dt, input, config)` with a `MAX_STEP_SECONDS` cap, `punctuality`, `describeCountdown`; `timetablePanel.ts` paints it (`attachTimetablePanel`, on change only). `src/track/stations.ts` gains `spanContains`/`trainAtPlatform` (the whole train beside the platform, either direction); `src/render/waiting.ts` (`buildWaiting`) is a pool of platform figures of which the first `n` show (`setCount`).
  `train.ts` (`TrainKind`, `asTrainKind`: freight or passenger, unknown reads as freight); `controls.ts` also holds `attachTrainControls`, the Freight/Passenger buttons.
  `load.ts` (plan `plans/2026-11-15-braking-gradient-and-weight.md`):
  `trainMass`, `loadedConfig(config, load)` returns a `ThrottleConfig` whose
  rates account for the wagons and gradient (`WAGON_MASS_BY_KIND`: open 0.25, brake van 0.30, tanker 0.40, coal 0.55; `trainMass` sums the optional `TrainLoad.kinds` from `consistKinds`, and a missing or unknown kind weighs as an open wagon); `travelGradient` signs the slope
  by direction; the gradient input is 0 until a sloped stretch exists.
  `stopScore.ts` (plan `plans/2026-11-15-station-stop-challenge.md`) judges a halt alongside a platform against a mark half a square before its far end (`cameToRest`, `leadingEdge`, `scoreStop`, `describeStop`); the best score is per visit, in memory, shown in `#stop-readout`.
  `delivery.ts` (plan `plans/2026-11-21-first-game-rules-goods-delivery.md`): the goods delivery rules, pure — jobs (`makeJob`), the dwell, the clock, `latePay`, `stepDelivery`, `describeDelivery`, `pairCycle` (every ordered pair of the goods stops, chained), `PAY_PER_UNIT`, `UNIT_CYCLE`, `loadAboard` (the load aboard, from the end of loading to the end of unloading); `src/app.ts` steps it once per frame after `trainOnLoop` (beside the timetable) and paints `#delivery-readout`.
  `throttle.ts` also has `throttleEffort` (how hard the engine works, 0 to 1).
  `consist.ts` is the train's length (`clampWagonCount`, `canChangeWagons`,
  `changeWagons`, `describeWagons`); `controls.ts` also holds
  `attachWagonControls`. `TrainLoad.wagonCount` is the length chosen on screen.
  Per frame, `startApp` runs: `Timer` `dt` → `stepThrottle` →
  `route.advance(distance, advanceAlong(…) − distance, settings, …)` (the route, not the loop path, places the engine and the wagons; the
  step is what really moved; a loop distance is kept for the crossings and the station) → dress the lead wagon's load on change (`loadAboard` → `showLoad`, after the delivery step) → wheel
  angles and `stepSlack(slack, step, dt)` → `stepSoundCues` → `player.play` → step and place the crossings, place engine, `stepSmoke` → `placeSmoke`, place wagons, spin
  their wheels (only the chosen consist, wagons or coaches, is placed and spun) → step and place both streams of cars (they read this frame's crossing state), then `stepCarSounds` for each stream → paint the readout and gauge → `controls.update()` → `player.place(soundPlacement(…))` then `player.playCars(…)` after the camera lift → render. The orbit controls'
  own keyboard handling is never enabled; the camera keys are `cameraKeys.ts`,
  applied by `src/app.ts` by writing target and position, the throttle keys
  `src/drive/keys.ts`, and the two key sets are disjoint by test.
- `src/drive/session.ts` and `src/drive/storage.ts` (plan
  `plans/2026-11-15-remember-session.md`): `storage.ts` is the guarded adapter
  (`KeyValueStore`, `safeStore`, `browserStore`; the only non-test file naming
  `localStorage`); `session.ts` is the versioned record (`SESSION_VERSION`,
  `decodeSession`, `encodeSession`, `migrateSession`), the slots
  (`defineSlot`, `readSetting`, `writeSetting`), `cameraPoseSlot`, `panelsSlot` (in `panels.ts`, the second slot) and the
  settle timer `stepSaveTimer`. `clampCameraPose` in `src/render/viewport.ts`
  pulls a remembered view inside today's limits; `startApp` takes
  `ui.store`. To remember a setting, define a `SessionSlot` with `defineSlot`
  in your own module and call `readSetting`/`writeSetting`; never bump
  `SESSION_VERSION` for an added key — a version bump is for a shape change
  that needs an additive `MIGRATIONS` entry.
- `src/sound/` — sound, synthesized in the browser (no samples, nothing
  fetched): `cues.ts` (`stepSoundCues`: chuffs per wheel turn, squeal, clanks
  from the slack, pure), `synth.ts` (recipes as plain numbers, seeded noise),
  `player.ts` (the one Web Audio adapter over `AudioContextLike`; silent and
  context-free until `unlock()`), `keys.ts` (H, M; `isWhistleKey` for the release), `hold.ts` (`stepWhistleHold`: who is holding the whistle, the 0.35 s minimum, the 8 s cap; pure, clock passed in), `controls.ts` (the DOM
  adapter: Whistle and Mute buttons, the whistle held by `pointer*` and H `keydown`/`keyup`, released by blur and a hidden tab; the mute word goes into the button's `.label` child and `data-muted` picks its icon; first-gesture unlock, hidden-tab pause), `cars.ts` (`stepCarSounds`: per-car hum level from speed and the one-per-wait honk, deterministic from `hashUnit`; `player.playCars` gives each car its own hum voice and spatial stage before the mute master), `spatial.ts` (`soundPlacement`: camera-space engine position → stereo pan and distance gain, pure; the engine's sounds run through one spatial gain and stereo panner and each car has its own, all before the mute master).
  Imports `src/track/` and `src/drive/` only; never `three` or `src/render/`
  (lint gate). `src/app.ts` is the one place that names `new AudioContext()`.
- `src/render/` and `src/app.ts` may import `src/track/` and `src/layouts/`,
  and `src/app.ts` imports `src/drive/`; never the reverse (lint gate). The
  exceptions are `src/render/follow.ts` and `src/render/cameraKeys.ts`, which import the pure
  `isTypingTarget` from `src/drive/keys.ts`, and `src/render/station.ts`, which imports the pure
  `stopMark` from `src/drive/stopScore.ts` for the stop board.

**Board space.** Origin at the board's north-west corner; `x` grows east with
`col`, `z` grows south with `row`; north is −z; `CELL_SIZE` is 1. Cell
`(col,row)` is centred at `(col+0.5, row+0.5)`. `buildWorld` shifts everything
so the board's centre sits on the world origin with `y` up; the grass top is
`y = 0`.

**Pieces.** A port is the midpoint of a cell edge. Rotation is quarter-turns
clockwise seen from above (N → E → S → W). A pose's `heading` is the yaw
about +y that turns +x onto the direction of travel,
`atan2(−tangent.z, tangent.x)`; models are built nose along +x.

| Kind | Rotation 0 | 1 | 2 | 3 |
|---|---|---|---|---|
| `straight` | W, E | N, S | E, W | S, N |
| `curve` | N, E | E, S | S, W | W, N |
| `turnout-left` | W, E, branch N | N, S, branch E | E, W, branch S | S, N, branch W |
| `turnout-right` | W, E, branch S | N, S, branch W | E, W, branch N | S, N, branch E |

A turnout lists toe, through port, then its branch port. `portsOf` returns
only toe and through (the main route); `allPortsOf` adds the branch and
`divergingPort` names it. The branch is a single-cell quarter curve from the
toe, and `legsOf` (in `geometry.ts`) gives a turnout's two drawn legs; the
train's path treats a turnout as its straight leg.

A curve is a quarter circle of radius `CELL_SIZE / 2` centred on the cell
corner between its two port edges. Rails sit `TRACK_GAUGE / 2` either side of
the centreline; sleepers are spaced along it, inset half a spacing from each
end.

**Runtime.** No server and no network at runtime; everything ships in the
bundle. The storage use is two remembered settings, the view and which panels are folded (one versioned record under
the key `model-trains:session` in the browser's `localStorage`, read and
written only through `src/drive/storage.ts`), and the saved layout (an envelope `{ format, base?, layout }` under `model-trains.saved-layout`, read by `src/track/savedLayout.ts`, never deleted by loading, even when unreadable). A browser that refuses storage, or
a note that is missing, damaged or from another version, behaves as nothing
saved and shows no error. No deployment target chosen yet — `.github/workflows/deploy.yml`
is a manual (`workflow_dispatch`) build-and-upload stub; `ci.yml` runs the
four gates on every push and pull request.

**Decisions** (2026-11-14, plan `2026-11-14-threejs-model-train-map`):

- Grid pieces (straights, quarter curves) over free-form splines: a layout is
  a plain list a checker and later an editor can reason about.
- TypeScript held at 6.0.x: `typescript-eslint` 8.72.2 accepts
  `typescript >=4.8.4 <6.1.0`. Do not upgrade TypeScript to quiet a peer
  warning.
- The scene graph is tested in Node without WebGL; the picture itself is a
  manual check.
- three.js 0.187 removed `PCFSoftShadowMap` (it falls back with a warning), so
  the renderer uses `PCFShadowMap`.

**Decisions** (2026-11-15, plan `2026-11-15-locomotive-throttle`):

- The throttle is a pure state machine with a clamped `dt`; the DOM adapter
  holds no rule. Frame time comes from three's `Timer` (`Clock` is deprecated
  since r183).

**Decisions** (2026-11-15, plan `2026-11-15-add-turnout-track-pieces`):

- Turnouts are a kind pair (`turnout-left`, `turnout-right`), each one cell:
  a straight through route with a quarter-curve branch. `portsOf` is the
  through route, so path, station and tunnel code needed no change.
- `version` stays 1; an older build shows an `unknown-kind` issue rather
  than drawing a turnout.

**Decisions** (2026-11-15, plan `2026-11-15-switch-turnouts`):

- A tap or click on a turnout's pad flips it (the pad is the only pick target); one occupied by the engine or a wagon refuses, silently.
  Settings are closure state in `startApp`, not in `Layout`, and are not saved. A train from a split leg always passes through to the
  toe; only a facing move (or the rear leading, in reverse) obeys the setting. On a branch the crossings and the station keep reading a
  loop distance that is held where it was plus the step, and snaps back to the real one once the engine is on the main loop again. The stop score and the
  timetable's boarding count only while `trainOnLoop` holds, so a train standing on a branch is never graded or boarded.
  Follow-ups: a layout picker, a remembered setting per layout.

**Decisions** (2026-11-15, plan `2026-11-15-braking-gradient-and-weight`):

- Weight and gradient enter the throttle only through a per-frame
  `ThrottleConfig` from `loadedConfig`; the gradient input is 0 until a sloped
  stretch exists.

**Decisions** (2026-11-15, plan `2026-11-15-time-of-day-dusk`):

- Lamps and windows glow by emissive materials; each station lamp also carries one non-shadow `PointLight` (`LAMP_LIGHT`, two per station), present from build and driven by intensity only, so the shader never recompiles on toggle and no extra render pass exists. The fade
  lasts 1.5 s (`DUSK_SECONDS`), eased with `ease`. The sun moves on a sphere of
  constant radius so its shadow camera stays valid. Nothing is persisted.

**Decisions** (2026-11-28, plan `2026-11-21-night-and-day-cycle`):

- Night is a third keyframe; the blend is piecewise between neighbours, so the
  day and dusk ends are pinned to exactly what the Day/Dusk card set. A manual
  step fades one setting per `DUSK_SECONDS`, so Night → Day passes back
  through dusk. The moon is the same directional light on the same radius,
  higher (about 50°) and from the east.
- Run the day: `CYCLE_SECONDS = 240` for day → dusk → night → dusk → day, no
  holds at the ends; a long frame moves it at most `DUSK_SECONDS` worth.
  Stopping settles to the nearest setting (not a literal freeze) so the button
  label stays true; the time-of-day button during a run stops it and aims one
  past the nearest.

**Decisions** (2026-11-15, plan `2026-11-15-smoke-and-steam`):

- Smoke is a pure pooled simulation drawn with sprites and a generated
  `DataTexture`, never a canvas texture or a point cloud (point size is clamped
  on mobile GPUs). The wheel-beat module `src/track/beats.ts` is shared with
  the sounds card.

**Decisions** (2026-11-21, plan `2026-11-21-smoke-reacts-to-tunnel`):

- Obstacles reach the smoke only through `SmokeInput.confine`, a pure `(previous, moved, step) → Puff` hook, so `smoke.ts` knows nothing about hills and a layout without a tunnel runs the unchanged path.

**Decisions** (2026-11-15, plan `2026-11-15-train-sounds`):

- Sound is synthesized with Web Audio, never recorded samples: nothing is
  bundled or fetched. The audio context is created on the first click, tap or
  key press. The mute flag is in memory only; the remember-session card may
  persist it.

**Decisions** (2026-11-21, plan `2026-11-21-train-sounds-follow-camera`):

- Stereo pan plus gain, not `PannerNode`/HRTF; one shared position for the whole train. The projection uses `|z|` so an engine behind the camera keeps its side instead of flipping. Pan and gain glide with `setTargetAtTime` (`SPATIAL_GLIDE_SECONDS`); without `createStereoPanner` only the distance gain applies.

**Decisions** (2026-11-29, plan `2026-11-29-car-engine-and-horn-sounds`):

- One voice per car with its own pan and gain, wired into the master (the engine keeps its one shared stage). The honk is a hash of the car id and the wait index, at most one per wait; a stopped car is "waiting" only with a closed stop line within `QUEUE_REACH` ahead. Hum and horn loudness are pinned under the chuff and whistle by test. Both streams share one `CarSoundState` (ids never overlap); each is stepped with its own stop lines.

**Decisions** (2026-11-21, plan `2026-11-21-hold-h-long-whistle`):

- The whistle is held, not one-shot; the hold logic is a pure state machine driven by a caller-supplied clock, stopped on the frame tick.

**Decisions** (2026-11-15, plan `2026-11-15-choose-train-length`):

- Train length changes only while stopped; the eight wagon meshes are built
  once and the surplus hidden by `placeWagons`.

**Decisions** (2026-11-28, plan `2026-11-15-timetable-and-passengers`):

- Timetable numbers are config (`DEFAULT_TIMETABLE_CONFIG`): departures every 60 s from a headway after each stop, arrivals a fixed rate (one per 5 s, no randomness), platform capacity 12, 8 seats per coach, boarding once per stop after a 3 s dwell with the whole train still beside the platform, half of those aboard getting off first, on time within 10 s. Nothing is stored; every visit starts fresh.
- The waiting people are a separate pool (`buildWaiting`), planned by `planWaiting` clear of the people `buildPeople` always draws; `buildPeople` and its tests are untouched. A train longer than the platform (many coaches on the eight-cell platform) never counts as at the platform and so boards nobody.
- The coach count for the seat limit is `wagonCount`, the length chosen on screen.

**Decisions** (2026-11-28, plan `2026-11-28-pixel-art-room-around-board`):

- The room bounds the camera: `clampInsideRoom` keeps it inside, and
  `controls.maxDistance` is `max(fit * 2, roomReach)` so the whole room can be
  seen. The start view is still the board's own fit (slid along the ceiling
  where it would pass through it); a camera offset the person chose is kept
  apart from the drawn one, so a wall never shortens it for good.
- No room part is in the shadow pass; the sun's shadow camera still covers
  only the board, so the table casts no shadow on the floor.
- Room textures are `DataTexture`s made in code from palette colours
  (`NearestFilter`, no image file, no loader, no network).

**Decisions** (2026-11-29, plan `2026-11-29-realistic-table-edges`):

- The table is legs plus an apron (`apron-N/E/S/W` under the slab, a room part: night fill, no shadows). The fascia is part of the board: sun-lit, in the shadow pass, no night fill. The lip is `LIP_HEIGHT` 0.06 and no track sits on an edge cell; the road's west exit passes through the lip (a notch is a follow-up).

**Decisions** (2026-11-29, plan `2026-11-29-lane-into-wood-station-car-park`):

- A car park is a one-port road kind (`'car-park'`), additive: `version` stays 1 and an older build shows `unknown-kind`. A car park on the drive is crossed along its entrance axis until the parking card; nothing drives into the sample's car park yet.

**Decisions** (2026-12-01, plan `2026-12-01-widen-station-car-park-two-squares`):

- A wider car park is a car park plus annexes (`'car-park-annex'`), one square each, joined by adjacency on the car park's sides (same rotation, never in front of the entrance or behind the bays), never a multi-cell piece. `version` stays 1; an older build shows `unknown-kind`. The parking logic lists bays through `carParkSquares` + `carParkBayCentres`.

**Decisions** (2026-11-28, plan `2026-11-28-rework-map-three-stations`):

- The timetable calls at every passenger station in loop order starting at Northfield (`advanceTarget`), and never at the Goods Yard; `WaitingRig.setCount(n, stationId)` shows the crowd at the target station and none at the others. The sample file keeps two numberings (the original block shifted by `LAYOUT_OFFSET`, the extension in board coordinates).

**Decisions** (2026-11-30, plan `2026-11-21-first-game-rules-goods-delivery`):

- The game clock runs on the same capped `dt` as the throttle. Pay is whole coins (20 a crate), a coin per late second off, floored at a quarter. The Goods Yard is a plain `Station`, so the stored shape did not grow; it is kept out of the timetable by id through `goodsRun`, not by a field on `Station`. Jobs alternate Northfield and the yard, crates 3, 4, 2; loading needs 2 s stopped wholly on the main loop.

**Decisions** (2026-12-04, plan `2026-12-04-more-goods-kinds-and-a-third-stop`):

- Jobs chain through every ordered pair of the listed goods stops by `pairCycle` (an Eulerian circuit of every ordered stop pair, nearest step forward first, so each job starts where the last ended), with the kind and the count cycling in lockstep; no randomness, no choice. The goods table lives in `src/track/goods.ts` so render and rules share it without a render → drive import; pay per unit is a drive rule (`PAY_PER_UNIT`). Coal is not a goods kind: the empty consist's first wagon is already a coal wagon. The goods stops are `goodsRun.stopIds` beside the layout, never a field on `Station`, and a stop the layout lacks drops out of the run (fewer than two: no goods jobs).

**Decisions** (2026-12-01, plan `2026-12-01-goods-yard-look-and-wagon-crates`):

- The yard look is an option on the builders (`yardIds`, from `goodsRun`), not a field on `Station`. The crates are a body swap on the lead wagon driven by `cratesAboard` on change ("dress the lead wagon's crates on change", right after the delivery step each frame), visual only. The yard's people pools are not built rather than hidden.

**Decisions** (2026-11-21, plan `2026-11-21-in-browser-layout-editor`):

- Editing produces a new `Layout` of the unchanged stored shape and holds it in memory only; the checker is the editor's judge, plus one editor rule that the track be a single closed loop before the train returns. A tap is a one-pointer press under 8 px and 300 ms, classified in `src/drive/tap.ts` and shared with the turnouts. Leaving edit mode on a changed layout restarts the app on it rather than rebuilding every derived system in place. Follow-ups: editing the station and hill (save and load, undo and editing the road have since landed).

**Decisions** (2026-11-21, plan `2026-11-21-save-load-layout-in-browser`):

- The saved layout is an envelope with its own `format`; a `Layout` `version` above 1 or a higher `format` means do not draw, do not delete; additive keys never bump either number; the decoder copies known keys into fresh objects and leaves meaning to `validateLayout`. One saved copy, saved on a clean Done editing, deleted only by Back to the shipped layout and by the deliberate clear after a failed write (so a reload never shows a stale older copy), or overwritten by the next save; loading never deletes. `remembered.ts` is a thin guard over `storage.ts` (which still alone names `localStorage`); a re-save by an older build drops keys it does not know.

**Decisions** (2026-11-21, plan `2026-11-21-edit-road-in-layout-editor`):

- The editor edits the road through a layer switch, not separate tools; a level crossing is two pieces on one square and each layer's Remove lifts only its own; the editor never refuses road on track — the checker's `road-on-track`, `road-disconnected` and `road-on-platform` lines are shown live instead; while editing, anything that drives the road is hidden and paused, and a changed layout restarts the app so it is rebuilt from the new layout on leaving. Case applied for the cars: `src/render/cars.ts` and `src/render/crossing.ts` exist.

**Decisions** (2026-12-01, plan `2026-12-01-shape-the-hill-in-the-editor`):

- The hill is shaped by a press that starts on the drawn mound: the handle is the mound cell under the pointer, the distance is grass-plane cells, so it snaps to squares; the orbit controls are disabled for that one press and re-enabled on release. The tunnel is re-derived as the straight run down the footprint's middle along its longer side; when none fits the old list is kept so the checker's own line explains it, and the mound still draws without its portals. Height is clamped, never refused. A drag is one undo step and a run of height changes is one. Adding or removing a hill is a follow-up.

**Decisions** (2026-11-21, plan `2026-11-21-editor-undo-redo`):

- Undo history is a pure past/present/future of `Layout` references, free because `applyTool` never mutates; it lives in `startApp`'s closure, survives leaving edit mode, and is handed to the fresh app Done editing starts on a changed layout (`onLayout(layout, history)` → `main.ts` → `resumeHistory`, kept only when it ends on that layout), and dies with the page; modifier chords are the editor's only modified keys and every plain-key rule returns `null` on Ctrl/Meta, so the two can never collide.

**Decisions** (2026-11-22, plan `2026-11-22-editor-start-from-empty-board`):

- An empty board is a legal `Layout` with `structures`, `road` and `hill` absent; the checker accepts it and the editor's loop rule, not a new `IssueCode`, keeps the train away and says so in words that distinguish an empty table from an unclosed one. Confirmation is an in-page prompt on the one panel tree, never `window.confirm`. A clear is one undoable step through `pushEdit`.

**Decisions** (2026-12-04, plan `2026-12-04-editor-pick-board-size-on-clear`):

- The board size is chosen in the Clear board question, 8 × 6 to 80 × 48, an editor rule (the checker's `board-size` still accepts any positive integers, so any saved layout loads). A size change is a whole swap: the world is re-centred and the board, room and sun refit in place, the camera limits recomputed through `resize()`, and Done editing restarts the app as any whole swap does. Nothing new is stored: `board.cols`/`board.rows` already are.

**Decisions** (2026-12-05, plan `2026-12-05-paint-track-and-road-in-editor`):

- Paint and Erase join the strip; the six tap tools stay. Paint is chosen when editing opens. Keys P and X, not 7/8, so the Tee card's key 7 is free. The line follows the pointer square by square (a diagonal drag is a staircase of curves; no L-snapping). Branching off the middle of a straight forms points on rail and a tee on road. Rail across perpendicular rail is refused on that square and the stroke carries on (no diamond crossing in the kit). Open ends are allowed while editing; the checker says when the train cannot come back. Turn on a turnout flips its hand, keeping the toe. Rail resolution reads passes through a square (side pairs), not a side mask, because a side mask cannot tell the two hands of points apart: the toe is the side the drawn curve shares with the straight, or, for a stroke that only starts or ends on the straight, the side facing back from the way the branch bends.

**Decisions** (2026-12-05, plan `2026-12-05-editor-resize-built-layout`):

- A built layout is resized one edge at a time; growing or shrinking the north or west shifts every `col`/`row` so the other edges hold still. What no longer fits is removed along with what depended on it, counted and named before Yes; nothing is repaired — the checker reports the dangling ends. A resize is one `pushEdit` and a whole swap through the board-size card's `retable()` (`isWholeSwap` also counts a shift that keeps the size, a track, road or scenery item under the same id on another square, so turnouts and crossings are redrawn); the people drawn at start-up show only while every station stands on its start-up squares (`sameStationSquares`); nothing new is stored.

**Decisions** (2026-11-15, plan `2026-11-15-remember-session`):

- One record under one key, with `version` inside it. A record with a higher
  version is still read slot by slot and keeps its version number when this
  build writes into it; unknown keys survive a write; a new
  setting is a `defineSlot`, never a version bump. The camera view is saved
  (the offset the person chose, `wanted`, not the camera slid inside the room)
  after it has held still 0.5 s and when the page is hidden, and is clamped to
  the current limits before the first frame. The throttle is never persisted.

## Conventions

The project's own non-negotiables. Each is enforced by a preflight check, a
verifier grep or a domain reviewer; a plan that breaks one is a plan that will
not pass. The planner reads these before writing, the implementer before
coding.

1. **Track logic is renderer-free.** Nothing under `src/edit/`, `src/track/`,
   `src/layouts/`, `src/drive/` or `src/sound/` imports `three`. *(lint gate, verifier grep)*
2. **Geometry has one source.** Every rail, sleeper and scenery position comes
   from `src/track/geometry.ts`; render code holds no track maths.
   *(bug auditor)*
3. **A layout is validated before it is drawn.** `validateLayout` runs first;
   issues are shown, never thrown past the page. *(verifier)*
4. **One palette.** `src/render/palette.ts` is the only file with a colour
   literal, written as a numeric `0x` value; no `#` colour strings anywhere in
   `src/`. *(verifier grep)*
5. **One canvas, both shells.** Mobile and desktop share one scene tree and
   branch in code on input and viewport — never a duplicate tree hidden by
   CSS. Every UI plan states what each does. *(preflight BLOCK)*
6. **No network at runtime.** No `fetch`, no CDN, no remote asset; everything
   ships in the bundle. No `process.env` in `src/`. *(verifier grep, security
   reviewer)*
7. **Dependencies are pinned exactly** and the lockfile is kept. A plan that
   adds one names the security reviewer. *(security reviewer)*
8. **Persisted shapes are forward-compatible.** `Layout` carries `version`; a
   reader gives a new key a default, tolerates an unknown or removed key, and
   any change to a stored shape is additive. *(integration reviewer)*
9. **Deterministic by default.** No `Math.random()` in world building;
   variation comes from a hash of an id. *(bug auditor)*
10. **Never commit or push** unless explicitly asked. A run inside its card
    worktree commits to that card's own branch; that is asked for.

The pack's preflight profile (`.claude/skills/buildidea/PREFLIGHT-web.md`) and the
verifier's standing greps are still written for a generic web app with a
server; conventions 4 and 6 are worded so that those checks come back empty
here.

## What the tests cannot see

The suite is hermetic: it builds the scene graph in Node and never draws a
frame. Green proves nothing about these surfaces:

- **Real WebGL rendering.** No test creates a renderer or draws a frame.
- **Shadows and colours as they actually look** on a real screen.
- **Pointer and touch input** on the orbit controls — drag, wheel, pinch — and a real click or tap on a turnout's pad (the classifier and the ray are tested, the live pointer stream is not).
- **Frame rate on a real phone.**
- **The pixel textures and the room as they look**, and the camera gliding and sliding along the ceiling under real input.
- **The built bundle running from a real static host.**
- **A real browser's storage surviving a real reload**, and the picture that results (the session record and the saved layout alike).
- **The editor's real pick**: a click or tap on a drawn frame landing on the square under the finger, and the problem pads and list reading clearly (the ray, the classifier and the rules are tested, the live pointer stream and the picture are not).
- **The hill drag**: a real press on the drawn mound, the orbit controls staying still while it is held, and the mound following a real finger or mouse.
- **The paint stroke under a real pointer**: the line appearing under a real finger or mouse, the view staying still while it is held, two fingers and a right-drag still moving it, and the preview keeping up on a phone (the stroke rules, the edge margin and the drag adapter are tested, the live pointer stream and the picture are not).
- **Sound as it is heard.** No test opens an audio device; the recipes and the schedule are checked, the timbre is not.

## Interview branches

`/buildidea` asks at most three questions from `.claude/skills/buildidea/templates/questions.md`.
Branches that the architecture above already settles should be answered from
this file rather than asked.
<!-- END DARK ARMY PACK -->
