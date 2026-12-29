import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { passedLastNight } from '../play/long-plays.mjs';
import { codeHash } from '../play/passes.mjs';
import { claim, nightOf, playNight, plist, readPlays, timetableIsOld } from './nightly.mjs';

let base, repo, folder, told;
const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' }).trim();

/** A stand-in for `scripts/play/run.mjs`, committed on main of a small repository. */
function commit(message, script) {
  writeFileSync(join(repo, 'scripts', 'play', 'run.mjs'), `import { appendFileSync } from 'node:fs';
const words = process.argv.slice(2); const alone = words.includes('--no-build');
appendFileSync(${JSON.stringify(join(base, 'words.log'))}, words.join(' ') + '\\n');\n${script}\n`);
  git('add', '.');
  git('commit', '--allow-empty', '-qm', message);
  return git('rev-parse', 'HEAD');
}
const GREEN = `console.log('ok     towns at 1280x720 (3 s)');`;
const RED = `console.log('FAILED towns at 1280x720 (3 s)'); if (!alone) console.log('ok     cheer at 1280x720 (3 s)'); process.exitCode = 1;`;
const at = (day, hour = 4) => new Date(2027, 0, day, hour);
const night = (now, more = {}) => playNight({ repo, folder, now, tell: (title, text) => told.push(text), print: () => {}, ...more });
const state = () => JSON.parse(readFileSync(join(folder, 'state.json'), 'utf8'));
const trees = () => readdirSync(folder).filter((name) => name.startsWith('tree-'));

beforeEach(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'nightly-')));
  repo = join(base, 'repo');
  folder = join(base, 'records');
  told = [];
  mkdirSync(join(repo, 'scripts', 'play'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
});
afterEach(() => rmSync(base, { recursive: true, force: true, maxRetries: 5 }));

describe('which night it is', () => {
  it('begins at 03:30', () => {
    expect(nightOf(new Date(2027, 0, 5, 3, 29))).toBe('2027-01-04');
    expect(nightOf(new Date(2027, 0, 5, 3, 30))).toBe('2027-01-05');
    expect(nightOf(new Date(2027, 0, 5, 23, 0))).toBe('2027-01-05');
    expect(nightOf(new Date(2027, 0, 1, 1, 0))).toBe('2026-12-31');
  });
});

it('reads the verdicts and not the logs printed after them', () => {
  expect(readPlays('ok     towns at 1280x720 (3 s)\nFAILED 04-record at 1440x900 (9 s, waited 2 s)\nNOT PLAYED cheer at 1280x720 (not started)\n\n--- 04-record at 1440x900, all of it in x')).toEqual([
    { verdict: 'ok', name: 'towns', size: '1280x720' },
    { verdict: 'FAILED', name: '04-record', size: '1440x900' },
    { verdict: 'NOT PLAYED', name: 'cheer', size: '1280x720' },
  ]);
});

