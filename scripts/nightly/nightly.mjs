/**
 * Every play once a night, on main (`docs/context.md`, "The whole set plays at night").
 *
 * `pnpm nightly status`                what the last night found
 * `pnpm nightly claim <who>`           take the repair of a broken play: one session, not two
 * `pnpm nightly run [--now] [script]…` what the LaunchAgent starts; `--now` by hand, names for a trial
 * `pnpm nightly install | uninstall`   the LaunchAgent, from the main checkout only
 *
 * Built-ins only: it starts from the main checkout, before any package is installed for it.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SIZES } from '../play/args.mjs';
import { LONG_PLAYS, NIGHT_HOUR as HOUR, NIGHT_MINUTE as MINUTE, nightNames, nightOf, playName } from '../play/long-plays.mjs';
import { codeHash, playScripts } from '../play/passes.mjs';
import { wholeRunRefusal } from '../play/whole-run.mjs';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const LABEL = 'com.model-trains.nightly-play';
const JOBS = 3;
const LIMIT_MS = 3 * 3600_000;
const GRACE_MS = 20_000;
const KEPT_NIGHTS = 14;
const FOLDER = process.env.MODEL_TRAINS_NIGHTLY || join(homedir(), '.model-trains', 'nightly-play');

export { nightOf };

/** The verdict lines of `pnpm play all`. */
export function readPlays(output) {
  return [...output.matchAll(/^(ok|FAILED|NOT PLAYED) +([a-z0-9-]+) at (\d+x\d+)/gm)].map(([, verdict, name, size]) => ({ verdict, name, size }));
}

function readState(folder) {
  try {
    return JSON.parse(readFileSync(join(folder, 'state.json'), 'utf8'));
  } catch {
    return {};
  }
}

const writeState = (folder, state) => writeFileSync(join(folder, 'state.json'), `${JSON.stringify(state, null, 2)}\n`);

/**
 * Each play's record. A record from before plays were kept still says what is broken: in its last
 * night, when that was red, and on the page, which an unfinished night after it left in place.
 */
function playsOf(folder, { plays, last }) {
  if (plays) return plays;
  const failed = last?.status === 'red' ? (last.failed ?? []).map((play) => [play.replace(/ \(.*\)$/, ''), { broken: last.night }]) : [];
  let page = '';
  try {
    page = readFileSync(join(folder, 'broken.md'), 'utf8');
  } catch {
    // No page: nothing more is listed.
  }
  const since = /\(night of ([\d-]+)\)/.exec(page)?.[1];
  const listed = [...page.matchAll(/^- ([a-z0-9-]+ at \d+x\d+)/gm)].map(([, play]) => [play, { broken: since }]);
  return Object.fromEntries([...failed, ...listed]);
}

function isNightly(pid) {
  return spawnSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' }).stdout.includes('node');
}

/** The one-at-a-time lock, or `null` while another run is alive. One left by a dead run is taken over. */
function takeLock(folder) {
  const file = join(folder, 'running.pid');
  for (let tries = 0; tries < 2; tries++) {
    try {
      writeFileSync(file, String(process.pid), { flag: 'wx' });
      return () => rmSync(file, { force: true });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const pid = Number(readFileSync(file, 'utf8'));
      if (pid > 0 && isNightly(pid)) return null;
      rmSync(file, { force: true });
    }
  }
  return null;
}

function ownsLock(folder) {
  try {
    return readFileSync(join(folder, 'running.pid'), 'utf8') === String(process.pid);
  } catch {
    return false;
  }
}

/** The process groups this run started: everything below them, browsers included, goes with them. */
const groups = new Set();

function endGroup(pid) {
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    // It has gone.
  }
  groups.delete(pid);
}

/** Runs a command in a group of its own until `deadline`; nothing of it is left when this answers. */
function runInGroup(command, args, { cwd, deadline }) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CI: '1' } });
    let output = '';
    let timedOut = false;
    let hard;
    if (child.pid) groups.add(child.pid);
    // Asked first, so each play puts its own browser away.
    const soft = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
      hard = setTimeout(() => endGroup(child.pid), GRACE_MS);
    }, Math.max(0, deadline - Date.now()));
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text) => (output += text));
    const done = (code) => {
      clearTimeout(soft);
      clearTimeout(hard);
      if (child.pid) endGroup(child.pid);
      resolve({ code, output, timedOut });
    };
    child.once('error', (error) => {
      output += error.message;
      done(1);
    });
    child.once('exit', (code) => setTimeout(() => done(code ?? 1), 100));
  });
}

