/**
 * The one analytics wrapper (contract: `.claude/skills/analytics/SKILL.md`; catalogue: `analytics/events.md`).
 *
 * Convention 6's one carve-out: this is the only module that makes a network call, and only when
 * `VITE_POSTHOG_KEY` was set at build time. It loads no remote code — it posts plain JSON to PostHog's
 * capture API (`POST {host}/batch/`). Off without a key, in tests, outside a browser and when the person
 * has opted out (localStorage `model-trains:analytics-opt-out` = `'1'`). It never throws into the caller.
 * Properties are safe by construction: short strings, finite numbers, booleans, null and short string
 * lists; anything else is dropped, and `$`-prefixed keys (such as `$current_url`) never leave.
 */

export const ID_KEY = 'model-trains:analytics-id';
export const OPT_OUT_KEY = 'model-trains:analytics-opt-out';
export const DEFAULT_HOST = 'https://eu.i.posthog.com';
const APP_ID = 'model-trains';
const FLUSH_MS = 10_000;
const FLUSH_AT = 20;
const MAX_QUEUE = 200;
const MAX_STRING = 64;
const MAX_LIST = 20;
const PROP_KEY = /^[a-z][a-z0-9_]*$/;
const CODE_NAME = /^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/;
/** Visible seconds of frames behind one `frame_rate_sampled`. */
const FRAME_SAMPLE_SECONDS = 60;
/** A frame gap longer than this is a stop, not a frame: it counts as a stutter and stays out of the frame rate. */
const FRAME_GAP_LIMIT = 1;
/** A wait for a frame longer than this, in seconds, is a stutter a player sees. */
const STUTTER_SECONDS = 0.05;

export type PropValue = string | number | boolean | null | string[];
export type CleanProps = Record<string, PropValue>;

export interface TrackOptions {
  /** Send this event (with these properties) at most once per this many milliseconds. */
  oncePerMs?: number;
  /** What `oncePerMs` counts per, instead of the whole property set. */
  onceKey?: string;
}

export interface AnalyticsConfig {
  key?: string;
  host?: string;
  mode?: string;
  appVersion: string;
  build: 'debug' | 'release';
  now?: () => number;
}

export interface Analytics {
  init(): void;
  track(event: string, props?: Record<string, unknown>, options?: TrackOptions): void;
  flush(useBeacon?: boolean): void;
  /** Feed one frame's delta in seconds; every ~60 visible seconds this sends `frame_rate_sampled`. */
  frame(dt: number): void;
  readonly enabled: () => boolean;
}

interface QueuedEvent {
  event: string;
  properties: Record<string, PropValue>;
  timestamp: string;
}

function cleanValue(value: unknown): PropValue | undefined {
  if (value === null) return null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string') return value.length <= MAX_STRING ? value : undefined;
  if (Array.isArray(value)) {
    if (value.length > MAX_LIST) return undefined;
    if (!value.every((item) => typeof item === 'string' && item.length <= MAX_STRING)) return undefined;
    return [...(value as string[])];
  }
  return undefined;
}

/** Keeps only safe properties: snake_case keys with short strings, finite numbers, booleans, null or short string lists. */
export function sanitizeProps(props: Record<string, unknown> | undefined): CleanProps {
  const out: CleanProps = {};
  if (!props || typeof props !== 'object') return out;
  for (const [key, value] of Object.entries(props)) {
    if (!PROP_KEY.test(key)) continue;
    const clean = cleanValue(value);
    if (clean !== undefined) out[key] = clean;
  }
  return out;
}

/** The error's constructor name only, never its message. */
export function errorCode(value: unknown): string {
  try {
    if (value === null || value === undefined) return 'none';
    if (typeof value !== 'object' && typeof value !== 'function') return typeof value;
    const name = (value as { constructor?: { name?: unknown } }).constructor?.name;
    return typeof name === 'string' && CODE_NAME.test(name) ? name : 'unknown';
  } catch {
    return 'unknown';
  }
}

function readStorage(key: string): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    // A blocked store only means a fresh id next visit.
  }
}

function newId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fall through to a time-based id.
  }
  return `t${Date.now().toString(16)}${performance.now().toString(16).replace('.', '')}`;
}

/** 10th-percentile frame rate: the rate of the frame at the 90th percentile of frame times. */
function lowFps(frames: number[]): number {
  const sorted = [...frames].sort((a, b) => a - b);
  const slow = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))] ?? 0;
  return slow > 0 ? Math.round(1 / slow) : 0;
}

