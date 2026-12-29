/**
 * What `pnpm play` starts: offers a build's plays to another Mac (`ask.mjs`), then hands what is left to
 * `scripts/play/run.mjs` in this same process, so signals, places and exit codes are its own.
 */
import { fileURLToPath } from 'node:url';
import { playElsewhere, showAsPlay } from './ask.mjs';

const { words, code, report } = await playElsewhere({ words: process.argv.slice(2), env: process.env, root: fileURLToPath(new URL('../..', import.meta.url)) });
if (words) {
  process.argv.splice(2, process.argv.length - 2, ...words);
  showAsPlay(words);
  await import('../play/run.mjs');
} else {
  process.exitCode = code;
}
if (report) console.log(report);
