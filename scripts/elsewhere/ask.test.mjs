import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BIG_RUN } from '../look/screen.mjs';
import { DEFAULT_SIZES } from '../play/args.mjs';
import { LONG_PLAYS } from '../play/long-plays.mjs';
import { passedBefore, playScripts } from '../play/passes.mjs';
import { mayAsk, playElsewhere, readAnswer } from './ask.mjs';

const project = join(import.meta.dirname, '..', '..');
const known = ['cheer', 'rides', 'smoke', 'towns'];
const BUILD = { BOB_COMPANION_ORIGIN: 'card-start|0f3c|mt-implementer' };

let temp;
beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), 'elsewhere-'));
});
afterEach(() => rmSync(temp, { recursive: true, force: true }));

describe('mayAsk', () => {
  const ask = (text, env = BUILD) => mayAsk({ words: text.split(' ').filter(Boolean), env, known });

  it('takes a build with one size and known names', () => {
    expect(ask('all rides smoke rides --size 1280x720')).toEqual({ names: ['rides', 'smoke'], size: '1280x720', skipPassed: false });
    expect(ask('all --skip-passed --size 1440x900 towns')).toEqual({ names: ['towns'], size: '1440x900', skipPassed: true });
  });

  it.each([
    'all rides --size 1280x720 --size 1440x900',
    'all rides',
    'all rides --size 1280x720 --here',
    'all rides --size 1280x720 --no-build',
    'all rides --size 1280x720 --jobs 1',
    'all rides --size 1280x720 --clear',
    'rides --size 1280x720',
    'all --size 1280x720',
    'all nothing-such --size 1280x720',
    'all cheer rides smoke towns --size 1280x720',
    '',
  ])('keeps "%s" here', (text) => {
    expect(ask(text)).toBeNull();
  });

  it.each(['card-review-merge|0f3c|', 'card-merge-fix|0f3c|', 'adhoc||', ''])('keeps the stamp "%s" here', (origin) => {
    expect(ask('all rides --size 1280x720', { BOB_COMPANION_ORIGIN: origin })).toBeNull();
    expect(ask('all rides --size 1280x720', {})).toBeNull();
  });
});

describe('readAnswer', () => {
  const asked = ['rides', 'smoke'];
  const answer = (fields) => JSON.stringify({ v: 1, passed: ['smoke'], failed: ['rides'], left: [], why: '', ...fields });

  it('reads a good one', () => {
    expect(readAnswer(`${answer()}\n`, asked)).toEqual({ passed: ['smoke'], failed: ['rides'], left: [] });
  });

  it.each([
    ['a missing name', answer({ failed: [] })],
    ['a name twice', answer({ left: ['smoke'] })],
    ['a name twice in place of another', answer({ failed: ['smoke'] })],
    ['a strange name', answer({ left: ['towns'] })],
    ['a name that is no text', answer({ failed: [['rides']] })],
    ['another version', answer({ v: 2 })],
    ['a list that is no list', answer({ left: '' })],
    ['two lines', `${answer()}\n${answer()}`],
    ['one object over two lines', answer().replace(',', ',\n')],
    ['half a line', answer().slice(0, 20)],
    ['no object', 'null'],
    ['nothing', ''],
  ])('refuses %s', (_, text) => {
    expect(readAnswer(text, asked)).toBeNull();
  });
});

/** A stand-in for Dark Army's helper: a shell script that notes its call, then does `body`. */
function helperThat(body, file = join(temp, 'helper')) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `#!/bin/sh\necho "$@" > "${temp}/asked"\n${body}\n`);
  chmodSync(file, 0o700);
  return file;
}

const says = (fields, code = 0) => `echo '${JSON.stringify({ v: 1, passed: [], failed: [], left: [], why: '', ...fields })}'\nexit ${code}`;

async function play(text, { body, ...options } = {}) {
  const lines = [];
  const result = await playElsewhere({
    words: text.split(' '),
    env: { ...process.env, ...BUILD },
    root: temp,
    helper: helperThat(body ?? says({})),
    build: () => {},
    passes: () => [],
    known,
    print: (line) => lines.push(line),
    ...options,
  });
  return { ...result, lines };
}

const calledWith = () => (existsSync(join(temp, 'asked')) ? readFileSync(join(temp, 'asked'), 'utf8').trim() : null);
const NO_ANSWER = 'no clear answer from the other Mac: everything is played here';

