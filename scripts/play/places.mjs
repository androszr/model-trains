/**
 * The places every play on this Mac shares, whatever card folder it runs from. A play takes one
 * before its browser opens and holds it until the browser has closed.
 *
 * A place is an empty file, held by an exclusive SQLite transaction, so the Mac frees it when the
 * holder dies. Two things lose such a lock without an error, so: never open one of these files with
 * `node:fs` (closing any descriptor drops the process's locks on it), and keep the handle referenced.
 * The names in the folder are shared by every card folder: a later change keeps them.
 */
import { closeSync, mkdirSync, openSync, readdirSync, readSync, statSync, unlinkSync, utimesSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { MERGE_PLACES, SHARED_PLACES } from './args.mjs';

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];
const WAIT_SECONDS = 3600;
const BUSY = 5;
// Anything else in `line/` (a `.DS_Store`) is no ticket, and SQLite would refuse to open it.
const TICKET = /^\d{15}-\d+$/;
// A merge check's line is never cleared; the longest run Dark Army allows is 3000 s.
const OLDEST_LINE_SECONDS = 3600;
const NEWEST_LINE_SECONDS = 60;

/** The play never got a place: neither passed nor failed. */
export class NotPlayed extends Error {}

export function duration(milliseconds) {
  const seconds = Math.round(milliseconds / 1000);
  if (seconds < 60) return `${seconds} s`;
  return seconds % 60 === 0 ? `${seconds / 60} min` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

export function waitingReason({ running, ahead, merge }) {
  return merge
    ? `${running} ${running === 1 ? 'play' : 'plays'} running, ${MERGE_PLACES} allowed while Dark Army tests a merge, ${ahead} ahead in line`
    : `${running} of ${SHARED_PLACES} plays running on this Mac, ${ahead} ahead in line`;
}

/** Signal 0 sends nothing: it only asks whether the process is there. */
function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

function holderLine(path) {
  const file = openSync(path, 'r');
  try {
    const buffer = Buffer.alloc(4096);
    return JSON.parse(buffer.toString('utf8', 0, readSync(file, buffer, 0, buffer.length, 0)));
  } finally {
    closeSync(file);
  }
}

/** Whether Dark Army is testing a merge, read from the note it keeps about its test runs. Only read. */
export function mergeBeingTested({
  first = process.env.DARK_ARMY_SUITE_LOCK || join(homedir(), '.dark-army', 'heavy-suite.lock'),
  now = Date.now(),
  alive = isAlive,
} = {}) {
  return [first, `${first}.2`].some((path) => {
    try {
      const { front, pid, began, since } = holderLine(path);
      const at = typeof began === 'number' ? began : since;
      if (front !== true || !Number.isInteger(pid) || pid <= 0 || typeof at !== 'number') return false;
      const age = now / 1000 - at;
      return age >= -NEWEST_LINE_SECONDS && age <= OLDEST_LINE_SECONDS && alive(pid);
    } catch {
      return false;
    }
  });
}

/** The handle that holds `file`, or `null` when another process holds it. */
function lock(file) {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const handle = new DatabaseSync(file, { timeout: 0 });
  try {
    handle.exec('PRAGMA journal_mode=MEMORY; BEGIN EXCLUSIVE');
    return handle;
  } catch (error) {
    handle.close();
    if ((error.errcode & 0xff) === BUSY) return null;
    throw error;
  }
}

/** Runs `work`, which must not await, while no other process is looking at the line or the places. */
async function inTurn(folder, work, pause) {
  for (;;) {
    const turn = lock(join(folder, 'turn'));
    if (turn) {
      try {
        return work();
      } finally {
        turn.close();
      }
    }
    await pause(20 + Math.random() * 30);
  }
}

const tickets = (line) => readdirSync(line).filter((name) => TICKET.test(name)).sort();

/** A ticket named after every one already there, so names are the order of joining. */
function joinLine(line) {
  const last = tickets(line).reduce((most, name) => Math.max(most, Number.parseInt(name, 10) || 0), 0);
  const path = join(line, `${String(Math.max(Date.now(), last + 1)).padStart(15, '0')}-${process.pid}`);
  const handle = lock(path);
  if (!handle) throw new Error(`the ticket ${path} is held by another process`);
  return { path, handle };
}

function drop(ticket) {
  try {
    unlinkSync(ticket.path);
  } catch {
    // Somebody cleared it already.
  }
  ticket.handle.close();
}

/** How many waiting plays are ahead. A dead one's ticket is cleared; a suspended one is passed over. */
function aheadOf(line, ticket, stallMs) {
  let ahead = 0;
  for (const name of tickets(line)) {
    const path = join(line, name);
    if (path === ticket.path) break;
    const handle = lock(path);
    if (handle) drop({ path, handle });
    else {
      try {
        if (Date.now() - statSync(path).mtimeMs <= stallMs) ahead++;
      } catch {
        // Gone since the folder was read.
      }
    }
  }
  return ahead;
}

/** One look: the place taken, or what stands in the way. */
function look(folder, ticket, { mergeFile, stallMs }) {
  const now = new Date();
  utimesSync(ticket.path, now, now);
  const ahead = aheadOf(join(folder, 'line'), ticket, stallMs);
  const free = [];
  try {
    for (let i = 1; i <= SHARED_PLACES; i++) {
      const handle = lock(join(folder, `place-${i}`));
      if (handle) free.push(handle);
    }
    const running = SHARED_PLACES - free.length;
    const merge = mergeBeingTested({ first: mergeFile });
    const place = ahead === 0 && running < (merge ? MERGE_PLACES : SHARED_PLACES) ? free.shift() : undefined;
    if (place) drop(ticket);
    return { place, running, ahead, merge };
  } finally {
    // Every place not taken is given straight back, also when a later one could not be opened.
    for (const handle of free) handle.close();
  }
}

function defaultWaitMs() {
  const text = process.env.MODEL_TRAINS_PLAY_WAIT ?? '';
  const seconds = Number(text);
  return (text.trim() !== '' && seconds >= 0 ? seconds : WAIT_SECONDS) * 1000;
}

/** The parent of a whole run listens; a send that fails means it has gone, which is noticed elsewhere. */
function tell(message) {
  if (!process.connected) return;
  try {
    process.send(message, undefined, undefined, () => {});
  } catch {
    // The parent has gone.
  }
}

async function waitForPlace({ folder, mergeFile, waitMs, lookMs, sayMs, stallMs, print }) {
  const began = Date.now();
  const listening = process.connected;
  let gone = process.send !== undefined && !process.connected;
  let wake = () => {};
  const leave = () => {
    gone = true;
    wake();
  };
  const check = () => {
    if (gone) throw new NotPlayed('not played: left the line. This is not a failed script');
  };
  const tooLong = () => {
    if (Date.now() - began >= waitMs) throw new NotPlayed(`not played: no place came free in ${duration(waitMs)}. This is not a failed script`);
  };
  const sleep = async (ms) => {
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    check();
  };
  // A turn that stays taken must not outlast the longest wait.
  const retry = async (ms) => {
    tooLong();
    await sleep(ms);
  };
  mkdirSync(join(folder, 'line'), { recursive: true, mode: 0o700 });
  for (const signal of SIGNALS) process.on(signal, leave);
  if (listening) {
    process.on('disconnect', leave);
    process.channel?.unref();
  }
  let ticket;
  try {
    check();
    ticket = await inTurn(folder, () => joinLine(join(folder, 'line')), retry);
    let said;
    let told;
    for (;;) {
      const seen = await inTurn(folder, () => look(folder, ticket, { mergeFile, stallMs }), retry);
      if (seen.place) {
        ticket = undefined;
        const waitedMs = Date.now() - began;
        if (said !== undefined) print(`got a place after ${duration(waitedMs)}`);
        tell({ play: 'playing', waitedMs });
        return { handle: seen.place, waitedMs };
      }
      const reason = waitingReason(seen);
      if (reason !== told) tell({ play: 'waiting', reason });
      told = reason;
      if (said === undefined) {
        said = Date.now();
        print(`waiting for a place: ${reason}`);
      } else if (Date.now() - said >= sayMs) {
        said = Date.now();
        print(`still waiting after ${duration(said - began)}: ${reason}`);
      }
      tooLong();
      await sleep(lookMs);
    }
  } finally {
    if (ticket) drop(ticket);
    for (const signal of SIGNALS) process.off(signal, leave);
    if (listening) process.off('disconnect', leave);
  }
}

/** The place this process holds. Referenced here for as long as it is held, or the lock is lost. */
let held = null;
let taking = false;

/**
 * Waits for a place and holds it until `release()`, or until this process ends. A process holds one
 * at most, so none holds one and waits for another. A folder that cannot be used says so and lets
 * the play go ahead; `NotPlayed` is thrown when the wait is over without a place.
 */
export async function takePlace({
  folder = process.env.MODEL_TRAINS_PLAY_PLACES || join(homedir(), '.model-trains', 'play-places'),
  mergeFile,
  waitMs = defaultWaitMs(),
  lookMs = 1000,
  sayMs = 60_000,
  stallMs = 60_000,
  print = console.log,
} = {}) {
  if (taking) throw new Error('this process has a place already');
  taking = true;
  const release = () => {
    held?.close();
    held = null;
    taking = false;
  };
  try {
    const { handle, waitedMs } = await waitForPlace({ folder, mergeFile, waitMs, lookMs, sayMs, stallMs, print });
    held = handle;
    return { waitedMs, release };
  } catch (error) {
    if (error instanceof NotPlayed) {
      taking = false;
      throw error;
    }
    const reason = error instanceof Error ? error.message : String(error);
    print(`play places cannot be used (${reason}): this run keeps only its own limit`);
    tell({ play: 'unshared', reason });
    return { waitedMs: 0, release };
  }
}
