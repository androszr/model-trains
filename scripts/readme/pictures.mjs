/**
 * Takes every picture of this game on the front page again, into `docs/pictures/`:
 * `node scripts/readme/pictures.mjs [scene…]`. It plays the built game in real Chrome with the clock
 * standing still (`scripts/play/`), by real mouse and key input, at the address with no look named. A
 * picture is only cut to a part of the screen and made smaller. Only the town counts of the grown town
 * are written into the save instead of being played for. Needs Chrome, `ffmpeg`, `cwebp` and `img2webp`
 * (the last two come with Homebrew's `webp`).
 * Not a play script: it has no place in `pnpm play all` or the night. The picture of the other game,
 * `play-bob-total-debug.webp`, is not this tool's to take.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseDate } from '../play/args.mjs';
import { killBrowsers, open } from '../play/chrome.mjs';
import { newRailway, strip } from '../play/helpers.mjs';
import { takePlace } from '../play/places.mjs';
import { buildSite, PLAY_DIR, prepareProfile, ROOT, serve } from '../play/server.mjs';

const OUT = join(ROOT, 'docs', 'pictures');
const SIZE = { width: 1600, height: 900 };
/** The day in every picture, so that a later run draws the same sky. */
const DATE = '2026-12-29';
const RECORD = 'model-trains.railways';
/** Width and quality of a still, and of the small picture under "Play online". */
const STILL = { width: 1280, quality: 84 };
const SMALL = { width: 640, quality: 84 };
/** The moving picture, an animated WebP (a GIF of a view that travels is many times the size). */
const MOVING = { width: 640, fps: 12, seconds: 6, quality: 65 };

const run = (command, args) => execFileSync(command, args, { stdio: ['ignore', 'ignore', 'inherit'] });

/** Cuts `crop` (screen pixels) out of the screen picture `from`, makes it `width` wide and writes `to`. */
function cut(from, to, { crop, width, quality }) {
  const filters = [];
  if (crop) filters.push(`crop=${crop[2]}:${crop[3]}:${crop[0]}:${crop[1]}`);
  filters.push(`scale=${width}:-2:flags=lanczos`);
  const smaller = `${to}.png`;
  run('ffmpeg', ['-y', '-loglevel', 'error', '-i', from, '-vf', filters.join(','), '-frames:v', '1', '-update', '1', smaller]);
  run('cwebp', ['-quiet', '-q', String(quality), '-m', '6', smaller, '-o', to]);
  rmSync(smaller);
  console.log(`${to} ${Math.round(statSync(to).size / 1024)} KB`);
}

/** The moves a scene makes, on an open page. */
function player(chrome, work) {
  const state = () => chrome.evaluate('window.__modelTrainsPlay.read()');
  const text = (selector) => chrome.evaluate(`document.querySelector('${selector}').textContent.trim()`);
  const play = {
    ...chrome,
    state,
    text,
    work,
    wait: (seconds) => chrome.wait(seconds),
    square: async (col, row) => {
      const found = (await state()).squares.find((square) => square.col === col && square.row === row);
      assert.ok(found, `no square ${col},${row}`);
      return [found.x, found.y];
    },
    until: async (label, done, seconds = 180, step = 0.25) => {
      for (let waited = 0; ; waited += step) {
        if (await done()) return;
        assert.ok(waited < seconds, `${label}: never happened`);
        await chrome.wait(step);
      }
    },
    /** The whole screen as it is now, kept outside `docs/pictures/`. */
    screen: (name) => chrome.shot(join(work, `${name}.png`)),
    still: async (name, options = {}) => {
      const from = await play.screen(name);
      cut(from, join(OUT, `${name}.webp`), { ...STILL, ...options });
      return from;
    },
    record: (change) =>
      chrome.evaluate(`(() => {
        const record = JSON.parse(localStorage.getItem('${RECORD}'));
        const own = record.railways.find((r) => r.id === record.player.openId);
        (${change})(record, own);
        localStorage.setItem('${RECORD}', JSON.stringify(record));
      })()`),
  };
  return play;
}

const red = (play) => async () => (await play.state()).ask?.stopNow === true;

