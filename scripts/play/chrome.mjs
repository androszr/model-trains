/**
 * Drives a real Chrome over its debugging protocol: real mouse and key input, pictures, and a clock
 * that stands still except while an action or a wait steps it. Built-ins only.
 * A copy of the audit's driver (scout/2026-12-24-ten-year-old-audit), hardened.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { keyEvent } from './args.mjs';

const MAC_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
/** The browser every play drives. */
export const chromePath = () => process.env.CHROME_PATH || MAC_CHROME;
const FRAME_MS = 1000 / 60;
const PROTOCOL_TIMEOUT_MS = 30_000;
const LOAD_CAP_MS = 60_000;
const SETTLE_MS = 500;
const DRAG_STEPS = 12;
// A frame this late in real time will not come by itself (seen after a wheel that follows a drag while
// building). Chrome can hold it for a moment told by the real clock, and the page's clock, which stands still
// while a slow picture is drawn, may be minutes short of that moment: the page is given all it is behind at
// once, then longer stretches until a frame is drawn.
const STALLED_FRAME_MS = 700;
const UNSTALL_MS = 1000;

// Runs before any script of the page. The wrapper is what really freezes the game: under paused
// virtual time Chrome still fires animation frames with real timestamps.
const BEFORE_PAGE = `(() => {
  const frame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) => frame(() => callback(performance.now()));
  try { localStorage.setItem('model-trains:analytics-opt-out', '1'); } catch { /* storage blocked */ }
})();`;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(what, check, capMs = PROTOCOL_TIMEOUT_MS) {
  const deadline = Date.now() + capMs;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await delay(100);
  }
}

const running = new Set();

/** Ends every browser this process started, whether or not it has finished loading. */
export async function killBrowsers() {
  await Promise.all(
    [...running].map((child) => {
      const gone = new Promise((resolve) => child.once('exit', resolve));
      child.kill('SIGKILL');
      return gone;
    }),
  );
}

