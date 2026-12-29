import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { noSizeRefusal, wholeRunRefusal } from './whole-run.mjs';

const known = ['cheer', 'rides', 'towns'];
const ask = (origin, names = []) => wholeRunRefusal({ names, known, env: origin ? { BOB_COMPANION_ORIGIN: origin } : {} });

describe('the whole play run', () => {
  it.each(['card-start|943b|mt-implementer', 'card-merge-fix|943b|', 'card-review|943b|', 'card-review-merge|943b|'])('is refused in a terminal opened for %s', (origin) => {
    expect(ask(origin)).toMatch(/once a night/);
    expect(ask(origin, ['towns', 'rides', 'cheer'])).toMatch(/once a night/);
  });
  it('lets a card play the scripts it names', () => {
    expect(ask('card-start|943b|', ['towns', 'rides'])).toBeNull();
    expect(ask('card-review-merge|943b|', ['towns'])).toBeNull();
  });
  it('starts for the night and for a person', () => {
    expect(ask('')).toBeNull();
    expect(ask('adhoc||')).toBeNull();
  });
  it('does not count the long form as a script a card left out', () => {
    const all = ['cheer', 'fumble', 'fumble-long'];
    const env = { BOB_COMPANION_ORIGIN: 'card-start|943b|' };
    expect(wholeRunRefusal({ names: ['cheer', 'fumble'], known: all, env })).toMatch(/once a night/);
    expect(wholeRunRefusal({ names: ['cheer', 'fumble-long'], known: all, env })).toBeNull();
  });
  it.each([[[]], [['--skip-passed']]])('is stopped by the real command before anything is built, with %j', (flags) => {
    const passes = mkdtempSync(join(tmpdir(), 'whole-run-'));
    try {
      const run = spawnSync(process.execPath, [join(import.meta.dirname, 'run.mjs'), 'all', ...flags], {
        encoding: 'utf8', env: { ...process.env, BOB_COMPANION_ORIGIN: 'card-review-merge|943b32d3|', MODEL_TRAINS_PLAY_PASSES: passes }, timeout: 20_000,
      });
      expect(run.status).toBe(1);
      expect(run.stderr).toMatch(/once a night/);
      expect(run.stdout).toBe('');
    } finally {
      rmSync(passes, { recursive: true, force: true });
    }
  });
});

describe('a play with no size', () => {
  const unsized = (origin, sizes = []) => noSizeRefusal({ sizes, env: origin ? { BOB_COMPANION_ORIGIN: origin } : {} });
  const size = { width: 1280, height: 720 };

  it('is refused in a build, naming both sizes', () => {
    expect(unsized('card-start|943b|mt-implementer')).toMatch(/1280x720.*1440x900.*not a failure/);
  });

  it.each(['card-review-merge|943b|', 'card-merge-fix|943b|', 'adhoc||', ''])('is allowed for "%s" (a person and the night carry no stamp)', (origin) => {
    expect(unsized(origin)).toBeNull();
  });

  it('is allowed with one or two sizes named', () => {
    expect(unsized('card-start|943b|', [size])).toBeNull();
    expect(unsized('card-start|943b|', [size, { width: 1440, height: 900 }])).toBeNull();
  });

  it.each([[['first-picture']], [['all', 'first-picture']]])('is stopped by the real command before anything is built, with %j', (words) => {
    const passes = mkdtempSync(join(tmpdir(), 'whole-run-'));
    try {
      const run = spawnSync(process.execPath, [join(import.meta.dirname, 'run.mjs'), ...words], {
        encoding: 'utf8', env: { ...process.env, BOB_COMPANION_ORIGIN: 'card-start|943b32d3|', MODEL_TRAINS_PLAY_PASSES: passes }, timeout: 20_000,
      });
      expect(run.status).toBe(1);
      expect(run.stderr).toMatch(/1280x720.*1440x900/);
      expect(run.stdout).toBe('');
    } finally {
      rmSync(passes, { recursive: true, force: true });
    }
  });
});
