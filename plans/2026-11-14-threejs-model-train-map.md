# The model railway map: a 3D baseboard with a loop of track

- **Date:** 2026-11-14
- **Slug:** threejs-model-train-map
- **Status:** draft
- **Surfaces:** screen (one full-window 3D view), data (the track layout description), config (project scaffold, gates, CI), docs (project context)
- **Stages:** mt-implementer | mt-verifier | mt-bug-auditor | mt-security-reviewer | mt-integration-reviewer
- **Area:** play
- **Who benefits:** The person building this game, and later anyone who plays it in a browser.
- **Intended benefit:** A real, visible starting point for the model train game: the tabletop map itself, built so that trains, switches, editing and game rules can each be added later as one small step instead of a rewrite.
- **Success criterion:** Opening the game in a browser shows a tabletop baseboard with a closed loop of track and some scenery on it, and I can turn and zoom the view around it.

## What this does

This turns the empty project into the first playable-looking piece of the model train game: a tabletop railway board you can look at in the browser. On the board sits a closed loop of track with rails and sleepers, a few trees and little buildings, lit by a sun that casts shadows, and you can swing the view around it and zoom in and out. Nothing moves yet; this is the map the game will grow on. It is for the person building the game, and it matters because the track is described as a simple list of pieces, so every later step (a train, switches, editing the layout, rules) has something solid to stand on.

## How I'll build it

1. The project can be installed, checked and built with one command each, by setting up the tooling and the four quality checks from nothing.
2. The track becomes a plain list of pieces on a grid (straights and quarter-turn curves), with a sample layout that forms one closed loop and holds a few trees and buildings, by writing the layout description and the sample on their own, away from anything that draws.
3. A broken layout is caught and explained before anything is drawn (a piece off the board, two pieces in one square, a gap in the loop), by adding a checker that reads the list and reports each problem in words.
4. The exact shape of every rail and the place of every sleeper is worked out from the list of pieces, by adding the track maths as its own tested part, so neighbouring pieces always meet without a kink.
5. The board, the track and the scenery appear as 3D objects built from that maths, by adding the part that turns the layout into shapes, kept testable without a screen.
6. Opening the page shows the lit board with shadows, and you can turn and zoom the view with a mouse on a desktop or with fingers on a phone, and it keeps fitting the window when the window changes size or the phone is rotated, by wiring the view, the lights and the camera into the page.
7. If the browser cannot show 3D, or the layout is broken, the page says so in a plain sentence instead of staying blank, by adding a small message area.
8. The project's own rulebook describes this project instead of the leftover template, and the automatic checks that run on upload match what the project really has, by rewriting the context notes and trimming the two automation files.

## How you'll know it worked

- The install, the four quality checks and the build all finish without errors.
- The sample layout passes its own checker and is confirmed to be exactly one closed loop of sixteen pieces.
- The track maths is proven by tests: pieces meet end to end, the loop has the length it should, rails sit a fixed distance apart, sleepers stay on their own piece.
- The 3D objects for the board, the track and every tree and building are confirmed to exist and to cast or receive shadows, without needing a screen.
- A broken layout produces a readable list of what is wrong.
- The project's context notes no longer contain any template leftovers.
- In a real browser you see the board, the loop, the scenery and the shadows, and you can turn and zoom the view on a desktop and on a phone (needs you to check)

---

## Technical detail

Everything below is the implementation record — read by the implementer, the
verifier, and the preflight. Full precision here: exact paths, symbols,
commands. The two zones are the same plan at two altitudes — nothing above may
exist only down here in spirit, and nothing down here gets summarized away.

## Idea

Create a model train game in the browser using the three.js library. The first
milestone is the model train **map** itself, with no gameplay: a tabletop
model-railway baseboard carrying a sample track layout and simple scenery,
viewed with an orbit camera. The game then grows gradually from there, one
small card at a time.

**Assumptions recorded in place of an interview** (nobody was asked; change any
of them by iterating on this plan):

- Stack: Vite + TypeScript (strict) + three.js pinned to an exact version, on
  pnpm 11 / Node 24; Vitest for unit tests; ESLint flat config; `tsc --noEmit`
  for the typecheck. A static, client-only web app: no server, no sign-in, no
  database, no network calls at runtime.
- Map model: a tabletop baseboard. Track is discrete pieces on a square grid
  (straight, 90° curve; a turnout comes later) held in a plain TypeScript data
  layout. Data is separated from rendering so layout validation, connectivity
  and track geometry are unit-testable without WebGL.
- Milestone 1 scope: scaffold, sample closed loop, procedural scenery from
  primitives, lighting and shadows, orbit controls, resize handling, rails and
  sleepers generated from track geometry. No moving trains.
- Roadmap: later stages are filed as small `Follow-up card:` bullets in
  `## Out of scope`.
- Planning runs on Fable, implementation on Opus. `.claude/agents/mt-implementer.md`
  already carries `model: claude-opus-5-5`, so nothing needs changing for that.
- Nothing is committed or pushed by this card.

## Context

**The tree is greenfield.** Verified on 2026-11-14: the repository holds only
agent tooling — `.claude/`, `.agents/`, `.codex/`, `.grok/`, `.dark-army/`,
`.github/workflows/ci.yml`, `.github/workflows/deploy.yml`, `AGENTS.md`,
`CLAUDE.md`, `GEMINI.md`, `docs/context.md`, an empty `plans/`, and a
`.gitignore` that already ignores `node_modules/`, `dist/`, `coverage/`,
`security-audit/` and `.worktrees/`. There is no `src/`, no `package.json`, no
lockfile, no `.nvmrc`. `git init -b main` has run; there are **no commits**, so
`HEAD` does not exist. Local tools: Node v24.19.0, pnpm 11.20.0.

