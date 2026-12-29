#!/usr/bin/env node
// Builds the one commit that carries a finished step to the public repository:
// local main's files, the public main as its only parent, a hidden GitHub
// address as author and committer. It checks the commit and prints its id.
// It only reads the remote and sends nothing anywhere; a person sends the
// commit afterwards. See docs/deploy.md.
//
//   node scripts/deploy/public-commit.mjs                 build, check, print the id
//   node scripts/deploy/public-commit.mjs --check <id>    check a commit again
//
// Options: --local <ref> (main), --public <ref> (refs/remotes/origin/main),
// --remote <name> (origin), --message <text>. GIT_AUTHOR_* and GIT_COMMITTER_*
// name the author; without them the public main's author is used.

import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const HIDDEN_ADDRESS = /^\d+\+[A-Za-z0-9-]+@users\.noreply\.github\.com$/;
const EMAIL = /[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}/g;
// Addresses that name nobody, and picture names such as icon@2x.png.
const HARMLESS_EMAIL = [
  /@(?:[A-Za-z0-9-]+\.)*example\.(?:com|org|net)$/i,
  /@users\.noreply\.github\.com$/i,
  /^(?:noreply@anthropic\.com|noreply@github\.com|git@github\.com)$/i,
  /@\d+x\.(?:png|jpe?g|gif|svg|webp)$/i,
];
const KEYS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{36,}/,
  /\bgithub_pat_[A-Za-z0-9_]{22,}/,
  /\bsk-[A-Za-z0-9_-]{20,}/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/,
  /\bAIza[0-9A-Za-z_-]{35}/,
  /\bph[cx]_[A-Za-z0-9]{32,}/,
  /\bvc[pkirt]_[A-Za-z0-9]{24,}/,
  /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  /(?:api[_-]?key|secret|token|password)["']?\s*[:=]\s*["'](?=[A-Za-z_+/=-]*\d)[A-Za-z0-9_+/=-]{24,}["']/i,
  /^\s*(?:export\s+)?[A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|API_KEY)[A-Z0-9_]*=["']?[A-Za-z0-9_+/.=-]{16,}/,
];
const HOME_PATH = /(?:\/Users\/|\/home\/|[A-Za-z]:\\{1,2}Users\\{1,2})([A-Za-z0-9._-]+)/g;
// Placeholder names used in examples and on build machines.
const HARMLESS_HOME = new Set(['me', 'you', 'runner']);

class Refusal extends Error {}

function git(args, env) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: env ?? process.env,
    });
  } catch {
    // Git's own message can quote what it was given, so only the step is named.
    throw new Refusal(`git ${args[0]} failed`);
  }
}

const resolve = (ref) => git(['rev-parse', '--verify', `${ref}^{commit}`]).trim();
const treeOf = (ref) => git(['rev-parse', '--verify', `${ref}^{tree}`]).trim();

function currentPublicMain(remote) {
  const line = git(['ls-remote', remote, 'refs/heads/main']).trim();
  if (!line) throw new Refusal('the public repository has no main');
  return line.split(/\s+/)[0];
}

function namesAnAddress(text) {
  return [...text.matchAll(EMAIL)].some(([address]) => !HARMLESS_EMAIL.some((ok) => ok.test(address)));
}

function kindsIn(line) {
  const kinds = [];
  if (namesAnAddress(line)) kinds[kinds.length] = 'an email address';
  if (KEYS.some((pattern) => pattern.test(line))) kinds[kinds.length] = 'a key-like string';
  if ([...line.matchAll(HOME_PATH)].some(([, name]) => !HARMLESS_HOME.has(name))) {
    kinds[kinds.length] = 'a path under a home folder';
  }
  return kinds;
}

/** The findings in one file's name and lines. */
function findingsIn(path, text, number) {
  // The slash lets a top-level `Users/<name>` folder count as a home path.
  const inName = kindsIn(`/${path}`);
  // A name that is itself a finding is never printed: the file gets a number.
  const shown = inName.length > 0 ? `changed file ${number}` : path;
  const inLines = text.split('\n').flatMap((line, index) => kindsIn(line).map((kind) => `${shown}:${index + 1}: ${kind}`));
  return [...inName.map((kind) => `${shown}: the file name holds ${kind}`), ...inLines];
}

/** Every reason this commit must not be sent; empty when it may be. */
function reasonsAgainst(commit, { local, publicRef, remote }) {
  const reasons = [];
  const refuse = (reason) => {
    reasons[reasons.length] = reason;
  };

  const [parents, authorEmail, committerEmail] = git(['show', '-s', '--format=%P%x00%ae%x00%ce', commit])
    .replace(/\n$/, '')
    .split('\0');
  const current = currentPublicMain(remote);
  if (resolve(publicRef) !== current) refuse(`${publicRef} is not the current public main: fetch first`);
  if (parents !== current) refuse('the parent is not the current public main, or not the only parent');
  if (!HIDDEN_ADDRESS.test(authorEmail)) refuse('the author is not a hidden GitHub address');
  if (!HIDDEN_ADDRESS.test(committerEmail)) refuse('the committer is not a hidden GitHub address');
  const message = git(['show', '-s', '--format=%B', commit]);
  if ([...message.matchAll(EMAIL)].length > 0) refuse('the message holds an email address');
  if (treeOf(commit) !== treeOf(local)) refuse(`the files differ from local ${local}`);

  const [parent] = parents.split(' ');
  if (!parent) return reasons;
  const changed = git(['diff-tree', '-r', '-z', '--no-renames', '--name-only', '--diff-filter=AMT', parent, commit])
    .split('\0')
    .filter(Boolean);
  if (changed.length === 0 && treeOf(commit) === treeOf(parent)) refuse('there is nothing new to publish');
  const found = changed.flatMap((path, index) =>
    findingsIn(path, git(['cat-file', 'blob', `${commit}:${path}`]), index + 1),
  );
  return [...reasons, ...found];
}

function build({ local, publicRef, message }) {
  const parent = resolve(publicRef);
  const [name, email] = git(['show', '-s', '--format=%an%x00%ae', parent]).replace(/\n$/, '').split('\0');
  const env = { ...process.env };
  env.GIT_AUTHOR_NAME ||= name;
  env.GIT_AUTHOR_EMAIL ||= email;
  env.GIT_COMMITTER_NAME ||= env.GIT_AUTHOR_NAME;
  env.GIT_COMMITTER_EMAIL ||= env.GIT_AUTHOR_EMAIL;
  return git(['commit-tree', treeOf(local), '-p', parent, '-m', message], env).trim();
}

function main() {
  const { values } = parseArgs({
    options: {
      local: { type: 'string', default: 'main' },
      public: { type: 'string', default: 'refs/remotes/origin/main' },
      remote: { type: 'string', default: 'origin' },
      message: { type: 'string', default: 'Publish the latest checked version' },
      check: { type: 'string' },
    },
  });
  const options = { local: values.local, publicRef: values.public, remote: values.remote, message: values.message };
  const commit = values.check ? resolve(values.check) : build(options);
  const reasons = reasonsAgainst(commit, options);
  if (reasons.length > 0) throw new Refusal(reasons.join('\n'));
  process.stdout.write(`${commit}\n`);
}

try {
  main();
} catch (error) {
  if (!(error instanceof Refusal)) throw error;
  process.stderr.write(`Refused, nothing to send:\n${error.message}\n`);
  process.exitCode = 1;
}
