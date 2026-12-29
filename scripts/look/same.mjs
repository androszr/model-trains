/**
 * `node scripts/look/same.mjs <folder> [--no-build]`: the picture of the game in `<folder>` (an older built play copy)
 * and of this one, compared dot by dot. The page's clock stands still, the look is `full`; day and night, the view
 * close on the train, the playing height, the whole table and building, the ready-made railway and a filled 28x16
 * table, at one and two dots a point. No dot may be more than 2 of 255 apart (the look check's own rule); a moment
 * caught a little differently is loaded again, up to 15 times each. Exits 1 on a difference, but for the one the
 * person has taken (`known.mjs`: 2 dots by a moving car).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { killBrowsers, open } from '../play/chrome.mjs';
import { takePlace } from '../play/places.mjs';
import { CLOCK, step } from '../play/held-clock.mjs';
import { buildSite, PLAY_DIR, prepareProfile, serve } from '../play/server.mjs';
import { APART, apart } from './apart.mjs';
import { isKnown, KNOWN } from './known.mjs';
import { record } from './page.mjs';

const LOADS = 15;
// The page's own style animations run on the real clock: a button's glow would be caught at any step. The first
// stroke's drawn hand goes away on a timer, so it is put away in both games.
const STILL = "document.head.appendChild(document.createElement('style')).textContent = '*,*::before,*::after{animation:none!important;transition:none!important}#draw-hint{display:none!important}'";
const START = Date.parse('2027-01-04T12:00:00') / 1000;
const SIZES = [
  { width: 1512, height: 982, scale: 1 },
  { width: 1512, height: 982, scale: 2 },
];

/** The dots of a screenshot: an 8-bit PNG without interlacing, as Chrome writes them. */
function dots(path) {
  const file = readFileSync(path);
  const parts = [];
  let width = 0;
  let height = 0;
  let channels = 0;
  for (let at = 8; at < file.length; ) {
    const size = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const data = file.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      channels = data[9] === 6 ? 4 : data[9] === 2 ? 3 : 0;
      if (data[8] !== 8 || channels === 0 || data[12] !== 0) throw new Error(`an unexpected picture: ${path}`);
    } else if (type === 'IDAT') parts.push(data);
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * channels;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const from = y * (stride + 1) + 1;
    const to = y * stride;
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? out[to + x - channels] : 0;
      const up = y > 0 ? out[to + x - stride] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const corner = x >= channels && y > 0 ? out[to + x - stride - channels] : 0;
        const p = left + up - corner;
        const a = Math.abs(p - left);
        const b = Math.abs(p - up);
        const c = Math.abs(p - corner);
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      out[to + x] = (raw[from + x] + guess) & 255;
    }
  }
  return { width, height, channels, data: out };
}

const DAY = [
  ['opening', null, 1],
  ['whole table', '#reset-view', 2],
  ['playing height', '#follow-train', 3],
  ['building', '#build-mine', 2],
];
const NIGHT = [
  ['playing height at night', '#follow-train', 3],
  ['whole table at night', '#reset-view', 2],
  ['building at night', '#build-mine', 2],
];

/** One load of one game: every view of `views`, as pictures on disk. */
async function load(folder, size, stored, views, night, name) {
  const profile = await prepareProfile({});
  const site = await serve(profile.port, folder);
  let chrome;
  try {
    chrome = await open({ ...size, url: `${site.url}?look=full`, profile: profile.dir, startSeconds: START });
    await chrome.inject(CLOCK);
    if (stored) await chrome.evaluate(`localStorage.setItem('model-trains.railways', ${JSON.stringify(JSON.stringify(stored))})`);
    await chrome.refresh();
    // Time to load and make ready, with the game's clock at its start.
    await chrome.wait(2);
    await chrome.evaluate(STILL);
    await step(chrome, 2);
    if (night) {
      await chrome.button('#time-of-day');
      await chrome.button('#time-of-day');
      await step(chrome, 4);
    }
    const found = {};
    for (const [view, button, seconds] of views) {
      if (button) await chrome.button(button);
      await step(chrome, seconds);
      // The pointer off the controls, so no button is drawn as hovered.
      await chrome.move(2, size.height / 2);
      found[view] = join(PLAY_DIR, 'same', name, `${view.replaceAll(' ', '-')}.png`);
      await chrome.shot(found[view]);
    }
    if (chrome.errors.length > 0) throw new Error(`the page reported errors:\n${chrome.errors.join('\n')}`);
    return found;
  } finally {
    await chrome?.close();
    await site.close();
    profile.remove();
  }
}

/** Both games, loaded in turns until every view has a pair of pictures that agree, or the loads run out. */
async function compare(folders, size, stored, views, night, railway, label) {
  const settled = (view, found) => found.most <= APART || (found.over <= KNOWN.dots && isKnown(railway, view, size.scale, found.where));
  const taken = [[], []];
  const best = Object.fromEntries(views.map(([view]) => [view, { most: 256, over: Number.POSITIVE_INFINITY }]));
  for (let turn = 0; turn < LOADS; turn++) {
    for (const i of [0, 1]) {
      const shots = await load(folders[i], size, stored, views, night, `${label}-${i === 0 ? 'old' : 'new'}-${turn}`);
      taken[i].push(shots);
      for (const other of taken[1 - i])
        for (const [view] of views) {
          if (settled(view, best[view])) continue;
          const found = apart(dots(shots[view]), dots(other[view]));
          if (found.over < best[view].over) best[view] = { ...found, pair: [shots[view], other[view]] };
        }
    }
    if (views.every(([view]) => settled(view, best[view]))) break;
  }
  return { best, loads: taken[0].length };
}

const folder = process.argv[2];
if (!folder || folder.startsWith('--')) throw new Error('say which built game to compare with, such as build/look/before');
const place = await takePlace();
try {
  if (!process.argv.includes('--no-build')) await buildSite();
  const folders = [folder, undefined];
  let failed = false;
  for (const size of SIZES)
    for (const [railway, stored] of [
      ['ready', null],
      ['filled', record(28, 16)],
    ])
      for (const [when, views, night] of [
        ['day', DAY, false],
        ['night', NIGHT, true],
      ]) {
        const label = `${railway}-${when}-x${size.scale}`;
        const { best, loads } = await compare(folders, size, stored, views, night, railway, label);
        for (const [view, found] of Object.entries(best)) {
          const known = found.most > APART && isKnown(railway, view, size.scale, found.over <= KNOWN.dots ? found.where : []);
          const same = found.most <= APART || known;
          failed ||= !same;
          console.log(`${known ? 'same but for the known difference' : same ? 'same' : 'DIFFERENT'}: ${railway}, ${view}, ${size.scale} dot(s) a point: most ${found.most} of 255, ${found.over} dots over ${APART} (${loads} load(s) each)${same ? '' : ` — ${found.pair?.join(' and ')}`}`);
        }
      }
  console.log(failed ? 'The pictures differ.' : `The pictures are the same: no dot more than ${APART} of 255 apart.`);
  if (failed) process.exitCode = 1;
} finally {
  await killBrowsers();
  place.release();
}
