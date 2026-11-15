# A road through the village and over the railway, and a lot more trees

- **Date:** 2026-11-15
- **Slug:** road-and-more-trees
- **Status:** implemented
- **Surfaces:** screen (the one full-window 3D view), data (the track layout description gains a road), docs (project context)
- **Stages:** mt-implementer | mt-verifier | mt-bug-auditor | mt-integration-reviewer
- **Area:** play
- **Depends on:** Build the first three.js model train map | Expand the map to 24×14 with a bent loop of track
- **Who benefits:** The person building this game, and later anyone who plays it.
- **Intended benefit:** The table reads as a little landscape — a road through the scene and woods — and the road is ready for a level crossing and cars.
- **Success criterion:** Opening the game shows a road running across the table and over the track at the crossing spot, plus clearly more trees than before, none sitting on track or road.

<!-- ================================================================
     PLAIN-LANGUAGE ZONE — this is what the user reads on the card.
     ================================================================ -->

## What this does

The table gets a grey road and two small woods, so it reads as a little landscape rather than a bare lawn with a train loop on it. The road starts as a short village street inside the loop, where two more houses join the one already there, turns south, crosses the railway at right angles on the spot that was set aside for the level crossing, and runs off the south edge of the table. Nothing is built at the crossing yet — no barriers, no cars — but the road is laid as its own set of pieces with a clear centre line, so the later level-crossing card can put cars on it without redrawing anything. Thirty more trees arrive in three shapes and sizes: a wood in the north-west corner inside the loop, a wood in the south-east bay beside the road, and singles dotted round the edges, none of them on the track, the road, or the ground kept clear for the station, the tunnel hill or the crossing.

## How I'll build it

1. The layout description can carry a road, and an older copy of the game that does not know about roads still opens the same description without complaint, by adding the road as a new optional part of the stored layout that is simply empty when missing, and keeping the version number as it is. This touches the stored shape, so the integration reviewer reads the change.
2. The checker that runs before anything is drawn knows the rules for roads: a road piece must be on the table, two road pieces cannot share a square, a tree or house cannot stand on the road, and a road piece may share a square with the track only where a straight road crosses a straight track at right angles — anywhere else a road on the track is reported as a problem, by extending the existing checker and its tests with those cases.
3. A road has a centre line and edges that a car could follow later, by giving the road the same straight-and-quarter-curve pieces as the track, so the existing track maths serves it, plus a helper that lists the road's pieces in driving order from the village end to the table edge.
4. The sample table gains the road itself: a village street with two new houses, the corner, and the long straight south over the crossing and off the edge, by adding twelve road pieces to the sample layout along the corridor the bigger-table card kept clear, with a test that the only square shared with the track is the reserved crossing.
5. The road appears on screen as a dark grey strip with a pale centre line, sitting just below the track so where they meet the track stays on top, by drawing the road the same way the track's ballast is drawn today, on both phone and desktop in the one shared scene.
6. Trees come in three shapes — a conifer, a round broadleaf and a tall pine — in a range of sizes, each tree choosing its shape and size from its own name so the picture is the same on every reload, and each tree standing a little off the middle of its square so a group of them reads as a wood rather than a grid, by extending the tree builder with the shape choice and a small, deterministic offset.
7. Thirty more trees are placed: a wood of eight in the north-west inside the loop, a wood of eight in the south-east bay beside the road, and fourteen singles round the margins, by adding them to the sample layout with a test that none stands on track, road or reserved ground.
8. The project notes mention the road, by adding the new road key and the road drawing module to the context notes.

## How you'll know it worked

- All four quality checks pass, and the test run reports more tests than before.
- The checker tests prove a straight road over a straight track at right angles is accepted, a road along the track, on a curve or on a bend is rejected, a tree on the road is rejected, two road pieces on one square are rejected, and a layout with no road at all still passes.
- The layout tests prove the sample road has twelve pieces in one unbroken run from the village end to the south edge, that it shares exactly one square with the track and that square is the reserved crossing, that there are thirty-five trees in all, and that no tree or house stands on the track, the road or any reserved square.
- The scene tests prove the road is drawn as one strip just below the track surface, that trees come in all three shapes across the sample, that every tree stands inside its own square, and that the scene is built identically every time.
- Opening the game shows a grey road leaving a little group of houses inside the loop, turning south, passing straight over the rails and running off the bottom edge of the table; two clumps of trees in three shapes plus single trees round the edges; nothing standing on the rails or the road. (needs you to check)

---

## Technical detail

Everything below is the implementation record — read by the implementer, the
verifier, and the preflight.

## Idea

