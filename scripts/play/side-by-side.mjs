/**
 * The parent half of `pnpm play all`: each play in a process of its own, a line for each, one line for
 * those still waiting for a place, and the verdict. How a play is started is passed in, so the tests
 * use stand-ins that open no browser.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './args.mjs';
import { cannotKeepLine, sayCannotKeep, whenPassed } from './passes.mjs';
import { duration } from './places.mjs';

/** A play's exit code when no place came free for it (`EX_TEMPFAIL`). */
export const NOT_PLAYED_CODE = 75;
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];
// The plays of one run start together: a moment's gathering lets the first line count them all.
const GATHER_MS = 500;

function startPlay(name, size) {
  const command = fileURLToPath(new URL('./run.mjs', import.meta.url));
  const root = fileURLToPath(new URL('../..', import.meta.url));
  return spawn(process.execPath, [command, name, '--size', size, '--no-build'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
}

/**
 * Plays every one of `plays` (`{ name, size }`), at most `jobs` at a time, keeping each one's output in
 * `logs`, which is emptied first. Answers the run's exit code: 1 when any failed, else 75 when any was
 * not played, else 0. `skipped` (`{ name, size, passedAt, folder }`) are not played: each is listed
 * and they are counted apart.
 */
export async function playAll({ plays, skipped = [], jobs, logs, start = startPlay, print = console.log, sayMs = 60_000 }) {
  rmSync(logs, { recursive: true, force: true });
  mkdirSync(logs, { recursive: true });
  for (const { name, size, passedAt, folder } of skipped) print(`skipped ${name} at ${size} (passed on the same code ${whenPassed(passedAt)} in ${folder})`);
  const leftOut = `${skipped.length} skipped (passed earlier on the same code)`;
  if (plays.length === 0 && skipped.length > 0) {
    print(`\nnothing played, ${leftOut}`);
    return 0;
  }
  const children = new Set();
  const stop = () => {
    // Each child puts its own browser and folder away.
    for (const child of children) child.kill('SIGTERM');
    process.exit(130);
  };
  for (const signal of SIGNALS) process.once(signal, stop);

  const waiting = new Set();
  let reason = '';
  let said = -Infinity;
  let due = null;
  const sayWaiting = () => {
    due = null;
    if (waiting.size === 0) return;
    said = Date.now();
    const count = waiting.size === 1 ? '1 play of this run has' : `${waiting.size} plays of this run have`;
    print(`waiting: ${count} no place yet; ${reason}`);
    plan();
  };
  // Never two lines inside `sayMs`.
  const plan = () => {
    due ??= setTimeout(sayWaiting, Math.max(Math.min(GATHER_MS, sayMs), said + sayMs - Date.now()));
  };

  let unshared = false;
  let gaveUp = false;
  let longestWaitMs = 0;
  const began = Date.now();

  const results = await pool(plays, jobs, async ({ name, size }) => {
    const play = `${name} at ${size}`;
    if (gaveUp) {
      print(`NOT PLAYED ${play} (not started)`);
      return { play, outcome: 'not played' };
    }
    const spawned = Date.now();
    const child = start(name, size);
    children.add(child);
    let playing = spawned;
    let waitedMs = 0;
    let waitingSince = null;
    let last = null;
    child.on('message', (message) => {
      if (message?.play === 'waiting') {
        last = message.play;
        waitingSince ??= Date.now();
        reason = message.reason;
        waiting.add(child);
        plan();
      } else if (message?.play === 'playing') {
        last = message.play;
        playing = Date.now();
        waitedMs = message.waitedMs;
        waiting.delete(child);
      } else if (message?.play === 'unshared') {
        last = message.play;
        waiting.delete(child);
        if (!unshared) print(`play places cannot be used (${message.reason}): this run keeps only its own limit`);
        unshared = true;
      }
    });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text) => (output += text));
    const { code, signal } = await new Promise((resolve) => {
      child.once('close', (code, signal) => resolve({ code, signal }));
      child.once('error', (error) => {
        output += error.message;
        resolve({ code: 1, signal: null });
      });
    });
    children.delete(child);
    waiting.delete(child);
    const log = join(logs, `${name}-${size}.log`);
    writeFileSync(log, output);
    // A play that passes says it only into its log: shown here, once in a run.
    const unkept = cannotKeepLine(output);
    if (unkept) sayCannotKeep(unkept, print);

    if (code === NOT_PLAYED_CODE || (signal !== null && last === 'waiting')) {
      if (code === NOT_PLAYED_CODE) gaveUp = true;
      const waited = Date.now() - (waitingSince ?? spawned);
      longestWaitMs = Math.max(longestWaitMs, waited);
      print(`NOT PLAYED ${play} (waited ${duration(waited)})`);
      return { play, outcome: 'not played' };
    }
    longestWaitMs = Math.max(longestWaitMs, waitedMs);
    const wait = Math.round(waitedMs / 1000) > 0 ? `, waited ${duration(waitedMs)}` : '';
    print(`${code === 0 ? 'ok    ' : 'FAILED'} ${play} (${Math.round((Date.now() - playing) / 1000)} s${wait})`);
    return { play, outcome: code === 0 ? 'passed' : 'failed', output, log };
  });

  clearTimeout(due);
  for (const signal of SIGNALS) process.off(signal, stop);
  const failed = results.filter((result) => result.outcome === 'failed');
  for (const { play, output, log } of failed) {
    print(`\n--- ${play}, all of it in ${log}\n${output.trim().split('\n').slice(-20).join('\n')}`);
  }
  const passed = results.filter((result) => result.outcome === 'passed').length;
  const notPlayed = results.length - passed - failed.length;
  const apart = [...(notPlayed > 0 ? [`${notPlayed} not played`] : []), ...(skipped.length > 0 ? [leftOut] : [])];
  const counted = `${passed} of ${results.length} passed${apart.length > 0 ? `, ${apart.join(', ')},` : ''}`;
  const longest = Math.round(longestWaitMs / 1000) > 0 ? `, longest wait ${duration(longestWaitMs)}` : '';
  print(`\n${counted} in ${Math.round((Date.now() - began) / 1000)} s, ${jobs} at a time${longest}`);
  if (failed.length > 0) return 1;
  return notPlayed > 0 ? NOT_PLAYED_CODE : 0;
}
