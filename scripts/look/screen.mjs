/**
 * The game played as the person played it, at their screen: 1512x982 points with two dots a point, `?look=auto`, not
 * slowed, a real mouse, in a real Chrome with no window. Standing views of the ready-made railway and a filled 40x24
 * table, and moments timed from each press: GO, STOP, a delivery, building, stations, trees, Undo and DRIVE, with six
 * railways stored. A wait is the time between two pictures really drawn. The read-out is read outside the timed
 * stretches only. `--against` times an older built game in turns with this one; `--explain` says what the late pictures
 * were waiting for, with Chrome's own profiler, in a run of its own.
 */
import { execFileSync } from 'node:child_process';
import { cpus, loadavg } from 'node:os';
import { buildSite } from '../play/server.mjs';
import { at, exitCode, judgeScreen } from './marks.mjs';
import { browser, delay, record } from './page.mjs';

const SCREEN = { width: 1512, height: 982, scale: 2 };
const ROUNDS = 3;
const STEADY_SECONDS = 3;
const VIEWS = [
  ['driving', null],
  ['following', '#follow-train'],
  ['whole', '#reset-view'],
  ['building', '#build-mine'],
];
const EXPLAIN_DIR = 'build/look/explain';
/** The command lines of a big run on this Mac; `scripts/elsewhere/ask.test.mjs` holds `pnpm play` to them. */
export const BIG_RUN = [
  /^(\S*\/)?(pytest|vitest|xcodebuild|swift-build|swift-test)(\s|$)/,
  /^(\S*\/)?swift\s+(build|test)(\s|$)/,
  /^(\S*\/)?[Pp]ython[0-9.]*\s+(-\S+\s+)*(-m\s+pytest|\S*\/pytest)(\s|$)/,
  /^(\S*\/)?node\s+(-\S+\s+)*\S*(vitest(\.mjs)?|vitest\/\S+)(\s|$)/,
  /^(\S*\/)?node\s+(-\S+\s+)*\S*scripts\/(play\/(run|session)|look\/(speed|same))\.mjs(\s|$)/,
];

const rounded = (value) => (value === null || value === undefined ? null : Math.round(value * 10) / 10);

/** The load now, and whatever big test run or other play is on this Mac. Read only: nothing is ever stopped. */
export function loudness() {
  const load = loadavg()[0];
  const running = new Set();
  const own = new Set([process.pid, process.ppid]);
  for (const line of execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8', maxBuffer: 16_000_000 }).split('\n')) {
    const found = /^\s*(\d+)\s+(.*)$/.exec(line);
    if (!found || own.has(Number(found[1]))) continue;
    const command = found[2];
    if (BIG_RUN.some((pattern) => pattern.test(command))) running.add(/pytest|xcodebuild|swift[- ](build|test)|vitest|speed\.mjs|same\.mjs|scripts\/play/.exec(command)?.[0] ?? 'a test run');
  }
  const why = [...running];
  if (load > cpus().length / 2) why.push(`load ${load.toFixed(1)}`);
  return { load, why };
}

/** Waits, looking once a minute, until the Mac is quiet or the run's waiting time is gone. */
async function waitQuiet(budget) {
  let now = loudness();
  while (now.why.length > 0 && budget.minutes > 0) {
    console.log(`not quiet (${now.why.join(', ')}; load ${now.load.toFixed(1)}): looking again in a minute, ${budget.minutes} min of waiting left`);
    budget.minutes -= 1;
    await delay(60_000);
    now = loudness();
  }
  return now;
}

const condition = (before, after) => {
  const why = [...new Set([...before.why, ...after.why])];
  return `load ${before.load.toFixed(1)} -> ${after.load.toFixed(1)}, ${why.length === 0 ? 'quiet' : `busy: ${why.join(', ')}`}`;
};

