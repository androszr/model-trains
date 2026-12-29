/**
 * The rules for playing a build's scripts on another Mac first (`docs/context.md`, *Playing the game*):
 * may this run be asked for, the call, reading the answer, and the lines. Every doubt plays here. With
 * nobody to ask, nothing here loads more than Node's built-ins. Kept outside `scripts/play/`, whose
 * files are part of every kept pass.
 */
import { spawn } from 'node:child_process';
import { accessSync, constants, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseAll } from '../play/args.mjs';
import { passedBefore, playScripts } from '../play/passes.mjs';
import { wholeRunRefusal } from '../play/whole-run.mjs';

/** Dark Army's helper; it is there only once its own half is in. */
export const helperPath = () => join(homedir(), '.dark-army', 'test-machines', 'elsewhere');

export const LIMIT_MS = 33 * 60_000;
const KILL_MS = 5_000;
const ANSWER_BYTES = 64 * 1024;
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];
// A run with any of these stays here: asked for by hand, a site built earlier, or a failure being repeated.
const STAY = ['--here', '--no-build', '--jobs'];

/** `{ names, size, skipPassed }` when these words may be asked of the other Mac, else `null`. */
export function mayAsk({ words, env, known }) {
  const [command, ...rest] = words;
  if (command !== 'all' || !(env.BOB_COMPANION_ORIGIN ?? '').startsWith('card-start|')) return null;
  if (rest.some((word) => STAY.includes(word))) return null;
  let plan;
  try {
    plan = parseAll(rest);
  } catch {
    return null;
  }
  const { names, sizes, skipPassed } = plan;
  if (sizes.length !== 1 || names.length === 0 || !names.every((name) => known.includes(name))) return null;
  // Asked of the names as given, before any is taken out, so a whole run cannot slip through.
  if (wholeRunRefusal({ names, known, env })) return null;
  const [{ width, height }] = sizes;
  return { names: [...new Set(names)], size: `${width}x${height}`, skipPassed };
}

const groupAlive = (pid) => {
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    return false;
  }
};

/**
 * Calls the helper and answers `{ code, text, stopped }`: `code` is `null` unless it ended by itself
 * with a whole answer, `stopped` is true when this command was told to stop while it waited. The helper
 * has a process group of its own, which is ended at the limit or on a signal.
 */
export function askHelper({ helper, cwd, size, names, env, limitMs = LIMIT_MS }) {
  return new Promise((resolve) => {
    const child = spawn(helper, ['--run', 'plays', '--variant', size, '--', ...names], { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'inherit'] });
    const chunks = [];
    let bytes = 0;
    let ending = false;
    let stopped = false;
    let done = false;
    let killTimer;
    const signalGroup = (signal) => {
      try {
        process.kill(-child.pid, signal);
      } catch {
        // Gone already, or it never started.
      }
    };
    const end = () => {
      if (ending || !child.pid) return;
      ending = true;
      signalGroup('SIGTERM');
      killTimer = setTimeout(() => {
        signalGroup('SIGKILL');
        // Something that left the group may still hold the pipe.
        child.stdout.destroy();
      }, KILL_MS);
    };
    const onSignal = () => {
      stopped = true;
      end();
    };
    for (const signal of SIGNALS) process.on(signal, onSignal);
    const limit = setTimeout(end, limitMs);
    const finish = (code) => {
      // A member of the group that ignores SIGTERM is waited for, until the SIGKILL.
      if (ending && groupAlive(child.pid)) {
        setTimeout(() => finish(code), 50);
        return;
      }
      if (done) return;
      done = true;
      clearTimeout(limit);
      clearTimeout(killTimer);
      for (const signal of SIGNALS) process.off(signal, onSignal);
      const whole = !ending && bytes <= ANSWER_BYTES;
      resolve({ code: whole ? code : null, text: whole ? Buffer.concat(chunks).toString('utf8') : '', stopped });
    };
    child.stdout.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes <= ANSWER_BYTES) chunks.push(chunk);
    });
    child.once('error', () => finish(null));
    child.once('close', (code) => finish(code));
  });
}

/**
 * `{ passed, failed, left }` when `text` is one line of the agreed shape and every name of `asked`
 * stands in exactly one list, once, with no other name; else `null`. No other text of it is used.
 */