Add a static road and more trees to the model railway map. The road is laid on the grid as its own data (straight and curve pieces), forward-compatible as a new optional key with a default on read. It runs through the level-crossing corridor that the bigger-table card reserved, crossing the track at right angles at the reserved crossing cell, connects to a little town of buildings inside the loop, and runs off the south board edge. At the crossing cell the road is simply drawn up to and under the track — no barriers; the later level-crossing card adds the crossing itself and cars that follow the road's centreline. The trees get variety (three shapes, a range of sizes, two small woods), placed deterministically from the existing hash, never on track, road or reserved cells.

## Context

**Requires two earlier cards merged first.** The code this plan changes exists only on branch `card/0ba376f0-build-the-first-three-js-model-train-map` (commit `29f8fb8`), not yet on `main`, and this plan assumes the plan `plans/2026-11-15-expand-map-bent-loop.md` ("Expand the map to 24×14 with a bent loop of track") is implemented on top of it: a 24 × 14 board, a 64-piece bent loop, and an exported `reservedZones` constant in `src/layouts/sample.ts` naming the `station`, `tunnel` and `crossing` zones. Every path below was read on `29f8fb8`; the 24 × 14 cells and ids come from that plan's tables. The track is not moved.

What this plan builds on, as it stands in the tree:

- `src/track/types.ts` — `Layout { version: 1; name; board; pieces: TrackPiece[]; scenery: SceneryItem[] }`, `TrackPiece { id; kind: PieceKind; col; row; rotation: Rotation }`, `SceneryKind = 'tree' | 'building'`, `IssueCode` union (nine codes). **This plan changes this file** (an optional `road` key, a `RoadPiece` type, four new issue codes), so the integration reviewer fires per the Reviewers table, and the change is additive: `version` stays `1`, `LAYOUT_VERSION = 1` in `src/track/constants.ts:16` is untouched. An older build given a layout with a `road` key ignores it (`validateLayout` reads only the keys it knows, through `asRecord`/`asArray`) and draws the map without the road; a newer build given a layout with no `road` key reads it as `[]`.
- `src/track/pieces.ts:51 portsOf(piece: Pick<TrackPiece, 'kind' | 'rotation'>)` — `straight` rot 0 = W,E / rot 1 = N,S; `curve` rot 0 = N,E / 1 = E,S / 2 = S,W / 3 = W,N. Because a road piece reuses `PieceKind` and `Rotation`, `portsOf`, `headingStep`, `cellKey` and the geometry below work on it unchanged.
- `src/track/geometry.ts` — `pointAlong` (private, line 58), `offsetCenterline(piece, offset)` (line 84, exported, typed on `Pick<TrackPiece, 'kind' | 'col' | 'row' | 'rotation'>`), `pieceCenterline` (line 100), `railLines` (line 109), `cellCenter` (line 16). The road's centreline and edges are thin exported wrappers over `offsetCenterline`, so convention 2 (geometry has one source) holds. The hash-driven in-cell scatter for trees is a pure function here too, so the renderer holds no position maths.
- `src/track/validate.ts:30 validateLayout` — walks `pieces` then `scenery`; `occupied` (line 64) is the set of track cells, `cells` (line 63) maps a cell to its track pieces. Road checks slot in between the track loop and the scenery loop and reuse `occupied`/`cells`. Convention 3: issues are returned, never thrown; `src/main.ts:22` shows them in `#message`.
- `src/track/connectivity.ts:25 traceLoops` — walks track pieces port to port. The road needs an *open* walk (two ends, not a loop), so a sibling `roadRoute` is added rather than bending `traceLoops`.
- `src/track/testLayouts.ts:5 makeLayout(pieces, cols, rows, scenery)` — the test fixture builder; gains an optional fifth `road` argument.
- `src/render/track.ts` — `Soup` (line 19), `at` (line 37) and `sweepBox` (line 44) are private helpers that sweep a rectangular profile along two side lines; the ballast at line 77 is exactly the shape a road slab needs. They move to a shared `src/render/sweep.ts` so `road.ts` can use them without duplicating the sweep.
- `src/render/scenery.ts` — `buildTree` (line 21) is one cone on one cylinder, scaled by `hashUnit(item.id, 1)`; `buildScenery` (line 60) puts every holder on `cellCenter` and twists it by `hashUnit(item.id, 5)`. Salts 1–5 are in use; this plan uses 6, 7 and 8.
- `src/render/hash.ts:10 hashUnit(text, salt)` — the deterministic FNV-1a fraction (convention 9).
- `src/render/palette.ts` — the only colour file; `PALETTE` gains `asphalt` and `roadLine` as `0x` numbers (convention 4).
- `src/render/world.ts:17` — `world.add(buildBoard(layout), buildTrack(layout), buildScenery(layout))`; `src/render/world.test.ts:26` pins the child names `['board', 'track', 'scenery']` and line 57–67 pins every scenery holder on its exact cell centre — both tests change with this plan.
- `src/layouts/sample.ts` — after the bigger-table card: `sampleLayout` (24 × 14, 64 pieces, 8 scenery items `tree-1`…`tree-5`, `building-1`…`building-3`) and `reservedZones` with `crossing.pieceIds = ['s-southeast-17']` at (17,8) and `crossing.clearCells = (17, 3..13) minus (17,8)`; `station.clearCells = (8..15, 0) ∪ (8..15, 2)`; `tunnel.clearCells = (0..2, 4..9)`. Track cells: row 1 cols 1..22, col 22 rows 1..8, row 8 cols 12..22, col 12 rows 8..12, row 12 cols 1..12, col 1 rows 1..12. Existing scenery: `tree-1` (0,0), `tree-2` (23,6), `tree-3` (4,4), `tree-4` (19,10), `tree-5` (6,13), `building-1` (5,9), `building-2` (20,4), `building-3` (14,11).
- `docs/context.md` — the Architecture section's layer list names the track, layouts and render modules; after this card it should also name the `road` key and `src/render/road.ts`. (On `29f8fb8` line 74 still says 8 × 6; the bigger-table card rewrites that line, and this plan only appends to it.)
- Conventions that bind: 1 (no `three` under `src/track/` or `src/layouts/`), 2 (positions from `geometry.ts`), 3 (validate before draw), 4 (palette only), 5 (one canvas, both shells — no input or viewport change here; mobile and desktop show the same road and trees in the one scene tree), 8 (additive stored shape, reviewed by `mt-integration-reviewer`), 9 (no `Math.random()`; variation from `hashUnit`).