/** The first ride of the ready-made railway: driving to the flag, then the delivery and its house. */
async function firstRide(play) {
  await play.wait(1);
  await play.button('#go-stop');
  await play.until('STOP turns red', red(play), 180, 0.1);
  await play.wait(1.3);
  await play.still('driving');
  // STOP as the engine nears the gold squares: stopping on them earns the third star.
  await play.until('the gold squares are near', async () => {
    const { stop } = await play.state();
    return stop !== null && stop.end - stop.nose < 1;
  }, 30, 0.1);
  await play.button('#go-stop');
  await play.until('the cheer', async () => (await play.state()).cheer !== null, 30, 0.1);
  await play.wait(1.9);
  await play.still('delivery', { width: 1000, crop: [0, 0, 1000, 700] });
}

/** A new railway, and a loop of track drawn and still held. */
async function building(play) {
  await play.wait(1);
  await newRailway(play);
  await play.wait(1);
  const drag = async (corners, options) => {
    const cells = [corners[0]];
    for (const [col, row] of corners.slice(1)) {
      let [c, r] = cells.at(-1);
      while (c !== col || r !== row) {
        c += Math.sign(col - c);
        r += Math.sign(row - r);
        cells.push([c, r]);
      }
    }
    const points = [];
    for (const [c, r] of cells) points.push(await play.square(c, r));
    await play.drag(points, options);
    return points;
  };
  // A station and some trees first, so the table is not bare under the line being drawn.
  await drag([[3, 7], [12, 7]]);
  await strip(play, 'station');
  await play.click(...(await play.square(7, 7)));
  await strip(play, 'trees');
  for (const cell of [[1, 1], [2, 2], [1, 3], [13, 2], [14, 3], [14, 1], [6, 4], [7, 4], [9, 5]]) await play.click(...(await play.square(...cell)));
  await strip(play, 'houses');
  for (const cell of [[5, 8], [10, 8], [11, 9]]) await play.click(...(await play.square(...cell)));
  await strip(play, 'track');
  const points = await drag([[3, 7], [2, 7], [2, 1], [13, 1], [13, 5]], { hold: true });
  await play.still('building');
  await play.release(points.at(-1));
}

/**
 * The ready-made railway made the player's own by one planted tree, then ten deliveries to each station
 * written into the save: the grown town, by day and in the evening, and the level crossing.
 */
async function town(play) {
  await play.wait(1);
  // B, not the Build button: that one starts a new table, and this opens the ready-made one.
  await play.key('b');
  await play.wait(1.5);
  await strip(play, 'trees');
  const taken = new Set((await play.state()).pieces.map((p) => `${p.col},${p.row}`));
  const free = (await play.state()).squares.find((s) => !s.covered && !taken.has(`${s.col},${s.row}`) && s.col < 8 && s.row < 8);
  await play.click(free.x, free.y);
  await play.wait(0.5);
  await play.record('(record, own) => { for (const id of ["station-1", "station-2", "station-3"]) own.towns[id] = 10;}');
  await play.refresh();
  await play.wait(1);
  if ((await play.state()).editing) await play.button('#build-bar [data-row="drive"]');
  await play.wait(1);
}

/** The train standing by the grown town, seen from the table's edge: the first picture. */
async function hero(play) {
  await town(play);
  await play.key('r');
  await play.key('f');
  await play.button('#go-stop');
  await play.wait(6);
  await play.button('#go-stop');
  await play.wait(1.6);
  await play.button('#go-stop');
  await play.wait(4);
  await play.wheel(800, 450, -700);
  await play.drag([[800, 500], [1100, 330]], { button: 'right' });
  await play.drag([[800, 500], [1120, 500]], { button: 'right' });
  await play.wait(1.5);
  const screen = await play.still('hero', { width: 1600, crop: [0, 110, 1600, 520] });
  cut(screen, join(OUT, 'play-model-trains.webp'), { ...SMALL, crop: [480, 190, 640, 400] });
}

/** Follows the train off along the line by Northfield and stops it among the houses. */
async function intoTown(play) {
  await town(play);
  await play.key('r');
  await play.key('f');
  await play.button('#go-stop');
  await play.wait(1.5);
  await play.button('#go-stop');
  await play.wait(2);
}

