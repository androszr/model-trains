/**
 * `node scripts/look/speed.mjs [--no-build]`: the speed marks of the real look, in a real Chrome with a real clock
 * at 1440x900. Filled tables of 28x16 and 40x24 with six towns, riding, on the whole table and building; the rung and
 * `plain` in turns, three rounds, the processor slowed 4 times; then `full` and the graphics chip not slowed, and
 * the step down slowed 20 times. Prints every mark as pass, fail or not judged and exits 1 on a fail. It takes a
 * play place like every play and stops only its own browser. No real laptop is tried by this.
 * It also prints how many draw calls the middle picture takes, shadows included.
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { takePlace } from '../play/places.mjs';
import { buildSite, prepareProfile, ROOT, serve } from '../play/server.mjs';
import { at, isBusy, judge } from './marks.mjs';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const WIDTH = 1440;
const HEIGHT = 900;
const ROUNDS = 3;
const SECONDS = 3;
const VIEWS = ['ride', 'whole', 'build'];
const BUSY_TRIES = 3;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One closed comb-shaped loop over the whole table (after `measure-land.mjs`). */
function comb(cols, rows) {
  const cells = [];
  const top = 4;
  const left = 1;
  const bottom = rows - 2;
  let right = cols - 2;
  if ((right - left) % 4 !== 3) right -= (((right - left) % 4) + 1) % 4;
  for (let c = left; c <= right; c++) cells.push([c, 1]);
  for (let r = 2; r < top; r++) cells.push([right, r]);
  let down = true;
  for (let c = right; c >= left; c -= 2) {
    if (down) {
      for (let r = top; r <= bottom; r++) cells.push([c, r]);
      if (c - 2 >= left) cells.push([c - 1, bottom]);
    } else {
      for (let r = bottom; r >= top; r--) cells.push([c, r]);
      if (c - 2 >= left) cells.push([c - 1, top]);
    }
    down = !down;
  }
  const last = cells.at(-1);
  for (let c = last[0] - 1; c >= left; c--) cells.push([c, last[1]]);
  let r = cells.at(-1)[1];
  while (r > 2) cells.push([left, --r]);
  return cells;
}

const DIRECTIONS = { '0,-1': 'N', '1,0': 'E', '0,1': 'S', '-1,0': 'W' };
const CURVES = { NE: 0, EN: 0, ES: 1, SE: 1, SW: 2, WS: 2, WN: 3, NW: 3 };

/** A table with that loop, six stations along its top and a third of the free squares planted. */
function filledTable(cols, rows) {
  const cells = comb(cols, rows);
  const n = cells.length;
  const taken = new Set(cells.map(String));
  if (taken.size !== n) throw new Error('the loop crosses itself');
  const pieces = cells.map(([c, r], i) => {
    const toward = ([x, y]) => DIRECTIONS[`${x - c},${y - r}`];
    const a = toward(cells[(i + n - 1) % n]);
    const b = toward(cells[(i + 1) % n]);
    if (!a || !b) throw new Error(`a gap at ${c},${r}`);
    const straight = { N: 'S', S: 'N', E: 'W', W: 'E' }[a] === b;
    return { id: `p-${i + 1}`, kind: straight ? 'straight' : 'curve', col: c, row: r, rotation: straight ? (a === 'E' || a === 'W' ? 0 : 1) : CURVES[a + b] };
  });
  const run = pieces.filter((piece) => piece.row === 1 && piece.kind === 'straight');
  const spacing = Math.floor(run.length / 6);
  const length = Math.min(5, spacing - 1);
  const structures = Array.from({ length: 6 }, (_, k) => ({ id: `station-${k + 1}`, kind: 'station', name: `Mill ${k + 1}`, side: 'S', pieceIds: run.slice(k * spacing, k * spacing + length).map((piece) => piece.id) }));
  const platforms = new Set();
  for (const station of structures)
    for (const id of station.pieceIds) {
      const piece = pieces.find((candidate) => candidate.id === id);
      platforms.add(`${piece.col},${piece.row + 1}`);
      platforms.add(`${piece.col},${piece.row + 2}`);
    }
  const scenery = [];
  let free = 0;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      if (taken.has(`${c},${r}`) || platforms.has(`${c},${r}`)) continue;
      free += 1;
      if (free % 3 !== 0) continue;
      const house = free % 5 === 0;
      scenery.push({ id: `${house ? 'house' : 'tree'}-${free}`, kind: house ? 'building' : 'tree', col: c, row: r });
    }
  return { version: 1, name: 'M', board: { cols, rows }, pieces, scenery, structures, road: [] };
}

/** The stored record that opens on the table, with just the stars its size was won with, so it does not grow. */
function record(cols, rows) {
  const layout = filledTable(cols, rows);
  const drawing = JSON.stringify({ format: 1, layout });
  const small = cols === 28;
  const towns = Object.fromEntries(layout.structures.map((station) => [station.id, 10]));
  return {
    version: 1,
    player: { stars: small ? 50 : 140, prizesOpened: ['table-1', 'engine-blue', 'table-2', ...(small ? [] : ['engine-red', 'table-3'])], prizesChosen: {}, stickers: [], openId: 'railway-1', lastOwnId: 'railway-1' },
    railways: [{ id: 'railway-1', drawing, sound: true, lastRide: drawing, towns, nextStation: 7 }],
  };
}