/** Fillers of the player's own, so that six are stored; `room` leaves a place for one the scene makes. */
function stored({ open, stars = 0, room = false } = {}) {
  const small = record(28, 16).railways[0];
  const own = open ?? null;
  const filler = Array.from({ length: own || room ? 5 : 6 }, (_, i) => ({ ...small, id: `railway-${i + 2}` }));
  return {
    version: 1,
    player: { stars, prizesOpened: [], prizesChosen: {}, stickers: [], openId: null, lastOwnId: 'railway-2', ...(own ? own.player : {}) },
    railways: own ? [own.railways[0], ...filler] : filler,
  };
}

const state = (page) =>
  page.evaluate('(() => { const s = window.__modelTrainsPlay.read(); return { rung: s.look.rung, editing: s.editing, stations: s.stations.length, aboard: s.wish?.aboard ?? null, squares: s.squares, pieces: s.pieces.length }; })()');

/** The middle of the element `selector` names, in the page's points. */
async function middle(page, selector) {
  const found = await page.evaluate(`(() => { const box = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return box && box.width ? [box.x + box.width / 2, box.y + box.height / 2] : null; })()`);
  if (!found) throw new Error(`no visible "${selector}"`);
  return found;
}

const mouse = (page, type, [x, y], button = 'none', buttons = 0) =>
  page.send('Input.dispatchMouseEvent', { type, x, y, button, buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });

async function clickAt(page, point) {
  await mouse(page, 'mouseMoved', point);
  await mouse(page, 'mousePressed', point, 'left', 1);
  await delay(40);
  await mouse(page, 'mouseReleased', point, 'left');
}

const press = async (page, selector) => clickAt(page, await middle(page, selector));

/** A held stroke through `points`, a move every 16 ms, about `ms` long. */
async function drag(page, points, ms = 1200) {
  const steps = Math.ceil(ms / 16 / (points.length - 1));
  await mouse(page, 'mouseMoved', points[0]);
  await mouse(page, 'mousePressed', points[0], 'left', 1);
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    for (let k = 1; k <= steps; k++) {
      await mouse(page, 'mouseMoved', [ax + ((bx - ax) * k) / steps, ay + ((by - ay) * k) / steps], 'left', 1);
      await delay(12);
    }
  }
  await mouse(page, 'mouseReleased', points.at(-1), 'left');
}

/** The squares of a line through the corners given. */
function line(...corners) {
  const cells = [corners[0]];
  for (const [col, row] of corners.slice(1)) {
    let [c, r] = cells.at(-1);
    while (c !== col || r !== row) {
      c += Math.sign(col - c);
      r += Math.sign(row - r);
      cells.push([c, r]);
    }
  }
  return cells;
}

async function squaresOf(page, cells) {
  const { squares } = await state(page);
  const points = cells.map(([col, row]) => {
    const found = squares.find((square) => square.col === col && square.row === row);
    if (!found || found.covered) throw new Error(`square ${col},${row} is covered or off the table`);
    return [found.x, found.y];
  });
  await delay(400);
  return points;
}

async function until(page, what, expression, seconds) {
  for (let i = 0; i < seconds * 10; i++) {
    if (await page.evaluate(expression)) return;
    await delay(100);
  }
  throw new Error(`${what}: never happened`);
}

const RED = `document.querySelector('#go-stop').dataset.now === 'true'`;