describe('playElsewhere', () => {
  it('starts nothing when everything passed there', async () => {
    const result = await play('all rides smoke --size 1280x720', { body: says({ passed: ['smoke', 'rides'] }) });
    expect(result.words).toBeNull();
    expect(result.code).toBe(0);
    expect(calledWith()).toBe('--run plays --variant 1280x720 -- rides smoke');
  });

  it('plays here what failed there and what it did not take, and says so line for line', async () => {
    const body = says({ passed: ['smoke'], failed: ['rides'], left: ['towns'], why: 'SECRET words' });
    const result = await play('all rides smoke towns --size 1280x720', { body });
    expect(result.words).toEqual(['all', 'rides', 'towns', '--size', '1280x720', '--no-build']);
    expect(result.lines).toEqual([
      'asking the other Mac first: rides, smoke, towns at 1280x720; nothing of these is played here meanwhile',
      'elsewhere smoke at 1280x720 (passed on the other Mac, no pictures kept; play it with --here to see them)',
      'elsewhere rides at 1280x720 (failed on the other Mac, played again here)',
    ]);
    expect(result.report).toBe('For the report: on the other Mac passed smoke; played here rides (failed there), towns. A pass there counts for no merge.');
  });

  it('does not ask for a play noted as passed, which stays for run.mjs to skip', async () => {
    const passes = ({ plays }) => plays.filter(({ name }) => name === 'towns');
    const result = await play('all smoke towns --skip-passed --size 1280x720', { body: says({ passed: ['smoke'] }), passes });
    expect(calledWith()).toBe('--run plays --variant 1280x720 -- smoke');
    expect(result.words).toEqual(['all', 'towns', '--skip-passed', '--size', '1280x720', '--no-build']);
  });

  it('does not ask at all when every play is noted as passed', async () => {
    const result = await play('all towns --skip-passed --size 1280x720', { passes: ({ plays }) => plays });
    expect(calledWith()).toBeNull();
    expect(result.words).toEqual(['all', 'towns', '--skip-passed', '--size', '1280x720', '--no-build']);
    expect(result.report).toBeNull();
  });

  const words = 'all rides smoke --size 1280x720';
  const report = 'For the report: on the other Mac passed nothing; played here rides, smoke. A pass there counts for no merge.';

  it.each([
    ['exit 3', says({ passed: ['rides', 'smoke'] }, 3)],
    ['garbage', 'echo not an answer'],
    ['too long an answer', `head -c 70000 /dev/zero | tr '\\0' ' '\n${says({ passed: ['rides', 'smoke'] })}`],
  ])('gives the first words back after %s', async (_, body) => {
    const result = await play(words, { body });
    expect(result).toMatchObject({ words: words.split(' '), code: 0, report });
    expect(result.lines.at(-1)).toBe(NO_ANSWER);
  });

  it('gives the first words back when no answer comes in time, and leaves no process', async () => {
    const result = await play(words, { body: `echo $$ > "${temp}/pid"\nsleep 30`, limitMs: 1000 });
    expect(result).toMatchObject({ words: words.split(' '), report });
    const group = Number(readFileSync(join(temp, 'pid'), 'utf8'));
    expect(() => process.kill(-group, 0)).toThrow();
  });

  it('gives the first words back when the build throws, having asked nothing', async () => {
    const build = () => {
      throw new Error('broken');
    };
    const result = await play(words, { build });
    expect(result).toMatchObject({ words: words.split(' '), report: null });
    expect(result.lines).toEqual([NO_ANSWER]);
    expect(calledWith()).toBeNull();
  });

  it('with no helper builds nothing and takes only --here out', async () => {
    const build = () => {
      throw new Error('must not build');
    };
    const result = await play('all rides --here --size 1280x720', { helper: join(temp, 'no-helper'), build });
    expect(result).toEqual({ words: ['all', 'rides', '--size', '1280x720'], code: 0, report: null, lines: [] });
    const single = await play('rides --here', { helper: join(temp, 'no-helper'), build });
    expect(single.words).toEqual(['rides', '--here']);
  });

  it('after a pass there removes that play\'s old pictures and log at that size alone, and notes no pass', async () => {
    const files = [
      'shots/smoke/1280x720/01.jpg',
      'shots/smoke/1440x900/01.jpg',
      'shots/rides/1280x720/01.jpg',
      'logs/smoke-1280x720.log',
      'logs/smoke-1440x900.log',
      'logs/rides-1280x720.log',
    ].map((file) => join(temp, 'build', 'play', file));
    for (const file of files) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, 'old');
    }
    const passes = join(temp, 'passes');
    mkdirSync(passes);
    process.env.MODEL_TRAINS_PLAY_PASSES = passes;
    try {
      await play('all rides smoke --size 1280x720', { body: says({ passed: ['smoke'], failed: ['rides'] }), passes: passedBefore });
    } finally {
      delete process.env.MODEL_TRAINS_PLAY_PASSES;
    }
    expect(files.map((file) => existsSync(file))).toEqual([false, true, true, false, true, true]);
    expect(readdirSync(passes)).toEqual([]);
  });
});