**`docs/context.md` is the unedited Dark Army template, and it is stale against
this project in every section.** Where it and the tree disagree the tree wins:

- Identity: `Framework`, `Package manager` and `Reference docs` are angle-bracket
  placeholders. The four gate rows (`pnpm lint`, `pnpm typecheck`, `pnpm test`,
  `pnpm build`) name commands that do not exist yet; this plan makes them real
  under exactly those names, so the gate rows keep their values.
- Architecture: a "Replace this section" placeholder.
- Conventions 1–7 describe a Next.js/Vercel app with money maths, auth, a
  database and migrations. None of that exists or is planned. Only "never
  commit or push" and (from `AGENTS.md`) forward-compatible persisted shapes
  carry over.
- Reviewers: both regexes name Next/Drizzle/env files that will never exist
  here; only `package\.json`, `pnpm-lock\.yaml` and `\.github/workflows/` are
  live.
- "What the tests cannot see" describes Vercel, cookies and migrations.
- The file's own header says that from the first project edit a resync leaves
  the whole file alone, so editing it is the intended route. Leave the
  `BEGIN/END DARK ARMY PACK` marker lines where they are.

**Pack-managed machinery that stays Next-flavoured and that this plan must
live with, not edit** (`.claude/skills/` and `.claude/agents/` are canonical
pack files):

- `.claude/skills/ship/PREFLIGHT-web.md` still runs its web-profile checks on
  every plan (W3 names the security reviewer when a plan mentions
  dependencies; W7 requires both mobile and desktop to be stated; W4 blocks on
  the float-parsing calls by name; W2 warns on `#`-style colour literals).
- `.claude/agents/mt-verifier.md` "Standing convention checks" greps `src/` for
  `#`-style hex colours outside a tokens file, for the built-in numeric
  coercion call on a line that also contains `price|quantity|qty|fee|rate|amount|cost`
  (substring match, so `generate` and `frameRate` count), and for
  `process\.env` in a file lacking `server-only`. The design below is shaped so
  all three come back empty: colours are numeric `0x` literals in one palette
  module, the coercion call is not used anywhere in `src/`, and `process.env`
  is never read.

**CI files are template leftovers.** `.github/workflows/ci.yml` reads
`node-version-file: .nvmrc` and uses `pnpm/action-setup@v4` (which needs the
`packageManager` field), then runs the four gates — that half is right — but
its Build step carries `DATABASE_URL`/`AUTH_SECRET`/`AUTH_URL` placeholders for
a Next build. `.github/workflows/deploy.yml` creates Neon branches, runs
`pnpm db:migrate` and deploys to Vercel on every push to `main`; with this
project it would fail on its first push. No remote exists yet, so nothing is
failing today.

**Versions checked against the npm registry on 2026-11-14** (pin exactly, no
range prefix): `three` 0.187.0, `@types/three` 0.187.0, `vite` 8.3.8,
`vitest` 5.1.0 (peer: vite ^6.4 || ^7 || ^8), `eslint` 10.15.0, `@eslint/js`
10.0.1, `typescript-eslint` 8.72.2, `globals` 17.14.0, `@types/node` 24.19.2.
**TypeScript is pinned to 6.0.3, not the registry's `latest` (7.0.2):**
`typescript-eslint` 8.72.2 declares the peer range `typescript >=4.8.4 <6.1.0`.
`three` 0.187.0 exports `./addons/*`, so the orbit controls import is
`three/addons/controls/OrbitControls.js`.

**Area:** `play` (the game itself). `.claude/leads/` has no `play.md`
(only `backbone`, `gate`, `ledger`, `universal`); the template's Area list
includes `play`, and a missing lead brief grants or removes nothing.

## Files to change

| File | Change |
|---|---|
| `docs/context.md` | Fill in for this project: Identity (`Framework`, `Package manager`, `Reference docs`; gate rows unchanged), Reviewers regexes, Architecture, Conventions, "What the tests cannot see". Exact content in step 12. |
| `.github/workflows/ci.yml` | Remove the Build step's `env:` block and the Next/iOS comments; keep install + the four gates in table order. |
| `.github/workflows/deploy.yml` | Replace the Neon/Vercel jobs with a single manual-trigger (`workflow_dispatch`) job that installs, runs `pnpm build` and uploads `dist/` as an artifact. Hosting is undecided and is a follow-up card. |

## New files

