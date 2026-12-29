/**
 * `node scripts/look/speed.mjs [--only screen] [--no-build] [--against <folder>] [--explain]`: the speed marks of the
 * real look, in a real Chrome with a real clock. First at 1440x900: filled tables of 28x16 and 40x24 with six towns,
 * riding, on the whole table and building; the rung and `plain` in turns, three rounds, the processor slowed 4 times;
 * then `full` and the graphics chip not slowed, the step down slowed 20 times, and a browser that holds its own
 * pictures to 30 a second. Then the game played at the person's own screen (`screen.mjs`), which `--only screen` runs
 * alone; `--against` times an older built game in turns with this one and `--explain` says what late pictures waited
 * for. Exits 1 on a fail, 75 when nothing failed but the marks in ms were not judged. It takes a play place like every
 * play and stops only its own browser. No real laptop is tried by this.
 * Also for a repair: `--scenes a,b`, `--rounds N`, `--wait <minutes>`, `--no-extras`.
 */
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { takePlace } from '../play/places.mjs';
import { buildSite, ROOT } from '../play/server.mjs';
import { at, isBusy, judge } from './marks.mjs';
import { browser, delay, record } from './page.mjs';
import { loudness, screen } from './screen.mjs';

const ROUNDS = 3;
const SECONDS = 3;
const VIEWS = ['ride', 'whole', 'build'];
const BUSY_TRIES = 3;
/** A browser that saves its battery: one picture each so many ms, and how long it is watched. */
const HELD_MS = 1000 / 30;
const HELD_SECONDS = 15;

const state = (page) => page.evaluate('(() => { const s = window.__modelTrainsPlay.read(); return { board: s.board, editing: s.editing, stations: s.stations.length, rung: s.look.rung }; })()');

/** The frame gaps and chip times of each view, the processor slowed `rate` times. */
async function measure(table, rung, rate) {
  const [cols, rows] = table.split('x').map(Number);
  const page = await browser(record(cols, rows), rung);
  try {
    const opened = await state(page);
    if (opened.board.cols !== cols || opened.board.rows !== rows || opened.stations !== 6 || opened.editing || opened.rung !== rung)
      throw new Error(`the wrong table opened: ${JSON.stringify(opened)}`);
    const found = {};
    for (const view of VIEWS) {
      const press = { ride: '#go-stop', whole: '#reset-view', build: '#build-mine' }[view];
      await page.evaluate(`document.querySelector('${press}').click()`);
      await delay(1500);
      if (view === 'build' && !(await state(page)).editing) throw new Error('building did not open');
      await page.slow(rate);
      await delay(500);
      await page.evaluate('__m.gaps = []; __m.chip = []; __m.draws = []; __m.last = 0; __m.on = true');
      await delay(SECONDS * 1000);
      found[view] = await page.evaluate('__m.on = false, { gaps: __m.gaps, chip: __m.chip, draws: __m.draws }');
      await page.slow(1);
    }
    if (page.errors.length > 0) throw new Error(`the page reported errors:\n${page.errors.join('\n')}`);
    return found;
  } finally {
    await page.close();
  }
}

/** Slowed 20 times from the start on `auto`: how long until the game leaves `full`, and whether it still answers. */
async function stepDown() {
  const page = await browser(record(40, 24), 'auto');
  try {
    if ((await state(page)).rung !== 'full') return { seconds: null, usable: false };
    await page.evaluate(`document.querySelector('#go-stop').click()`);
    await page.slow(20);
    const from = Date.now();
    let seconds = null;
    while (Date.now() - from < 20_000) {
      await delay(500);
      if ((await state(page)).rung !== 'full') {
        seconds = (Date.now() - from) / 1000;
        break;
      }
    }
    await page.evaluate(`__m.gaps = []; __m.last = 0; __m.on = true; document.querySelector('#reset-view').click()`);
    await delay(4000);
    const frames = await page.evaluate('__m.on = false, __m.gaps.length');
    return { seconds, usable: frames > 2 && page.errors.length === 0 };
  } finally {
    await page.close();
  }
}

/** A browser that holds itself to 30 pictures a second is not a slow computer: `auto` stays at `full`. */
async function held() {
  const page = await browser(record(40, 24), 'auto');
  try {
    await page.evaluate(`(() => {
      const frame = window.requestAnimationFrame.bind(window);
      let next = 0;
      window.requestAnimationFrame = (callback) => {
        const now = performance.now();
        next = Math.max(next + ${HELD_MS}, now);
        return setTimeout(() => frame(callback), next - now);
      };
      document.querySelector('#go-stop').click();
    })()`);
    await delay(HELD_SECONDS * 1000);
    if (page.errors.length > 0) throw new Error(`the page reported errors:\n${page.errors.join('\n')}`);
    return (await state(page)).rung;
  } finally {
    await page.close();
  }
}