export function createAnalytics(config: AnalyticsConfig): Analytics {
  const now = config.now ?? (() => Date.now());
  const host = (config.host && config.host.trim() !== '' ? config.host : DEFAULT_HOST).replace(/\/+$/, '');
  let queue: QueuedEvent[] = [];
  const lastSent = new Map<string, number>();
  let distinctId: string | null = null;
  let started = false;
  let visibleSince: number | null = null;
  let frameTimes: number[] = [];
  let frameSeconds = 0;
  // Stops over FRAME_GAP_LIMIT in this sample, and the longest of them.
  let stops = 0;
  let longestStop = 0;
  // Set when the tab hides: the next frame's gap spans the time away, so it is no frame and no stop.
  let wasHidden = false;

  const enabled = (): boolean => {
    try {
      if (!config.key || config.key.trim() === '') return false;
      if (config.mode === 'test') return false;
      if (typeof window === 'undefined') return false;
      return readStorage(OPT_OUT_KEY) !== '1';
    } catch {
      return false;
    }
  };

  const idNow = (): string => {
    if (distinctId) return distinctId;
    const stored = readStorage(ID_KEY);
    distinctId = stored && stored.length <= MAX_STRING ? stored : newId();
    if (stored !== distinctId) writeStorage(ID_KEY, distinctId);
    return distinctId;
  };

  const send = (body: string, useBeacon: boolean): void => {
    const url = `${host}/batch/`;
    try {
      if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function' && navigator.sendBeacon(url, body)) return;
    } catch {
      // Fall back to fetch below.
    }
    try {
      if (typeof fetch !== 'function') return;
      void fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => undefined);
    } catch {
      // Analytics never breaks the game.
    }
  };

  const flush = (useBeacon = false): void => {
    try {
      if (queue.length === 0) return;
      if (!enabled()) {
        queue = [];
        return;
      }
      const batch = queue;
      queue = [];
      send(JSON.stringify({ api_key: config.key, batch }), useBeacon);
    } catch {
      queue = [];
    }
  };

  const track = (event: string, props?: Record<string, unknown>, options?: TrackOptions): void => {
    try {
      if (!enabled()) return;
      const clean = sanitizeProps(props);
      if (options?.oncePerMs !== undefined) {
        const key = `${event}|${options.onceKey ?? JSON.stringify(clean)}`;
        const last = lastSent.get(key);
        const t = now();
        if (last !== undefined && t - last < options.oncePerMs) return;
        lastSent.set(key, t);
      }
      queue.push({
        event,
        properties: {
          ...clean,
          distinct_id: idNow(),
          app: APP_ID,
          app_version: config.appVersion,
          platform: 'web',
          build: config.build,
        },
        timestamp: new Date(now()).toISOString(),
      });
      if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
      if (queue.length >= FLUSH_AT) flush();
    } catch {
      // Never throws into the caller.
    }
  };

  const onHidden = (): void => {
    wasHidden = true;
    if (visibleSince !== null) {
      track('session_hidden', { seconds_visible: Math.round((now() - visibleSince) / 1000) });
      visibleSince = null;
    }
    flush(true);
  };

  const init = (): void => {
    try {
      if (started || !enabled()) return;
      started = true;
      idNow();
      visibleSince = typeof document === 'undefined' || document.visibilityState !== 'hidden' ? now() : null;
      wasHidden = visibleSince === null;
      setInterval(() => flush(), FLUSH_MS);
      window.addEventListener('pagehide', onHidden);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') onHidden();
        else if (visibleSince === null) visibleSince = now();
      });
      window.addEventListener('error', (event: ErrorEvent) => {
        track('app_error_raised', { kind: 'error', message_code: errorCode(event.error) }, { oncePerMs: 60_000 });
      });
      window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
        track('app_error_raised', { kind: 'unhandled_rejection', message_code: errorCode(event.reason) }, { oncePerMs: 60_000 });
      });
    } catch {
      // Analytics never breaks the game.
    }
  };

  const resetSample = (): void => {
    frameTimes = [];
    frameSeconds = 0;
    stops = 0;
    longestStop = 0;
  };

  const frame = (dt: number): void => {
    try {
      if (!started || !(dt > 0)) return;
      if (wasHidden) {
        wasHidden = false;
        return;
      }
      if (dt > FRAME_GAP_LIMIT) {
        stops += 1;
        longestStop = Math.max(longestStop, dt);
        return;
      }
      frameTimes.push(dt);
      frameSeconds += dt;
      if (frameSeconds < FRAME_SAMPLE_SECONDS) return;
      track('frame_rate_sampled', {
        fps_avg: Math.round(frameTimes.length / frameSeconds),
        fps_p10: lowFps(frameTimes),
        stutters: stops + frameTimes.filter((time) => time > STUTTER_SECONDS).length,
        longest_ms: Math.round(frameTimes.reduce((longest, time) => Math.max(longest, time), longestStop) * 1000),
      });
      resetSample();
    } catch {
      resetSample();
    }
  };

  return { init, track, flush, frame, enabled };
}

const analytics = createAnalytics({
  key: import.meta.env.VITE_POSTHOG_KEY,
  host: import.meta.env.VITE_POSTHOG_HOST,
  mode: import.meta.env.MODE,
  appVersion: __APP_VERSION__,
  build: import.meta.env.DEV ? 'debug' : 'release',
});

export const initAnalytics = (): void => analytics.init();
export const track = (event: string, props?: Record<string, unknown>, options?: TrackOptions): void => analytics.track(event, props, options);
export const flushAnalytics = (): void => analytics.flush(true);
export const sampleFrame = (dt: number): void => analytics.frame(dt);
