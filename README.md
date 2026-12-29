# Model Trains

A model railway on a tabletop that you drive and build yourself, right in the browser.

[![Play Model Trains online](https://img.shields.io/badge/play-online-4b6b52)](https://model-trains.vercel.app)
[![Drawn with three.js 0.187.0](https://img.shields.io/badge/three.js-0.187.0-546a7b)](https://threejs.org)
[![Written in TypeScript 6](https://img.shields.io/badge/TypeScript-6-5f6368)](https://www.typescriptlang.org)
[![Runs in the browser](https://img.shields.io/badge/runs_in-the_browser-5f6368)](#play-online)
[![Made with Dark Army](https://img.shields.io/badge/made_with-Dark_Army-3f5f5a)](https://github.com/androszr/dark-army)

![A green engine and two red coaches stand at a station, with a windmill and houses behind them, on a railway on a table](docs/pictures/hero.webp)

## Play online

| [Model Trains](https://model-trains.vercel.app) | [Bob: Total Debug](https://bob-arpg.vercel.app) |
|---|---|
| [![A little train at a station on a green table in Model Trains](docs/pictures/play-model-trains.webp)](https://model-trains.vercel.app) | [![A green frog with a sword among ants in Bob: Total Debug](docs/pictures/play-bob-total-debug.webp)](https://bob-arpg.vercel.app) |
| Drive a little train, carry crates and people, and build your own railway. | A fast action game about a green frog with a sword and far too many bugs. Best in Chrome on a computer. |

## On this page

- [Play online](#play-online)
- [What you can do](#what-you-can-do)
- [How to play](#how-to-play)
- [How it is built](#how-it-is-built)
- [Run it on your computer](#run-it-on-your-computer)
- [Where it is going](#where-it-is-going)
- [How it was made](#how-it-was-made)
- [Every detail](#every-detail)
- [Credits](#credits)

## What you can do

| Drive | Build |
|---|---|
| ![The STOP button is red and three gold squares lie on the track by a platform with a flag](docs/pictures/driving.webp) | ![A half-built table seen from above, with a station, trees and a loop of track being drawn, over a strip of building buttons](docs/pictures/building.webp) |
| Stop on the gold squares by the flag. | Draw a whole line with one drag. |
| **Deliver** | **Grow a town** |
| ![A card says Delivered with stars and a new house, beside a station with a house next to it](docs/pictures/delivery.webp) | ![A town of houses with red and grey roofs round two stations, with a train on the line](docs/pictures/town.webp) |
| Each delivery brings stars and a house. | Keep delivering and a town grows. |
| **Stay until evening** | **Watch the crossing** |
| ![The same railway after dark, with lit windows, lamps on the platform, a red flag and a train](docs/pictures/evening.webp) | ![A level crossing with its barriers down and a car waiting while the train passes](docs/pictures/crossing.webp) |
| Lamps and windows light up. | Barriers drop and the cars wait. |

![A train runs along the line past a town and slows to a stop at the next station](docs/pictures/arriving.webp)

The pictures of Model Trains are from the game as it opens, only cut and made smaller, taken on 29 December 2026 with `node scripts/readme/pictures.mjs`. For the grown town, the evening, the first picture, the crossing and the moving picture, ten deliveries each to Northfield, Eastgate and Southmoor were written into the saved game instead of being played.

## How to play

1. Open the game. A loaded train waits, and a card says to take 3 crates to the Goods Yard.
2. Press **GO**.
3. When **STOP** turns red, press it. Stop with the engine on the gold squares for a star.
4. Watch the cheer: stars, and a new house by the station.
5. Press **Build**. On the empty table, press and drag to draw a loop, then press **Station** and click a straight stretch.
6. Press **DRIVE**, then **GO**, and take the next wish.

Drag to move the view, right-drag to turn it, scroll to zoom.

| Press | What it does |
|---|---|
| W or Up arrow | Faster |
| S or Down arrow | Slower |
| Space | Stop |
| R | Back |
| H, held | Whistle |
| M | Sound off or on |
| F | Follow the train |
| + and − | Zoom |
| Q and E | Turn the view |
| I, J, K, L | Move the view |
| 0 | See the whole table |
| B | Build, or go back to driving |
| P, N, C, X, G | While building: track, station, trees and houses, rub out, slope. With Road picked, P lays road and G slopes it; N, C and X work as usual |
| Ctrl or Cmd with Z | Undo while building; add Shift to redo |
| Escape | While building: drop a drag, or answer No |

The game is made for a computer, and fits a phone held upright or on its side: the buttons are sized for a finger, the four rarer ones wait behind **More**, one finger draws or slides and two fingers zoom and turn.

## How it is built

- TypeScript and three.js, bundled with Vite. It is a plain web page: no server and no sign-in.
- Your railways are saved in your own browser.
- The sounds are made by the game's code.
- Unit tests check the rules, and play scripts drive the built game in a real Chrome.

| Counted | Number |
|---|---|
| Lines of TypeScript in the game, tests left out | 33,534 |
| Unit tests | 4,036 |
| Play scripts that play the game in a real browser | 29 |
| Packages the built game needs | 1 (three.js) |
| What a visitor downloads | about 0.8 MB |

Counted on 29 December 2026 by `node scripts/readme/numbers.mjs`, on commit `04ff0a6` with the change that made this page; the unit tests include the 8 that check the page.

## Run it on your computer

You need [Node](https://nodejs.org) 24 or newer and [pnpm](https://pnpm.io) 11. The play scripts also need Google Chrome.

```bash
pnpm install   # install what the game needs
pnpm dev       # run it, then open the address it prints
pnpm test      # run the unit tests
pnpm build     # build the site into dist/
pnpm preview   # serve the built site
```

## Where it is going

Being worked on, not in the game yet:

- Real surfaces for everything on the table.
- Picking the side your table grows on.
- A hill with a tunnel in one click.
- Coins for nicer trees and houses.
- Fast rails.
- Painted people who walk.

## How it was made

AI coding agents, run by [Dark Army](https://github.com/androszr/dark-army), plan, build, play and check the game, and a person decides what gets built. Dark Army is a Mac app that shows what a person's coding agents are doing and runs the board their work is planned on.

## Every detail

<details>
<summary>The long list: track, trains, towns, stars, building, saving, looking around and more</summary>

A model railway game in the browser, built with three.js. The ready-made
railway is a tabletop baseboard carrying a closed loop of track and
scenery, which you can orbit and zoom around. A small locomotive runs
round the loop, and you drive it. The track kit is straights, quarter curves
and left and right turnouts; the sample map has four stations (Northfield, Eastgate, Southmoor and the Goods Yard) on one long loop, with a passing loop on its east side.

- `pnpm install` — install dependencies (Node 24, pnpm 11)
- `pnpm dev` — run it locally and open the address it prints
- `pnpm test` — run the unit tests
- `pnpm play smoke` — play the game in a real Chrome and save pictures under `build/play/shots/` (see `docs/context.md`)
- `pnpm build` — build the static site into `dist/`; `pnpm preview` serves it
- Analytics: off unless `VITE_POSTHOG_KEY` is set at build time (copy `.env.example` to `.env.local`). Then `src/analytics.ts` sends anonymous usage events (listed in `analytics/events.md`) to PostHog — no names, no text, no positions. A player can opt out with `localStorage.setItem('model-trains:analytics-opt-out', '1')`.
- The driving screen has one row of square pieces along the bottom (Build, Railways, Ideas; Slower and Faster under a speed bar, a big green GO that turns into a red STOP, Back, Whistle; Train, Table, Day or Night, Sound), a ticket at the top left that says the one thing to do in a few words, with a small ticket beside it for the other wish, and your stars at the top right. Railways and the stars open only while the train stands.
- Fonts: the controls use Cabin and Pixelify Sans, shipped with the game under the SIL Open Font License (`assets/fonts/OFL-Cabin.txt`, `assets/fonts/OFL-PixelifySans.txt`; the copies in `public/fonts/` go into the built site, under `fonts/`).
- Driving: GO sets the train off and keeps it going (on a line it runs to the end and comes back) until STOP. Up arrow or W is Faster, down arrow or S is Slower, R is Back (while moving, the engine stops first), and Space stops. Hold H or the Whistle button for a long whistle (a tap is a short toot; a hold ends by itself after about eight seconds); M or the Sound button turns the sound off and on, which starts only after the first click, tap or key. Crates travel in goods wagons and people in up to two coaches; a short line gets a shorter train.
- A small red board on a post stands on the platform beside the rails for each direction, showing where a train pulls up. The game opens with the train already loaded, one wish ("Take 3 crates to the Goods Yard!") and a flag over the platform, both in sight. Press GO; STOP turns red and pulses when pressing it delivers (from the end of the tunnel to the end of the platform), and a train that goes past says "Too far! Press Back.". After the delivery the game says "Now build your own!". On a table of your own there is always one thing asked: with one station a ride all the way round (or to the end of a line and back), with two or more people or crates carried from one station to the next, and otherwise a few words saying what to build to get a wish. The hill turns see-through while the train is inside it. Dragging or zooming takes the view; the next GO takes it back. While a wish is under way, dashes between the rails show where a stop counts, gold by the flag. After a delivery each of the three stars says what it is for, and a stop past or short of the platform says so.
- The south line east of Southmoor has a gentle six-square rise on a bank of earth: the engine and wagons tilt over it and the train slows climbing and runs faster coming down, and a train coming downhill towards the end of a line still stops short of the buffers. Slopes are straights only for now; a slope that cannot work lights red squares and says why. A line of track raised high enough can be carried over another line (ten steps up) or over a road (five) on a bridge: a level deck with low side walls and a stone wall at each end, with the line or road running underneath; the train climbs over it and, on a figure-of-eight, later passes beneath it, and cars drive under a railway bridge without stopping. Road straights can be raised the same way: while building, press More, then Road, then the G key (the Slope button goes back to track) and drag along the road; the cars drive up and over a road hump tilting as they go. A road raised high enough can also be carried over a railway line (ten steps up) or over another road (five) on a road bridge, the same deck with a stone wall at each end but wide enough for the pavements: the cars drive over it without stopping while the train, or the traffic on the road below, passes underneath, and no barriers stand there. One drag builds either bridge: drag a new line of track straight across another line, or a new road across a road, with room for the ramps (ten squares of ramp each side over a line, five over a road) and the see-through ramps and deck rise over it while you drag; letting go builds it ready to run as one Undo step, and a drag too short for the ramps lights the crossing square red, says how many squares of ramp are needed and leaves that square unbuilt. Track across a road, or a road across track, still makes a level crossing.
- The road crosses the railway at four working level crossings: as the train approaches, the red lamps flash and the barriers lower, and they lift once the last wagon has cleared. Six small cars drive the road, three each way in their own lanes, pull up in a line on both sides of the barriers while they are down and drive on when they lift. With the sound on, the cars hum quietly as they drive, from where they sit on screen, and a car kept waiting at the barriers may give one short toot.
- Towns: every delivery grows the town at the station it ends at, ten steps in all: a house, another house, a windmill, lamps, fences, people, trees, cars, a second row of houses, then a Big Town. The cheer, a small card at the top left, says one thing: what comes next, or what came when that is a windmill or a Big Town. Only the number of deliveries to each station is saved with your railway; where everything stands is worked out from the drawing, so you can build anywhere and the town moves out of the way. With no free square the delivery still counts and the new thing appears once there is room. The ready-made railway's towns last for the visit.
- Star prizes: a small Next prize bar on the driving screen says what comes next and how many stars it needs. 10, 50 and 140 stars give your own railways a bigger table (20 × 12, 28 × 16, 40 × 24), with everything staying where it was; 25 and 90 give a blue and a red engine, and from 180 there is a new engine or wagon colour every 80 stars up to 1060. Stars are never spent, and a prize once won stays. When a prize is reached a small banner at the top left says so, the next time the train stands; it stops nothing, and goes on Hooray, GO, Build or after a few seconds. Click the stars while the train stands to open My prizes and pick any colour you have won. The ready-made railway does not grow, and a railway of a different size keeps its size.
- Building: "Build" on the driving screen opens your railway and "New railway", under Railways, a small table (16 × 10) seen from above with faint squares, and a strip of square pieces stands under it, never over it: a short line at the left that says what to do or why something cannot be done, the pieces in the middle with Undo and Redo, and a gold DRIVE at the right, which glows once there is a loop and a station. The pieces swap in sets, and Undo, Redo and DRIVE stay where they are. The first set is Track, Station, Trees, Rub out, More and Table. Trees opens Trees and Houses; More opens Road, Slope, Railways, New and, when there is one to go back to, Last ride; Slope opens Up and Down; and each of those sets starts with Tools, which goes back to the first. On a bare table a drawn hand shows the drag once. Track: press on a square and drag; each square gets the piece the line needs, a branch dragged into a straight makes a two-way junction, and trees give way. Station: the stretches that fit light up and one click builds a platform of five squares (three or four on a shorter stretch, never fewer) named after a town, Mill Street first; a picked station shows a tag with its name, Other side and Take away, in the line's place at the left of the strip, and can be dragged along. Trees and Houses plant one square at a time. Rub out takes whatever the drag passes over: track, road, trees, houses and stations; the hill stays. With six railways of your own, New railway shows their pictures, asks which one to replace and changes nothing until you say yes. A new table that is completely bare is used again rather than adding another. Table shows the whole table; on a table bigger than 16 × 10 it opens Tools, Whole and four arrows that move the view. The B key still enters and leaves building; the keys of the strip's tools (P, N, C, X, G), Undo, Redo and Escape work, and the keys of the older tools do nothing while building. Right-drag, Shift-drag, the wheel and the camera keys move the view as while driving. Your railway is saved in this browser after every change, even half built, and comes back on reload. My railways (Railways on the driving screen, and Railways under More while building) shows a small map of the ready-made railway and of each of your own, up to six, with the one you are playing marked: click one to open it, New railway to start another, or Go back to my last ride under a card to bring back what you last drove (Undo returns). Opening one changes no other, and the game still opens on the railway you had open last, not on a menu. A railway that cannot be read stays listed. If the one on the table could not be saved, the game asks before leaving it. If a save cannot be written or read, one short line says so and the earlier save is kept.
- DRIVE with an unfinished drawing: it always takes you to the train, and the only time it waits is when there is no track at all ("Lay some track first."). The train drives the joined-up piece of railway with the most stations, then the longest one; loose bits stay on the table and stay saved, and a station that is not joined up says "Join me to the track." above it, while building and while driving. After DRIVE the train stands still until you press GO. A short line gets a shorter train. Go back to my last ride keeps even a messy drawing.
- Looking around: drag to move the view, right-drag or Shift-drag to turn it, scroll to zoom. On a touchpad, with no keys: two fingers move the view, a pinch zooms and (in Safari) a twist turns it; Chrome and Firefox never pass on the twist, so there a two-finger click-drag (or Shift with a scroll) turns it. On a touch screen it works like a phone: one finger slides the table, and two fingers pinch to zoom, twist to turn and move together to slide. From the keyboard + and − zoom, Q and E turn, I J K L move the view and 0 shows the whole table again, as does the Table button on the driving screen or a double-click. The board sits on a table in a blocky room (a person typing at a laptop under a window); zooming out shows it, and the camera stays inside its walls.

</details>

## Credits

- Fonts: Cabin and Pixelify Sans, under the SIL Open Font License ([Cabin](assets/fonts/OFL-Cabin.txt), [Pixelify Sans](assets/fonts/OFL-PixelifySans.txt)).
- Surfaces: photographs from Poly Haven, licence CC0 ([where each comes from](src/render/look/surfaces/SOURCES.md)).
- The game's own code: no licence has been chosen yet.