export function readAnswer(text, asked) {
  const line = text.trim();
  if (line.includes('\n')) return null;
  let answer;
  try {
    answer = JSON.parse(line);
  } catch {
    return null;
  }
  if (answer?.v !== 1) return null;
  const { passed, failed, left } = answer;
  if (![passed, failed, left].every(Array.isArray)) return null;
  const all = [...passed, ...failed, ...left];
  if (all.length !== asked.length || new Set(all).size !== all.length || !all.every((name) => asked.includes(name))) return null;
  return { passed, failed, left };
}

/** The very last line of a run that asked: what the card's report repeats. */
export function reportLine({ names, passed, failed }) {
  const here = names.filter((name) => !passed.includes(name)).map((name) => (failed.includes(name) ? `${name} (failed there)` : name));
  const list = (items) => items.join(', ') || 'nothing';
  return `For the report: on the other Mac passed ${list(passed)}; played here ${list(here)}. A pass there counts for no merge.`;
}

function executable(file) {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

/**
 * The speed check knows a play on this Mac by its command line, `scripts/play/run.mjs` (`scripts/look/`),
 * so this process takes that line while it builds or plays here. The answer takes it off again, for the
 * wait on the other Mac.
 */
export function showAsPlay(words) {
  process.title = ['node', 'scripts/play/run.mjs', ...words].join(' ');
  return () => {
    process.title = ['node', 'scripts/elsewhere/play.mjs', ...words].join(' ');
  };
}

/** The play copy, built as `run.mjs` builds it; only now is Vite loaded. */
const buildHere = async () => (await import('../play/server.mjs')).buildSite();

/**
 * Asks the other Mac first when it may, and answers `{ words, code, report }`: `words` are what
 * `run.mjs` is to be started with, or `null` when it must not be started (no name left means every
 * play); `code` is the exit code then; `report` is the line to print last, when something was asked.
 */
export async function playElsewhere({ words, env, root, helper = helperPath(), build = buildHere, passes = passedBefore, known, print = console.log, limitMs }) {
  const asGiven = words[0] === 'all' ? words.filter((word) => word !== '--here') : words;
  const answered = (more) => ({ words: asGiven, code: 0, report: null, ...more });
  if (!executable(helper)) return answered();
  let asked = null;
  try {
    const request = mayAsk({ words, env, known: known ?? playScripts(root) });
    if (!request) return answered();
    const { size, skipPassed } = request;
    // Before the wait: a broken build shows at once, and what is sent is what is played.
    const waiting = showAsPlay(words);
    try {
      await build();
    } finally {
      waiting();
    }
    const noted = skipPassed ? passes({ root, plays: request.names.map((name) => ({ name, size })) }) : [];
    const names = request.names.filter((name) => !noted.some((pass) => pass.name === name));
    if (names.length === 0) return answered({ words: [...asGiven, '--no-build'] });
    print(`asking the other Mac first: ${names.join(', ')} at ${size}; nothing of these is played here meanwhile`);
    asked = names;
    const { code, text, stopped } = await askHelper({ helper, cwd: root, size, names, env, limitMs });
    if (stopped) return { words: null, code: 130, report: null };
    const answer = code === 0 ? readAnswer(text, names) : null;
    if (!answer) throw new Error('no clear answer');
    const { passed, failed } = answer;
    for (const name of passed) {
      // No old picture or log is to be taken for one of this run.
      rmSync(join(root, 'build', 'play', 'shots', name, size), { recursive: true, force: true });
      rmSync(join(root, 'build', 'play', 'logs', `${name}-${size}.log`), { force: true });
      print(`elsewhere ${name} at ${size} (passed on the other Mac, no pictures kept; play it with --here to see them)`);
    }
    for (const name of failed) print(`elsewhere ${name} at ${size} (failed on the other Mac, played again here)`);
    const rest = asGiven.filter((word) => !passed.includes(word));
    const anyName = request.names.some((name) => !passed.includes(name));
    return { words: anyName ? [...rest, '--no-build'] : null, code: 0, report: reportLine({ names, passed, failed }) };
  } catch {
    print('no clear answer from the other Mac: everything is played here');
    return answered({ report: asked && reportLine({ names: asked, passed: [], failed: [] }) });
  }
}