function mergedSince(repo, green, commit) {
  const log = (...args) => execFileSync('git', ['-C', repo, 'log', '--first-parent', '--format=%h %s', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n').filter(Boolean);
  if (green) {
    try {
      return { known: true, commits: log(`${green}..${commit}`) };
    } catch {
      // The green commit is not in this repository any more.
    }
  }
  return { known: false, commits: log('-10', commit) };
}

function brokenPage({ night, commit, failed, carried, reason, merged, logs }) {
  return [
    `# A play is broken on main (night of ${night})`, '',
    `Played: ${commit.slice(0, 7)}.`, '',
    '## What failed', '',
    ...(failed.length > 0 ? failed.map((play) => `- ${play}`) : [`- ${reason}`]),
    ...carried.map(([play, since]) => `- ${play}, broken since the night of ${since}, not played this night`), '',
    merged.known ? '## Merged since the last green night: it is one of these' : '## No green night to compare with; the latest merges', '',
    ...merged.commits.map((line) => `- ${line}`), '',
    '## Repair', '',
    '- Take it first, so two sessions do not: `pnpm nightly claim <card or name>`.',
    '- Play it: `pnpm play <script> --size <the size on this page>`. Repair the game, or the script where the game changed on purpose; never loosen or skip it.',
    `- Logs: ${logs}`,
    '- This page goes by itself after the next green night.', '',
  ].join('\n');
}

const unplayedPage = ({ night, commit, unplayed }) => [
  `# Plays not checked yet (night of ${night})`, '',
  `Main at ${commit.slice(0, 7)}.`, '',
  ...unplayed.map((play) => `- ${play}`), '',
  'The next night plays these first, after the long ones.', '',
].join('\n');

function notify(title, text) {
  spawnSync('osascript', ['-e', 'on run argv', '-e', 'display notification (item 2 of argv) with title (item 1 of argv)', '-e', 'end run', title, text], { stdio: 'ignore', timeout: 10_000 });
}

/**
 * One night: main's commit unpacked in a folder of its own, every play, the failed ones once more
 * alone, and the record. Answers the record, or `{ status: 'skipped', reason }`.
 */
export async function playNight({ repo, folder, now = new Date(), byHand = false, only = [], limitMs = LIMIT_MS, tell = notify, print = console.log }) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const skipped = (reason) => {
    print(`skipped: ${reason}`);
    return { status: 'skipped', reason };
  };
  const unlock = takeLock(folder);
  if (!unlock) return skipped('a run is going already');
  const began = Date.now();
  const deadline = began + limitMs;
  const trial = only.length > 0;
  const night = nightOf(now);
  let tree = null;
  try {
    const state = readState(folder);
    const before = playsOf(folder, state);
    if (!byHand && state.night === night) return skipped(`the night of ${night} is done`);
    const commit = execFileSync('git', ['-C', repo, 'rev-parse', '--verify', 'main^{commit}'], { encoding: 'utf8' }).trim();
    // Written before the plays, so a run that dies is not started again the same night.
    if (!trial) writeState(folder, { ...state, night });
    if (!byHand && state.green?.commit === commit) {
      // Nothing has changed since it passed: every play counts as passed tonight.
      const plays = Object.fromEntries(Object.entries(state.plays ?? {}).map(([key, play]) => [key, play.broken ? play : { ...play, passed: night }]));
      if (state.plays) writeState(folder, { ...state, night, plays });
      return skipped(`main is still at ${commit.slice(0, 7)}, which was green`);
    }

    // Left by a run that was killed; the lock says none is alive.
    for (const name of readdirSync(folder)) if (name.startsWith('tree-')) rmSync(join(folder, name), { recursive: true, force: true });
    tree = realpathSync(mkdtempSync(join(folder, 'tree-')));
    const packed = join(tree, 'main.tar');
    execFileSync('git', ['-C', repo, 'archive', '--format=tar', '-o', packed, commit]);
    execFileSync('tar', ['-xf', packed, '-C', tree]);
    rmSync(packed);

    const logs = join(folder, 'logs', trial ? 'trial' : night);
    rmSync(logs, { recursive: true, force: true });
    mkdirSync(logs, { recursive: true });
    // Only what the night can name is named: with no script found, the play command chooses.
    const names = trial ? only : existsSync(join(tree, 'scripts', 'play')) ? nightNames(playScripts(tree), before) : [];
    const sizes = DEFAULT_SIZES.map(({ width, height }) => `${width}x${height}`);
    const planned = names.flatMap((name) => sizes.map((size) => playName(name, size)));
    const unplayedFile = join(folder, 'unplayed.md');
    // Written before the first play, so a night that is cut off leaves the whole list.
    if (!trial && planned.length > 0) writeFileSync(unplayedFile, unplayedPage({ night, commit, unplayed: planned }));

    const play = async (args, kept) => {
      const run = await runInGroup(process.execPath, [join('scripts', 'play', 'run.mjs'), 'all', ...args], { cwd: tree, deadline });
      writeFileSync(join(logs, `${kept}.log`), run.output);
      return { ...run, plays: readPlays(run.output) };
    };

    let reason = '';
    let plays = [];
    const failed = [];
    const passedAlone = [];
    const installed = existsSync(join(tree, 'pnpm-lock.yaml'))
      ? await runInGroup('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], { cwd: tree, deadline })
      : { code: 0 };
    let status;
    if (installed.code !== 0) {
      writeFileSync(join(logs, 'install.log'), installed.output);
      status = 'unfinished';
      reason = 'the packages could not be installed';
    } else {
      const whole = await play([...names, '--jobs', String(JOBS)], 'whole-run');
      plays = whole.plays;
      const red = plays.filter(({ verdict }) => verdict === 'FAILED');
      for (const { name, size } of red) {
        const log = join(tree, 'build', 'play', 'logs', `${name}-${size}.log`);
        if (existsSync(log)) cpSync(log, join(logs, `${name}-${size}.log`));
      }
      for (const { name, size } of red) {
        const again = Date.now() < deadline ? await play([name, '--size', size, '--jobs', '1', '--no-build'], `${name}-${size}-alone`) : { plays: [] };
        const verdict = again.plays[0]?.verdict;
        if (verdict === 'ok') passedAlone.push(playName(name, size));
        else failed.push(`${playName(name, size)}${verdict === 'FAILED' ? '' : ' (not played again alone)'}`);
      }
      const missed = plays.filter(({ verdict }) => verdict === 'NOT PLAYED').length;
      if (failed.length > 0) status = 'red';
      else if (whole.timedOut) [status, reason] = ['unfinished', `the time limit of ${Math.round(limitMs / 60_000)} minutes ran out`];
      else if (missed > 0) [status, reason] = ['unfinished', `${missed} plays found no free place`];
      else if (plays.length === 0 || (whole.code !== 0 && red.length === 0)) [status, reason] = ['red', 'the play command itself failed; see whole-run.log'];
      else status = 'green';
    }

    const answered = new Set(plays.filter(({ verdict }) => verdict !== 'NOT PLAYED').map(({ name, size }) => playName(name, size)));
    const unplayed = planned.filter((key) => !answered.has(key));
    if (status === 'green' && unplayed.length > 0) [status, reason] = ['unfinished', `${unplayed.length} plays gave no verdict`];
    const passed = plays.filter(({ verdict }) => verdict === 'ok').length;
    const record = { night, commit, status, reason, plays: plays.length, passed, failed, passedAlone, unplayed, seconds: Math.round((Date.now() - began) / 1000), logs };
    print(summary(record));
    if (trial) return record;

    const kept = playRecords({ tree, night, names, before, plays, passedAlone });
    writeState(folder, { ...readState(folder), last: record, plays: kept, ...(status === 'green' ? { green: { commit, night } } : {}) });
    if (unplayed.length > 0) writeFileSync(unplayedFile, unplayedPage({ night, commit, unplayed }));
    else rmSync(unplayedFile, { force: true });
    const broken = join(folder, 'broken.md');
    const claimed = join(folder, 'claim.txt');
    const stillBroken = Object.entries(kept).filter(([, play]) => play.broken);
    // A night that did not finish leaves the page, unless everything broken on it has passed since.
    const repaired = stillBroken.length === 0 && Object.values(before).some((play) => play.broken);
    if (status !== 'unfinished' || repaired) for (const file of [broken, claimed]) rmSync(file, { force: true });
    if (status === 'red') {
      const carried = stillBroken.filter(([key]) => !answered.has(key)).map(([key, play]) => [key, play.broken]);
      writeFileSync(broken, brokenPage({ night, commit, failed, carried, reason, logs, merged: mergedSince(repo, state.green?.commit, commit) }));
    }
    if (status !== 'green') {
      const said = status === 'red' ? `Broken on main: ${failed.join(', ') || reason}` : `Not finished: ${reason}`;
      tell('Model Trains: the night\'s plays', `${said}${unplayed.length > 0 ? `; ${unplayed.length} plays not checked` : ''}`);
    }
    for (const old of readdirSync(join(folder, 'logs')).filter((name) => name !== 'trial').sort().slice(0, -KEPT_NIGHTS)) {
      rmSync(join(folder, 'logs', old), { recursive: true, force: true });
    }
    return record;
  } finally {
    if (tree) {
      // A browser helper that left the group still has this folder's name on its command line.
      spawnSync('pkill', ['-KILL', '-f', tree]);
      rmSync(tree, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
    unlock();
  }
}

/**
 * Each play's record after a night: when it last passed, on what code, and since when it is broken.
 * Keys this code does not know are kept; a play the night no longer has is dropped.
 */
function playRecords({ tree, night, names, before = {}, plays, passedAlone }) {
  const moved = { ...before };
  // A short play that broke is the night's to clear through its long form, which holds all of it.
  for (const [key, { broken }] of Object.entries(before)) {
    const [name, size] = key.split(' at ');
    const long = LONG_PLAYS[name];
    if (!broken || !names.includes(long)) continue;
    const onto = playName(long, size);
    moved[onto] = { ...moved[onto], broken: moved[onto]?.broken ?? broken };
  }
  const kept = Object.fromEntries(Object.entries(moved).filter(([key]) => names.length === 0 || names.includes(key.split(' at ')[0])));
  for (const { name, size, verdict } of plays) {
    if (verdict === 'NOT PLAYED') continue;
    const key = playName(name, size);
    if (verdict === 'ok' || passedAlone.includes(key)) {
      kept[key] = { ...kept[key], passed: night, code: codeHash(tree, name) };
      delete kept[key].broken;
    } else kept[key] = { ...kept[key], broken: kept[key]?.broken ?? night };
  }
  return kept;
}

function summary({ night, commit, status, reason, plays, passed, failed, passedAlone, unplayed = [], seconds }) {
  return [
    `night of ${night}: ${status}, main at ${commit.slice(0, 7)}, ${passed} of ${plays} plays passed in ${Math.round(seconds / 60)} min${reason ? ` (${reason})` : ''}`,
    ...failed.map((play) => `  failed: ${play}`),
    ...passedAlone.map((play) => `  failed beside others, passed alone: ${play}`),
    ...unplayed.map((play) => `  not checked: ${play}`),
  ].join('\n');
}

export function claim(folder, who) {
  if (!existsSync(join(folder, 'broken.md'))) return { taken: false, words: 'nothing is broken' };
  const file = join(folder, 'claim.txt');
  try {
    writeFileSync(file, who, { flag: 'wx' });
    return { taken: true, words: `the repair is yours\n\n${readFileSync(join(folder, 'broken.md'), 'utf8')}` };
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    return { taken: false, words: `already being repaired by ${readFileSync(file, 'utf8')}: leave it` };
  }
}

export function plist({ script, folder, path }) {
  const escape = (text) => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const values = { LABEL, SCRIPT: script, PATH: path, FOLDER: folder, HOUR, MINUTE };
  return readFileSync(new URL('./nightly.plist', import.meta.url), 'utf8').replace(/@([A-Z]+)@/g, (_, name) => escape(values[name]));
}

/** Where node and pnpm are found now, by the folders on PATH and not by version, so an upgrade keeps working. */
function toolPath() {
  const folders = (process.env.PATH ?? '').split(delimiter);
  const found = ['node', 'pnpm'].map((tool) => {
    const folder = folders.find((each) => each.startsWith('/') && existsSync(join(each, tool)) && !each.includes('node_modules'));
    if (!folder) throw new Error(`${tool} was not found on PATH`);
    return folder;
  });
  return [...new Set([...found, '/usr/bin', '/bin', '/usr/sbin', '/sbin'])].join(delimiter);
}

const plistFile = join(homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);
const domain = `gui/${process.getuid?.()}`;

function mainCheckout() {
  const git = (what) => realpathSync(execFileSync('git', ['-C', ROOT, 'rev-parse', '--path-format=absolute', what], { encoding: 'utf8' }).trim());
  return git('--git-dir') === git('--git-common-dir');
}

/** Whether the installed timetable is not the one the project would fill in now; the PATH depends on who installs, so it is left out. */
export function timetableIsOld(installed, wanted) {
  const comparable = (text) => text.replace(/(<key>PATH<\/key><string>)[^<]*(<\/string>)/, '$1$2');
  return comparable(installed) !== comparable(wanted);
}

const OLD_TIMETABLE = 'the installed timetable is older than the project\'s: pnpm nightly install';

/** Only the main checkout can say; no installed file, or any doubt, is not "old". */
function installedIsOld() {
  try {
    if (!mainCheckout()) return false;
    return timetableIsOld(readFileSync(plistFile, 'utf8'), plist({ script: join(ROOT, 'scripts', 'nightly', 'nightly.mjs'), folder: FOLDER, path: '' }));
  } catch {
    return false;
  }
}

function install() {
  if (!mainCheckout()) throw new Error('install it from the main checkout: a card\'s folder is deleted one day');
  mkdirSync(FOLDER, { recursive: true, mode: 0o700 });
  // Loading starts it once: tonight is the first night, not this moment.
  writeState(FOLDER, { ...readState(FOLDER), night: nightOf(new Date()) });
  mkdirSync(dirname(plistFile), { recursive: true });
  writeFileSync(plistFile, plist({ script: join(ROOT, 'scripts', 'nightly', 'nightly.mjs'), folder: FOLDER, path: toolPath() }));
  spawnSync('launchctl', ['bootout', `${domain}/${LABEL}`], { stdio: 'ignore' });
  execFileSync('launchctl', ['bootstrap', domain, plistFile], { stdio: 'inherit' });
  console.log(`installed: every play runs at 0${HOUR}:${MINUTE}, or when the Mac next wakes`);
}

function uninstall() {
  spawnSync('launchctl', ['bootout', `${domain}/${LABEL}`], { stdio: 'ignore' });
  rmSync(plistFile, { force: true });
  console.log(`uninstalled; the records stay in ${FOLDER}`);
}

function status() {
  const loaded = spawnSync('launchctl', ['print', `${domain}/${LABEL}`], { stdio: 'ignore' }).status === 0;
  console.log(loaded ? `installed, at 0${HOUR}:${MINUTE}` : 'not installed: `pnpm nightly install`');
  if (installedIsOld()) console.log(OLD_TIMETABLE);
  const { night, last, green } = readState(FOLDER);
  console.log(last ? summary(last) : 'no night has been played yet');
  // A night that was cut off, or is going, wrote no record: its page says what it has not checked.
  const unplayed = join(FOLDER, 'unplayed.md');
  if (existsSync(unplayed) && last?.night !== night) console.log(`\n${readFileSync(unplayed, 'utf8')}`);
  if (green) console.log(`last green: ${green.commit.slice(0, 7)}, night of ${green.night}`);
  const broken = join(FOLDER, 'broken.md');
  if (existsSync(broken)) console.log(`\n${readFileSync(broken, 'utf8')}`);
  if (existsSync(join(FOLDER, 'claim.txt'))) console.log(`being repaired by ${readFileSync(join(FOLDER, 'claim.txt'), 'utf8')}`);
}

async function run(argv) {
  const only = argv.filter((word) => word !== '--now');
  if (only.some((word) => word.startsWith('-'))) throw new Error('usage: pnpm nightly run [--now] [script]…');
  const refusal = wholeRunRefusal({ names: [], known: [], env: process.env });
  if (refusal) throw new Error(refusal);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.once(signal, () => {
      for (const pid of groups) endGroup(pid);
      // Another run's lock and folder are not this one's to clear.
      if (!ownsLock(FOLDER)) process.exit(130);
      for (const name of readdirSync(FOLDER)) {
        if (!name.startsWith('tree-')) continue;
        spawnSync('pkill', ['-KILL', '-f', join(FOLDER, name)]);
        rmSync(join(FOLDER, name), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      }
      rmSync(join(FOLDER, 'running.pid'), { force: true });
      process.exit(130);
    });
  }
  // The Mac must not fall asleep in the middle; this ends with this process.
  if (process.platform === 'darwin') spawn('caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' }).on('error', () => {}).unref();
  const { status: found, reason } = await playNight({ repo: ROOT, folder: FOLDER, byHand: argv.length > 0, only });
  // Said once a night, a night with nothing new to play included.
  if ((found !== 'skipped' || reason.includes('was green')) && installedIsOld()) notify('Model Trains: the night\'s plays', OLD_TIMETABLE);
  if (found === 'red' || found === 'unfinished') process.exitCode = 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...rest] = process.argv.slice(2);
  try {
    if (command === 'run') await run(rest);
    else if (command === 'status') status();
    else if (command === 'install') install();
    else if (command === 'uninstall') uninstall();
    else if (command === 'claim' && rest.length > 0) {
      const { taken, words } = claim(FOLDER, rest.join(' '));
      console.log(words);
      if (!taken) process.exitCode = 1;
    } else throw new Error('usage: pnpm nightly status | claim <who> | run [--now] [script]… | install | uninstall');
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