/** The moving picture: frames off the stepped clock, cut and made smaller, then put together. */
async function film(play, name, crop, stopAt) {
  const count = MOVING.fps * MOVING.seconds;
  const number = (i) => String(i).padStart(3, '0');
  for (let i = 0; i < count; i++) {
    // Pressed from inside the page: a mouse press steps the clock and would leave a jump in the film.
    if (i === stopAt) await play.evaluate(`document.querySelector('#go-stop').click()`);
    await play.screen(`${name}-${number(i)}`);
    await play.wait(1 / MOVING.fps);
  }
  const [x, y, w, h] = crop;
  const small = join(play.work, `${name}-small-%03d.png`);
  run('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(MOVING.fps), '-i', join(play.work, `${name}-%03d.png`), '-vf', `crop=${w}:${h}:${x}:${y},scale=${MOVING.width}:-2:flags=lanczos`, '-start_number', '0', small]);
  const to = join(OUT, `${name}.webp`);
  const frames = Array.from({ length: count }, (_, i) => join(play.work, `${name}-small-${number(i)}.png`));
  execFileSync('img2webp', ['-loop', '0', '-d', String(Math.round(1000 / MOVING.fps)), '-lossy', '-q', String(MOVING.quality), '-m', '4', ...frames, '-o', to], { stdio: 'ignore' });
  console.log(`${to} ${Math.round(statSync(to).size / 1024)} KB`);
}

/** A train coming along the line into Eastgate and braking there, the view going with it. */
async function arriving(play) {
  await town(play);
  await play.key('r');
  await play.key('f');
  await film(play, 'arriving', [160, 200, 1280, 520], 30);
}

/** The level crossing by Northfield: barriers down, a car waiting, the train going over. */
async function crossing(play) {
  await town(play);
  await play.key('r');
  await play.key('f');
  await play.button('#go-stop');
  await play.wait(8);
  await play.wheel(800, 450, -300);
  await play.drag([[800, 500], [950, 300]], { button: 'right' });
  await play.wait(1);
  await play.still('crossing', { width: 1100, crop: [380, 270, 1100, 450] });
}

/** The grown town, close. */
async function grownTown(play) {
  await intoTown(play);
  await play.still('town', { crop: [0, 130, 1600, 660] });
}

/** The same railway after dark. */
async function evening(play) {
  await intoTown(play);
  await play.wait(5);
  await play.drag([[800, 500], [950, 300]], { button: 'right' });
  await play.wait(2);
  await play.button('#time-of-day');
  await play.wait(3);
  await play.still('evening', { crop: [0, 90, 1600, 710] });
}

const SCENES = {
  driving: firstRide,
  building,
  hero,
  town: grownTown,
  evening,
  arriving,
  crossing,
};

async function main(names) {
  const wanted = names.length > 0 ? names : Object.keys(SCENES);
  for (const name of wanted) assert.ok(SCENES[name], `no scene "${name}": ${Object.keys(SCENES).join(', ')}`);
  run('ffmpeg', ['-loglevel', 'error', '-version']);
  run('cwebp', ['-version']);
  run('img2webp', ['-version']);
  await buildSite();
  mkdirSync(OUT, { recursive: true });
  mkdirSync(PLAY_DIR, { recursive: true });
  const work = mkdtempSync(join(PLAY_DIR, 'readme-'));
  for (const name of wanted) {
    // Its turn, like every play: one of the places the whole Mac shares.
    const place = await takePlace();
    const profile = await prepareProfile({});
    const stopped = async () => {
      await killBrowsers();
      profile.remove();
      process.exit(130);
    };
    process.once('SIGINT', stopped);
    process.once('SIGTERM', stopped);
    let server;
    let chrome;
    try {
      server = await serve(profile.port);
      console.log(`${name}: taking`);
      chrome = await open({ ...SIZE, url: server.url, profile: profile.dir, startSeconds: parseDate(DATE) });
      await SCENES[name](player(chrome, work));
      assert.deepEqual(chrome.errors, [], `${name}: the page reported errors`);
    } finally {
      await chrome?.close();
      await server?.close();
      profile.remove();
      place.release();
      process.off('SIGINT', stopped);
      process.off('SIGTERM', stopped);
    }
  }
  console.log(`screens kept in ${work}`);
}

await main(process.argv.slice(2));