| File | Purpose |
|---|---|
| `package.json` | `"type": "module"`, `"private": true`, `"packageManager": "pnpm@11.20.0"`, `"engines": {"node": ">=24"}`, scripts `dev`, `build`, `preview`, `lint`, `typecheck`, `test`; exact-pinned dependencies. |
| `pnpm-lock.yaml` | Generated by `pnpm install`. |
| `pnpm-workspace.yaml` | Only if pnpm 11 needs it: `saveExact: true` and a build-script allow entry if the install asks for one. Omit the file if the install is clean without it. |
| `.nvmrc` | `24` — read by `ci.yml`. |
| `tsconfig.json` | Strict TypeScript, bundler resolution, no emit. |
| `vite.config.ts` | Vite config plus the Vitest `test` block (`defineConfig` from `vitest/config`). |
| `eslint.config.js` | Flat config: `@eslint/js` recommended + `typescript-eslint` strict; ignores; the renderer-free import restriction. |
| `index.html` | Page shell: `<canvas id="scene">`, `<p id="message" hidden>`, a small inline `<style>` (no colour literals), `<script type="module" src="/src/main.ts">`. |
| `README.md` | Ten lines: what this is, how to install, run, test, build. |
| `src/track/constants.ts` | `CELL_SIZE`, `CURVE_RADIUS`, `CURVE_SEGMENTS`, `TRACK_GAUGE`, `SLEEPER_SPACING`, `SLEEPER_LENGTH`, `LAYOUT_VERSION`. |
| `src/track/types.ts` | `Heading`, `Rotation`, `PieceKind`, `TrackPiece`, `SceneryKind`, `SceneryItem`, `Layout`, `Point2`, `SleeperPlacement`, `LayoutIssue`, `IssueCode`. |
| `src/track/pieces.ts` | `rotateHeading`, `oppositeHeading`, `headingStep`, `portsOf`, `cellKey`. |
| `src/track/validate.ts` | `validateLayout(layout): LayoutIssue[]`. |
| `src/track/connectivity.ts` | `traceLoops(layout): string[][]`, `isSingleClosedLoop(layout): boolean`. |
| `src/track/geometry.ts` | `boardSize`, `cellCenter`, `portPoint`, `pieceCenterline`, `pieceLength`, `railLines`, `sleeperPlacements`. |
| `src/track/issues.ts` | `formatIssues(issues): string` — the plain sentence shown on the page. |
| `src/layouts/sample.ts` | `sampleLayout: Layout` — the 16-piece closed loop and its scenery. |
| `src/render/palette.ts` | `PALETTE` — the only file in `src/` allowed a colour literal. |
| `src/render/board.ts` | `buildBoard(layout): THREE.Group`. |
| `src/render/track.ts` | `buildTrack(layout): THREE.Group`. |
| `src/render/scenery.ts` | `buildScenery(layout): THREE.Group`. |
| `src/render/world.ts` | `buildWorld(layout): THREE.Group` — composes the three above. |
| `src/render/lights.ts` | `createLights(size): THREE.Object3D[]`. |
| `src/render/viewport.ts` | `computeViewport(width, height, devicePixelRatio)` — pure. |
| `src/app.ts` | `startApp(canvas, layout): () => void` — renderer, camera, controls, resize, loop; returns `dispose`. |
| `src/main.ts` | Entry: validate, show message or start. |
| `src/track/pieces.test.ts`, `src/track/validate.test.ts`, `src/track/connectivity.test.ts`, `src/track/geometry.test.ts`, `src/track/issues.test.ts`, `src/layouts/sample.test.ts`, `src/render/world.test.ts`, `src/render/viewport.test.ts` | Unit tests, cases listed in the Test plan. |

## Steps

1. **Scaffold the package** (plain step 1). Write `package.json` by hand (do
   not run an interactive scaffolder). Scripts: `"dev": "vite"`,
   `"build": "vite build"`, `"preview": "vite preview"`, `"lint": "eslint ."`,
   `"typecheck": "tsc --noEmit"`, `"test": "vitest run"`. `dependencies`:
   `three` 0.187.0. `devDependencies`: `@types/three` 0.187.0, `vite` 8.3.8,
   `vitest` 5.1.0, `typescript` 6.0.3, `eslint` 10.15.0, `@eslint/js` 10.0.1,
   `typescript-eslint` 8.72.2, `globals` 17.14.0, `@types/node` 24.19.2. Every
   version string is exact — no `^`, no `~`. Write `.nvmrc` (`24`). Run
   `pnpm install` to produce `pnpm-lock.yaml`. If pnpm 11 refuses a version as
   too recently published, or reports an unmet peer, take the nearest older
   exact version that satisfies the peers, pin that, and say which in the
   report; if it asks to approve a dependency build script, approve only the
   named package in `pnpm-workspace.yaml`. **This step adds dependencies, so
   `mt-security-reviewer` reviews the dependency list and the lockfile in
   Phase 6.8** (it fires on `package\.json` anyway).
2. **Compiler, linter, test runner** (plain step 1).
   - `tsconfig.json`: `strict`, `noUncheckedIndexedAccess`,
     `noImplicitOverride`, `verbatimModuleSyntax`, `target`/`lib` ES2023 + DOM,
     `module` ESNext, `moduleResolution` bundler, `noEmit`, `skipLibCheck`,
     `types: ["vite/client"]`, `include: ["src", "vite.config.ts", "eslint.config.js"]`
     (with `allowJs` + `checkJs` off for the config file, or leave
     `eslint.config.js` out of `include` — either, as long as `pnpm typecheck`
     covers `src/` and `vite.config.ts`).
   - `vite.config.ts`: `defineConfig` from `vitest/config`;
     `test: { environment: 'node', include: ['src/**/*.test.ts'] }`. No
     plugins. Default `dist/` output.
   - `eslint.config.js`: global `ignores` for `dist/`, `coverage/`,
     `node_modules/`, `.claude/`, `.agents/`, `.codex/`, `.grok/`,
     `.dark-army/`, `.worktrees/`, `security-audit/` (flat config no longer
     skips dot-folders, and `.claude/skills/security-audit/upstream/` holds
     `.cjs` files that are not ours to lint). `js.configs.recommended` +
     `tseslint.configs.strict`. One override for `src/track/**` and
     `src/layouts/**`: `no-restricted-imports` with patterns `three` and
     `three/*` — this is convention 1 enforced by the lint gate.