### The road (12 pieces, ids `r-*`)

A village street inside the loop, a corner, and a long straight south through the crossing corridor to the south edge. Listed in driving order from the village end, which is also the array order in the layout:

| Id | Cell | Kind / rotation | Ports | Note |
|---|---|---|---|---|
| `r-town-19` | (19,4) | straight rot 0 | W, E | east end of the street; E faces `building-2` at (20,4) — the road leads up to the house |
| `r-town-18` | (18,4) | straight rot 0 | W, E | |
| `r-corner` | (17,4) | curve rot 1 | E, S | turns the street south into the corridor |
| `r-south-5` … `r-south-7` | (17, 5..7) | straight rot 1 | N, S | inside the loop |
| `r-south-8` | (17,8) | straight rot 1 | N, S | **the crossing** — shares its cell with track `s-southeast-17` (straight rot 0, W–E); right angles |
| `r-south-9` … `r-south-13` | (17, 9..13) | straight rot 1 | N, S | through the south-east bay; `r-south-13`'s S port leaves the board |

All twelve cells are inside the board; (17, 4..13) lie in the reserved crossing corridor (which this card is allowed to use — it was kept clear *for* the road); (18,4) and (19,4) are ordinary inside cells. No cell other than (17,8) is a track cell. None holds existing scenery.

### New scenery (30 trees + 2 buildings, literal entries, one per line)

| Group | Ids | Cells |
|---|---|---|
| Town houses | `building-4`, `building-5` | (18,3), (19,5) — north and south of the street |
| North-west wood (around `tree-3` at (4,4)) | `tree-6` … `tree-13` | (3,3), (4,3), (5,3), (3,4), (5,4), (3,5), (4,5), (5,5) |
| South-east wood (east of the road, beside `tree-4` at (19,10)) | `tree-14` … `tree-21` | (19,11), (20,11), (21,11), (19,12), (20,12), (21,12), (20,13), (21,13) |
| Singles | `tree-22` … `tree-35` | (3,0), (18,0), (21,0), (23,0), (23,10), (23,13), (0,12), (2,13), (10,13), (9,9), (8,11), (15,6), (10,5), (7,7) |

Checked against the track cells, the road cells and every `reservedZones.*.clearCells` above: none collides. (Row 0 cols 8..15 and row 2 cols 8..15 are the station strips — no tree there; cols 0..2 rows 4..9 are the tunnel hill — no tree there; col 17 rows 3..13 — no tree there.) Totals after this card: 35 trees, 5 buildings, 40 scenery items.

## Files to change

