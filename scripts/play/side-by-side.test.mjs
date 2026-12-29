import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { playAll } from './side-by-side.mjs';

const STAND_IN = fileURLToPath(new URL('./places-stand-in.mjs', import.meta.url));
const LIMIT_MS = 60_000;
const SIZES = ['1280x720', '1440x900'];

let folder;
let children;
let lines;
let started;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'side-by-side-'));
  children = [];
  lines = [];
  started = [];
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

function standIn(args, extra, stdio) {
  const env = {
    ...process.env,
    MODEL_TRAINS_PLAY_PLACES: join(folder, 'places'),
    DARK_ARMY_SUITE_LOCK: join(folder, 'suite.lock'),
    MODEL_TRAINS_PLAY_WAIT: '300',
    STAND_IN_LOG: join(folder, 'log'),
    STAND_IN_LOOK_MS: '30',
    ...extra,
  };
  const child = spawn(process.execPath, [STAND_IN, ...args], { env, stdio });
  children.push({ child, ended: new Promise((resolve) => child.once('close', resolve)) });
  return child;
}

/** Six plays of somebody else's, holding every place until their input is closed. */
async function fillThePlaces() {
  return Promise.all(
    Array.from({ length: 6 }, async (_, i) => {
      const child = standIn([`other-${i}`, 'told'], {}, ['pipe', 'pipe', 'inherit']);
      await new Promise((resolve) => child.stdout.once('data', resolve));
      return child;
    }),
  );
}

/** A whole run of `names` at both sizes. A name starting `fail` exits 1, one starting `gone` exits 75. */
function run(names, { jobs = 6, hold = 0, env = {}, sayMs, sizes = SIZES, start, skipped } = {}) {
  return playAll({
    plays: names.flatMap((name) => sizes.map((size) => ({ name, size }))),
    skipped,
    jobs,
    logs: join(folder, 'logs'),
    sayMs,
    print: (line) => lines.push(line),
    start: (name, size) => {
      started.push(`${name} at ${size}`);
      const code = name.startsWith('fail') ? '1' : name.startsWith('gone') ? '75' : '0';
      return start?.(name, size) ?? standIn([`${name}-${size}`, String(hold), code], env, ['ignore', 'pipe', 'pipe', 'ipc']);
    },
  });
}

const output = () => lines.join('\n');