3. **Layout data model** (plain step 2). `src/track/types.ts` and
   `src/track/constants.ts`:
   ```ts
   export type Heading = 'N' | 'E' | 'S' | 'W';
   export type Rotation = 0 | 1 | 2 | 3;            // quarter-turns clockwise, seen from above
   export type PieceKind = 'straight' | 'curve';
   export interface TrackPiece { id: string; kind: PieceKind; col: number; row: number; rotation: Rotation }
   export type SceneryKind = 'tree' | 'building';
   export interface SceneryItem { id: string; kind: SceneryKind; col: number; row: number }
   export interface Layout {
     version: 1; name: string;
     board: { cols: number; rows: number };
     pieces: TrackPiece[]; scenery: SceneryItem[];
   }
   export interface Point2 { x: number; z: number }
   ```
   Board space: origin at the board's north-west corner, `x` grows east with
   `col`, `z` grows south with `row`, one cell is `CELL_SIZE` (1) square, cell
   `(col,row)` is centred at `((col+0.5)·CELL_SIZE, (row+0.5)·CELL_SIZE)`.
   North is `−z`. Constants: `CELL_SIZE = 1`, `CURVE_RADIUS = CELL_SIZE / 2`,
   `CURVE_SEGMENTS = 16`, `TRACK_GAUGE = 0.2`, `SLEEPER_SPACING = 0.1`,
   `SLEEPER_LENGTH = 0.34`, `LAYOUT_VERSION = 1`.
4. **Piece rules** (plain step 2). `src/track/pieces.ts`:
   `rotateHeading(h, quarterTurns)` (N→E→S→W), `oppositeHeading(h)`,
   `headingStep(h): { dcol: number; drow: number }` (N is `drow = -1`),
   `cellKey(col, row): string`, and `portsOf(piece): [Heading, Heading]` — a
   `straight` at rotation 0 has ports `W`,`E`; a `curve` at rotation 0 has
   ports `N`,`E`; each rotation step turns both ports clockwise. A port is the
   midpoint of that cell edge.
5. **Sample layout** (plain step 2). `src/layouts/sample.ts` exports
   `sampleLayout`: `version: LAYOUT_VERSION`, board 8 cols × 6 rows, 16 pieces
   forming one rounded rectangle — curves at `(1,1)` rotation 1, `(6,1)`
   rotation 2, `(6,4)` rotation 3, `(1,4)` rotation 0; straights rotation 0 at
   cols 2–5 of rows 1 and 4; straights rotation 1 at rows 2–3 of cols 1 and 6.
   Scenery: at least 3 `tree` and 2 `building` items, some inside the loop
   (cols 2–5, rows 2–3) and some outside, none on a track cell. Ids are unique
   readable strings (`s-top-2`, `c-nw`, `tree-1`).
6. **Validation** (plain step 3). `src/track/validate.ts` —
   `validateLayout(layout): LayoutIssue[]`, where
   `LayoutIssue = { code: IssueCode; message: string; id?: string }` and
   `IssueCode` is `'board-size' | 'duplicate-id' | 'unknown-kind' |
   'bad-rotation' | 'out-of-bounds' | 'overlap' | 'dangling-port' |
   'scenery-out-of-bounds' | 'scenery-on-track'`. It never throws, reports
   every issue (not just the first), and returns `[]` for a sound layout. A
   `dangling-port` is a port whose neighbouring cell is off the board, empty,
   or holds a piece with no port facing back. `unknown-kind` and
   `bad-rotation` are checked at runtime even though the types forbid them —
   the same function will later read layouts that came from storage. Board
   cols/rows must be positive integers; piece and scenery coordinates must be
   integers (`Number.isInteger`).
   `src/track/issues.ts` — `formatIssues(issues): string` returns one line per
   issue, prefixed with a one-line summary giving the count.
7. **Connectivity** (plain step 3). `src/track/connectivity.ts` —
   `traceLoops(layout): string[][]` walks port to port and returns, for each
   closed loop, the piece ids in travel order starting from the piece that
   comes first in `layout.pieces`; pieces on an open run are in no loop.
   `isSingleClosedLoop(layout)` is true only when there is exactly one loop
   and it contains every piece. Both assume nothing about validity and must
   terminate on any input (visited set; no recursion on piece count).
8. **Track geometry** (plain step 4). `src/track/geometry.ts`, all in board
   space, no rendering types:
   - `boardSize(layout): { width: number; depth: number }`.
   - `cellCenter(col, row)`, `portPoint(col, row, heading)`.
   - `pieceCenterline(piece): Point2[]` — straight: its two port points;
     curve: `CURVE_SEGMENTS + 1` points on the quarter circle of radius
     `CURVE_RADIUS` centred on the cell corner shared by its two port edges,
     running from `portsOf(piece)[0]` to `portsOf(piece)[1]`.
   - `pieceLength(piece)` — analytic: `CELL_SIZE` for a straight,
     `(Math.PI / 2) * CURVE_RADIUS` for a curve.
   - `railLines(piece): [Point2[], Point2[]]` — the two rails, each offset
     `TRACK_GAUGE / 2` from the centreline; on a curve they are true arcs of
     radius `CURVE_RADIUS ± TRACK_GAUGE / 2`, same point count as the
     centreline, so index `i` of each rail faces index `i` of the centreline.
   - `sleeperPlacements(piece): SleeperPlacement[]` with
     `SleeperPlacement = { x: number; z: number; angle: number }` — evenly
     spaced along the centreline, `Math.round(pieceLength / SLEEPER_SPACING)`
     of them, inset half a spacing from each end so two neighbouring pieces
     never stack a sleeper on the joint; `angle` is the rotation about the
     vertical axis that lays the sleeper across the track.
