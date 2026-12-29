/**
 * `pnpm play <script> [--size WxH]… [--date YYYY-MM-DD] [--profile NAME] [--clear] [--no-build] [--look RUNG]`
 * `pnpm play all [script]… [--jobs N] [--size WxH]… [--no-build] [--skip-passed]`: every script, or
 * those named, side by side. `--skip-passed`, for the builder and a Review & merge, leaves out the plays that
 * already passed on exactly the same game (`passes.mjs`).
 * In a build's terminal a play must name its `--size`; at a Review & merge `all` plays the long form of
 * a short play in its place when the last night did not pass it (`whole-run.mjs`, `long-plays.mjs`).
 * `pnpm play start [flags]`, `pnpm play do <action>`, `pnpm play stop` (one move at a time).
 *
 * Every play but the `start` session holds one of the places the whole Mac shares (`places.mjs`), so
 * it may wait for one. Exit 75 means "not played": no place came free, and nothing failed.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULT_SIZES, parseAction, parseAll, parseDate, parseFlags } from './args.mjs';
import { killBrowsers, open } from './chrome.mjs';
import { forMerge, LONG_PLAYS } from './long-plays.mjs';
import { codeHash, passedBefore, playScripts, watchPlay } from './passes.mjs';
import { NotPlayed, takePlace } from './places.mjs';
import { buildSite, PLAY_DIR, prepareProfile, ROOT, serve } from './server.mjs';
import { NOT_PLAYED_CODE, playAll } from './side-by-side.mjs';
import { noSizeRefusal, wholeRunRefusal } from './whole-run.mjs';

const SESSION_FILE = join(PLAY_DIR, 'session.json');
const SESSION_DIR = join(PLAY_DIR, 'session');
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

function readSession() {
  try {
    return JSON.parse(readFileSync(SESSION_FILE, 'utf8'));
  } catch {
    return null;
  }
}

async function ask(session, path, body) {
  const response = await fetch(`http://127.0.0.1:${session.port}${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${session.token}` },
    body: JSON.stringify(body ?? {}),
  });
  const answer = await response.json();
  if (!response.ok) throw new Error(answer.error);
  return answer;
}

/** The running session, or `null`; a file left by one that is gone is deleted. */
async function liveSession() {
  const session = readSession();
  if (!session) return null;
  try {
    await ask(session, '/ping');
    return session;
  } catch {
    rmSync(SESSION_FILE, { force: true });
    return null;
  }
}