| File | Change |
|---|---|
| `src/track/types.ts` | Add `export type RoadPiece = TrackPiece;` (doc comment: same grid semantics, drawn as road); add `road?: RoadPiece[]` to `Layout` with a doc comment saying it is optional and read as `[]` when absent; extend `IssueCode` with `'road-out-of-bounds' \| 'road-overlap' \| 'road-on-track' \| 'scenery-on-road'`, one per line. `version: 1` unchanged. |
| `src/track/constants.ts` | Add `ROAD_WIDTH = 0.5` (the slab), `ROAD_LINE_WIDTH = 0.03` (the centre marking), `TREE_SCATTER = 0.6` (fraction of a cell a tree may wander within). `LAYOUT_VERSION` unchanged. |
| `src/track/geometry.ts` | Add `roadCenterline(piece)`, `roadEdges(piece, width = ROAD_WIDTH)` and `scatterInCell(col, row, u, v)`. |
| `src/track/connectivity.ts` | Add `roadRoute(layout)` — the road's piece ids in driving order from the first open end. |
| `src/track/validate.ts` | Read `root.road` as an array defaulting to `[]`; validate it; add the `scenery-on-road` check. |
| `src/track/testLayouts.ts` | `makeLayout(pieces, cols, rows, scenery, road = [])` sets `road` only when given (so the "no road key" case stays testable). |
| `src/track/validate.test.ts` | Road cases (see Test plan). |
| `src/track/geometry.test.ts` | Cases for `roadCenterline`, `roadEdges`, `scatterInCell`. |
| `src/track/connectivity.test.ts` | Cases for `roadRoute`. |
| `src/layouts/sample.ts` | Add `road: [...]` (the 12 pieces above, the straights generated with the same `straightsAlongCol` helper the bigger-table card introduced, prefix `r-south`), add `building-4`, `building-5` and `tree-6` … `tree-35` as literal entries. |
| `src/layouts/sample.test.ts` | Road and tree cases (see Test plan); extend the "no scenery on a reserved cell" case with road cells. |
| `src/render/track.ts` | Import `Soup`, `at`, `sweepBox` from `./sweep` instead of defining them; no behaviour change. |
| `src/render/palette.ts` | Add `asphalt: 0x4a4a4f` and `roadLine: 0xe8e2cf`. |
| `src/render/scenery.ts` | Three tree variants chosen by hash; trees scattered within their cell; buildings unchanged. |
| `src/render/world.ts` | Add `buildRoad(layout)` between the board and the track. |
| `src/render/world.test.ts` | Child names become `['board', 'road', 'track', 'scenery']`; the cell-centre test splits into buildings (exact centre) and trees (inside the cell); new road and tree-variant cases. |
| `docs/context.md` | Architecture layer list: mention the optional `road` key on `Layout`, `roadRoute`/`roadCenterline`, and `src/render/road.ts` + `src/render/sweep.ts`. |

## New files

| File | Purpose |
|---|---|
| `src/render/sweep.ts` | `Soup`, `at` and `sweepBox`, moved verbatim from `src/render/track.ts`, exported. |
| `src/render/road.ts` | `buildRoad(layout: Layout): Group` — the asphalt slab and centre line for every road piece. |

## Steps