9. **World building** (plain step 5). Under `src/render/`, the only folder
   besides `src/app.ts` that imports `three`:
   - `palette.ts` — `PALETTE` as a `const` object of numeric `0x` literals
     (board timber, grass, ballast, rail steel, sleeper wood, tree trunk,
     foliage, wall, roof, sky, sun). No other file in `src/` carries a colour
     literal, and no file carries a `#`-prefixed colour string.
   - `board.ts` — `buildBoard(layout)`: a group named `board` holding a thin
     timber slab the size of `boardSize(layout)` plus a small frame margin,
     topped by a grass surface that has `receiveShadow = true`.
   - `track.ts` — `buildTrack(layout)`: a group named `track` with a mesh
     named `rails` (one merged `BufferGeometry` built by sweeping a small
     rectangular profile along every `railLines` polyline; `castShadow`), an
     `InstancedMesh` named `sleepers` with one instance per
     `sleeperPlacements` entry across all pieces (`castShadow` and
     `receiveShadow`), and a flat ballast strip under each piece. Every
     coordinate comes from `src/track/geometry.ts`; this file contains no
     track maths of its own.
   - `scenery.ts` — `buildScenery(layout)`: a group named `scenery` with one
     child group per `SceneryItem`, named by its id, positioned at
     `cellCenter`. A tree is a cylinder trunk plus a cone; a building is a box
     plus a prism roof. Size and rotation vary a little per item from a small
     deterministic hash of the item id — never `Math.random()`, so tests and
     reloads agree. All meshes `castShadow`.
   - `world.ts` — `buildWorld(layout)`: a group named `world` containing
     `board`, `track`, `scenery`, shifted so the board's centre sits on the
     world origin with `y` up.
   - `lights.ts` — `createLights(size)`: a `HemisphereLight` and one
     `DirectionalLight` with `castShadow = true` whose shadow camera bounds
     are fitted to the board `size` with a margin, shadow map 2048².
   - `viewport.ts` — `computeViewport(width, height, devicePixelRatio)`
     returns `{ width, height, aspect, pixelRatio }` with width and height
     floored at 1 and `pixelRatio` clamped to `[1, 2]`.
   Scene-graph objects, geometries and materials from `three` construct in
   plain Node with no WebGL context — that is the seam the tests use; only
   `WebGLRenderer` and the orbit controls need a browser, and both live in
   `src/app.ts`.
