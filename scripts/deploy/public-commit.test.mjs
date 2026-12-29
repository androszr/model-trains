import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./public-commit.mjs', import.meta.url));

// Put together at run time, so that this file holds none of what it tests for.
const at = '@';
const hidden = `12345+someone${at}users.noreply.github.com`;
const private_ = `someone${at}private-mail.invalid`;
const keyLike = `ghp${'_'}${'a1'.repeat(20)}`;
const homePath = ['', 'Users', 'somebody', 'secret.txt'].join('/');

// Nothing from this Mac's own git settings reaches the throwaway repositories.
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
};
const identity = (email) => ({
  GIT_AUTHOR_NAME: 'Some One',
  GIT_AUTHOR_EMAIL: email,
  GIT_COMMITTER_NAME: 'Some One',
  GIT_COMMITTER_EMAIL: email,
});

let folder;
let work;
let publicRepo;

const git = (cwd, args, extra = {}) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...env, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function write(path, text) {
  mkdirSync(dirname(join(work, path)), { recursive: true });
  writeFileSync(join(work, path), text);
}

function commit(message, email) {
  git(work, ['add', '-A']);
  git(work, ['commit', '-m', message], identity(email));
}

const run = (args = [], extra = {}) =>
  spawnSync(process.execPath, [script, ...args], { cwd: work, encoding: 'utf8', env: { ...env, ...extra } });

/** A commit made by hand, the way the script would not make it. */
const handMade = ({ tree = 'main^{tree}', parents = ['origin/main'], message = 'Publish', who = {} } = {}) =>
  git(work, ['commit-tree', git(work, ['rev-parse', tree]), ...parents.flatMap((p) => ['-p', p]), '-m', message], {
    ...identity(hidden),
    ...who,
  });

function expectRefusal(result, reason) {
  expect(result.status).toBe(1);
  expect(result.stdout).toBe('');
  expect(result.stderr).toContain(reason);
}

// Every case starts several git and Node processes, which a busy Mac runs slowly.
const SLOW = 60_000;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'public-commit-'));
  work = join(folder, 'work');
  publicRepo = join(folder, 'public.git');
  git(folder, ['init', '--bare', '-b', 'main', publicRepo]);
  git(folder, ['init', '-b', 'main', work]);
  git(work, ['remote', 'add', 'origin', publicRepo]);

  // The public history: one commit under the hidden address.
  write('game.txt', 'first\n');
  commit('First public version', hidden);
  git(work, ['push', 'origin', 'main']);
  git(work, ['fetch', 'origin']);

  // Local main goes on under a private address.
  write('game.txt', 'second\n');
  commit('A finished step', private_);
}, SLOW);

afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

describe('public-commit', { timeout: SLOW }, () => {
  it('builds one commit of local main on the public main and prints its id, sending nothing', () => {
    const before = git(publicRepo, ['rev-parse', 'main']);
    const result = run();

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    const id = result.stdout.trim();
    expect(git(work, ['rev-parse', `${id}^@`])).toBe(before);
    expect(git(work, ['rev-parse', `${id}^{tree}`])).toBe(git(work, ['rev-parse', 'main^{tree}']));
    expect(git(work, ['show', '-s', '--format=%ae %ce', id])).toBe(`${hidden} ${hidden}`);
    expect(git(work, ['show', '-s', '--format=%B', id])).not.toContain(at);
    expect(git(publicRepo, ['rev-parse', 'main'])).toBe(before);
    expect(run(['--check', id]).status).toBe(0);
  });

  it('refuses when the public main has moved on since the last fetch', () => {
    const other = join(folder, 'other');
    git(folder, ['clone', publicRepo, other]);
    writeFileSync(join(other, 'other.txt'), 'someone else\n');
    git(other, ['add', '-A']);
    git(other, ['commit', '-m', 'Moved'], identity(hidden));
    git(other, ['push', 'origin', 'main']);

    expectRefusal(run(), 'is not the current public main');
  });

  it('refuses a commit whose parent is not the public main', () => {
    expectRefusal(run(['--check', handMade({ parents: ['main'] })]), 'the parent is not the current public main');
  });

  it('refuses a commit with a second parent, which would carry local history', () => {
    const id = handMade({ parents: ['origin/main', 'main'] });
    expectRefusal(run(['--check', id]), 'not the only parent');
  });

  it('refuses an author that is not a hidden address, without printing it', () => {
    const result = run([], { GIT_AUTHOR_EMAIL: private_, GIT_COMMITTER_EMAIL: hidden });
    expectRefusal(result, 'the author is not a hidden GitHub address');
    expect(result.stderr).not.toContain('private-mail');
  });

  it('refuses a committer that is not a hidden address', () => {
    const result = run([], { GIT_COMMITTER_EMAIL: private_ });
    expectRefusal(result, 'the committer is not a hidden GitHub address');
  });

  it('refuses a message that holds an email address', () => {
    const result = run(['--message', `From ${hidden}`]);
    expectRefusal(result, 'the message holds an email address');
    expect(result.stderr).not.toContain('12345');
  });

  it('refuses files that differ from local main', () => {
    const id = handMade({ tree: 'origin/main^{tree}' });
    expectRefusal(run(['--check', id]), 'the files differ from local main');
  });

  it('refuses when there is nothing new', () => {
    git(work, ['reset', '--hard', 'origin/main']);
    expectRefusal(run(), 'nothing new to publish');
  });

  it.each([
    ['an email address', `write to ${private_}`, 'private-mail'],
    ['a key-like string', `key ${keyLike}`, 'a1a1'],
    ['a key-like string', `VERCEL_OIDC_TOKEN=${'q7'.repeat(12)}`, 'q7q7'],
    ['a path under a home folder', `see ${homePath}`, 'somebody'],
  ])('refuses a new file holding %s, naming the line and not the value', (kind, line, value) => {
    write('notes/new.txt', `fine\n${line}\n`);
    commit('Add notes', private_);

    const result = run();
    expectRefusal(result, `notes/new.txt:2: ${kind}`);
    expect(result.stderr).not.toContain(value);
  });

  it('reads a changed file too', () => {
    write('game.txt', `second\n${homePath}\n`);
    commit('Change', private_);
    expectRefusal(run(), 'game.txt:2: a path under a home folder');
  });

  it.each([
    ['an email address', `notes/${private_}.txt`, 'private-mail'],
    ['a key-like string', `notes/${keyLike}.txt`, 'a1a1'],
    ['a path under a home folder', homePath.slice(1), 'somebody'],
  ])('refuses a file whose name holds %s, without printing the name', (kind, path, value) => {
    write(path, `fine\n${homePath}\n`);
    commit('Add a file', private_);

    const result = run();
    // game.txt changed too, so the number depends on the order of the names.
    const [, number] = result.stderr.match(/changed file (\d+): the file name holds/) ?? [];
    expectRefusal(result, `changed file ${number}: the file name holds ${kind}`);
    expect(result.stderr).toContain(`changed file ${number}:2: a path under a home folder`);
    expect(result.stderr).not.toContain(value);
  });

  it('lets harmless addresses through', () => {
    write('harmless.txt', `a${at}example.com noreply${at}anthropic.com ${hidden} icon${at}2x.png\n`);
    commit('Harmless', private_);
    expect(run().status).toBe(0);
  });
});