1. **Grow the stored shape additively** (plain step 1). In `src/track/types.ts` add `RoadPiece`, the optional `road?: RoadPiece[]` key on `Layout`, and the four new issue codes. Leave `version: 1`. In `src/track/constants.ts` add `ROAD_WIDTH`, `ROAD_LINE_WIDTH`, `TREE_SCATTER`. Update `src/track/testLayouts.ts` so `makeLayout` takes `road?: RoadPiece[]` and only sets the key when an argument is passed (`...(road ? { road } : {})`). **The integration reviewer (`mt-integration-reviewer`) reviews this step**: the stored shape has changed, and the check is that a layout with no `road` key and a layout with an unknown extra key both still validate and draw (the `validate.test.ts` case in step 2 and the existing "malformed shape" case prove it).
2. **Teach the checker about roads** (plain step 2). In `src/track/validate.ts`, after the dangling-port block and before the scenery loop: `const road = asArray(root.road).map(asRecord);` include road ids in the duplicate-id namespace (extend the `[...pieces, ...scenery]` loop to `[...pieces, ...road, ...scenery]`); for each road piece reuse `unknown-kind` / `bad-rotation` with "Road piece" wording; whole-number and in-board checks report `road-out-of-bounds`; a second road piece on a cell already holding a readable road piece reports `road-overlap`; a road piece on a cell in `occupied` reports `road-on-track` **unless** the road piece is a `straight` and every track piece in `cells.get(key)` is a `straight` whose `rotation` differs from the road's by an odd number (`(road.rotation - track.rotation) % 2 !== 0`) — that is a level crossing. Message for the rejection: `Road piece "${id}" at column ${col}, row ${row} lies on the track; a road may only cross a straight piece of track at right angles.` Keep a `roadCells: Set<string>` and, in the scenery loop, report `scenery-on-road` for a scenery cell in it. Everything stays `unknown`-safe and never throws. Add the `validate.test.ts` cases listed in the Test plan.
3. **Give the road geometry and a route** (plain step 3). In `src/track/geometry.ts`: `export function roadCenterline(piece: PieceShape): Point2[] { return offsetCenterline(piece, 0); }` and `export function roadEdges(piece: PieceShape, width = ROAD_WIDTH): [Point2[], Point2[]] { return [offsetCenterline(piece, width / 2), offsetCenterline(piece, -width / 2)]; }` with doc comments saying these are what a car follows and what the renderer sweeps; and `export function scatterInCell(col: number, row: number, u: number, v: number): Point2` returning `cellCenter` shifted by `(u - 0.5) * TREE_SCATTER * CELL_SIZE` in x and `(v - 0.5) * TREE_SCATTER * CELL_SIZE` in z, for `u, v` in [0, 1). In `src/track/connectivity.ts`: `export function roadRoute(layout: Layout): string[]` — read `layout.road` with the same readable-piece filter as `readablePieces` (generalise it to take an array), index road pieces by cell, find the first piece in array order with an *open* port (a port whose neighbour cell holds no road piece, or lies off the board), start there, leave through its other port, and follow port to port until a port is open or a piece repeats; return the ids in order; `[]` when there is no road. Add the `geometry.test.ts` and `connectivity.test.ts` cases from the Test plan.
4. **Lay the road in the sample layout** (plain step 4). In `src/layouts/sample.ts` add `road: [ r-town-19, r-town-18, r-corner, ...straightsAlongCol(17, 5..13, 'r-south') ]` exactly as the road table above (rotation 1 for the south run), and the two town buildings `building-4` (18,3), `building-5` (19,5). Add to `src/layouts/sample.test.ts`: `the road is one open run of 12 pieces from the village to the south edge` (`roadRoute(sampleLayout)` has length 12, starts `r-town-19`, ends `r-south-13`, contains `r-south-8`, and every id in `sampleLayout.road` appears exactly once); `the road meets the track only at the reserved crossing` (the set of cells shared by `sampleLayout.road` and `sampleLayout.pieces` is exactly `{ (17,8) }`, that cell holds `reservedZones.crossing.pieceIds[0]`, and the two pieces there are straights with rotations 0 and 1); the existing "passes its own checker" case now proves the crossing passes `validateLayout`.
5. **Draw the road** (plain step 5). Create `src/render/sweep.ts` by moving `Soup`, `at` and `sweepBox` out of `src/render/track.ts` unchanged and exporting them; `track.ts` imports them. Create `src/render/road.ts` with `buildRoad(layout: Layout): Group`: a group named `'road'`; for each piece of `layout.road ?? []` sweep `roadEdges(piece)` from `y = 0` to `ROAD_TOP = 0.015` into an `asphalt` soup and `roadEdges(piece, ROAD_LINE_WIDTH)` from `ROAD_TOP` to `ROAD_TOP + 0.002` into a `roadLine` soup; two meshes named `'asphalt'` and `'road-line'`, both `receiveShadow = true`, `castShadow = false`; materials from `PALETTE.asphalt` / `PALETTE.roadLine`. `ROAD_TOP` is a model dimension in `road.ts` (like `BALLAST_TOP` in `track.ts`) and sits below the ballast top (0.02) so at the crossing the ballast, sleepers and rails stay on top of the road — that is the "drawn up to/under the track, no barriers" state the level-crossing card builds on. An empty or missing road yields an empty group, still named `'road'`. In `src/render/world.ts` add it: `world.add(buildBoard(layout), buildRoad(layout), buildTrack(layout), buildScenery(layout))`. Mobile and desktop are untouched: one scene tree, no input or viewport change.
6. **Three tree shapes, scattered** (plain step 6). In `src/render/scenery.ts`: `const variant = Math.floor(hashUnit(item.id, 6) * 3)`; variant 0 keeps today's cone (`crown.name = 'crown-conifer'`); variant 1 is a broadleaf — `IcosahedronGeometry(0.22 * scale, 1)` on a slightly taller trunk, `name = 'crown-broadleaf'`; variant 2 is a tall pine — two stacked cones (`0.16 * scale` radius, heights `0.35 * scale` and `0.3 * scale`) on a `0.25 * scale` trunk, names `'crown-pine'` and `'crown-pine-top'`. Scale range widens to `0.7 + 0.6 * hashUnit(item.id, 1)`. In `buildScenery`, position a `tree` holder at `scatterInCell(item.col, item.row, hashUnit(item.id, 7), hashUnit(item.id, 8))` and a `building` holder at `cellCenter` as today. All meshes still go through `shadowed`. No new palette entry is needed (foliage and trunk colours are reused).
7. **Plant the trees** (plain step 7). Add `tree-6` … `tree-35` to `sampleLayout.scenery` exactly as the scenery table above, one literal `{ id, kind: 'tree', col, row }` per line, grouped with a comment per wood. In `src/layouts/sample.test.ts`: `has thirty-five trees and five buildings` (counts), `no scenery stands on the track, the road or a reserved cell` (extend the bigger-table card's reserved-cell case: no `scenery` cell equals any `pieces` cell, any `road` cell, or any `reservedZones.*.clearCells` entry). In `src/render/world.test.ts`: child names `['board', 'road', 'track', 'scenery']`; `draws the road as two strips below the track surface` (`find(world, 'road')` has children `'asphalt'` and `'road-line'`; the asphalt's `Box3` has `max.y` ≤ 0.02 and `min.y` ≥ 0, and its x/z extent lies inside the board); `puts buildings on their cell centre and trees inside their cell` (buildings exact as today; for each tree `|x − centre.x| ≤ 0.3` and `|z − centre.z| ≤ 0.3`); `grows trees in all three shapes` (the set of crown mesh names across tree holders is `{'crown-conifer', 'crown-broadleaf', 'crown-pine'}` — if a hash happens to leave a variant unused, rename one tree id rather than loosening the test); the existing deterministic-snapshot and variation cases re-run unchanged.
8. **Refresh the prose** (plain step 8). In `docs/context.md`'s Architecture "Three layers" list: in the `src/track/` bullet add "`types.ts` also carries the optional `road` key (`RoadPiece[]`, default `[]`), `connectivity.ts` has `roadRoute`, `geometry.ts` has `roadCenterline`/`roadEdges`/`scatterInCell`"; in the `src/render/` bullet add `road.ts` and `sweep.ts`. Identity, Reviewers and Conventions sections untouched.
9. **Run the gates** in Identity-table order: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