/** In the page before its scripts: frame gaps, the chip's own time, and the stored record. */
const before = (stored) => `
  try { localStorage.setItem('model-trains:analytics-opt-out', '1'); localStorage.setItem('model-trains.railways', ${JSON.stringify(JSON.stringify(stored))}); } catch {}
  window.__m = { gaps: [], chip: [], draws: [], drawn: 0, last: 0, on: false };
  let gl = null, timer = null;
  const waiting = [];
  const context = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const made = context.call(this, type, ...rest);
    if (type === 'webgl2' && this.id === 'scene' && made) { gl = made; timer = made.getExtension('EXT_disjoint_timer_query_webgl2'); }
    if (type === 'webgl2' && this.id === 'scene' && made && !made.__counted) {
      made.__counted = true;
      for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) {
        const draw = made[name].bind(made);
        made[name] = (...args) => { __m.drawn += 1; return draw(...args); };
      }
    }
    return made;
  };
  const frame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) => frame((time) => {
    const now = performance.now();
    if (__m.on && __m.last) __m.gaps.push(now - __m.last);
    __m.last = now;
    let query = null;
    if (__m.on && gl && timer) { query = gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT, query); }
    __m.drawn = 0;
    callback(time);
    if (__m.on && __m.drawn) __m.draws.push(__m.drawn);
    if (query) { gl.endQuery(timer.TIME_ELAPSED_EXT); waiting.push(query); }
    while (waiting.length && gl.getQueryParameter(waiting[0], gl.QUERY_RESULT_AVAILABLE)) {
      const done = waiting.shift();
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) __m.chip.push(gl.getQueryParameter(done, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(done);
    }
  });`;

/** A browser of its own on the game with `stored`, at `?look=rung`; `close()` ends that browser alone. */
async function browser(stored, rung) {
  const profile = await prepareProfile({});
  const site = await serve(profile.port);
  const portFile = join(profile.dir, 'DevToolsActivePort');
  rmSync(portFile, { force: true });
  const child = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile.dir}`, `--window-size=${WIDTH},${HEIGHT}`, '--use-angle=metal', '--no-first-run', '--no-default-browser-check', '--mute-audio', '--disable-gpu-vsync', '--disable-frame-rate-limit', 'about:blank'], { stdio: 'ignore' });
  const kill = () => child.kill('SIGKILL');
  process.once('exit', kill);
  const close = async () => {
    const gone = child.exitCode !== null || child.signalCode !== null ? null : new Promise((resolve) => child.once('exit', resolve));
    kill();
    await gone;
    process.off('exit', kill);
    await site.close();
    profile.remove();
  };
  try {
    for (let i = 0; !existsSync(portFile) && i < 200; i++) await delay(100);
    await delay(300);
    const port = readFileSync(portFile, 'utf8').split('\n')[0];
    const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((target) => target.type === 'page');
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = () => reject(new Error('could not connect to Chrome'));
    });
    let id = 0;
    const waiting = new Map();
    const errors = [];
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        waiting.get(message.id)?.(message);
        waiting.delete(message.id);
      } else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    };
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const n = ++id;
        const late = setTimeout(() => reject(new Error(`${method} did not answer`)), 120_000);
        waiting.set(n, (message) => {
          clearTimeout(late);
          resolve(message);
        });
        socket.send(JSON.stringify({ id: n, method, params }));
      });
    const evaluate = async (expression) => {
      const answer = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (answer.result?.exceptionDetails) throw new Error(answer.result.exceptionDetails.exception?.description);
      return answer.result?.result?.value;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: before(stored) });
    await send('Page.navigate', { url: `${site.url}?look=${rung}` });
    for (let i = 0; ; i++) {
      await delay(200);
      if (await evaluate(`!!window.__modelTrainsPlay`).catch(() => false)) break;
      if (i > 150) throw new Error('the game did not load');
    }
    await delay(2000);
    return { evaluate, errors, close, slow: (rate) => send('Emulation.setCPUThrottlingRate', { rate }) };
  } catch (error) {
    await close();
    throw error;
  }
}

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

const place = await takePlace();
try {
  if (!process.argv.includes('--no-build')) await buildSite();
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
  const rows = judge(results);
  console.log('\n| Mark | Measured | Limit | Verdict |\n|---|---|---|---|');
  for (const { mark, value, limit, verdict } of rows) console.log(`| ${mark} | ${rounded(value ?? null)} | ${limit} | ${verdict} |`);
  if (isBusy(results)) console.log('The Mac stayed busy (plain over 22 ms at 40x24): the marks in ms are not judged and the ratio decides.');
  console.log('No real laptop has been tried.');
  if (rows.some((row) => row.verdict === 'fail')) process.exitCode = 1;
} finally {
  place.release();
}
