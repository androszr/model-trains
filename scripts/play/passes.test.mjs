import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { codeHash, isPlayScript, passedBefore, playKey, watchPlay } from './passes.mjs';

const DAY = new Date(2026, 11, 27, 14, 2);
const PLAY = [{ name: 'towns', size: '1280x720' }];

let folder;
let root;
let passes;
let chrome;

const write = (path, text) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};

const browser = (version) => {
  write(chrome, `#!/bin/sh\necho "${version}"\n`);
  chmodSync(chrome, 0o755);
};

/** A made-up checkout: a built site, two plays, a helper, its test and a lockfile. */
function checkout(path) {
  write(join(path, 'build/play/site/index.html'), '<canvas></canvas>');
  write(join(path, 'build/play/site/assets/game.js'), 'run();');
  write(join(path, 'scripts/play/towns.mjs'), 'export default async function towns() {}\n');
  write(join(path, 'scripts/play/cheer.mjs'), 'export default async function cheer() {}\n');
  write(join(path, 'scripts/play/chrome.mjs'), 'export const open = 1;\n');
  write(join(path, 'scripts/play/chrome.test.mjs'), '// a test\n');
  write(join(path, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n');
  return path;
}

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'play-passes-'));
  root = checkout(join(folder, 'card-one'));
  passes = join(folder, 'passes');
  chrome = join(folder, 'chrome');
  browser('Chrome 1');
});

afterEach(() => rmSync(folder, { recursive: true, force: true }));

const watch = (extra = {}) => watchPlay({ root, script: 'towns', size: '1280x720', chrome, passes, now: () => DAY, ...extra });
const before = (extra = {}) => passedBefore({ root, plays: PLAY, chrome, passes, now: DAY, ...extra });
const pass = (extra) => watch(extra).passed();
const kept = () => (existsSync(passes) ? readdirSync(passes) : []);

