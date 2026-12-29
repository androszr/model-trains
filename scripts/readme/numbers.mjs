/**
 * Counts the numbers on the front page: `node scripts/readme/numbers.mjs`. It builds the game as the
 * public build is made, into `build/readme/`, and prints the table with the day and the commit. No test
 * holds the page to these, so a card that changes the code is never made red by them.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import { playScripts } from '../play/passes.mjs';
import { ROOT } from '../play/server.mjs';

const OUT_DIR = 'build/readme/site';

/** Every file under `folder`, as paths from it. */
const files = (folder) =>
  readdirSync(folder, { recursive: true })
    .map(String)
    .filter((name) => statSync(join(folder, name)).isFile());

/** The game's own TypeScript: no tests, no layouts made for tests, not the read-out the play checks use. */
const gameFiles = files(join(ROOT, 'src')).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts') && !/(^|\/)(testLayouts\.ts|play\/)/.test(name));
const lines = gameFiles.reduce((sum, name) => sum + readFileSync(join(ROOT, 'src', name), 'utf8').split('\n').length - 1, 0);

// Run, not listed: `vitest list` counts fewer than a run does. A run that fails counts nothing.
const report = join(ROOT, 'build', 'readme', 'tests.json');
// The last run's report goes first, so it can never be read as this run's.
rmSync(report, { force: true });
const run = spawnSync('pnpm', ['exec', 'vitest', 'run', '--reporter=json', `--outputFile=${report}`], { cwd: ROOT, stdio: 'ignore' });
if (run.status !== 0) throw new Error(`the unit tests did not pass (exit ${run.status}); run pnpm test`);
const tests = JSON.parse(readFileSync(report, 'utf8')).numTotalTests;

const plays = playScripts(ROOT).length;
const { dependencies } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const packages = Object.keys(dependencies);

process.env.VITE_POSTHOG_KEY = '';
process.env.VITE_POSTHOG_HOST = '';
await build({ root: ROOT, logLevel: 'error', build: { outDir: OUT_DIR, emptyOutDir: true } });
const site = join(ROOT, OUT_DIR);
/** Text travels compressed; pictures and fonts travel as they are. The licence texts are never asked for. */
const download = files(site)
  .filter((name) => !name.endsWith('.txt'))
  .reduce((sum, name) => {
    const bytes = readFileSync(join(site, name));
    return sum + (/\.(js|css|html|svg|json)$/.test(name) ? gzipSync(bytes).length : bytes.length);
  }, 0);

const day = new Date().toISOString().slice(0, 10);
const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
console.log(`counted on ${day} at commit ${commit}, by ${relative(ROOT, new URL(import.meta.url).pathname)}`);
console.log(`lines of TypeScript in the game, tests left out: ${lines}`);
console.log(`unit tests: ${tests}`);
console.log(`scripts that play the game in a real browser: ${plays}`);
console.log(`packages the built game needs: ${packages.length} (${packages.join(', ')})`);
console.log(`what a visitor downloads: ${(download / 1024 / 1024).toFixed(1)} MB (${download} bytes)`);
for (const name of files(site)) console.log(`  ${statSync(join(site, name)).size} ${name}`);