## Risks & footguns

- **Stored-shape change (convention 8).** `road` is optional and defaults to `[]`; `version` stays `1`. Do not make `road` required, do not bump `LAYOUT_VERSION`, do not add a `'road'` scenery kind (an older build would report `unknown-kind` and refuse to draw). `mt-integration-reviewer` checks exactly this.
- **The crossing rule is geometric, not by name.** `validate.ts` lives under `src/track/` and cannot import `reservedZones` from `src/layouts/` (that would invert the layer order and the lint gate would not catch it). So the checker's rule is "a straight road over a straight track at right angles", and `sample.test.ts` is what pins that the only such cell in the sample is the reserved one, (17,8). Keep both halves.
- **Right-angle test by rotation parity.** Straight rot 0/2 run W–E, rot 1/3 run N–S; perpendicular means `(a − b) % 2 !== 0` in JavaScript, where a negative remainder is still non-zero — fine, but do not "simplify" it to `=== 1`.
- **Road under, not over, the ballast.** `ROAD_TOP = 0.015 < BALLAST_TOP = 0.02`; equal heights would z-fight at the crossing. The level-crossing card adds the deck; this card leaves the ballast showing through on purpose.
- **Moving `Soup`/`sweepBox` is a move, not a rewrite.** `world.test.ts` ("rails with vertices inside the footprint", "one sleeper per placement") proves the track is unchanged; if those fail the move went wrong.
- **Trees that leave their cell.** `scatterInCell` keeps the trunk within the inner 60 % of the cell; the widest crown (radius 0.22 × 1.3 ≈ 0.29) can overhang the cell edge by up to 0.1 but never reaches a road slab (edge 0.25 from the neighbouring cell centre) or ballast (0.21). Do not widen `TREE_SCATTER` without redoing that sum.
- **Hash salts.** 1–5 are taken (`scenery.ts`); use 6 (variant), 7 and 8 (scatter). Reusing a salt couples two properties.
- **Thirty more meshes × 2–3 parts ≈ 100 small meshes** instead of ≈ 16. Fine on a desktop; a phone should still hold frame rate at this count, and the manual check watches for it. Instancing trees is a later card, not a change here.
- **Hard-coded counts in tests** (35 trees, 12 road pieces, four child names) are the point — never loosen them to `> 0`.
- **No `three` under `src/track/` or `src/layouts/`** (convention 1, lint gate) — the road geometry and route are plain maths.
- **Determinism (convention 9).** No `Math.random()`; every tree's shape, size, twist and offset comes from `hashUnit(id, salt)`, so the snapshot test stays green across reloads.

