/**
 * What was played, and the passes and failures kept for it, so a Review & merge can skip a play that
 * already passed on exactly the same game (`docs/context.md`, *Playing the game*). One folder for
 * every card folder on the Mac. Every doubt goes to playing: no key, no record.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { chromePath } from './chrome.mjs';

const KEPT_MS = 14 * 24 * 60 * 60 * 1000;
const OURS = /^[0-9a-f]{64}\.(passed\.json|failed|\d+\.tmp)$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// One warning for each way of printing: once in a run.
const warned = new WeakSet();

/** A file here that a run can play: one with a script to hand over. */
export const isPlayScript = (text) => /^export default /m.test(text);

/** Every file under `root` that a run can play: the ones with a script to hand over. */
export function playScripts(root) {
  const folder = join(root, 'scripts', 'play');
  return readdirSync(folder)
    .filter((file) => file.endsWith('.mjs') && isPlayScript(readFileSync(join(folder, file), 'utf8')))
    .map((file) => file.slice(0, -'.mjs'.length))
    .sort();
}

const passesFolder = () => process.env.MODEL_TRAINS_PLAY_PASSES || join(homedir(), '.model-trains', 'play-passes');

const two = (number) => String(number).padStart(2, '0');

/** `27 Dec 14:02`, local. */
export function whenPassed(passedAt) {
  const at = new Date(passedAt);
  return `${at.getDate()} ${MONTHS[at.getMonth()]} ${two(at.getHours())}:${two(at.getMinutes())}`;
}

const today = (now) => `today ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;

/** Each name and content goes in with its length, so no two sets of files read alike. */
function hashFiles(files) {
  const hash = createHash('sha256');
  for (const [name, content] of files) {
    hash.update(`${Buffer.byteLength(name)}:${name}${content.length}:`);
    hash.update(content);
  }
  return hash.digest('hex');
}

function siteHash(root) {
  const site = join(root, 'build', 'play', 'site');
  const names = readdirSync(site, { recursive: true })
    .filter((name) => !statSync(join(site, name)).isDirectory())
    .sort();
  if (names.length === 0) throw new Error('the site is empty');
  return hashFiles(names.map((name) => [name, readFileSync(join(site, name))]));
}

/** The script, every helper beside it and the lockfile, as they are on disk; `null` when unreadable. */
export function codeHash(root, script) {
  try {
    return readCode(root, script);
  } catch {
    return null;
  }
}

function readCode(root, script) {
  const folder = join(root, 'scripts', 'play');
  const helpers = readdirSync(folder)
    .filter((file) => file.endsWith('.mjs') && !file.endsWith('.test.mjs') && file !== `${script}.mjs`)
    .sort()
    .map((file) => [file, readFileSync(join(folder, file))])
    .filter(([, content]) => !isPlayScript(content.toString('utf8')));
  return hashFiles([
    [`${script}.mjs`, readFileSync(join(folder, `${script}.mjs`))],
    ...helpers,
    ['pnpm-lock.yaml', readFileSync(join(root, 'pnpm-lock.yaml'))],
  ]);
}

const chromeVersion = (chrome) => execFileSync(chrome, ['--version'], { encoding: 'utf8', timeout: 10_000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/**
 * What one play was played on: `{ key, site, day }`, or `null` when any part of it cannot be read.
 * `date` is the run's `--date`; without one the game opens on the real day. `code` is the hash of what
 * was loaded, when it was taken earlier than now. `look` is the run's `--look`: a play in another look is
 * another play, and a Review & merge, which names none, never takes it for its own.
 */
export function playKey({ root, script, size, date, look, code = codeHash(root, script), chrome = chromePath(), now = new Date(), version = chromeVersion }) {
  try {
    if (!code) return null;
    const site = siteHash(root);
    const browser = version(chrome);
    if (!browser) return null;
    const day = date ? `date ${date}` : today(now);
    const key = createHash('sha256')
      .update(JSON.stringify({ site, code, script, size, day, browser, look }))
      .digest('hex');
    return { key, site, day };
  } catch {
    return null;
  }
}

/** The one line about a folder that cannot be used, as a play printed it, or `null`. */
export const cannotKeepLine = (output) => /^play passes cannot be kept \(.*\)$/m.exec(output)?.[0] ?? null;

/** Prints that line, once for each way of printing. */
export function sayCannotKeep(line, print) {
  if (warned.has(print)) return;
  warned.add(print);
  print(line);
}

const cannotKeep = (error, print) => sayCannotKeep(`play passes cannot be kept (${error.message})`, print);

/** The folder, made when missing; throws when it cannot be written. */
function usable(folder) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  accessSync(folder, constants.R_OK | constants.W_OK | constants.X_OK);
}

function prune(folder, now) {
  for (const name of readdirSync(folder)) {
    if (!OURS.test(name)) continue;
    const file = join(folder, name);
    try {
      if (now.getTime() - statSync(file).mtimeMs > KEPT_MS) rmSync(file, { force: true });
    } catch {
      // Another run removed it first.
    }
  }
}

/**
 * Takes the key before a play, from `code`, the hash taken when the script was loaded. `passed()` keeps
 * a pass only when the key read from disk is still the same after it and no profile was named (a named
 * one keeps earlier saved data); `failed()` marks the first key.
 */
export function watchPlay({ root, script, size, date, look, code, profile, chrome, now = () => new Date(), passes = passesFolder(), print = console.log }) {
  const take = (loaded) => playKey({ root, script, size, date, look, code: loaded, chrome, now: now() });
  const first = take(code);
  const keep = (write) => {
    try {
      usable(passes);
      write();
      prune(passes, now());
    } catch (error) {
      cannotKeep(error, print);
    }
  };
  return {
    passed() {
      if (!first || profile || take()?.key !== first.key) return;
      keep(() => {
        const record = { script, size, date: first.day, site: first.site, passedAt: now().toISOString(), folder: basename(root) };
        const temporary = join(passes, `${first.key}.${process.pid}.tmp`);
        writeFileSync(temporary, `${JSON.stringify(record)}\n`);
        renameSync(temporary, join(passes, `${first.key}.passed.json`));
      });
    },
    failed() {
      if (first) keep(() => writeFileSync(join(passes, `${first.key}.failed`), ''));
    },
  };
}

/** A missing file is `false`; any other trouble counts as there, so the play is played. */
function marked(file) {
  try {
    statSync(file);
    return true;
  } catch (error) {
    return error.code !== 'ENOENT';
  }
}

/**
 * Those of `plays` (`{ name, size }`) with a pass and no failure on this very game, each with its
 * `passedAt` and `folder`.
 */
export function passedBefore({ root, plays, chrome = chromePath(), now = new Date(), passes = passesFolder(), print = console.log }) {
  try {
    usable(passes);
  } catch (error) {
    cannotKeep(error, print);
    return [];
  }
  let browser;
  const version = (binary) => (browser ??= chromeVersion(binary));
  return plays.flatMap(({ name, size }) => {
    const taken = playKey({ root, script: name, size, chrome, now, version });
    if (!taken || marked(join(passes, `${taken.key}.failed`))) return [];
    try {
      const { script, size: played, passedAt, folder } = JSON.parse(readFileSync(join(passes, `${taken.key}.passed.json`), 'utf8'));
      const age = now.getTime() - Date.parse(passedAt);
      if (script !== name || played !== size || typeof folder !== 'string' || !(age <= KEPT_MS)) return [];
      return [{ name, size, passedAt, folder }];
    } catch {
      return [];
    }
  });
}