function shipped() {
  const folder = join(ROOT, 'src', 'render', 'look', 'surfaces');
  const sizes = readdirSync(folder)
    .filter((file) => !file.endsWith('.md'))
    .map((file) => statSync(join(folder, file)).size);
  return { total: sizes.reduce((sum, size) => sum + size, 0), largest: Math.max(...sizes) };
}

const rounded = (value) => (value === null ? null : Math.round(value * 100) / 100);
const summary = (gaps) => ({ median: rounded(at(gaps, 0.5)), slowest: rounded(at(gaps, 0.95)) });

async function run() {
  const results = { frames: {}, full: {}, chip: {}, draws: {}, files: shipped() };
  for (const table of ['28x16', '40x24']) {
    const gaps = {};
    for (let round = 1; round <= ROUNDS; round++) {
      for (const rung of ['laptop', 'plain']) {
        const found = await measure(table, rung, 4);
        for (const view of VIEWS) ((gaps[view] ??= {})[rung] ??= []).push(...found[view].gaps);
        for (const view of VIEWS) ((results.draws[table] ??= {})[view] ??= {})[rung] = at(found[view].draws, 0.5);
        console.log(`${table} round ${round} ${rung}: ${VIEWS.map((view) => `${view} ${summary(found[view].gaps).median} ms`).join(', ')}`);
      }
    }
    results.frames[table] = Object.fromEntries(VIEWS.map((view) => [view, { laptop: summary(gaps[view].laptop), plain: summary(gaps[view].plain) }]));
  }
  // Not slowed: `full`'s frames, and the chip's own time for both rungs.
  for (const rung of ['full', 'laptop']) {
    const found = await measure('40x24', rung, 1);
    if (rung === 'full') for (const view of VIEWS) results.full[view] = summary(found[view].gaps);
    results.chip[rung] = Object.fromEntries(VIEWS.map((view) => [view, rounded(at(found[view].chip, 0.5))]));
    console.log(`40x24 not slowed ${rung}: ${VIEWS.map((view) => `${view} ${summary(found[view].gaps).median} ms, chip ${rounded(at(found[view].chip, 0.5))} ms`).join('; ')}`);
  }
  results.step = await stepDown();
  return results;
}

const argv = process.argv.slice(2);
const value = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
const only = value('--only');
if (only !== undefined && only !== 'screen') throw new Error('--only takes `screen`');

/** The marks of the first part; returns its rows. */
async function first() {
  let results = await run();
  for (let tries = 1; isBusy(results) && tries < BUSY_TRIES; tries++) {
    console.log('the Mac is busy: plain is over 22 ms at 40x24; waiting and running again');
    await delay(60_000);
    results = await run();
  }
  console.log('\n| Table | View | laptop middle / slowest (ms) | plain middle / slowest (ms) |\n|---|---|---|---|');
  for (const [table, views] of Object.entries(results.frames))
    for (const [view, rungs] of Object.entries(views)) console.log(`| ${table} | ${view} | ${rungs.laptop.median} / ${rungs.laptop.slowest} | ${rungs.plain.median} / ${rungs.plain.slowest} |`);
  console.log('\n| Table | View | laptop draws a picture | plain draws a picture |\n|---|---|---|---|');
  for (const [table, views] of Object.entries(results.draws))
    for (const [view, rungs] of Object.entries(views)) console.log(`| ${table} | ${view} | ${rungs.laptop} | ${rungs.plain} |`);
  const rung = await held();
  const rows = judge(results);
  rows.push({ mark: `held to 30 pictures a second for ${HELD_SECONDS} s, rungs stepped down`, value: rung === 'full' ? 0 : 1, limit: 0, verdict: rung === 'full' ? 'pass' : 'fail' });
  console.log('\n| Mark | Measured | Limit | Verdict |\n|---|---|---|---|');
  for (const { mark, value, limit, verdict } of rows) console.log(`| ${mark} | ${rounded(value ?? null)} | ${limit} | ${verdict} |`);
  if (isBusy(results)) console.log('The Mac stayed busy (plain over 22 ms at 40x24): the marks in ms are not judged and the ratio decides.');
  const now = loudness();
  console.log(`Load ${now.load.toFixed(1)}, ${now.why.length === 0 ? 'quiet' : `busy: ${now.why.join(', ')}`} at the end of this part.`);
  return rows;
}

const place = await takePlace();
try {
  if (!argv.includes('--no-build')) await buildSite();
  const rows = only === 'screen' || argv.includes('--explain') ? [] : await first();
  const code = await screen({
    against: value('--against'),
    scenes: value('--scenes')?.split(','),
    rounds: value('--rounds') === undefined ? undefined : Number(value('--rounds')),
    waitMinutes: value('--wait') === undefined ? undefined : Number(value('--wait')),
    extras: !argv.includes('--no-extras'),
    explaining: argv.includes('--explain'),
    noBuild: argv.includes('--no-build'),
  });
  console.log('No real laptop has been tried.');
  process.exitCode = rows.some((row) => row.verdict === 'fail') || code === 1 ? 1 : code === 75 ? 75 : 0;
} finally {
  place.release();
}