describe('keeping passes', () => {
  it('the same play is skipped', () => {
    expect(before()).toEqual([]);
    pass();
    expect(before()).toEqual([{ name: 'towns', size: '1280x720', passedAt: DAY.toISOString(), folder: 'card-one' }]);
  });

  it('a play in a look named with --look neither passes nor fails the game as it opens', () => {
    pass({ look: 'laptop' });
    expect(before()).toEqual([]);
    pass();
    watch({ look: 'full' }).failed();
    expect(before()).toHaveLength(1);
  });

  it('two folders with the same bytes share a pass', () => {
    pass();
    expect(before({ root: checkout(join(folder, 'card-two')) })).toMatchObject([{ folder: 'card-one' }]);
  });

  it.each([
    ['one byte of the site', () => write(join(root, 'build/play/site/assets/game.js'), 'run():')],
    ["a site file's name", () => {
      rmSync(join(root, 'build/play/site/assets/game.js'));
      write(join(root, 'build/play/site/assets/game2.js'), 'run();');
    }],
    ['the script', () => write(join(root, 'scripts/play/towns.mjs'), 'export default async function towns() { }\n')],
    ['a helper', () => write(join(root, 'scripts/play/chrome.mjs'), 'export const open = 2;\n')],
    ['the lockfile', () => write(join(root, 'pnpm-lock.yaml'), 'lockfileVersion: 10\n')],
    ['the size', () => ({ plays: [{ name: 'towns', size: '1440x900' }] })],
    ['the day', () => ({ now: new Date(2026, 11, 28, 0, 1) })],
    ["Chrome's version", () => browser('Chrome 2')],
  ])('is played again when %s differs', (_, change) => {
    pass();
    expect(before()).toHaveLength(1);
    expect(before(change() ?? {})).toEqual([]);
  });

  it('is played again when a --date differs', () => {
    pass({ date: '2026-12-27' });
    expect(kept()).toHaveLength(1);
    expect(before()).toEqual([]);
    const key = (date) => playKey({ root, script: 'towns', size: '1280x720', date, chrome, now: DAY }).key;
    expect(new Set([key(undefined), key('2026-12-27'), key('2026-12-28')]).size).toBe(3);
  });

  it('takes no notice of a test file or another play script', () => {
    pass();
    write(join(root, 'scripts/play/chrome.test.mjs'), '// another test\n');
    write(join(root, 'scripts/play/cheer.mjs'), 'export default async function cheer() { }\n');
    expect(before()).toHaveLength(1);
  });

  it('a failed play is never skipped', () => {
    watch().failed();
    expect(before()).toEqual([]);
    pass();
    expect(before()).toEqual([]);
  });

  it('keeps no pass when the site changed during the play', () => {
    const watched = watch();
    write(join(root, 'build/play/site/index.html'), '<canvas id="scene"></canvas>');
    watched.passed();
    expect(kept()).toEqual([]);
  });

  it('keeps no pass when the code changed after it was loaded, but keeps the failure', () => {
    const code = codeHash(root, 'towns');
    write(join(root, 'scripts/play/chrome.mjs'), 'export const open = 2;\n');
    pass({ code });
    expect(kept()).toEqual([]);
    watch({ code }).failed();
    expect(kept()).toEqual([expect.stringMatching(/\.failed$/)]);
  });

  it('keeps no pass for a named profile', () => {
    pass({ profile: 'kid' });
    expect(kept()).toEqual([]);
  });

  it('keeps no pass with no site', () => {
    rmSync(join(root, 'build'), { recursive: true });
    pass();
    watch().failed();
    expect(kept()).toEqual([]);
    expect(before()).toEqual([]);
  });

  it('keeps no pass with no Chrome', () => {
    chrome = join(folder, 'no-chrome');
    pass();
    expect(kept()).toEqual([]);
    expect(before()).toEqual([]);
  });

  it.each([
    ['broken', () => '{"script": "towns"'],
    ['old', (record) => JSON.stringify({ ...record, passedAt: new Date(DAY.getTime() - 15 * 86_400_000).toISOString() })],
    ["another script's", (record) => JSON.stringify({ ...record, script: 'cheer' })],
    ["another size's", (record) => JSON.stringify({ ...record, size: '1440x900' })],
  ])('a record that is %s is not a pass', (_, spoil) => {
    pass();
    const file = join(passes, kept()[0]);
    writeFileSync(file, spoil(JSON.parse(readFileSync(file, 'utf8'))));
    expect(before()).toEqual([]);
  });

  it('tolerates a field it does not know', () => {
    pass();
    const file = join(passes, kept()[0]);
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), later: true }));
    expect(before()).toHaveLength(1);
  });

  it('removes files older than 14 days at the next write, and no file that is not its own', () => {
    const old = join(passes, `${'a'.repeat(64)}.failed`);
    const other = join(passes, 'notes.txt');
    const long = new Date(DAY.getTime() - 15 * 86_400_000);
    for (const file of [old, other]) {
      write(file, '');
      utimesSync(file, long, long);
    }
    pass();
    expect(existsSync(old)).toBe(false);
    expect(existsSync(other)).toBe(true);
  });

  it('a folder that cannot be used says so in one line and nothing is skipped', () => {
    write(passes, 'a file where the folder should be');
    const lines = [];
    const print = (line) => lines.push(line);
    expect(() => {
      pass({ print });
      watch({ print }).failed();
    }).not.toThrow();
    expect(before({ print })).toEqual([]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^play passes cannot be kept \(.+\)$/);
  });
});

it('play scripts import no other play script, and nothing relative outside their folder', () => {
  const here = import.meta.dirname;
  const sources = readdirSync(here).filter((file) => file.endsWith('.mjs') && !file.endsWith('.test.mjs'));
  const plays = new Set(sources.filter((file) => isPlayScript(readFileSync(join(here, file), 'utf8'))));
  expect(plays.size).toBeGreaterThan(0);
  // Helpers too: what one of them brings in is as much part of a play as the helper itself.
  const wrong = sources.flatMap((file) =>
    [...readFileSync(join(here, file), 'utf8').matchAll(/(?:\bfrom\s+|\bimport\s*\(?\s*)['"](\.[^'"]*)['"]/g)]
      .map(([, path]) => path)
      .filter((path) => !/^\.\/[^/]+$/.test(path) || plays.has(path.slice(2)))
      .map((path) => `${file} imports ${path}`),
  );
  expect(wrong).toEqual([]);
});