## Test plan

- Unit, `src/track/validate.test.ts` (nine added): a layout built without a `road` key validates to `[]`; a road straight rot 1 on a track straight rot 0 → `[]` (right-angle crossing accepted); a road straight rot 0 on a track straight rot 0 → `['road-on-track']` (parallel); a road straight on a track curve → `['road-on-track']`; a road curve on a track straight → `['road-on-track']`; two road pieces on one cell → one `road-overlap` naming the second; a road piece off the board and one at a fractional column → `road-out-of-bounds` each; a tree on a road cell → `['scenery-on-road']`; a road id equal to a track id → `duplicate-id`; a road piece of unknown kind and one with rotation 7 → `unknown-kind`, `bad-rotation`.
- Unit, `src/track/geometry.test.ts` (three added): `roadCenterline` of a straight rot 1 at (17,8) runs from the N port point to the S port point; `roadEdges` of a straight are two parallel lines `ROAD_WIDTH` apart, and with width 0.03 they are 0.03 apart; `scatterInCell(c, r, 0.5, 0.5)` equals `cellCenter(c, r)`, and `scatterInCell(c, r, 0, 0)` / `(c, r, 1, 1)` sit `TREE_SCATTER / 2` from it on each axis.
- Unit, `src/track/connectivity.test.ts` (three added): `roadRoute` on a layout with no `road` → `[]`; an L of three road pieces (straight, curve, straight) in any array order → the three ids in travel order from the open end that comes first in array order; a road that leaves the board on both ends still returns every piece once.
- Unit, `src/layouts/sample.test.ts` (four added, one extended): road is one open run of 12 from `r-town-19` to `r-south-13` through `r-south-8`; the road meets the track only at (17,8) which is `reservedZones.crossing.pieceIds[0]`'s cell, straight-over-straight at rotations 0 and 1; 35 trees and 5 buildings; no scenery on a track cell, a road cell or a reserved clear cell; "passes its own checker" re-run covers the real crossing.
- Unit, `src/render/world.test.ts` (three added, two changed): four named children in order; road drawn as `'asphalt'` and `'road-line'` strips with `0 ≤ y ≤ 0.02` inside the board footprint; buildings on their centre, trees within ±0.3 of theirs; all three crown names present; the deterministic snapshot and variation cases re-run.
- Manual (exactly one — the first clause of the success criterion, "opening the game shows…"): the picture on a real screen, steps in the last acceptance criterion below. Why not automated: the suite builds the scene graph in Node and never draws a frame (`docs/context.md`, "What the tests cannot see").

## Acceptance criteria

Each must be checkable by running something. Exactly one human-only check survives, at the end.

