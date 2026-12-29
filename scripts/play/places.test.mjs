import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { duration, mergeBeingTested, waitingReason } from './places.mjs';

const STAND_IN = fileURLToPath(new URL('./places-stand-in.mjs', import.meta.url));
const COMMAND = fileURLToPath(new URL('./run.mjs', import.meta.url));
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
// Long enough for a Mac under heavy load: tests wait for what happens, never for a fixed time.
const LIMIT_MS = 60_000;

let folder;
let children;

// Every test has places, a merge note and a home of its own: none waits behind a real play.
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'play-places-'));
  children = [];
});

afterEach(async () => {
  await Promise.all(
    children.map(({ child, ended }) => {
      child.kill('SIGKILL');
      return ended;
    }),
  );
  rmSync(folder, { recursive: true, force: true });
});

const environment = (extra) => ({
  ...process.env,
  // Inside a card a real command with no size is refused.
  BOB_COMPANION_ORIGIN: '',
  MODEL_TRAINS_PLAY_PLACES: join(folder, 'places'),
  MODEL_TRAINS_PLAY_PASSES: join(folder, 'passes'),
  DARK_ARMY_SUITE_LOCK: join(folder, 'suite.lock'),
  MODEL_TRAINS_PLAY_WAIT: '300',
  STAND_IN_LOG: join(folder, 'log'),
  STAND_IN_LOOK_MS: '30',
  STAND_IN_SAY_MS: '150',
  ...extra,
});

function running(args, extra, stdio = ['pipe', 'pipe', 'pipe']) {
  const child = spawn(process.execPath, args, { cwd: ROOT, env: environment(extra), stdio });
  const one = { child, output: '', done: false };
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text) => (one.output += text));
  // Not the `close` event: it never comes once the parent has disconnected the channel itself.
  const streams = [child.stdout, child.stderr].map((stream) => new Promise((resolve) => stream.once('close', resolve)));
  one.ended = Promise.all([new Promise((resolve) => child.once('exit', resolve)), ...streams]).then(([code]) => {
    one.done = true;
    return code;
  });
  /** Resolves once the output matches. */
  one.says = (pattern) =>
    until(() => pattern.test(one.output), () => `${args.join(' ')} never said ${pattern}; it said:\n${one.output}`);
  children.push(one);
  return one;
}

const standIn = (name, hold = 'told', extra = {}, stdio = undefined) => running([STAND_IN, name, String(hold)], extra, stdio);
const starts = (one) => one.says(/^start /m);
const hasStarted = (one) => /^start /m.test(one.output);
const release = async (one) => {
  one.child.stdin.end();
  expect(await one.ended).toBe(0);
};

