/**
 * The real look against the flat one, by eye and by numbers. The same views in `plain`, `laptop` and `full`, the
 * clock standing still, by day and night: close, playing height and the whole table, with a picture of each. At
 * points the read-out gives it takes the middle colour of a thing and of the place beside it and measures how far
 * apart they are (CIE Lab): the rung must keep at least 0.9 of `plain`'s distance and never go under the floor.
 * The building guides must come out within 6 of 255 of `plain`'s. And with no `?look=` the game must show the real
 * look: by day and night the picture is the one `?look=full` draws, and not the one `?look=plain` draws.
 */
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { CLOCK, step } from './held-clock.mjs';

const SAME_WITHIN = 2;
/** The most loads of each to try for a pair caught at the same moment: on a busy Mac five can all miss by part of a frame. */
const LOADS = 15;
/** The share of the pixels that must differ from `plain`'s for a picture to be the real look. */
const NOT_PLAIN_SHARE = 0.1;
const GUIDE_WITHIN = 6;
/** The loose ends' pulse (`render/looseEnds.ts`), and how many pictures read one. */
const PULSE_SECONDS = 1.2;
const PULSE_STEPS = 16;
const KEEP_SHARE = 0.9;
/** The floors the distance may never go under, by day and by night. */
const FLOORS = { track: [30, 20], engine: [25, 15], flag: [25, 20], gold: [25, 20] };
const RUNGS = ['laptop', 'full'];
const TIMES = ['day', 'night'];
const VIEWS = ['playing', 'close', 'table'];

const dataUrl = (path) => `data:image/png;base64,${readFileSync(path).toString('base64')}`;

/** In the page: a picture's pixels. */
const PIXELS = `async (url) => {
  const image = new Image(); image.src = url; await image.decode();
  const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
  const paint = canvas.getContext('2d', { willReadFrequently: true }); paint.drawImage(image, 0, 0);
  return paint.getImageData(0, 0, image.width, image.height);
}`;

/** The worst channel difference between two pictures, and how many pixels are over `within`. */
async function difference(play, first, second, within) {
  return play.evaluate(`(async () => {
    const read = ${PIXELS};
    const a = await read(${JSON.stringify(dataUrl(first))}); const b = await read(${JSON.stringify(dataUrl(second))});
    let worst = 0, over = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
      if (d > worst) worst = d;
      if (d > ${within}) over++;
    }
    return { worst, over };
  })()`);
}

/**
 * The middle colour (each channel's median) of the patch of `radius` pixels round every point. With `even` it is the
 * patch's average instead: grass has a grain, the eye sees it evened out, and the median of a grain leans off it.
 */
async function colours(play, path, points, radius, even = false) {
  return play.evaluate(`(async () => {
    const picture = await (${PIXELS})(${JSON.stringify(dataUrl(path))});
    return ${JSON.stringify(points)}.map(({ x, y }) => {
      const channels = [[], [], []];
      for (let dy = -${radius}; dy <= ${radius}; dy++) for (let dx = -${radius}; dx <= ${radius}; dx++) {
        const px = Math.round(x) + dx, py = Math.round(y) + dy;
        if (px < 0 || py < 0 || px >= picture.width || py >= picture.height) continue;
        const i = 4 * (py * picture.width + px);
        channels.forEach((list, c) => list.push(picture.data[i + c]));
      }
      return channels[0].length === 0 ? null : channels.map((list) => ${even} ? Math.round(list.reduce((sum, v) => sum + v, 0) / list.length) : list.sort((a, b) => a - b)[list.length >> 1]);
    });
  })()`);
}