describe('a whole run', { timeout: 5 * LIMIT_MS }, () => {
  it('plays each script once at each size, and ends as before when all pass', async () => {
    writeFileSync(join(folder, 'log'), '');
    expect(await run(['a', 'b', 'c', 'd'])).toBe(0);
    const names = ['a', 'b', 'c', 'd'].flatMap((name) => SIZES.map((size) => `${name}-${size}`));
    const played = readFileSync(join(folder, 'log'), 'utf8').match(/^start \S+/gm).map((line) => line.slice('start '.length));
    expect(played.sort()).toEqual(names.sort());
    expect(readdirSync(join(folder, 'logs')).sort()).toEqual(names.map((name) => `${name}.log`).sort());
    expect(lines.filter((line) => line.startsWith('ok     '))).toHaveLength(8);
    // On a loaded Mac a play may queue a moment behind one that joined just before it, which is then said.
    expect(lines.at(-1)).toMatch(/^\n8 of 8 passed in \d+ s, 6 at a time(, longest wait \d+ s)?$/);
  });

  it('says once that plays are waiting, again only after a while, and leaves the wait out of the seconds', async () => {
    const others = await fillThePlaces();
    // Long beside the time a stand-in takes to release and exit, even on a loaded Mac.
    const sayMs = 5000;
    const times = [];
    const ran = playAll({
      plays: ['a', 'b'].map((name) => ({ name, size: SIZES[0] })),
      jobs: 6,
      logs: join(folder, 'logs'),
      sayMs,
      print: (line) => {
        lines.push(line);
        if (line.startsWith('waiting:')) times.push(Date.now());
        // Freed only after the second line, so the wait is longer than `sayMs`.
        if (times.length === 2) for (const other of others) other.stdin.end();
      },
      start: (name) => standIn([name, '0'], {}, ['ignore', 'pipe', 'pipe', 'ipc']),
    });
    expect(await ran).toBe(0);
    expect(lines[0]).toMatch(/^waiting: [12] plays? of this run ha(s|ve) no place yet; 6 of 6 plays running on this Mac, \d ahead in line$/);
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(sayMs - 5);
    const passed = lines.filter((line) => line.startsWith('ok'));
    expect(passed).toHaveLength(2);
    for (const line of passed) {
      expect(line).toMatch(/\(\d+ s, waited \d+ s\)$/);
      const [, seconds, waited] = line.match(/\((\d+) s, waited (\d+) s\)$/).map(Number);
      expect(waited).toBeGreaterThanOrEqual(sayMs / 1000);
      // The stand-in holds its place for no time, so any wait counted as playing shows here.
      expect(seconds).toBeLessThan(waited / 2);
    }
    expect(lines.at(-1)).toMatch(/^\n2 of 2 passed in \d+ s, 6 at a time, longest wait \d+ s$/);
  });

  it('exits 1 for a failure, even beside a play not played, and shows its output', async () => {
    expect(await run(['fail', 'gone'], { jobs: 1, sizes: [SIZES[0]] })).toBe(1);
    expect(output()).toMatch(/^FAILED fail at 1280x720/m);
    expect(output()).toMatch(/^NOT PLAYED gone at 1280x720/m);
    expect(output()).toContain('--- fail at 1280x720, all of it in ');
    expect(output()).not.toContain('--- gone');
    expect(lines.at(-1)).toMatch(/^\n0 of 2 passed, 1 not played, in \d+ s, 1 at a time(, longest wait \d+ s)?$/);
  });

  it('exits 75 when plays were only not played, and starts no more after one gives up', async () => {
    await fillThePlaces();
    expect(await run(['a', 'b', 'c', 'd'], { jobs: 2, env: { MODEL_TRAINS_PLAY_WAIT: '1' } })).toBe(75);
    expect(started).toHaveLength(2);
    expect(lines.filter((line) => /^NOT PLAYED .* \(waited \d+ s\)$/.test(line))).toHaveLength(2);
    expect(lines.filter((line) => /^NOT PLAYED .* \(not started\)$/.test(line))).toHaveLength(6);
    expect(output()).not.toContain('FAILED');
    expect(lines.at(-1)).toMatch(/^\n0 of 8 passed, 8 not played, in \d+ s, 2 at a time, longest wait \d+ s$/);
  });

  it('lists a play killed while it waited as not played', async () => {
    await fillThePlaces();
    const code = await run(['a'], {
      sizes: [SIZES[0]],
      start: (name) => {
        const child = standIn([name, '0'], {}, ['ignore', 'pipe', 'pipe', 'ipc']);
        child.once('message', () => child.kill('SIGKILL'));
        return child;
      },
    });
    expect(code).toBe(75);
    expect(output()).toMatch(/^NOT PLAYED a at 1280x720/m);
  });

  it('says once that the places cannot be used, and plays everything', async () => {
    writeFileSync(join(folder, 'places'), 'a file where the folder should be');
    expect(await run(['a', 'b'])).toBe(0);
    expect(lines.filter((line) => line.startsWith('play places cannot be used'))).toHaveLength(1);
    expect(lines.at(-1)).toMatch(/^\n4 of 4 passed/);
  });

  const earlier = (name, size = SIZES[0]) => ({ name, size, passedAt: new Date(2026, 11, 27, 14, 2).toISOString(), folder: 'card-7931dab8' });

  it('lists some skipped plays before any starts and counts them apart', async () => {
    const before = [];
    expect(await run(['a'], { skipped: [earlier('towns'), earlier('towns', SIZES[1])], start: () => void before.push(output()) })).toBe(0);
    expect(lines.slice(0, 2)).toEqual([
      'skipped towns at 1280x720 (passed on the same code 27 Dec 14:02 in card-7931dab8)',
      'skipped towns at 1440x900 (passed on the same code 27 Dec 14:02 in card-7931dab8)',
    ]);
    expect(before[0]).toContain('skipped towns at 1440x900');
    expect(started).toEqual(['a at 1280x720', 'a at 1440x900']);
    expect(lines.at(-1)).toMatch(/^\n2 of 2 passed, 2 skipped \(passed earlier on the same code\), in \d+ s, 6 at a time(, longest wait \d+ s)?$/);
  });

  it('plays nothing when everything is skipped', async () => {
    expect(await run([], { skipped: [earlier('towns'), earlier('cheer')] })).toBe(0);
    expect(started).toEqual([]);
    expect(lines).toHaveLength(3);
    expect(lines.at(-1)).toBe('\nnothing played, 2 skipped (passed earlier on the same code)');
  });

  it('exits 1 for a failure beside a skipped play', async () => {
    expect(await run(['fail'], { sizes: [SIZES[0]], skipped: [earlier('towns')] })).toBe(1);
    expect(lines.at(-1)).toMatch(/^\n0 of 1 passed, 1 skipped \(passed earlier on the same code\), in \d+ s/);
  });

  it('exits 75 for a play not played beside a skipped one', async () => {
    expect(await run(['a', 'gone'], { jobs: 1, sizes: [SIZES[0]], skipped: [earlier('towns')] })).toBe(75);
    expect(lines.at(-1)).toMatch(/^\n1 of 2 passed, 1 not played, 1 skipped \(passed earlier on the same code\), in \d+ s/);
  });

  it('shows once that passes cannot be kept, though each play said it into its log', async () => {
    const line = 'play passes cannot be kept (EEXIST: a file stands there)';
    const start = () => {
      const child = spawn(process.execPath, ['-e', `console.log(${JSON.stringify(line)})`], { stdio: ['ignore', 'pipe', 'pipe'] });
      children.push({ child, ended: new Promise((resolve) => child.once('close', resolve)) });
      return child;
    };
    expect(await run(['a', 'b'], { start })).toBe(0);
    expect(lines.filter((said) => said === line)).toHaveLength(1);
    expect(lines.filter((said) => said.startsWith('ok     '))).toHaveLength(4);
    expect(lines).toHaveLength(6);
  });

  it('keeps to the number at a time it was given', async () => {
    writeFileSync(join(folder, 'log'), '');
    expect(await run(['a', 'b'], { jobs: 2, hold: 200 })).toBe(0);
    let now = 0;
    let most = 0;
    for (const line of readFileSync(join(folder, 'log'), 'utf8').trim().split('\n')) most = Math.max(most, (now += line.startsWith('start') ? 1 : -1));
    expect(most).toBeLessThanOrEqual(2);
  });
});