10. **The page** (plain step 6). `src/app.ts` —
    `startApp(canvas: HTMLCanvasElement, layout: Layout): () => void`:
    create `WebGLRenderer({ canvas, antialias: true })` with
    `shadowMap.enabled = true` and `PCFSoftShadowMap`; a `Scene` with the sky
    colour from `PALETTE`; add `buildWorld(layout)` and `createLights(...)`;
    a `PerspectiveCamera` placed above and to the south of the board, far
    enough that the whole board is in frame for the current aspect;
    `OrbitControls` from `three/addons/controls/OrbitControls.js` with
    `enableDamping`, target at the board centre, `maxPolarAngle` just under
    a quarter turn (the camera never goes under the table), `minDistance` and
    `maxDistance` derived from the board size. **Mobile and desktop share this
    one canvas and one scene tree — there is no second layout and nothing is
    hidden by CSS.** They differ only in input and viewport, handled in code:
    desktop is mouse drag / wheel / right-drag pan; mobile is one-finger
    orbit, two-finger pinch and pan (the controls' built-in touch handling),
    with `touch-action: none` on the canvas so the page does not scroll under
    the fingers, and the camera distance recomputed from the aspect so a
    portrait phone still frames the whole board. A `resize` listener on
    `window` (covers desktop window changes and a phone rotating) calls
    `computeViewport(window.innerWidth, window.innerHeight, window.devicePixelRatio)`
    and applies it to renderer and camera. Rendering runs from
    `renderer.setAnimationLoop`, which the browser suspends while the tab is
    hidden, so no visibility gating of our own is needed. The returned
    `dispose` stops the loop, removes the listener, disposes controls and
    renderer; `src/main.ts` wires it to `import.meta.hot?.dispose` so a dev
    reload does not stack renderers.
11. **Entry and failure message** (plain step 7). `src/main.ts`: look up
    `#scene` and `#message`; run `validateLayout(sampleLayout)`; when issues
    exist, put `formatIssues(issues)` into `#message` as `textContent`
    (never `innerHTML`), unhide it and stop. Otherwise call `startApp` inside
    `try`/`catch`; when renderer creation throws (no WebGL), show one plain
    sentence in `#message` the same way. `index.html` gives `html, body`
    zero margin and full height, the canvas `display: block` and full size,
    and `#message` a centred position; it sets
    `<meta name="viewport" content="width=device-width, initial-scale=1">`.
12. **Project context** (plain step 8). Edit `docs/context.md`, keeping the H2
    set, the three machine-read shapes and the pack marker lines:
    - **Identity**: `Framework` → "Vite + TypeScript (strict) + three.js — a
      static, client-only web app that runs entirely in the browser; no
      server, no sign-in, no database". `Package manager` → "pnpm 11 (Node
      24)". `Reference docs` → "`README.md`, then the newest file in
      `plans/`". The four gate rows and the path rows stay as they are.
    - **Reviewers** — replace the two regexes with:
      ```
      mt-security-reviewer     package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|index\.html|vite\.config|\.github/workflows/|\.env
      mt-integration-reviewer  package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|vite\.config|tsconfig|eslint\.config|\.nvmrc|index\.html|\.github/workflows/|src/track/types\.ts
      ```
      (`src/track/types.ts` is the layout's stored shape, which is what the
      integration reviewer guards across versions.)
    - **Architecture** — the entry chain (`index.html` → `src/main.ts` →
      `validateLayout` → `startApp` → `buildWorld`); the three layers
      (`src/track/` pure logic, `src/layouts/` data, `src/render/` + `src/app.ts`
      rendering) and the one-way dependency rule between them; the board-space
      coordinate system and piece port table from steps 3–4; "no server, no
      storage, no network at runtime; no deployment target chosen yet —
      `deploy.yml` is a manual build-and-upload stub"; a dated decisions list
      (2026-11-14, this plan): grid pieces over free-form splines, TypeScript
      held at 6.0.x for `typescript-eslint`, scene graph tested in Node
      without WebGL.
    - **Conventions** — replace the eight with:
      1. **Track logic is renderer-free.** Nothing under `src/track/` or
         `src/layouts/` imports `three`. *(lint gate, verifier grep)*
      2. **Geometry has one source.** Every rail, sleeper and scenery position
         comes from `src/track/geometry.ts`; render code holds no track maths.
         *(bug auditor)*
      3. **A layout is validated before it is drawn.** `validateLayout` runs
         first; issues are shown, never thrown past the page. *(verifier)*
      4. **One palette.** `src/render/palette.ts` is the only file with a
         colour literal, written as a numeric `0x` value; no `#` colour
         strings anywhere in `src/`. *(verifier grep)*
      5. **One canvas, both shells.** Mobile and desktop share one scene tree
         and branch in code on input and viewport — never a duplicate tree
         hidden by CSS. Every UI plan states what each does. *(preflight BLOCK)*
      6. **No network at runtime.** No `fetch`, no CDN, no remote asset;
         everything ships in the bundle. No `process.env` in `src/`.
         *(verifier grep, security reviewer)*
      7. **Dependencies are pinned exactly** and the lockfile is kept. A plan
         that adds one names the security reviewer. *(security reviewer)*
      8. **Persisted shapes are forward-compatible.** `Layout` carries
         `version`; a reader gives a new key a default, tolerates an unknown
         or removed key, and any change to a stored shape is additive.
         *(integration reviewer)*
      9. **Deterministic by default.** No `Math.random()` in world building;
         variation comes from a hash of an id. *(bug auditor)*
      10. **Never commit or push** unless explicitly asked.
    - **What the tests cannot see** — replace with: real WebGL rendering
      (the suite builds the scene graph but never draws a frame), shadows and
      colours as they actually look, pointer and touch input on the orbit
      controls, frame rate on a real phone, and the built bundle running from
      a real static host.
    - Add one sentence under Conventions noting that the pack's preflight
      profile and the verifier's standing greps are still web-app flavoured
      and that conventions 4 and 6 are written to satisfy them.
13. **CI** (plain step 8). `.github/workflows/ci.yml`: drop the Build step's
    `env:` block and the Next/iOS comments and `paths-ignore` lines; keep
    checkout, `pnpm/action-setup@v4`, `actions/setup-node@v5` with
    `node-version-file: .nvmrc`, `pnpm install --frozen-lockfile`, then
    `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.
    `.github/workflows/deploy.yml`: one job on `workflow_dispatch` only —
    checkout, pnpm, node, frozen install, `pnpm build`,
    `actions/upload-artifact` of `dist/`; `permissions: contents: read`; no
    secrets referenced. `mt-integration-reviewer` and `mt-security-reviewer`
    both review these two files in Phase 6.8.
14. **README** (plain step 1). `README.md`: one paragraph on what the project
    is, then the commands: `pnpm install`, `pnpm dev`, `pnpm test`,
    `pnpm build`, `pnpm preview`.
15. **Gates** (all plain steps). Run the Identity table's gates in order:
    `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Do not commit.

## Risks & footguns

- **No `HEAD`.** The repository has no commits, and
  `.claude/skills/ship/gate.sh` computes its delta with `git diff HEAD`. If
  the gate helper errors on that, report it rather than making a commit to
  quiet it — committing is not authorised by this card. Every file in the
  tree is untracked at baseline, so "the delta" is the files this plan lists.
- **TypeScript 7 breaks the linter.** `latest` on the registry is 7.0.2 and
  `typescript-eslint` 8.72.2 refuses anything at or above 6.1. Pin 6.0.3. Do
  not "fix" a peer warning by upgrading TypeScript.
- **pnpm 11 install policy.** It may hold back very recently published
  versions and it does not run dependency build scripts unless approved. Fall
  back one exact version rather than loosening to a range; approve build
  scripts by name only.
- **The verifier's standing greps are substring greps.** A `#`-prefixed colour
  string anywhere in `src/*.ts` or `src/*.css` fails it; so does the built-in
  numeric coercion call on any line containing `rate`, `fee`, `cost`,
  `amount`, `price` or `qty` (think `generate`, `frameRate`); so does
  `process.env`. Use numeric `0x` literals, never coerce with that call, read
  nothing from the environment.
- **ESLint 10 lints dot-folders.** Without the `ignores` list in step 2 the
  lint gate walks `.claude/` and `.agents/` and fails on pack files.
- **Curve orientation is the classic off-by-a-quarter-turn.** The arc centre
  is the corner *between* the two port edges; getting it wrong still renders
  something plausible. The geometry tests assert that the centreline's first
  and last points equal `portPoint` for `portsOf(piece)[0]` and `[1]` at all
  four rotations, and that neighbouring pieces of the sample share an end
  point — do not weaken those to make a rotation table pass.
- **Rail winding on curves.** The inner and outer rails have different radii;
  offsetting a polyline point-by-point with a wrong normal sign swaps them
  silently. The test checks every rail point is exactly `TRACK_GAUGE / 2`
  from the matching centreline point.
- **Shadow frustum.** A directional light's default shadow camera is far
  smaller than the board; unfitted, half the trees cast nothing. Fit it from
  `boardSize`.
- **`three` in Node tests.** Import only from `three` in `src/render/*` test
  targets. Importing `three/addons/controls/OrbitControls.js` or constructing
  `WebGLRenderer` inside a module the tests load will fail without a DOM —
  keep both in `src/app.ts`, which no test imports.
- **Persisted-shape compatibility.** Nothing is stored in milestone 1, but
  `Layout` is the shape a later card will save. It carries `version` from day
  one, and `validateLayout` already distrusts kind and rotation at runtime.
- **Pack files.** Do not edit anything under `.claude/skills/`,
  `.claude/agents/` or `.agents/`. If a pack resync later restores the two
  workflow files, that is a Dark Army matter to report, not to fight.

## Test plan

All unit tests run under Vitest in the `node` environment — no browser, no
WebGL. Floating-point comparisons use `toBeCloseTo` (or an explicit `1e-9`
tolerance).

- **`src/track/pieces.test.ts`** (≥6): `rotateHeading` cycles N→E→S→W→N and
  handles 0 and 4 turns; `oppositeHeading` is an involution; `headingStep`
  for all four; `portsOf` straight at rotations 0–3 (0 and 2 give the same
  pair, 1 and 3 the same pair); `portsOf` curve at rotations 0–3 gives
  N/E, E/S, S/W, W/N; `cellKey` distinguishes `(1,12)` from `(11,2)`.
- **`src/track/validate.test.ts`** (≥10): empty-but-sound layout → `[]`; one
  case per issue code (`board-size`, `duplicate-id`, `unknown-kind`,
  `bad-rotation`, `out-of-bounds`, `overlap`, `dangling-port`,
  `scenery-out-of-bounds`, `scenery-on-track`); a layout with two different
  faults reports both; a fractional coordinate is rejected; two straights
  side by side but perpendicular report `dangling-port`; the function does
  not throw on a layout with zero pieces.
- **`src/track/connectivity.test.ts`** (≥5): the 2×2 four-curve circle is one
  loop of 4 ids in travel order; an open run of three straights has no loop;
  two separate circles on one board give two loops and
  `isSingleClosedLoop` false; a loop plus a stray piece is false; an empty
  layout gives `[]` and false.
- **`src/track/geometry.test.ts`** (≥10): `boardSize`; `cellCenter`;
  `portPoint` for all four headings; straight centreline end points and
  length; curve centreline has `CURVE_SEGMENTS + 1` points, all at
  `CURVE_RADIUS` from the arc centre, first/last equal to the port points, at
  each of the four rotations; `pieceLength` of a curve equals π/4 ×
  `CELL_SIZE` and matches the summed polyline length within 0.5%; every
  `railLines` point is `TRACK_GAUGE / 2` from the matching centreline point
  and the two rails are `TRACK_GAUGE` apart; sleeper count equals
  `Math.round(pieceLength / SLEEPER_SPACING)`; every sleeper lies inside its
  own cell; a straight's sleepers all share one angle and a curve's sweep a
  quarter turn; the first and last sleepers are inset from the piece ends.
- **`src/track/issues.test.ts`** (≥2): no issues → empty string; three issues
  → a summary line naming the count plus three lines.
- **`src/layouts/sample.test.ts`** (≥5): `validateLayout(sampleLayout)` is
  `[]`; `isSingleClosedLoop(sampleLayout)` is true and the loop has 16 ids;
  walking `traceLoops` order, each piece's centreline end coincides with the
  next piece's start or end within `1e-9` (no gaps, no kinks at joints);
  summed `pieceLength` equals `12 + Math.PI` cells; scenery holds ≥3 trees
  and ≥2 buildings; `version` equals `LAYOUT_VERSION`.
- **`src/render/world.test.ts`** (≥6) — seam: the `three` scene graph built in
  Node with no renderer. `buildWorld(sampleLayout)` has children named
  `board`, `track`, `scenery`; `sleepers` is an `InstancedMesh` whose `count`
  equals the summed `sleeperPlacements` lengths; `rails` has a non-empty
  position attribute and its bounding box lies inside the board footprint;
  `scenery` has one child per `SceneryItem`, named by id, at `cellCenter`
  (after the world offset); at least one mesh casts and the grass receives
  shadows; building the world twice gives identical scenery transforms
  (determinism); `createLights` returns a directional light with
  `castShadow` true whose shadow camera spans the board.
- **`src/render/viewport.test.ts`** (≥4): a landscape desktop size; a portrait
  phone size (aspect below 1); device pixel ratio 3 clamps to 2 and 0.5
  clamps to 1; a zero-sized window floors to 1×1 and yields a finite aspect.
- **Manual** — one check, written out under Acceptance criteria: the picture
  itself on a real screen and real pointer/touch input, which the hermetic
  suite cannot observe.

## Acceptance criteria

Each must be checkable by running something. Exactly one human-only check
survives, at the end of the list; everything else about the map that a machine
can observe is covered by a command.

- [x] `pnpm install --frozen-lockfile` exits 0
- [x] `pnpm lint` exits 0
- [x] `pnpm typecheck` exits 0
- [x] `pnpm test` exits 0 and its summary reports at least 8 test files and at least 48 passed tests, 0 failed
- [x] `pnpm build` exits 0, then `test -f dist/index.html && ls dist/assets/*.js | wc -l` prints a number ≥ 1
- [x] `grep -c '<canvas id="scene"' dist/index.html` → 1
- [x] (success criterion — "a closed loop of track and some scenery on it") `pnpm test src/layouts/sample.test.ts src/render/world.test.ts` exits 0 with at least 11 passed tests: the sample validates clean, is exactly one closed loop of 16 pieces with no gap at any joint, and the built world contains the board, the track and one object per scenery item
- [x] `grep -cE '"[\^~]' package.json` → 0 (every dependency pinned exactly)
- [x] `grep -c '"three": "0.187.0"' package.json` → 1, or the report names the older exact version taken and why
- [x] `grep -c '"typescript": "6\.0\.' package.json` → 1
- [x] `grep -rnE "from ['\"]three" src/track src/layouts` → no output (track logic is renderer-free)
- [x] `grep -rnE '0x[0-9a-fA-F]{6}' src/ | grep -v 'src/render/palette.ts'` → no output (one palette)
- [x] `grep -rnE 'Math\.random|process\.env|fetch\(|innerHTML' src/` → no output
- [x] `grep -rlE 'OrbitControls|WebGLRenderer' src/ | grep -v '^src/app\.ts$'` → no output
- [x] `test -f .nvmrc && test -f pnpm-lock.yaml && test -f README.md` exits 0
- [x] `grep -cE 'DATABASE_URL|AUTH_SECRET|next build' .github/workflows/ci.yml` → 0
- [x] `grep -ciE 'vercel|neon|db:migrate|secrets\.' .github/workflows/deploy.yml` → 0 and `grep -c 'workflow_dispatch' .github/workflows/deploy.yml` → 1
- [x] `grep -cE 'Replace this section|<one line|<e\.g\.|<the docs' docs/context.md` → 0
- [x] `grep -ciE 'Next\.js|Vercel|Drizzle|float money|server-only|Migrations are additive' docs/context.md` → 0
- [x] `grep -cE 'Vite|three\.js' docs/context.md` ≥ 2 and `grep -c 'src/track/' docs/context.md` ≥ 3
- [x] `grep -cE '^\| .(lint|typecheck|test|build)_gate. \| .pnpm (lint|typecheck|test|build). \|' docs/context.md` → 4 (gate rows intact)
- [ ] `git log --oneline 2>/dev/null | wc -l` → 0 (nothing was committed) — FAIL as written: baseline commit 4d93825 pre-dates the run; intent held at verify (HEAD = baseline, nothing staged) — see Iteration log
- [ ] MANUAL: (success criterion — "opening the game in a browser shows … and I can turn and zoom the view") the map looks like a model railway on a table and the view responds to the hand.
      Steps: 1. In a terminal in the project folder, type the start command from the readme and open the address it prints in a desktop browser → 2. Expect a green tabletop with a wooden edge, one closed oval of track with two rails and evenly spaced sleepers, a few trees and small buildings, and shadows falling from them onto the grass → 3. Drag with the mouse: the view circles the table and never dips underneath it → 4. Scroll the wheel: the view moves closer and further, stopping before it enters the table or loses it → 5. Make the browser window narrow and tall, then wide: the table stays whole and undistorted → 6. Open the same address on a phone on the same network (or use the browser's phone preview): one finger circles the view, two fingers pinch to zoom, and the page itself does not scroll.
      Why not automated: the test suite builds the scene but never draws a frame; whether the lit picture reads as a model railway, and whether real mouse and touch input feel right, can only be seen on a real screen.

## Out of scope

- No moving train, no wagons, no turnouts, no sound, no editing, no saving, no
  game rules, no menus or on-screen buttons.
- No hosting or deployment; `deploy.yml` only builds on a manual trigger.
- No textures, imported 3D models or fonts — primitives and flat colours only.
- No headless-browser test; the picture is the one manual check.
- No edits to pack-managed files under `.claude/skills/`, `.claude/agents/`,
  `.agents/`, `.codex/`, `.grok/`, or to `AGENTS.md` / `CLAUDE.md`.
- No commit and no push.
- Follow-up card: Track path — turn the loop into one continuous path that can answer "where am I and which way am I facing after travelling this far", with tests; nothing visible changes yet.
- Follow-up card: A locomotive on the track — one simple engine that follows the track path around the loop at a steady speed, leaning into the curves correctly.
- Follow-up card: Throttle — start, stop, speed up, slow down and reverse the locomotive from the keyboard and from on-screen controls that work on a phone as well as a desktop.
- Follow-up card: Wagons — a few wagons coupled behind the locomotive that follow the same path at the right spacing.
- Follow-up card: Turnouts — a new track piece that splits one line into two, with a second sample layout that uses it and the checker and track maths extended to cover it.
- Follow-up card: Switching — click or tap a turnout to change which way it sends the train, with the train obeying it.
- Follow-up card: Save and load a layout in the browser — store the layout between visits in a versioned form that older and newer builds can both read.
- Follow-up card: Layout editor — place, rotate and remove track pieces and scenery on the board in the browser, with the checker's complaints shown live.
- Follow-up card: First game rules — decide what the player is trying to do (for example carrying goods between stations against a clock) and build the smallest version of it; needs an interview first.
- Follow-up card: Put the game online — choose a static host and make the build publish there; replaces the manual build stub.
- Follow-up card: Automatic picture check — a headless-browser smoke test that loads the built page and confirms a frame is drawn, to retire the manual check.

## Iteration log

<!-- Appended by mt-planner on each `iterate`. Newest last. -->

### 2026-11-14 — implement run, verify pass 1 (coordinator)

The criterion `git log --oneline | wc -l → 0` is unsatisfiable as written: the
repository already held baseline commit 4d93825 before this run. Its intent
(nothing committed by the agents) was checked instead by the blind verifier:
HEAD equals the baseline head and nothing is staged. Not re-dispatched — no
code change can alter it. The card-worktree rule (`references/implement.md`
Phase 7) then commits the work on the card branch at handoff.

### 2026-11-14 — implement run, outcome (coordinator)

Three implementer dispatches (initial; audit repair: bounded panning; audit
repair: pan limit kept inside the board). Verify pass 3: criteria 1–21 PASS,
22 FAIL as written (above), 23 MANUAL → `manual-check/2026-11-14-threejs-model-train-map/check.md`.
Bug audit iteration 3: SHIP. Security: WARN (dev-only minimatch advisory via
typescript-eslint). Integration: CLEAN.