describe('askHelper told to stop', () => {
  it.each(['SIGINT', 'SIGTERM', 'SIGHUP'])('ends the helper\'s processes on %s and says so', async (signal) => {
    const helper = helperThat(`echo $$ > "${temp}/pid"\nsleep 30`);
    const code = `import { askHelper } from ${JSON.stringify(join(import.meta.dirname, 'ask.mjs'))};
const answer = await askHelper({ helper: ${JSON.stringify(helper)}, cwd: ${JSON.stringify(temp)}, size: '1280x720', names: ['smoke'], env: process.env });
process.exit(answer.stopped ? 130 : 1);`;
    const child = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: 'ignore' });
    const ended = new Promise((resolve) => child.once('exit', resolve));
    const pid = join(temp, 'pid');
    for (let tries = 0; tries < 200 && !(existsSync(pid) && readFileSync(pid, 'utf8').endsWith('\n')); tries++) await new Promise((resolve) => setTimeout(resolve, 50));
    child.kill(signal);
    expect(await ended).toBe(130);
    expect(() => process.kill(-Number(readFileSync(pid, 'utf8')), 0)).toThrow();
  });
});

describe('the command', () => {
  const start = (script, words) => {
    const home = join(temp, 'home');
    mkdirSync(home, { recursive: true });
    const run = spawnSync(process.execPath, [join(project, 'scripts', script), ...words], {
      encoding: 'utf8', env: { ...process.env, ...BUILD, HOME: home, MODEL_TRAINS_PLAY_PASSES: join(temp, 'passes') }, timeout: 20_000,
    });
    return { status: run.status, stdout: run.stdout, stderr: run.stderr };
  };

  it.each([[['all']], [['first-picture']], [['all', 'first-picture']], [[]]])('with no helper is run.mjs, with %j', (words) => {
    const direct = start('play/run.mjs', words);
    expect(direct.status).toBe(1);
    expect(start('elsewhere/play.mjs', words)).toEqual(direct);
  });
});

describe('the command line the speed check reads', () => {
  const counted = (command) => BIG_RUN.some((pattern) => pattern.test(command));
  const read = (file) => readFileSync(join(temp, file), 'utf8').trim();

  it('is a play\'s while it builds here, and not while it waits for the other Mac', () => {
    const helper = helperThat(`ps -o command= -p $PPID > "${temp}/waiting"\n${says({ passed: ['smoke'] })}`);
    const code = `import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { playElsewhere } from ${JSON.stringify(join(import.meta.dirname, 'ask.mjs'))};
const build = () => writeFileSync(${JSON.stringify(join(temp, 'building'))}, execFileSync('ps', ['-o', 'command=', '-p', String(process.pid)]));
await playElsewhere({ words: ['all', 'smoke', '--size', '1280x720'], env: ${JSON.stringify(BUILD)}, root: ${JSON.stringify(temp)}, helper: ${JSON.stringify(helper)}, build, known: ['rides', 'smoke'], print: () => {} });`;
    expect(spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: 20_000 }).status).toBe(0);
    expect(counted(read('building'))).toBe(true);
    expect(read('waiting')).toContain('scripts/elsewhere/play.mjs all smoke');
    expect(counted(read('waiting'))).toBe(false);
  });

  it('is a play\'s once the real command hands over to run.mjs', () => {
    const probe = join(temp, 'probe.mjs');
    writeFileSync(probe, `import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
process.on('exit', () => writeFileSync(${JSON.stringify(join(temp, 'playing'))}, execFileSync('ps', ['-o', 'command=', '-p', String(process.pid)])));
`);
    // No word at all: run.mjs answers with its usage line and nothing is built.
    spawnSync(process.execPath, ['--import', probe, join(project, 'scripts', 'elsewhere', 'play.mjs')], { env: { ...process.env, HOME: temp }, timeout: 20_000 });
    expect(counted(read('playing'))).toBe(true);
  });
});

describe('the declaration', () => {
  const plays = JSON.parse(readFileSync(join(project, 'dark-army-tests.json'), 'utf8')).runs.plays;
  const scripts = playScripts(project);
  const source = (name) => readFileSync(join(project, 'scripts', 'play', `${name}.mjs`), 'utf8');

  it('keeps here every play that reads files, and every long one', () => {
    const reading = scripts.filter((name) => /from 'node:fs(\/promises)?'/.test(source(name)));
    expect(plays.here).toEqual(expect.arrayContaining([...reading, ...Object.values(LONG_PLAYS)]));
  });

  it('names real plays, none both kept here and tried there, at the sizes played', () => {
    expect(scripts).toEqual(expect.arrayContaining([...plays.here, ...plays.trial]));
    expect(plays.here.filter((name) => plays.trial.includes(name))).toEqual([]);
    expect(plays.variants).toEqual(DEFAULT_SIZES.map(({ width, height }) => `${width}x${height}`));
  });

  it('names only folders the scripts read', () => {
    const code = readdirSync(join(project, 'scripts'), { recursive: true })
      .filter((file) => file.endsWith('.mjs') && !file.endsWith('.test.mjs'))
      .map((file) => readFileSync(join(project, 'scripts', file), 'utf8'))
      .join('\n');
    for (const folder of plays.folders) expect(code).toContain(`process.env.${folder}`);
  });
});