- [x] `pnpm lint` exits 0
- [x] `pnpm typecheck` exits 0
- [x] `pnpm test` exits 0 and its summary reports at least 8 test files and at least 90 passed tests, 0 failed (baseline after the bigger-table card: 8 files, ≥ 75 tests)
- [x] `pnpm build` exits 0 and `test -f dist/index.html` exits 0
- [x] (success criterion — "a road running across the table and over the track at the crossing spot") `pnpm exec vitest run src/layouts/sample.test.ts` exits 0 with at least 14 passed tests, among them the road-run-of-12 case and the meets-the-track-only-at-the-reserved-crossing case
- [x] (success criterion — "clearly more trees than before, none sitting on track or road") `grep -c "kind: 'tree'" src/layouts/sample.ts` → 35, and `pnpm exec vitest run src/layouts/sample.test.ts` includes a passing "no scenery stands on the track, the road or a reserved cell" case
- [x] `grep -c 'road?: RoadPiece\[\]' src/track/types.ts` → 1 and `grep -c 'export type RoadPiece' src/track/types.ts` → 1
- [x] `grep -c 'version: 1;' src/track/types.ts` → 1 and `grep -c 'LAYOUT_VERSION = 1' src/track/constants.ts` → 1 (stored shape grows additively, no version bump)
- [x] `grep -oE "'road-out-of-bounds'|'road-overlap'|'road-on-track'|'scenery-on-road'" src/track/types.ts | sort -u | wc -l` → 4
- [x] `grep -cE 'export const (ROAD_WIDTH|ROAD_LINE_WIDTH|TREE_SCATTER) =' src/track/constants.ts` → 3
- [x] `grep -cE 'export function (roadCenterline|roadEdges|scatterInCell)\(' src/track/geometry.ts` → 3
- [x] `grep -c 'export function roadRoute' src/track/connectivity.ts` → 1
- [x] `grep -c "'road-on-track'" src/track/validate.ts` ≥ 1 and `grep -c "'scenery-on-road'" src/track/validate.ts` ≥ 1
- [x] `pnpm exec vitest run src/track/validate.test.ts` exits 0 with at least 23 passed tests (14 on `29f8fb8` + 9 added)
- [x] `grep -c "id: 'r-corner'" src/layouts/sample.ts` → 1 and `grep -c "'r-south'" src/layouts/sample.ts` ≥ 1 and `grep -c "id: 'building-5'" src/layouts/sample.ts` → 1
- [x] `test -f src/render/road.ts && test -f src/render/sweep.ts` exits 0
- [x] `grep -c 'export function buildRoad' src/render/road.ts` → 1 and `grep -c 'buildRoad(layout)' src/render/world.ts` → 1
- [x] `grep -c 'class Soup' src/render/track.ts` → 0 and `grep -c 'export class Soup' src/render/sweep.ts` → 1 (the sweep moved, not copied)
- [x] `grep -cE '^\s+(asphalt|roadLine): 0x[0-9a-f]{6},' src/render/palette.ts` → 2
- [x] `grep -cE "'crown-(conifer|broadleaf|pine)'" src/render/scenery.ts` ≥ 3 and `grep -c 'scatterInCell(' src/render/scenery.ts` → 1
- [x] `pnpm exec vitest run src/render/world.test.ts` exits 0 with at least 12 passed tests
- [x] `grep -rnE "from ['\"]three" src/track src/layouts` → no output (track logic and layouts renderer-free)
- [x] `grep -rnE 'Math\.random|process\.env|fetch\(' src/` → no output
- [x] `grep -rln '#[0-9a-fA-F]\{6\}' src/` → no output (colours only in the palette, as numbers)
- [x] `grep -c 'road.ts' docs/context.md` ≥ 1 and `grep -cE '^\| .(lint|typecheck|test|build)_gate. \| .pnpm (lint|typecheck|test|build). \|' docs/context.md` → 4 (gate rows intact)
- [ ] MANUAL: (success criterion — "Opening the game shows…") the road and the woods read as a landscape on a real screen.
      Steps: 1. In a terminal in the project folder, type the start command from the readme and open the address it prints in a desktop browser → 2. Expect the big green table with its bent loop of track, and on it a dark grey road with a pale centre line → 3. Follow the road with your eye: it begins as a short street among three small houses inside the loop near the top-right, turns a corner, runs straight down, passes over the rails on the right-hand part of the bottom straight (the rails and their grey stone bed sit on top of the road, no gates or barriers), continues through the open patch of grass and runs off the bottom edge of the table → 4. Expect a clump of trees in the top-left inside the loop, another clump in the bottom-right beside the road, and single trees round the edges; the trees are plainly of more than one shape (pointed, rounded, tall and thin) and more than one size, and are not lined up on a strict grid → 5. Expect no tree or house standing on the rails or on the road → 6. Drag to turn the view and zoom in on the crossing: the road is drawn right up to and under the track from both sides → 7. Reload the page: every tree is the same shape, size and position as before → 8. Open the same address on a phone held upright (or the browser's phone preview): the same road and trees appear, the whole table is in view, and one-finger orbit and pinch zoom still move smoothly.
      Why not automated: the suite builds the scene graph in Node and never draws a frame; whether the lit picture reads as a village road and woods, and whether a phone still moves smoothly with a hundred more small meshes, can only be seen on a real screen.

## Out of scope

- The level crossing itself (deck, gates, barriers, lights) and any car or vehicle — the "Add a level crossing with cars driving across" card; this plan leaves `roadRoute` and `roadCenterline` for it to follow.
- The station, the hill and tunnel — their reserved cells stay clear of trees and road; their own cards build them.
- A second road, a T-junction or road-end piece kind, pavements, road signs or a dashed centre line — the road is straights and quarter curves with one solid centre line.
- Instancing the trees or any change to shadows, lights, the orbit controls, framing or viewport maths.
- Any change to `LAYOUT_VERSION`, or any required key on `Layout`.

## Iteration log

<!-- Appended by mt-planner on each `iterate`. Newest last. -->

- 2026-11-15 (implement, audit iteration 1): the thirty new trees are named `tree-at-<col>-<row>` instead of `tree-6` … `tree-35`, because the hash gave only one tall pine with the planned ids; cells are exactly as the scenery table. Now 13 conifer / 12 broadleaf / 10 pine, and the shapes test requires at least 8 of each. Follow-up filed as a Prep card: "Make the checker report a road with a gap in it".