async function until(check, explain = () => 'timed out') {
  const deadline = Date.now() + LIMIT_MS;
  while (!check()) {
    if (Date.now() > deadline) throw new Error(explain());
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

async function holders(count, extra) {
  const held = Array.from({ length: count }, (_, i) => standIn(`held-${i}`, 'told', extra));
  await Promise.all(held.map(starts));
  return held;
}

const events = () =>
  readFileSync(join(folder, 'log'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => line.split(' '));

const waitingInLine = () => readdirSync(join(folder, 'places', 'line'));

const mergeNote = (pid) => writeFileSync(join(folder, 'suite.lock'), `${JSON.stringify({ pid, front: true, began: Date.now() / 1000 })}\n`);

describe('reading whether a merge is being tested', () => {
  const now = 2_000_000_000_000;
  const at = now / 1000;
  const front = { pid: 42, front: true, began: at - 5 };
  const alive = (pid) => pid === 42;
  const read = (first) => mergeBeingTested({ first, now, alive });

  it.each([
    ['a front run in the first file', 'suite', front, true],
    ['a front run in the second file', 'suite.2', front, true],
    ['since where began is missing', 'suite', { pid: 42, front: true, since: at - 5 }, true],
    ['one that began a moment from now', 'suite', { ...front, began: at + 30 }, true],
    ['no front mark', 'suite', { pid: 42, began: at - 5 }, false],
    ['a front mark that is not true', 'suite', { ...front, front: 'yes' }, false],
    ['a process that is gone', 'suite', { ...front, pid: 43 }, false],
    ['one 3601 s old', 'suite', { ...front, began: at - 3601 }, false],
    ['one with no time', 'suite', { pid: 42, front: true }, false],
    ['a pid that is not a whole number', 'suite', { ...front, pid: 42.5 }, false],
    ['a pid that is text', 'suite', { ...front, pid: '42' }, false],
    ['broken JSON', 'suite', '{"pid": 42, "front"', false],
    ['an empty file', 'suite', '', false],
    ['nothing but null', 'suite', 'null', false],
  ])('%s', (_, file, line, expected) => {
    const path = join(folder, file);
    const text = typeof line === 'string' ? line : `${JSON.stringify(line)}\n`;
    writeFileSync(path, text);
    const before = statSync(path).mtimeMs;
    expect(read(join(folder, 'suite'))).toBe(expected);
    expect(readFileSync(path, 'utf8')).toBe(text);
    expect(statSync(path).mtimeMs).toBe(before);
  });

  it('is no with no file and with no folder, and makes neither', () => {
    expect(read(join(folder, 'suite'))).toBe(false);
    expect(read(join(folder, 'none', 'suite'))).toBe(false);
    expect(readdirSync(folder)).toEqual([]);
  });

  it('reads the path the environment names', () => {
    const before = process.env.DARK_ARMY_SUITE_LOCK;
    process.env.DARK_ARMY_SUITE_LOCK = join(folder, 'elsewhere');
    try {
      writeFileSync(join(folder, 'elsewhere'), JSON.stringify(front));
      expect(mergeBeingTested({ now, alive })).toBe(true);
    } finally {
      if (before === undefined) delete process.env.DARK_ARMY_SUITE_LOCK;
      else process.env.DARK_ARMY_SUITE_LOCK = before;
    }
  });

  it('says why a play waits', () => {
    expect(waitingReason({ running: 6, ahead: 3, merge: false })).toBe('6 of 6 plays running on this Mac, 3 ahead in line');
    expect(waitingReason({ running: 4, ahead: 0, merge: true })).toBe('4 plays running, 3 allowed while Dark Army tests a merge, 0 ahead in line');
    expect([duration(40_000), duration(120_000), duration(200_000), duration(3_600_000)]).toEqual(['40 s', '2 min', '3 min 20 s', '60 min']);
  });
});

describe('processes sharing the places', { timeout: 5 * LIMIT_MS }, () => {
  it('two runs of eight never have more than six at once, and all sixteen are played', async () => {
    const all = ['a', 'b'].flatMap((run) => Array.from({ length: 8 }, (_, i) => standIn(`${run}${i}`, 300)));
    expect(await Promise.all(all.map((one) => one.ended))).toEqual(all.map(() => 0));
    let now = 0;
    let most = 0;
    for (const [word] of events()) most = Math.max(most, (now += word === 'start' ? 1 : -1));
    expect(most).toBeLessThanOrEqual(6);
    expect(new Set(events().filter(([word]) => word === 'start').map(([, name]) => name)).size).toBe(16);
  });

  it('they start in the order they joined', async () => {
    const held = await holders(6);
    const queue = [];
    for (let i = 0; i < 4; i++) {
      const one = standIn(`queued-${i}`);
      await one.says(new RegExp(`waiting for a place: 6 of 6 plays running on this Mac, ${i} ahead in line`));
      queue.push(one);
    }
    for (let i = 0; i < queue.length; i++) {
      await release(held[i]);
      await starts(queue[i]);
      expect(queue.slice(i + 1).some(hasStarted)).toBe(false);
    }
    expect(queue[0].output).toMatch(/got a place after \d/);
  });

  it('a killed holder gives its place back', async () => {
    const held = await holders(6);
    const next = standIn('next');
    await next.says(/waiting for a place/);
    held[0].child.kill('SIGKILL');
    await starts(next);
  });

  it('a killed waiter does not block the line', async () => {
    const held = await holders(6);
    const first = standIn('first');
    await first.says(/0 ahead in line/);
    const second = standIn('second');
    await second.says(/1 ahead in line/);
    first.child.kill('SIGKILL');
    await first.ended;
    await release(held[0]);
    await starts(second);
    expect(waitingInLine()).toEqual([]);
  });

  it('a merge line drops it to three: none is stopped and the next starts only at two running', async () => {
    const held = await holders(6);
    mergeNote(process.pid);
    const next = standIn('next');
    const allowed = (count) => new RegExp(`: ${count} plays running, 3 allowed while Dark Army tests a merge, 0 ahead in line`);
    await next.says(allowed(6));
    expect(held.some((one) => one.done)).toBe(false);
    for (let i = 0; i < 3; i++) {
      await release(held[i]);
      await next.says(allowed(5 - i));
    }
    expect(hasStarted(next)).toBe(false);
    expect(held.slice(3).some((one) => one.done)).toBe(false);
    await release(held[3]);
    await starts(next);
  });

  it('a merge line of a dead process is ignored', async () => {
    const gone = spawn(process.execPath, ['-e', '']);
    await new Promise((resolve) => gone.once('close', resolve));
    mergeNote(gone.pid);
    await holders(6);
  });

  it('no Dark Army folder means six', async () => {
    const home = { HOME: folder, DARK_ARMY_SUITE_LOCK: '' };
    await holders(6, home);
    await standIn('seventh', 'told', home).says(/6 of 6 plays running/);
    expect(existsSync(join(folder, '.dark-army'))).toBe(false);
  });

  it('a folder that cannot be used plays anyway and says so in one line', async () => {
    writeFileSync(join(folder, 'places'), 'a file where the folder should be');
    const one = standIn('alone', 0);
    expect(await one.ended).toBe(0);
    expect(one.output.match(/play places cannot be used \(.+\): this run keeps only its own limit/g)).toHaveLength(1);
    expect(one.output).toMatch(/^start alone/m);
  });

  it('a stray file in the line is left alone and the limit holds', async () => {
    const stray = join(folder, 'places', 'line', '.DS_Store');
    mkdirSync(join(folder, 'places', 'line'), { recursive: true });
    writeFileSync(stray, Buffer.from([0, 0, 0, 1, 66, 117, 100, 49, 0, 0, 16, 0]));
    await holders(6);
    const seventh = standIn('seventh');
    await seventh.says(/waiting for a place: 6 of 6 plays running/);
    expect(seventh.output).not.toContain('cannot be used');
    expect(readFileSync(stray)).toHaveLength(12);
  });

  it('the longest wait ends as not played, with the stand-in never started', async () => {
    await holders(6);
    const late = standIn('late', 0, { MODEL_TRAINS_PLAY_WAIT: '1' });
    expect(await late.ended).toBe(75);
    expect(late.output).toContain('not played: no place came free in 1 s. This is not a failed script');
    expect(hasStarted(late)).toBe(false);
    expect(waitingInLine()).toEqual([]);
  });

  it('a waiter whose parent goes leaves the line', async () => {
    await holders(6);
    const orphan = standIn('orphan', 0, {}, ['pipe', 'pipe', 'pipe', 'ipc']);
    await orphan.says(/waiting for a place/);
    orphan.child.disconnect();
    expect(await orphan.ended).toBe(75);
    expect(orphan.output).toContain('not played: left the line');
    expect(waitingInLine()).toEqual([]);
  });

  it('the real command waits, is not played and opens no browser while every place is taken', async () => {
    await holders(6);
    const play = running([COMMAND, 'first-picture', '--no-build'], {
      MODEL_TRAINS_PLAY_WAIT: '1',
      // Opening a browser would fail, and exit 1.
      CHROME_PATH: join(folder, 'no-chrome'),
    });
    expect(await play.ended).toBe(75);
    expect(play.output).toContain('waiting for a place: 6 of 6 plays running on this Mac');
    expect(play.output).toContain('not played: first-picture at 1280x720 and 1440x900');
    expect(play.output).not.toContain('Chrome');
  });
});

it('the places folder holds empty files and no journal', async () => {
  const one = standIn('one');
  await starts(one);
  const names = readdirSync(join(folder, 'places')).sort();
  expect(names).toEqual(['line', 'place-1', 'place-2', 'place-3', 'place-4', 'place-5', 'place-6', 'turn']);
  for (const name of names.slice(1)) expect(statSync(join(folder, 'places', name)).size).toBe(0);
  await release(one);
}, LIMIT_MS);