function launch(profile, width, height) {
  const binary = chromePath();
  if (!existsSync(binary)) throw new Error(`Chrome was not found at "${binary}". Install Google Chrome or set CHROME_PATH.`);
  mkdirSync(profile, { recursive: true });
  // A port file left by an earlier run would point at a browser that is gone.
  rmSync(join(profile, 'DevToolsActivePort'), { force: true });
  const args = [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`,
    ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
    '--no-first-run',
    '--mute-audio',
    '--no-default-browser-check',
    'about:blank',
  ];
  const child = spawn(binary, args, { stdio: 'ignore' });
  // When this process exits, the browser it started goes too. A signal skips `exit` unless it is
  // handled, so whoever opens a browser handles the signals.
  const kill = () => child.kill('SIGKILL');
  process.once('exit', kill);
  child.once('spawn', () => running.add(child));
  child.once('exit', () => {
    running.delete(child);
    process.off('exit', kill);
  });
  return child;
}

/**
 * Starts Chrome on `profile` (an absolute folder) and loads `url` with the clock stopped at `startSeconds`.
 * `errors` collects uncaught exceptions and `console.error` lines.
 */
export async function open({ width, height, url, profile, startSeconds = Date.now() / 1000, scale = 1 }) {
  const child = launch(profile, width, height);
  const exited = new Promise((resolve) => {
    child.once('exit', resolve);
    child.once('error', resolve);
  });
  let socket;
  const waiting = new Map();
  const listeners = new Map();
  const errors = [];
  let nextId = 0;
  let gameMs = 0;
  // All the time the page has been given, and when its clock was first stopped: how far behind the real clock it is.
  let givenMs = 0;
  let stoppedAt = 0;

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => {
        waiting.delete(id);
        reject(new Error(`${method} did not answer (${params.expression?.slice(0, 80) ?? params.type ?? ""})`));
      }, PROTOCOL_TIMEOUT_MS);
      waiting.set(id, (message) => {
        clearTimeout(timer);
        if (message.error) reject(new Error(`${method}: ${message.error.message}`));
        else resolve(message.result);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });

  const nextEvent = (method) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${method} never came`)), PROTOCOL_TIMEOUT_MS);
      listeners.set(method, () => {
        clearTimeout(timer);
        listeners.delete(method);
        resolve();
      });
    });

  async function close() {
    if (child.exitCode !== null || child.signalCode !== null) return;
    // A clean close, so storage written a moment ago is on disk.
    if (socket?.readyState === WebSocket.OPEN) send('Browser.close').catch(() => {});
    const timedOut = await Promise.race([exited.then(() => false), delay(10_000).then(() => true)]);
    if (timedOut) {
      child.kill('SIGKILL');
      await exited;
    }
    socket?.close();
  }

  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };

  /** Gives the page some time (one frame's worth by default), after which the clock stands still again. */
  async function tick(ms = FRAME_MS) {
    const spent = nextEvent('Emulation.virtualTimeBudgetExpired');
    // When the command below fails first, that error is the one to report, not this one left unhandled.
    spent.catch(() => {});
    await send('Emulation.setVirtualTimePolicy', { policy: 'pauseIfNetworkFetchesPending', budget: ms });
    await spent;
    givenMs += ms;
  }

  /** Lets the game's clock run for `ms`, one drawn frame at a time, then leaves it stopped. */
  async function advance(ms) {
    const frames = Math.max(1, Math.round(ms / FRAME_MS));
    for (let i = 0; i < frames; i++) {
      await tick();
      gameMs += FRAME_MS;
      const ask = () => evaluate('new Promise((resolve) => requestAnimationFrame(() => resolve()))').then(() => true);
      let drawn = ask();
      const giveUp = Date.now() + PROTOCOL_TIMEOUT_MS;
      // The extra time is counted as game time.
      for (let stalls = 1; !(await Promise.race([drawn, delay(STALLED_FRAME_MS).then(() => false)])); stalls++) {
        if (Date.now() > giveUp) throw new Error('no frame was drawn');
        const behind = performance.now() - stoppedAt - givenMs;
        const extra = Math.max(UNSTALL_MS, behind + UNSTALL_MS);
        await tick(extra);
        gameMs += extra;
        // A page that reloads itself can take the question away with it, unanswered: ask again.
        if (stalls % 3 === 0) drawn = ask();
      }
    }
  }

  try {
    const portFile = join(profile, 'DevToolsActivePort');
    const port = await until('Chrome to start', () => (existsSync(portFile) ? Number(readFileSync(portFile, 'utf8').split('\n')[0]) : 0));
    const page = await until('a Chrome tab', async () => {
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        return list.find((target) => target.type === 'page');
      } catch {
        return undefined;
      }
    });
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = () => reject(new Error('could not connect to Chrome'));
    });
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        waiting.get(message.id)?.(message);
        waiting.delete(message.id);
      } else if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params.exceptionDetails;
        errors.push(`uncaught: ${details.exception?.description ?? details.text}`);
      } else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
        errors.push(`console.error: ${message.params.args.map((arg) => arg.value ?? arg.description).join(' ')}`);
      } else listeners.get(message.method)?.();
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: BEFORE_PAGE });
    await send('Emulation.setVirtualTimePolicy', { policy: 'pause', initialVirtualTime: startSeconds });
    stoppedAt = performance.now();
    await send('Page.navigate', { url });
    const loadedBy = Date.now() + LOAD_CAP_MS;
    // No waiting for a drawn frame here: a page still loading its styles draws none while the clock is stopped.
    for (;;) {
      await tick();
      const ready = await evaluate(`location.href !== 'about:blank' && document.readyState === 'complete' && !!document.querySelector('canvas#scene')`).catch(() => false);
      if (ready) break;
      if (Date.now() > loadedBy) throw new Error(`the game did not load at ${url}`);
    }
    await advance(SETTLE_MS);
    gameMs = 0;
  } catch (error) {
    await close();
    throw error;
  }

  const mouse = (type, x, y, button = 'none', buttons = 0, extra = {}) =>
    send('Input.dispatchMouseEvent', { type, x, y, button, buttons, clickCount: type === 'mousePressed' || type === 'mouseReleased' ? 1 : 0, ...extra });
  const mask = (button) => (button === 'right' ? 2 : 1);

  async function move(x, y) {
    await mouse('mouseMoved', x, y);
    await advance(SETTLE_MS);
  }

  async function click(x, y, button = 'left') {
    await mouse('mouseMoved', x, y);
    await mouse('mousePressed', x, y, button, mask(button));
    await advance(2 * FRAME_MS);
    await mouse('mouseReleased', x, y, button);
    await advance(SETTLE_MS);
  }

  /** Two quick presses on one spot, the second counted as such (`detail` 2). */
  async function doubleClick(x, y) {
    await mouse('mouseMoved', x, y);
    for (const clickCount of [1, 2]) {
      await mouse('mousePressed', x, y, 'left', 1, { clickCount });
      await advance(2 * FRAME_MS);
      await mouse('mouseReleased', x, y, 'left', 0, { clickCount });
      await advance(2 * FRAME_MS);
    }
    await advance(SETTLE_MS);
  }

  /** The window takes a new size, as when its edge is dragged. */
  async function resize(width, height) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await advance(2 * SETTLE_MS);
  }

  /** With `hold` the button stays down, for a picture of what a held stroke shows; `release` lets go. */
  async function drag(points, { button = 'left', hold = false } = {}) {
    await mouse('mouseMoved', ...points[0]);
    await mouse('mousePressed', ...points[0], button, mask(button));
    await advance(2 * FRAME_MS);
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1];
      const [bx, by] = points[i];
      for (let k = 1; k <= DRAG_STEPS; k++) {
        await mouse('mouseMoved', ax + ((bx - ax) * k) / DRAG_STEPS, ay + ((by - ay) * k) / DRAG_STEPS, button, mask(button));
        await advance(FRAME_MS);
      }
    }
    if (hold) await advance(SETTLE_MS);
    else await release(points.at(-1), button);
  }

  async function release([x, y], button = 'left') {
    await mouse('mouseReleased', x, y, button);
    await advance(SETTLE_MS);
  }

  async function wheel(x, y, amount) {
    await mouse('mouseWheel', x, y, 'none', 0, { deltaX: 0, deltaY: amount });
    await advance(SETTLE_MS);
  }

  async function key(name) {
    const { key: value, code, vk, text } = keyEvent(name);
    const event = { key: value, code, windowsVirtualKeyCode: vk };
    await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...(text ? { text } : {}), ...event });
    await advance(2 * FRAME_MS);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
    await advance(SETTLE_MS);
  }

  /** A real click in the middle of the element `selector` names. */
  async function button(selector) {
    const at = await evaluate(`(() => {
      const box = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect();
      return box && box.width ? [box.x + box.width / 2, box.y + box.height / 2] : null;
    })()`);
    if (!at) throw new Error(`no visible button "${selector}"`);
    await click(...at);
  }

  /** Where the fingers that are down lie: the browser's own touch input, one point for each. */
  const touch = (type, points = []) => send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  /** Moves every finger from its first point to its last, all at once, then lifts them. */
  async function fingers(paths) {
    await touch('touchStart', paths.map((path) => path[0]));
    await advance(2 * FRAME_MS);
    for (let i = 1; i < paths[0].length; i++) {
      for (let k = 1; k <= DRAG_STEPS; k++) {
        await touch('touchMove', paths.map((path) => path[i - 1].map((from, axis) => from + ((path[i][axis] - from) * k) / DRAG_STEPS)));
        await advance(FRAME_MS);
      }
    }
    await touch('touchEnd');
    await advance(SETTLE_MS);
  }
  const finger = {
    tap: (x, y) => fingers([[[x, y]]]),
    drag: (points) => fingers([points]),
    /** A finger kept still on one spot for `seconds`. */
    hold: async (x, y, seconds) => {
      await touch('touchStart', [[x, y]]);
      await advance(seconds * 1000);
      await touch('touchEnd');
      await advance(SETTLE_MS);
    },
    /** Two fingers, each from its first point to its last. */
    pinch: (one, two) => fingers([one, two]),
  };

  /** The window becomes another screen: its size, a phone's or not, and fingers or a mouse, all together. */
  async function screen({ width: w = width, height: h = height, touch: fingersToo = false } = {}) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile: fingersToo });
    await send('Emulation.setTouchEmulationEnabled', fingersToo ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
    for (let frame = 0; frame < 4; frame++) await advance(FRAME_MS);
  }

  async function shot(path) {
    // A name ending in .png is kept exactly, pixel for pixel, for a script that reads colours.
    const format = path.endsWith('.png') ? { format: 'png' } : { format: 'jpeg', quality: 82 };
    const { data } = await send('Page.captureScreenshot', format);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, Buffer.from(data, 'base64'));
    return path;
  }

  /** The computer's own light or dark setting, as the page sees it. */
  async function scheme(value) {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] });
    await advance(SETTLE_MS);
  }

  const ready = () => evaluate(`!window.__stale && document.readyState === 'complete' && !!document.querySelector('canvas#scene')`).catch(() => false);

  async function untilReady() {
    const loadedBy = Date.now() + LOAD_CAP_MS;
    for (;;) {
      await tick();
      if (await ready()) return;
      if (Date.now() > loadedBy) throw new Error(`the game did not load again at ${url}`);
    }
  }

  /** Reloads this tab, keeping what a tab keeps (sessionStorage), and waits out a reload the page asks for itself. */
  async function refresh() {
    await evaluate('window.__stale = true');
    await send('Page.reload');
    await untilReady();
    await advance(2 * SETTLE_MS);
    await untilReady();
    await advance(SETTLE_MS);
  }

  return {
    errors,
    refresh,
    /** Runs `source` before the page's own scripts on every later load of this browser. */
    inject: (source) => send('Page.addScriptToEvaluateOnNewDocument', { source }),
    evaluate,
    move,
    click,
    doubleClick,
    resize,
    screen,
    finger,
    scheme,
    drag,
    release,
    wheel,
    key,
    button,
    shot,
    wait: (seconds) => advance(seconds * 1000),
    gameMs: () => gameMs,
    close,
  };
}
