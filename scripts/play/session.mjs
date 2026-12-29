/**
 * The process behind `pnpm play start`: holds the server and Chrome and takes one move at a time.
 * A move answers with a picture and the game time used, and nothing else about the game.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { appendFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { gameTime, parseAction, parseDate, parseFlags, DEFAULT_SIZES } from './args.mjs';
import { open } from './chrome.mjs';
import { PLAY_DIR, prepareProfile, serve } from './server.mjs';

const SESSION_FILE = join(PLAY_DIR, 'session.json');
const SESSION_DIR = join(PLAY_DIR, 'session');
const IDLE_MS = 30 * 60 * 1000;
const MAX_BODY = 10_000;

const flags = parseFlags(process.argv.slice(2));
const size = flags.sizes[0] ?? DEFAULT_SIZES[0];
let profile;
let site;
let chrome;
const token = randomBytes(32).toString('hex');
let pictures = 0;
const picture = () => chrome.shot(join(SESSION_DIR, 'shots', `${String(++pictures).padStart(4, '0')}.jpg`));

async function perform(action) {
  switch (action.verb) {
    case 'look':
      return;
    case 'click':
      return chrome.click(action.x, action.y);
    case 'rightclick':
      return chrome.click(action.x, action.y, 'right');
    case 'move':
      return chrome.move(action.x, action.y);
    case 'drag':
      return chrome.drag(action.points);
    case 'rightdrag':
      return chrome.drag(action.points, { button: 'right' });
    case 'wheel':
      return chrome.wheel(action.x, action.y, action.amount);
    case 'key':
      return chrome.key(action.name);
    case 'wait':
      return chrome.wait(action.seconds);
  }
}

let stopping = false;
let announced = false;
// Also the way out of a start that fails or is called off, so it takes whatever exists by then. A Chrome
// that is still loading has no handle yet: `chrome.mjs` kills it as this process exits.
async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  try {
    for (const error of chrome?.errors ?? []) console.error(error);
    await chrome?.close();
    await site?.close();
    profile?.remove();
    server.close();
    // Only our own file: another session's is not ours to delete.
    if (announced) rmSync(SESSION_FILE, { force: true });
  } finally {
    process.exit(code);
  }
}

process.on('SIGTERM', () => shutdown());
process.on('SIGINT', () => shutdown());
process.on('SIGHUP', () => shutdown());

let idle;
function stayAwake() {
  clearTimeout(idle);
  idle = setTimeout(() => queue.then(() => shutdown()), IDLE_MS);
}

// One move at a time.
let queue = Promise.resolve();

function authorized(request) {
  const given = Buffer.from(request.headers.authorization ?? '');
  const wanted = Buffer.from(`Bearer ${token}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

async function body(request) {
  let text = '';
  for await (const chunk of request) {
    text += chunk;
    if (text.length > MAX_BODY) throw new Error('the request is too long');
  }
  return JSON.parse(text || '{}');
}

const server = createServer((request, response) => {
  const answer = (status, value) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(value));
  };
  // A browser page always sends `Origin`; only the command line may talk to the session.
  if (request.headers.origin !== undefined || !authorized(request) || request.method !== 'POST') {
    answer(403, { error: 'refused' });
    return;
  }
  stayAwake();
  if (request.url === '/ping') answer(200, {});
  else if (request.url === '/stop') {
    queue.then(() => {
      response.once('finish', () => shutdown());
      answer(200, { errors: chrome.errors.length });
    });
  } else if (request.url === '/do') {
    const move = queue.then(async () => {
      const { words } = await body(request);
      const action = parseAction(words);
      await perform(action);
      const path = await picture();
      const time = gameTime(chrome.gameMs());
      appendFileSync(join(SESSION_DIR, 'actions.jsonl'), `${JSON.stringify({ action, time, picture: path })}\n`);
      return { picture: path, time };
    });
    queue = move.then(
      () => {},
      () => {},
    );
    move.then(
      (value) => answer(200, value),
      (error) => answer(400, { error: error.message }),
    );
  } else answer(404, { error: 'refused' });
});

try {
  profile = await prepareProfile(flags);
  site = await serve(profile.port);
  chrome = await open({ ...size, url: flags.look ? `${site.url}?look=${flags.look}` : site.url, profile: profile.dir, startSeconds: flags.date ? parseDate(flags.date) : undefined });
  const first = await picture();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  // Written whole and then renamed, readable by this user only: it holds the token.
  const draft = `${SESSION_FILE}.${process.pid}`;
  writeFileSync(draft, JSON.stringify({ port: server.address().port, token, pid: process.pid, first }), { mode: 0o600 });
  renameSync(draft, SESSION_FILE);
  announced = true;
  stayAwake();
} catch (error) {
  console.error(error);
  await shutdown(1);
}