function lab([r, g, b]) {
  const linear = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const [R, G, B] = [linear(r), linear(g), linear(b)];
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const apart = (a, b) => Math.hypot(...lab(a).map((value, i) => value - lab(b)[i]));
const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

/** How far the things stand from what is beside them in one picture, at the places `places` says (those of `plain`). */
async function distances(play, path, places, view) {
  const result = {};
  for (const kind of Object.keys(FLOORS)) {
    const pairs = places[kind];
    if (pairs.length === 0) continue;
    const things = await colours(play, path, pairs.map((pair) => pair.thing), kind === 'gold' ? (view === 'table' ? 0 : 1) : 2);
    // The ground beside the engine is open grass: a wider patch of it, evened out.
    const beside = await colours(play, path, pairs.map((pair) => pair.beside), kind === 'gold' ? (view === 'table' ? 0 : 1) : kind === 'engine' ? 5 : 2, kind === 'engine');
    const all = things.flatMap((thing, i) => (thing && beside[i] ? [apart(thing, beside[i])] : []));
    if (all.length > 0) result[kind] = middle(all);
  }
  return result;
}

async function open(play, address) {
  await play.reopen({ address });
  await play.wait(1);
}

/** Puts the opening view at `view`: the opening one is playing height. */
async function lookFrom(play, view) {
  const { width, height } = play.size;
  if (view === 'close') for (let i = 0; i < 4; i++) await play.wheel(width / 2, height / 2, -200);
  if (view === 'table') await play.key('0');
  await play.wait(1.5);
}

async function setTime(play, time) {
  if (time === 'day') return;
  await play.button('#time-of-day');
  await play.wait(2.5);
}

/** With no `?look=`: the real look, the same picture `?look=full` draws and not `plain`'s. */
async function byDefault(play) {
  const pixels = play.size.width * play.size.height;
  for (const time of TIMES) {
    for (const view of ['playing', 'table']) {
      // The game's clock is held and let go by whole pictures, so every load shows the cars at the same moment.
      const shoot = async (address, name) => {
        await play.reopen({ address });
        await play.inject(CLOCK);
        await play.refresh();
        // Time to load and make ready, with the game's clock at its start.
        await play.wait(2);
        await step(play, 1);
        if (time !== 'day') {
          await play.button('#time-of-day');
          await step(play, 2.5);
        }
        if (view === 'table') await play.key('0');
        await step(play, 1.5);
        return play.shot(name, 'png');
      };
      // Up to a few loads of each are taken until one pair matches: a press can land a picture early or late.
      const full = [];
      const now = [];
      let found = { worst: 255, over: Infinity };
      for (let load = 0; load < LOADS && found.over > 0; load++) {
        full.push(await shoot(play.address('look=full'), `full-address-${time}-${view}`));
        now.push(await shoot(play.address(), `no-address-${time}-${view}`));
        assert.equal((await play.state()).look.rung, 'full', 'with no address the rung is not full');
        for (const a of full)
          for (const b of now) {
            const next = await difference(play, a, b, SAME_WITHIN);
            if (next.over < found.over) found = next;
          }
      }
      const { worst, over } = found;
      console.log(`no address against full, ${time} ${view}: worst ${worst} of 255, ${over} pixels over ${SAME_WITHIN} (${full.length} loads of each)`);
      assert.equal(over, 0, `with no address the ${time} ${view} picture is not full's`);
      // So the check cannot pass on two old pictures.
      const plain = await shoot(play.address('look=plain'), `plain-address-${time}-${view}`);
      const old = await difference(play, now.at(-1), plain, SAME_WITHIN);
      console.log(`no address against plain, ${time} ${view}: ${old.over} of ${pixels} pixels over ${SAME_WITHIN}`);
      assert.ok(old.over > pixels * NOT_PLAIN_SHARE, `with no address the ${time} ${view} picture is plain's`);
    }
  }
}

/** Riding the ready-made railway: every rung's track, engine, flag and gold marks against `plain`'s. */
async function easyToSee(play) {
  const failures = [];
  for (const [t, time] of TIMES.entries()) {
    const plain = {};
    for (const rung of ['plain', ...RUNGS]) {
      await open(play, play.address(`look=${rung}`));
      await setTime(play, time);
      for (const view of VIEWS) {
        if (view !== 'playing') await lookFrom(play, view);
        const path = await play.shot(`${rung}-${time}-${view}`, 'png');
        const state = await play.state();
        assert.equal(state.look.rung, rung, 'the rung asked for is not the one drawn');
        if (rung === 'plain') plain[view] = { places: state.look, found: await distances(play, path, state.look, view) };
        else {
          const found = await distances(play, path, plain[view].places, view);
          for (const kind of Object.keys(FLOORS)) {
            const value = found[kind];
            // A view can hold nothing of a kind to measure (off the picture, under the driving bar): say so.
            if (value === undefined || plain[view].found[kind] === undefined) {
              console.log(`--   ${time} ${view} ${rung} ${kind}: not measured, none in sight`);
              continue;
            }
            const base = plain[view].found[kind];
            const floor = FLOORS[kind][t];
            const ok = value >= KEEP_SHARE * base && value >= floor;
            console.log(`${ok ? 'ok  ' : 'FAIL'} ${time} ${view} ${rung} ${kind}: ${value.toFixed(1)} (plain ${base.toFixed(1)}, floor ${floor})`);
            if (!ok) failures.push(`${time} ${view} ${rung} ${kind}`);
          }
        }
      }
      if (rung === 'plain') for (const kind of Object.keys(FLOORS)) assert.ok(plain.playing.found[kind] !== undefined, `no ${kind} to measure at playing height`);
    }
  }
  return failures;
}

/**
 * The glow on the loose ends pulses with the page's clock, and two loads are not at the same point of the pulse: each
 * end is read at the brightest of a whole pulse.
 */
async function brightest(play, points) {
  const best = points.map(() => [0, 0, 0]);
  for (let step = 0; step < PULSE_STEPS; step++) {
    const path = await play.shot('pulse', 'png');
    for (const [i, colour] of (await colours(play, path, points, 3)).entries())
      if (colour[0] + colour[1] > best[i][0] + best[i][1]) best[i] = colour;
    rmSync(path);
    await play.wait(PULSE_SECONDS / PULSE_STEPS);
  }
  return best;
}

/** Building on an empty table: the green and red boxes, the loose ends and the see-through track keep their colours. */
async function guides(play) {
  const failures = [];
  for (const time of TIMES) {
    let plain = null;
    for (const rung of ['plain', ...RUNGS]) {
      await open(play, play.address(`look=${rung}`));
      await play.evaluate('localStorage.removeItem("model-trains.railways")');
      await play.refresh();
      await play.wait(1);
      await setTime(play, time);
      await play.button('#build-mine');
      await play.wait(1);
      const row = async (name) => play.button(`#build-bar [data-row="${name}"]`);
      const { board } = await play.state();
      const mid = Math.floor(board.cols / 2);
      const at = async (col, line) => {
        const { x, y } = await play.square(col, line);
        return [x, y];
      };
      const between = async (a, b) => {
        const [ax, ay] = await at(...a);
        const [bx, by] = await at(...b);
        return { x: (ax + bx) / 2, y: (ay + by) / 2 };
      };
      const point = async (col, line) => {
        const [x, y] = await at(col, line);
        return { x, y };
      };
      await play.drag([await at(mid - 3, 3), await at(mid + 2, 3)]);
      await play.wait(0.5);
      const read = {};
      // The green box over free grass, and the glow on both loose ends.
      await play.move(...(await at(mid, 6)));
      let path = await play.shot(`guides-${rung}-${time}-green`, 'png');
      read.green = [await point(mid, 6)];
      read.ends = [await between([mid - 3, 3], [mid - 4, 3]), await between([mid + 2, 3], [mid + 3, 3])];
      const green = await colours(play, path, read.green, 3, true);
      const ends = await brightest(play, read.ends);
      // The see-through track under a held stroke.
      const held = [await at(mid - 3, 5), await at(mid + 2, 5)];
      await play.drag(held, { hold: true });
      path = await play.shot(`guides-${rung}-${time}-ghost`, 'png');
      const ghost = await colours(play, path, [await point(mid - 1, 5), await point(mid, 5)], 3, true);
      await play.release(held[1]);
      // The red box: trees cannot stand on the track.
      await row('decorate');
      await row('trees');
      await play.move(...(await at(mid, 3)));
      path = await play.shot(`guides-${rung}-${time}-red`, 'png');
      // The box itself, read over the grass at the square's edge: the track under its middle is lit by the look.
      const [edgeX, edgeY] = await at(mid, 3);
      const [, nextY] = await at(mid, 4);
      const red = await colours(play, path, [{ x: edgeX, y: edgeY + (nextY - edgeY) * 0.36 }], 6, true);
      const seen = { 'green box': [green[0]], 'loose ends': ends, 'see-through track': ghost, 'red box': red };
      if (rung === 'plain') plain = seen;
      else
        for (const [name, list] of Object.entries(seen)) {
          const worst = Math.max(...list.flatMap((colour, i) => colour.map((channel, c) => Math.abs(channel - plain[name][i][c]))));
          const ok = worst <= GUIDE_WITHIN;
          console.log(`${ok ? 'ok  ' : 'FAIL'} ${time} ${rung} ${name}: off by ${worst} of 255 (${JSON.stringify(list)} against ${JSON.stringify(plain[name])})`);
          if (!ok) failures.push(`${time} ${rung} ${name}`);
        }
    }
  }
  return failures;
}

/** Pictures of a railway of the player's own, in every rung, by day and night: a loop with a station, ridden. */
async function ownRailway(play) {
  for (const rung of ['plain', ...RUNGS]) {
    await open(play, play.address(`look=${rung}`));
    await play.evaluate('localStorage.removeItem("model-trains.railways")');
    await play.refresh();
    await play.wait(1);
    await play.button('#build-mine');
    await play.wait(1);
    const { board } = await play.state();
    const left = Math.floor(board.cols / 2) - 4;
    const corners = [[left, 2], [left + 8, 2], [left + 8, 6], [left, 6], [left, 2]];
    const points = [];
    for (const [col, row] of corners) {
      const { x, y } = await play.square(col, row);
      points.push([x, y]);
    }
    await play.drag(points);
    await play.button('#build-bar [data-row="station"]');
    const platform = await play.square(left + 4, 6);
    await play.click(platform.x, platform.y);
    await play.button('#build-bar [data-row="drive"]');
    await play.wait(2);
    assert.equal((await play.state()).editing, false, 'the train did not set out on the new railway');
    await play.shot(`own-${rung}-day`, 'png');
    await setTime(play, 'night');
    await play.shot(`own-${rung}-night`, 'png');
  }
}

export default async function look(play) {
  await byDefault(play);
  const failures = [...(await easyToSee(play)), ...(await guides(play))];
  await ownRailway(play);
  assert.deepEqual(failures, [], 'marks missed');
}