async function start(argv) {
  const flags = parseFlags(argv);
  if (await liveSession()) throw new Error('a session is already running: stop it first with `pnpm play stop`');
  if (flags.build) await buildSite();
  rmSync(SESSION_DIR, { recursive: true, force: true });
  mkdirSync(SESSION_DIR, { recursive: true });
  const log = openSync(join(SESSION_DIR, 'session.log'), 'a');
  const child = spawn(process.execPath, [join(ROOT, 'scripts', 'play', 'session.mjs'), ...argv], { cwd: ROOT, detached: true, stdio: ['ignore', log, log] });
  let ended = false;
  child.once('exit', () => (ended = true));
  const deadline = Date.now() + 120_000;
  // The session writes its file only once the first picture is on disk.
  while (!existsSync(SESSION_FILE) || !readSession()) {
    if (ended || Date.now() > deadline) {
      if (!ended) child.kill();
      throw new Error(`the session did not start; see ${join(SESSION_DIR, 'session.log')}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  child.unref();
  console.log(`picture: ${readSession().first}`);
}

async function act(words) {
  parseAction(words);
  const session = await liveSession();
  if (!session) throw new Error('no session is running: start one with `pnpm play start`');
  const answer = await ask(session, '/do', { words });
  console.log(`picture: ${answer.picture}`);
  console.log(`game time: ${answer.time}`);
}

async function stop() {
  const session = await liveSession();
  if (!session) {
    console.log('no session was running');
    return;
  }
  const { errors } = await ask(session, '/stop');
  const deadline = Date.now() + 20_000;
  while (existsSync(SESSION_FILE) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
  if (errors > 0) console.log(`page errors: ${errors}, see ${join(SESSION_DIR, 'session.log')}`);
  console.log('stopped');
}

/** What a script is handed: real input, the frozen clock, pictures, and the read-out for checking. */
async function runSize(script, name, size, flags, profile, url) {
  const outDir = join(PLAY_DIR, 'shots', name, `${size.width}x${size.height}`);
  rmSync(outDir, { recursive: true, force: true });
  const errors = [];
  let pictures = 0;
  // `--look` pins (or, with `auto`, frees) the look for the whole script; a reopen may name its own address.
  const home = flags.look ? `${url}?look=${flags.look}` : url;
  const launch = (date, address = home) => open({ ...size, url: address, profile: profile.dir, startSeconds: date ? parseDate(date) : undefined });
  let chrome = await launch(flags.date);
  const state = () => chrome.evaluate('window.__modelTrainsPlay.read()');
  // A star prize's message covers the game until its button is pressed: a script about something else
  // presses it before its next click or key, as a player would. `play.autoHooray = false` leaves it up.
  const after = async (act) => {
    for (let messages = 0; play.autoHooray && messages < 20; messages++) {
      if (!(await chrome.evaluate(`(document.querySelector('#prize-message')?.getClientRects().length ?? 0) > 0`))) break;
      await chrome.wait(0.8);
      await chrome.button('#prize-hooray');
      await chrome.wait(0.2);
    }
    return act();
  };
  const play = {
    size,
    outDir,
    autoHooray: true,
    click: (x, y) => after(() => chrome.click(x, y)),
    rightClick: (x, y) => after(() => chrome.click(x, y, 'right')),
    doubleClick: (x, y) => after(() => chrome.doubleClick(x, y)),
    resize: (width, height) => chrome.resize(width, height),
    /** Another screen (`{ width, height, touch }`); with nothing, the play's own size and a mouse again. */
    screen: (other) => chrome.screen(other),
    finger: {
      tap: (x, y) => after(() => chrome.finger.tap(x, y)),
      drag: (points) => after(() => chrome.finger.drag(points)),
      hold: (x, y, seconds) => after(() => chrome.finger.hold(x, y, seconds)),
      pinch: (one, two) => after(() => chrome.finger.pinch(one, two)),
    },
    scheme: (value) => chrome.scheme(value),
    drag: (points, options) => after(() => chrome.drag(points, options)),
    release: (point) => chrome.release(point),
    move: (x, y) => chrome.move(x, y),
    wheel: (x, y, amount) => chrome.wheel(x, y, amount),
    key: (keyName) => after(() => chrome.key(keyName)),
    button: (selector) => after(() => chrome.button(selector)),
    wait: (seconds) => chrome.wait(seconds),
    evaluate: (expression) => chrome.evaluate(expression),
    text: () => chrome.evaluate('document.body.innerText'),
    state,
    refresh: () => chrome.refresh(),
    inject: (source) => chrome.inject(source),
    /** Hands over the page errors so far, for a step that causes them on purpose; the rest still fail the run. */
    takeErrors: () => chrome.errors.splice(0),
    square: async (col, row) => {
      const found = (await state()).squares.find((square) => square.col === col && square.row === row);
      if (!found) throw new Error(`no square ${col},${row}`);
      return found;
    },
    shot: async (shotName, type = 'jpg') => {
      const path = await chrome.shot(join(outDir, `${String(++pictures).padStart(2, '0')}-${shotName}.${type}`));
      console.log(path);
      return path;
    },
    /** The page's address with `query`, such as `look=laptop`; another `base` opens another build. */
    address: (query = '', base = url) => (query ? `${base}?${query}` : base),
    reopen: async ({ date, address } = {}) => {
      errors.push(...chrome.errors);
      await chrome.close();
      chrome = await launch(date ?? flags.date, address);
    },
  };
  try {
    await script(play);
  } finally {
    errors.push(...chrome.errors);
    await chrome.close();
  }
  if (errors.length > 0) throw new Error(`the page reported errors:\n${errors.join('\n')}`);
}

async function run(name, argv) {
  const file = join(ROOT, 'scripts', 'play', `${name}.mjs`);
  if (!/^[a-z0-9-]+$/.test(name) || !existsSync(file)) throw new Error(`no play script "${name}" in scripts/play`);
  const flags = parseFlags(argv);
  const unsized = noSizeRefusal({ sizes: flags.sizes, env: process.env });
  if (unsized) throw new Error(unsized);
  // Taken as the code is loaded: an edit after this must not count as played.
  const code = codeHash(ROOT, name);
  const { default: script } = await import(pathToFileURL(file).href);
  if (typeof script !== 'function') throw new Error(`${name}.mjs has no default export to run`);
  if (flags.build) await buildSite();
  const sizes = flags.sizes.length > 0 ? flags.sizes : DEFAULT_SIZES;
  for (const [i, size] of sizes.entries()) {
    // One of the Mac's shared places, held until the browser and its folder are put away.
    let place;
    try {
      place = await takePlace();
    } catch (error) {
      if (!(error instanceof NotPlayed)) throw error;
      const left = sizes.slice(i).map(({ width, height }) => `${width}x${height}`);
      console.log(`${error.message}\nnot played: ${name} at ${left.join(' and ')}`);
      process.exitCode = NOT_PLAYED_CODE;
      return;
    }
    try {
      const watch = watchPlay({ root: ROOT, script: name, size: `${size.width}x${size.height}`, date: flags.date, look: flags.look, code, profile: flags.profile });
      try {
        await playSize(script, name, size, flags);
      } catch (error) {
        watch.failed();
        throw error;
      }
      watch.passed();
    } finally {
      place.release();
    }
  }
}

async function playSize(script, name, size, flags) {
  const profile = await prepareProfile(flags);
  // Ctrl-C, a closed terminal or a caller's time limit must not leave a browser or its folder behind.
  const interrupted = async () => {
    await killBrowsers();
    profile.remove();
    process.exit(130);
  };
  for (const signal of SIGNALS) process.once(signal, interrupted);
  const server = await serve(profile.port);
  try {
    console.log(`${name} at ${size.width}x${size.height}`);
    await runSize(script, name, size, flags, profile, server.url);
  } finally {
    await server.close();
    profile.remove();
    for (const signal of SIGNALS) process.off(signal, interrupted);
  }
}

/** The plays the night's record holds; none when it cannot be read. */
function nightPlays() {
  const folder = process.env.MODEL_TRAINS_NIGHTLY || join(homedir(), '.model-trains', 'nightly-play');
  try {
    return JSON.parse(readFileSync(join(folder, 'state.json'), 'utf8')).plays;
  } catch {
    return undefined;
  }
}

/**
 * One build, then each script at each size in a process, browser, profile and port of its own. All of
 * them run whatever fails, so one run names every failure; each one's output is kept in a log.
 */
async function all(argv) {
  const plan = parseAll(argv);
  const known = playScripts(ROOT);
  for (const name of plan.names) if (!known.includes(name)) throw new Error(`no play script "${name}" in scripts/play`);
  const unsized = noSizeRefusal({ sizes: plan.sizes, env: process.env });
  if (unsized) throw new Error(unsized);
  if (plan.build) await buildSite();
  const asked = plan.names.length > 0 ? [...new Set(plan.names)] : known;
  const names = forMerge(asked, { env: process.env, plays: nightPlays(), code: (name) => codeHash(ROOT, name), now: new Date() });
  for (const [short, long] of Object.entries(LONG_PLAYS)) {
    if (asked.includes(short) && !names.includes(short)) console.log(`${long} in place of ${short}: last night did not pass it on this play code`);
  }
  const sizes = (plan.sizes.length > 0 ? plan.sizes : DEFAULT_SIZES).map((size) => `${size.width}x${size.height}`);
  const plays = names.flatMap((name) => sizes.map((size) => ({ name, size })));
  const skipped = plan.skipPassed ? passedBefore({ root: ROOT, plays }) : [];
  const left = plays.filter(({ name, size }) => !skipped.some((pass) => pass.name === name && pass.size === size));
  process.exitCode = await playAll({ plays: left, skipped, jobs: plan.jobs, logs: join(PLAY_DIR, 'logs') });
}

const [command, ...rest] = process.argv.slice(2);
try {
  if (command === 'start') await start(rest);
  else if (command === 'do') await act(rest);
  else if (command === 'stop') await stop();
  else if (command === 'all') {
    const refusal = wholeRunRefusal({ ...parseAll(rest), known: playScripts(ROOT), env: process.env });
    if (refusal) throw new Error(refusal);
    await all(rest);
  } else if (command) await run(command, rest);
  else throw new Error('usage: pnpm play <script> | all | start | do <action> | stop');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