/** What Chrome's profiler and counters say about one stretch: ms of script, style, layout and garbage, and the dearest functions. */
async function profiled(page, run) {
  const metrics = async () => Object.fromEntries((await page.send('Performance.getMetrics')).result.metrics.map((m) => [m.name, m.value]));
  await page.send('Performance.enable');
  await page.send('Profiler.enable');
  await page.send('Profiler.setSamplingInterval', { interval: 200 });
  const before = await metrics();
  await page.send('Profiler.start');
  const found = await run();
  const { profile } = (await page.send('Profiler.stop')).result;
  const after = await metrics();
  const self = new Map();
  const nodes = new Map(profile.nodes.map((node) => [node.id, node.callFrame]));
  profile.samples.forEach((id, i) => {
    const frame = nodes.get(id);
    if (['(idle)', '(program)', '(root)'].includes(frame.functionName)) return;
    const key = `${frame.functionName || '(anonymous)'} ${frame.url.split('/').at(-1) ?? ''}:${frame.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + (profile.timeDeltas[i] ?? 0) / 1000);
  });
  const ms = (name) => Math.round((after[name] - before[name]) * 1000);
  return {
    ...found,
    explain: {
      script: ms('ScriptDuration'),
      style: ms('RecalcStyleDuration'),
      layout: ms('LayoutDuration'),
      garbage: rounded([...self].filter(([key]) => key.startsWith('(garbage')).reduce((sum, [, v]) => sum + v, 0)),
      top: [...self].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([key, v]) => `${key} ${rounded(v)} ms`),
    },
  };
}

/** The pictures from here to `ms` after `act` began. */
async function moment(context, table, name, act, { ms = 1500, mark = 'moment' } = {}) {
  const { page, explain, moments } = context;
  const run = async () => {
    await page.evaluate('__m.start()');
    const from = Date.now();
    if (act) await act();
    await delay(Math.max(300, ms - (Date.now() - from)));
    return page.evaluate('__m.stop()');
  };
  const found = explain ? await profiled(page, run) : await run();
  const waits = found.tail === null ? found.pictures : [...found.pictures, found.tail];
  moments.push({ table, name, mark, longest: waits.length === 0 ? null : Math.max(...waits), waited: found.waited, made: found.made, late: found.late, explain: found.explain });
  await delay(500);
}

async function steady(context, table) {
  const { page } = context;
  const views = {};
  await press(page, '#go-stop');
  for (const [view, button] of VIEWS) {
    if (button) await press(page, button);
    await delay(1500);
    if (view === 'building' && !(await state(page)).editing) throw new Error('building did not open');
    await page.evaluate('__m.start()');
    await delay(STEADY_SECONDS * 1000);
    views[view] = await page.evaluate('__m.stop()');
  }
  context.steady[table] = views;
}

/** GO until STOP is red, STOP; the STOP that delivers is timed, with the cheer and the town after it. */
async function deliver(context, table) {
  const { page } = context;
  for (let tries = 0; tries < 6; tries++) {
    if (tries === 0) await moment(context, table, 'GO', () => press(page, '#go-stop'));
    else await press(page, '#go-stop');
    await until(page, 'STOP turns red', RED, 90);
    const { aboard } = await state(page);
    if (aboard === false) {
      await press(page, '#go-stop');
      await until(page, 'aboard', `window.__modelTrainsPlay.read().wish?.aboard === true`, 30);
      await delay(500);
      continue;
    }
    const at = await middle(page, '#go-stop');
    await moment(context, table, 'STOP', () => clickAt(page, at));
    await moment(context, table, 'the delivery', null, { ms: 3000 });
    if ((await page.evaluate('window.__modelTrainsPlay.read().stars')) === 0) throw new Error('nothing was delivered');
    return;
  }
  throw new Error('no delivery in six stops');
}

const SCENES = {
  async readyViews(context) {
    await steady(context, 'ready');
  },
  async largeViews(context) {
    await steady(context, 'large');
  },
  async readyMoments(context) {
    const { page } = context;
    await deliver(context, 'ready');
    await delay(3000);
    const build = await middle(page, '#build-mine');
    await moment(context, 'ready', 'opening Build', () => clickAt(page, build));
  },
  async newMoments(context) {
    const { page } = context;
    await press(page, '#my-railways');
    await delay(800);
    const another = await middle(page, '#railways-list .railway-new');
    await moment(context, 'new', 'opening Build (new railway)', () => clickAt(page, another));
    await delay(1500);
    const opened = await state(page);
    if (!opened.editing || opened.pieces !== 0) throw new Error('no empty table opened');
    const loop = await squaresOf(page, [[4, 2], [11, 2], [11, 7], [4, 7], [4, 2]]);
    await moment(context, 'new', 'a held loop', () => drag(page, loop, 1500), { ms: 2500 });
    const second = await squaresOf(page, [[13, 2], [13, 7]]);
    await moment(context, 'new', 'a second stroke', () => drag(page, second, 700));
    await press(page, '#build-bar [data-row="station"]');
    const [first, other] = await squaresOf(page, [[7, 2], [7, 7]]);
    await moment(context, 'new', 'a station placed', () => clickAt(page, first));
    await moment(context, 'new', 'a second station', () => clickAt(page, other));
    await clickAt(page, first);
    await delay(600);
    const away = await middle(page, '#station-card [data-card="remove"]');
    await moment(context, 'new', 'a station taken away', () => clickAt(page, away));
    if ((await state(page)).stations !== 1) throw new Error('the stations are not as placed');
    await press(page, '#build-bar [data-row="decorate"]');
    await delay(400);
    const trees = await squaresOf(page, [[1, 1], [1, 3], [1, 5], [1, 7], [2, 2], [2, 4], [2, 6], [14, 2], [14, 4], [14, 6]]);
    await moment(
      context,
      'new',
      'ten trees',
      async () => {
        for (const point of trees) {
          await clickAt(page, point);
          await delay(100);
        }
      },
      { ms: 2500 },
    );
    const undo = await middle(page, '#build-bar [data-row="undo"]');
    await moment(context, 'new', 'Undo', () => clickAt(page, undo));
    const go = await middle(page, '#build-drive');
    await moment(context, 'new', 'DRIVE', () => clickAt(page, go), { ms: 2500, mark: 'small drive' });
    if ((await state(page)).editing) throw new Error('DRIVE was refused');
    await deliver(context, 'new');
    await delay(3000);
    const build = await middle(page, '#build-mine');
    await moment(context, 'new', 'building again', () => clickAt(page, build));
  },
  async largeMoments(context) {
    const { page } = context;
    const build = await middle(page, '#build-mine');
    await moment(context, 'large', 'opening Build', () => clickAt(page, build));
    await delay(1000);
    const cells = await squaresOf(page, line([38, 6], [38, 14]));
    await moment(context, 'large', 'a stroke', () => drag(page, [cells[0], cells.at(-1)], 900));
    await press(page, '#build-bar [data-row="station"]');
    await delay(400);
    const [spot] = await squaresOf(page, [[38, 10]]);
    await moment(context, 'large', 'a station placed', () => clickAt(page, spot));
    await press(page, '#build-bar [data-row="decorate"]');
    await delay(400);
    const trees = await squaresOf(page, [[39, 2], [39, 4], [39, 18], [39, 20], [37, 19]]);
    await moment(
      context,
      'large',
      'trees',
      async () => {
        for (const point of trees) {
          await clickAt(page, point);
          await delay(150);
        }
      },
      { ms: 2000 },
    );
    const go = await middle(page, '#build-drive');
    await moment(context, 'large', 'DRIVE', () => clickAt(page, go), { ms: 4000, mark: 'printed' });
  },
};

const OPENS = {
  readyViews: () => null,
  largeViews: () => record(40, 24),
  readyMoments: () => stored(),
  newMoments: () => stored({ room: true }),
  largeMoments: () => {
    const large = record(40, 24);
    return stored({ open: large, stars: 140 });
  },
};

/** One scene of one built game, in a browser and a profile of its own. */
async function play(scene, folder, { explain = false, size = SCREEN, limited = false } = {}) {
  const page = await browser(OPENS[scene](), 'auto', { ...size, folder, limited });
  const context = { page, explain, moments: [], steady: {} };
  try {
    const dots = await page.evaluate(`document.querySelector('#scene').width`);
    const wanted = size.width * size.scale;
    if (dots !== wanted) throw new Error(`the picture is ${dots} dots wide, not ${wanted}`);
    await SCENES[scene](context);
    context.scene = scene;
    context.rung = (await state(page)).rung;
    if (page.errors.length > 0) throw new Error(`the page reported errors:\n${page.errors.join('\n')}`);
    return context;
  } catch (error) {
    error.message = `${scene}: ${error.message}`;
    throw error;
  } finally {
    await page.close();
  }
}

const empty = () => ({ pictures: { ready: {}, large: {} }, chip: {}, moments: new Map(), rungs: [], below: [] });

function gather(into, context) {
  for (const [table, views] of Object.entries(context.steady))
    for (const [view, found] of Object.entries(views)) {
      (into.pictures[table][view] ??= []).push(...found.pictures);
      (into.chip[view] ??= []).push(...found.chip);
    }
  for (const one of context.moments) {
    const key = `${one.table} | ${one.name}`;
    if (!into.moments.has(key)) into.moments.set(key, { table: one.table, name: one.name, mark: one.mark, longest: [], waited: [], made: [] });
    const kept = into.moments.get(key);
    kept.longest.push(one.longest);
    kept.waited.push(one.waited);
    kept.made.push(one.made);
  }
  into.rungs.push(context.rung);
  if (context.rung !== 'full') into.below.push(`${context.scene} ended at ${context.rung}`);
}

function results(gathered, quiet) {
  const steadyRows = Object.fromEntries(
    Object.entries(gathered.pictures).map(([table, views]) => [table, Object.fromEntries(Object.entries(views).map(([view, gaps]) => [view, { middle: rounded(at(gaps, 0.5)), slowest: rounded(at(gaps, 0.95)), rare: rounded(at(gaps, 0.99)) }]))]),
  );
  const moments = [...gathered.moments.values()].map((one) => ({
    ...one,
    longest: one.longest.includes(null) ? null : rounded(at(one.longest, 0.5)),
    waited: Math.max(...one.waited),
    made: Math.max(...one.made),
  }));
  return { steady: steadyRows, moments, chip: Object.fromEntries(Object.entries(gathered.chip).map(([view, list]) => [view, rounded(at(list, 0.5))])), rungs: gathered.rungs, below: gathered.below, quiet };
}

function printTables(games, note) {
  const names = games.map((game) => game.name);
  console.log(`\nStanding views at 1512x982, two dots a point (${note}). Half / 95 of 100 / 99 of 100 pictures within, ms; chip middle.`);
  console.log(`| Table | View | ${names.join(' | ')} |\n|---|---|${names.map(() => '---|').join('')}`);
  const last = games.at(-1).results;
  for (const [table, views] of Object.entries(last.steady))
    for (const view of Object.keys(views))
      console.log(
        `| ${table} | ${view} | ${games
          .map((game) => {
            const v = game.results.steady[table]?.[view];
            return v ? `${v.middle} / ${v.slowest} / ${v.rare}, chip ${game.results.chip[view]}` : '-';
          })
          .join(' | ')} |`,
      );
  console.log(`\nMoments (${note}). Longest wait for a picture in ms (middle of the rounds), shaders waited for, shaders made.`);
  console.log(`| Table | Moment | ${names.join(' | ')} |\n|---|---|${names.map(() => '---|').join('')}`);
  for (const one of last.moments)
    console.log(
      `| ${one.table} | ${one.name} | ${games
        .map((game) => {
          const m = game.results.moments.find((other) => other.table === one.table && other.name === one.name);
          return m ? `${m.longest} ms, ${m.waited} waited, ${m.made} made` : '-';
        })
        .join(' | ')} |`,
    );
}

/** What the late pictures of each moment were waiting for. */
async function explain({ scenes, noBuild }) {
  if (!noBuild) await buildSite({ outDir: EXPLAIN_DIR, minify: false });
  const before = loudness();
  for (const scene of scenes.filter((name) => name.endsWith('Moments'))) {
    const context = await play(scene, EXPLAIN_DIR, { explain: true });
    for (const one of context.moments) {
      console.log(`\n## ${one.table}: ${one.name}: longest ${rounded(one.longest)} ms; shaders ${one.waited} waited, ${one.made} made; script ${one.explain.script} ms, style ${one.explain.style}, layout ${one.explain.layout}, garbage ${one.explain.garbage}`);
      for (const late of one.late) console.log(`  late picture ${late.ms} ms: ${late.made} shaders made, ${late.waited} waited, ${late.game} ms in the game's frame`);
      if (one.longest > 16.7) for (const top of one.explain.top) console.log(`    ${top}`);
    }
  }
  console.log(`\nExplained at ${condition(before, loudness())}.`);
}

