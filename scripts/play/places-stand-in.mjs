/**
 * A play without a browser, for the tests of the shared places:
 * `node places-stand-in.mjs <name> <milliseconds | told> [exit code]`.
 * Takes a place, writes when it started and ended (stdout, and `$STAND_IN_LOG` when set), and holds
 * it for that long, or until its input is closed. Does nothing when only imported.
 */
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { NotPlayed, takePlace } from './places.mjs';

async function standIn([name, hold, code = '0']) {
  const note = (word) => {
    const line = `${word} ${name} ${Date.now()}`;
    console.log(line);
    if (process.env.STAND_IN_LOG) appendFileSync(process.env.STAND_IN_LOG, `${line}\n`);
  };
  const told = hold === 'told' ? new Promise((resolve) => process.stdin.on('end', resolve).resume()) : null;
  let place;
  try {
    place = await takePlace({
      lookMs: Number(process.env.STAND_IN_LOOK_MS) || undefined,
      sayMs: Number(process.env.STAND_IN_SAY_MS) || undefined,
    });
  } catch (error) {
    if (!(error instanceof NotPlayed)) throw error;
    console.log(error.message);
    process.stdin.destroy();
    process.exitCode = 75;
    return;
  }
  note('start');
  await (told ?? new Promise((resolve) => setTimeout(resolve, Number(hold))));
  // Written while the place is still held, so the log never shows one place held twice.
  note('end');
  place.release();
  process.exitCode = Number(code);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await standIn(process.argv.slice(2));