// They start git, tar and node: a busy Mac needs far more than the usual five seconds.
describe('a night', { timeout: 60_000 }, () => {
  it('plays main once, late too, and not again until main moves', async () => {
    const first = commit('one', GREEN);
    writeFileSync(join(repo, 'scripts', 'play', 'run.mjs'), 'process.exit(1)'); // The checkout's own edits are not played.
    expect(await night(at(5, 14))).toMatchObject({ status: 'green', commit: first, passed: 1 });
    expect(await night(at(5, 20))).toMatchObject({ status: 'skipped', reason: expect.stringContaining('is done') });
    expect(await night(at(6))).toMatchObject({ status: 'skipped', reason: expect.stringContaining('was green') });
    commit('two', GREEN);
    expect(await night(at(7))).toMatchObject({ status: 'green' });
    expect(told).toEqual([]);
    expect(trees()).toEqual([]);
    expect(existsSync(join(folder, 'running.pid'))).toBe(false);
  });

  it('names what broke and what was merged since the last green night, and clears it once green', async () => {
    commit('good', GREEN);
    await night(at(5));
    commit('faster trains', RED);
    commit('new signs', RED);
    expect(await night(at(6))).toMatchObject({ status: 'red', failed: ['towns at 1280x720'], passed: 1 });
    const page = readFileSync(join(folder, 'broken.md'), 'utf8');
    expect(page).toMatch(/- towns at 1280x720/);
    expect(page).toMatch(/faster trains/);
    expect(page).toMatch(/new signs/);
    expect(page).not.toMatch(/ good/);
    expect(told).toEqual(['Broken on main: towns at 1280x720']);
    expect(claim(folder, 'card one')).toMatchObject({ taken: true });
    expect(claim(folder, 'card two')).toMatchObject({ taken: false, words: expect.stringContaining('card one') });
    commit('repair', GREEN);
    expect(await night(at(7))).toMatchObject({ status: 'green' });
    expect(existsSync(join(folder, 'broken.md'))).toBe(false);
    expect(claim(folder, 'card two')).toMatchObject({ taken: false, words: 'nothing is broken' });
  });

  it('does not call a play broken that passes alone', async () => {
    commit('one', `console.log((alone ? 'ok     ' : 'FAILED ') + 'towns at 1280x720 (3 s)'); process.exitCode = alone ? 0 : 1;`);
    expect(await night(at(5))).toMatchObject({ status: 'green', failed: [], passedAlone: ['towns at 1280x720'] });
  });

  it('is broken when the play command itself fails', async () => {
    commit('one', `throw new Error('no build');`);
    expect(await night(at(5))).toMatchObject({ status: 'red', plays: 0 });
    expect(readFileSync(join(folder, 'broken.md'), 'utf8')).toMatch(/play command itself failed/);
  });

  it('is unfinished, not green, when a play found no place', async () => {
    commit('one', `console.log('NOT PLAYED towns at 1280x720 (not started)'); process.exitCode = 75;`);
    expect(await night(at(5))).toMatchObject({ status: 'unfinished' });
    expect(state().green).toBeUndefined();
    expect(told).toHaveLength(1);
  });

  it('stops at its time limit and leaves nothing running', async () => {
    const pidFile = join(base, 'browser.pid');
    commit('one', `const { spawn } = await import('node:child_process'); const { writeFileSync } = await import('node:fs');
      writeFileSync(${JSON.stringify(pidFile)}, String(spawn('sleep', ['600'], { stdio: 'ignore' }).pid)); setInterval(() => {}, 1000);`);
    expect(await night(at(5), { limitMs: 5000 })).toMatchObject({ status: 'unfinished', reason: expect.stringContaining('time limit') });
    const left = spawnSync('ps', ['-p', readFileSync(pidFile, 'utf8'), '-o', 'stat='], { encoding: 'utf8' }).stdout.trim();
    expect(left === '' || left.startsWith('Z')).toBe(true);
    expect(trees()).toEqual([]);
  });

  it('never runs beside another, and takes over from a dead one', async () => {
    commit('one', GREEN);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'running.pid'), String(process.pid));
    expect(await night(at(5))).toMatchObject({ status: 'skipped', reason: 'a run is going already' });
    writeFileSync(join(folder, 'running.pid'), '99999999');
    expect(await night(at(5))).toMatchObject({ status: 'green' });
  });

  /** Play scripts for the night to find, committed with the next `commit`. */
  const scripts = (...names) => {
    for (const name of names) writeFileSync(join(repo, 'scripts', 'play', `${name}.mjs`), 'export default async () => {};\n');
  };
  /** A stand-in run that answers for the named scripts alone, at both sizes. */
  const answers = (ok, failed = []) => `for (const size of ['1280x720', '1440x900']) {
    for (const name of ${JSON.stringify(ok)}) if (words.includes(name)) console.log('ok     ' + name + ' at ' + size + ' (3 s)');
    for (const name of ${JSON.stringify(failed)}) if (words.includes(name)) { console.log('FAILED ' + name + ' at ' + size + ' (3 s)'); process.exitCode = 1; }
  }`;
  const asked = () => readFileSync(join(base, 'words.log'), 'utf8').trim().split('\n').at(-1);
  const page = (name) => readFileSync(join(folder, name), 'utf8');

  it('names what it did not reach, and asks for those first the next night', async () => {
    scripts('cheer', 'fumble', 'fumble-long', 'towns');
    commit('one', answers(['fumble-long', 'cheer']));
    const left = ['towns at 1280x720', 'towns at 1440x900'];
    expect(await night(at(5))).toMatchObject({ status: 'unfinished', unplayed: left });
    expect(asked()).toBe('all fumble-long cheer towns --jobs 3');
    expect(page('unplayed.md')).toContain('night of 2027-01-05');
    expect(page('unplayed.md')).toContain('- towns at 1440x900');
    expect(page('unplayed.md')).not.toContain('- cheer');
    expect(page('unplayed.md')).toMatch(/plays these first/);
    expect(told).toEqual(['Not finished: 2 plays gave no verdict; 2 plays not checked']);

    commit('two', answers(['fumble-long', 'towns', 'cheer']));
    expect(await night(at(6))).toMatchObject({ status: 'green', unplayed: [] });
    expect(asked()).toBe('all fumble-long towns cheer --jobs 3');
    expect(existsSync(join(folder, 'unplayed.md'))).toBe(false);
  });

  it('leaves the whole list behind when it is cut off', async () => {
    scripts('cheer', 'towns');
    const seen = join(base, 'seen.md');
    commit('one', `const { copyFileSync } = await import('node:fs'); copyFileSync(${JSON.stringify(join(folder, 'unplayed.md'))}, ${JSON.stringify(seen)}); setInterval(() => {}, 1000);`);
    expect(await night(at(5), { limitMs: 5000 })).toMatchObject({ status: 'unfinished' });
    for (const play of ['cheer at 1280x720', 'cheer at 1440x900', 'towns at 1280x720', 'towns at 1440x900']) {
      expect(readFileSync(seen, 'utf8')).toContain(`- ${play}`);
      expect(page('unplayed.md')).toContain(`- ${play}`);
    }
  });

  it('keeps a broken play on the page until it passes, reached or not', async () => {
    scripts('cheer', 'towns');
    commit('one', answers(['cheer'], ['towns']));
    await night(at(5));
    expect(page('broken.md')).toMatch(/- towns at 1280x720/);
    expect(page('broken.md')).toMatch(/--size <the size on this page>/);

    commit('two', answers([], ['cheer']));
    expect(await night(at(6))).toMatchObject({ status: 'red' });
    expect(page('broken.md')).toContain('- cheer at 1280x720');
    expect(page('broken.md')).toContain('- towns at 1280x720, broken since the night of 2027-01-05, not played this night');

    commit('three', answers(['cheer']));
    expect(await night(at(7))).toMatchObject({ status: 'unfinished' });
    expect(page('broken.md')).toContain('towns');

    commit('four', answers(['towns']));
    expect(await night(at(8))).toMatchObject({ status: 'unfinished' });
    expect(existsSync(join(folder, 'broken.md'))).toBe(false);
    expect(state().plays['towns at 1280x720']).toMatchObject({ passed: '2027-01-08' });
    expect(state().plays['towns at 1280x720']).not.toHaveProperty('broken');
  });

  /** A record and page as the code before plays were kept left them, after a night that broke `towns`. */
  const oldRed = () => {
    mkdirSync(folder, { recursive: true });
    const failed = ['towns at 1280x720 (not played again alone)', 'towns at 1440x900'];
    writeFileSync(join(folder, 'state.json'), JSON.stringify({ night: '2027-01-04', last: { night: '2027-01-04', status: 'red', failed } }));
    writeFileSync(join(folder, 'broken.md'), 'old page: towns\n');
  };

  it('keeps what an old record listed as broken until it passes', async () => {
    oldRed();
    scripts('cheer', 'towns');
    commit('one', answers(['cheer']));
    expect(await night(at(5))).toMatchObject({ status: 'unfinished' });
    expect(page('broken.md')).toContain('towns');
    expect(state().plays['towns at 1280x720']).toEqual({ broken: '2027-01-04' });

    commit('two', answers(['towns']));
    expect(await night(at(6))).toMatchObject({ status: 'unfinished' });
    expect(existsSync(join(folder, 'broken.md'))).toBe(false);
  });

  it('carries an old record\'s broken play onto a new red page', async () => {
    oldRed();
    scripts('cheer', 'towns');
    commit('one', answers([], ['cheer']));
    await night(at(5));
    for (const size of ['1280x720', '1440x900']) {
      expect(page('broken.md')).toContain(`- towns at ${size}, broken since the night of 2027-01-04, not played this night`);
    }
  });

  /** An old record and its page, listing `name` broken since the night of the 3rd. */
  const oldPage = (name, last) => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'state.json'), JSON.stringify({ night: '2027-01-04', last }));
    writeFileSync(join(folder, 'broken.md'), `# A play is broken on main (night of 2027-01-03)\n\n## What failed\n\n- ${name} at 1280x720\n- ${name} at 1440x900 (not played again alone)\n`);
  };

  it('keeps a broken short play on the page until its long form passes', async () => {
    oldPage('fumble', { night: '2027-01-03', status: 'red', failed: ['fumble at 1280x720', 'fumble at 1440x900'] });
    scripts('cheer', 'fumble', 'fumble-long');
    commit('one', answers(['cheer']));
    expect(await night(at(5))).toMatchObject({ status: 'unfinished' });
    expect(page('broken.md')).toContain('fumble at 1280x720');

    commit('two', answers([], ['cheer']));
    await night(at(6));
    for (const size of ['1280x720', '1440x900']) {
      expect(page('broken.md')).toContain(`- fumble-long at ${size}, broken since the night of 2027-01-03, not played this night`);
    }

    commit('three', answers(['fumble-long', 'cheer']));
    expect(await night(at(7))).toMatchObject({ status: 'green' });
    expect(existsSync(join(folder, 'broken.md'))).toBe(false);
  });

  it('takes what an old page lists when an unfinished night followed the red one', async () => {
    oldPage('towns', { night: '2027-01-04', status: 'unfinished', failed: [] });
    scripts('cheer', 'towns');
    commit('one', answers([], ['cheer']));
    await night(at(5));
    for (const size of ['1280x720', '1440x900']) {
      expect(page('broken.md')).toContain(`- towns at ${size}, broken since the night of 2027-01-03, not played this night`);
    }
  });

  it('keeps the play code a Review & merge compares with', async () => {
    // With a lockfile the night installs first: a stand-in that does nothing, ahead of the real one.
    const bin = join(base, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'pnpm'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    vi.stubEnv('PATH', `${bin}${delimiter}${process.env.PATH}`);
    scripts('fumble-long');
    writeFileSync(join(repo, 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n");
    commit('one', answers(['fumble-long']));
    await night(at(5));
    expect(passedLastNight({ plays: state().plays, name: 'fumble-long', code: codeHash(repo, 'fumble-long'), now: at(5, 14) })).toBe(true);
    vi.unstubAllEnvs();
  });

  it('counts every play as passed on a night with nothing new', async () => {
    scripts('cheer');
    commit('one', answers(['cheer']));
    await night(at(5));
    expect(await night(at(6))).toMatchObject({ status: 'skipped' });
    expect(state().plays['cheer at 1440x900'].passed).toBe('2027-01-06');
  });

  it('reads a record from before plays were kept, keeps what it does not know, and drops a script that is gone', async () => {
    scripts('cheer');
    commit('one', answers(['cheer']));
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'state.json'), JSON.stringify({ night: '2027-01-01', later: 1 }));
    expect(await night(at(5))).toMatchObject({ status: 'green' });
    const kept = state();
    expect(kept.later).toBe(1);
    kept.plays['gone at 1280x720'] = { passed: '2027-01-05' };
    kept.plays['cheer at 1280x720'].extra = true;
    writeFileSync(join(folder, 'state.json'), JSON.stringify(kept));
    commit('two', answers(['cheer']));
    await night(at(6));
    expect(state().plays['gone at 1280x720']).toBeUndefined();
    expect(state().plays['cheer at 1280x720'].extra).toBe(true);
  });

  it('keeps a trial of named scripts out of the record', async () => {
    commit('one', RED);
    expect(await night(at(5), { byHand: true, only: ['towns'] })).toMatchObject({ status: 'red' });
    expect(existsSync(join(folder, 'state.json'))).toBe(false);
    expect(existsSync(join(folder, 'broken.md'))).toBe(false);
    expect(existsSync(join(folder, 'unplayed.md'))).toBe(false);
    expect(told).toEqual([]);
  });
});

it('fills the LaunchAgent in', () => {
  const text = plist({ script: '/a & b/nightly.mjs', folder: '/records', path: '/bin' });
  expect(text).toContain('<string>/a &amp; b/nightly.mjs</string>');
  expect(text).not.toMatch(/@[A-Z]+@/);
});

it('knows an old timetable by everything but its PATH', () => {
  const wanted = plist({ script: '/a/nightly.mjs', folder: '/records', path: '/bin' });
  expect(wanted).not.toMatch(/<key>(Nice|LowPriorityIO)<\/key>/);
  expect(timetableIsOld(plist({ script: '/a/nightly.mjs', folder: '/records', path: '/opt/bin:/bin' }), wanted)).toBe(false);
  expect(timetableIsOld(wanted.replace('<key>ExitTimeOut</key>', '<key>Nice</key><integer>10</integer>\n  <key>ExitTimeOut</key>'), wanted)).toBe(true);
});