/**
 * The part of the speed check at the person's screen. Returns the exit code: 0 every mark passes, 1 one is missed,
 * 75 none is missed but the waits in ms were not judged.
 */
export async function screen({ folder, against, scenes = Object.keys(SCENES), rounds = ROUNDS, waitMinutes = 30, extras = true, explaining = false, noBuild = false }) {
  if (explaining) {
    await explain({ scenes, noBuild });
    return 0;
  }
  const games = [...(against ? [{ name: 'old', folder: against }] : []), { name: against ? 'new' : 'now', folder }];
  const budget = { minutes: waitMinutes };
  for (const game of games) game.gathered = empty();
  const notes = [];
  let quiet = true;
  for (let round = 0; round < rounds; round++) {
    for (let tries = 0; ; tries++) {
      const before = await waitQuiet(budget);
      const taken = games.map(() => []);
      const order = round % 2 === 0 ? games.map((_, i) => i) : games.map((_, i) => i).reverse();
      for (const scene of scenes) for (const i of order) taken[i].push(await play(scene, games[i].folder));
      const after = loudness();
      const loud = before.why.length > 0 || after.why.length > 0;
      console.log(`round ${round + 1}: ${condition(before, after)}`);
      // A round that ended loud is taken again, while there is waiting time left to find a quiet one.
      if (loud && tries < 3 && budget.minutes > 0) continue;
      games.forEach((game, i) => taken[i].forEach((context) => gather(game.gathered, context)));
      notes.push(condition(before, after));
      quiet &&= !loud;
      break;
    }
  }
  for (const game of games) game.results = results(game.gathered, quiet);
  printTables(games, notes.map((note, i) => `round ${i + 1}: ${note}`).join('; '));
  if (extras) {
    for (const scene of ['readyViews', 'largeViews']) {
      const context = await play(scene, folder, { size: { width: 1440, height: 900, scale: 1 } });
      for (const [view, found] of Object.entries(Object.values(context.steady)[0]))
        console.log(`1440x900, one dot a point, not judged: ${scene} ${view}: half ${rounded(at(found.pictures, 0.5))} ms, 95 of 100 ${rounded(at(found.pictures, 0.95))} ms (${condition(loudness(), loudness())})`);
    }
    const context = await play('readyViews', folder, { limited: true });
    const gaps = context.steady.ready.driving.pictures;
    const rhythm = at(gaps, 0.5);
    console.log(`Chrome's own frame limit on, not judged: a picture each ${rounded(rhythm)} ms, ${gaps.filter((gap) => gap > rhythm * 1.5).length} of ${gaps.length} late while driving the ready-made railway (${condition(loudness(), loudness())}).`);
  }
  const rows = judgeScreen(games.at(-1).results);
  console.log(`\n| Mark at the person's screen | ${games.map((game) => game.name).join(' | ')} | Limit | Verdict |\n|---|${games.map(() => '---|').join('')}---|---|`);
  const old = against ? judgeScreen(games[0].results) : null;
  rows.forEach((row, i) => console.log(`| ${row.mark} | ${old ? `${rounded(old[i].value)} | ` : ''}${rounded(row.value)} | ${row.limit} | ${row.verdict} |`));
  for (const game of games) for (const line of game.results.below) console.log(`${game.name}: ${line}.`);
  console.log(quiet ? 'The Mac was quiet in every round.' : 'The Mac was not quiet: the waits in ms are not judged; shaders, the chip and the rung are.');
  return exitCode(rows);
}
