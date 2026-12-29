import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAnalytics, errorCode, ID_KEY, OPT_OUT_KEY, sanitizeProps, type AnalyticsConfig } from './analytics';

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, String(value)),
  };
}

const BASE: AnalyticsConfig = { key: 'phc_test', host: 'https://ph.example', mode: 'production', appVersion: '9.9.9', build: 'release', now: () => 1_700_000_000_000 };

let fetchMock: ReturnType<typeof vi.fn>;

function sentBodies(): { api_key: string; batch: { event: string; properties: Record<string, unknown>; timestamp: string }[] }[] {
  return fetchMock.mock.calls.map((call) => JSON.parse((call[1] as { body: string }).body));
}

beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(new Response(null)));
  vi.stubGlobal('window', { addEventListener: vi.fn() });
  vi.stubGlobal('localStorage', memoryStorage());
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('navigator', {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createAnalytics', () => {
  it('does nothing without a key, in test mode or outside a browser', () => {
    for (const config of [{ ...BASE, key: undefined }, { ...BASE, key: '' }, { ...BASE, mode: 'test' }]) {
      const a = createAnalytics(config);
      a.track('app_opened');
      a.flush();
      expect(a.enabled()).toBe(false);
    }
    vi.stubGlobal('window', undefined);
    const a = createAnalytics(BASE);
    a.track('app_opened');
    a.flush();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('respects the opt-out flag', () => {
    vi.stubGlobal('localStorage', memoryStorage({ [OPT_OUT_KEY]: '1' }));
    const a = createAnalytics(BASE);
    a.track('app_opened');
    a.flush();
    expect(a.enabled()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('posts a PostHog batch with the super-properties and a stored anonymous id', () => {
    const a = createAnalytics(BASE);
    a.track('track_painted', { cells: 7, refused_cells: 1 });
    a.flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://ph.example/batch/');
    const [body] = sentBodies();
    expect(body?.api_key).toBe('phc_test');
    expect(body?.batch).toHaveLength(1);
    const event = body?.batch[0];
    expect(event?.event).toBe('track_painted');
    expect(event?.timestamp).toBe(new Date(1_700_000_000_000).toISOString());
    const id = localStorage.getItem(ID_KEY);
    expect(id).toBeTruthy();
    expect(event?.properties).toEqual({ cells: 7, refused_cells: 1, distinct_id: id, app: 'model-trains', app_version: '9.9.9', platform: 'web', build: 'release' });
    expect(event?.properties).not.toHaveProperty('$current_url');
  });

  it('flushes by itself at twenty events', () => {
    const a = createAnalytics(BASE);
    for (let i = 0; i < 20; i += 1) a.track('edit_undone');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentBodies()[0]?.batch).toHaveLength(20);
  });

  it('rate-limits an event per property set with oncePerMs', () => {
    let t = 0;
    const a = createAnalytics({ ...BASE, now: () => t });
    a.track('throttle_changed', { action: 'notch-up' }, { oncePerMs: 60_000 });
    a.track('throttle_changed', { action: 'notch-up' }, { oncePerMs: 60_000 });
    a.track('throttle_changed', { action: 'stop' }, { oncePerMs: 60_000 });
    t = 60_000;
    a.track('throttle_changed', { action: 'notch-up' }, { oncePerMs: 60_000 });
    a.flush();
    expect(sentBodies()[0]?.batch.map((e) => e.properties.action)).toEqual(['notch-up', 'stop', 'notch-up']);
  });

  it('counts per onceKey instead of the property set when one is given', () => {
    let t = 0;
    const a = createAnalytics({ ...BASE, now: () => t });
    const hover = (tool: string, mark: string): void => a.track('edit_hover_previewed', { tool, mark }, { oncePerMs: 300_000, onceKey: tool });
    hover('paint', 'idle');
    hover('paint', 'act');
    hover('remove', 'act');
    t = 299_999;
    hover('paint', 'refused');
    t = 300_000;
    hover('paint', 'act');
    a.flush();
    expect(sentBodies()[0]?.batch.map((e) => `${e.properties.tool} ${e.properties.mark}`)).toEqual(['paint idle', 'remove act', 'paint act']);
  });

  it('never throws when storage and the network fail', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    vi.stubGlobal('fetch', () => {
      throw new Error('offline');
    });
    const a = createAnalytics(BASE);
    expect(() => {
      a.track('app_opened');
      a.flush();
    }).not.toThrow();
  });
});

describe('frame_rate_sampled', () => {
  it('counts the minute’s stutters over 50 ms and its longest wait', () => {
    const a = createAnalytics(BASE);
    a.init();
    a.frame(0.2);
    a.frame(0.0617);
    a.frame(0.05);
    for (let seconds = 0; seconds < 61; seconds += 0.02) a.frame(0.02);
    a.flush();
    const sample = sentBodies().flatMap((body) => body.batch).find((event) => event.event === 'frame_rate_sampled');
    expect(sample?.properties).toMatchObject({ stutters: 2, longest_ms: 200 });
  });

  it('counts a stop over a second with the tab shown, and leaves it out of the frame rate', () => {
    const a = createAnalytics(BASE);
    a.init();
    a.frame(3);
    for (let seconds = 0; seconds < 61; seconds += 0.02) a.frame(0.02);
    a.flush();
    const sample = sentBodies().flatMap((body) => body.batch).find((event) => event.event === 'frame_rate_sampled');
    expect(sample?.properties).toMatchObject({ fps_avg: 50, fps_p10: 50, stutters: 1, longest_ms: 3000 });
  });

  it('counts no gap that spans a hidden tab', () => {
    const page = { visibilityState: 'hidden', addEventListener: vi.fn() };
    vi.stubGlobal('document', page);
    const a = createAnalytics(BASE);
    a.init();
    const turn = page.addEventListener.mock.calls.find((call) => call[0] === 'visibilitychange')?.[1] as () => void;
    // Opened in the background: the first frame's gap is the time away.
    page.visibilityState = 'visible';
    turn();
    a.frame(20);
    a.frame(0.02);
    page.visibilityState = 'hidden';
    turn();
    page.visibilityState = 'visible';
    turn();
    a.frame(30);
    for (let seconds = 0; seconds < 61; seconds += 0.02) a.frame(0.02);
    a.flush();
    const sample = sentBodies().flatMap((body) => body.batch).find((event) => event.event === 'frame_rate_sampled');
    expect(sample?.properties).toMatchObject({ stutters: 0, longest_ms: 20 });
  });
});

describe('sanitizeProps', () => {
  it('keeps short strings, finite numbers, booleans, null and short string lists', () => {
    expect(sanitizeProps({ a: 'x', b: 2, c: true, d: null, e: ['p', 'q'] })).toEqual({ a: 'x', b: 2, c: true, d: null, e: ['p', 'q'] });
  });

  it('drops long strings, objects, non-finite numbers, long or mixed lists and unsafe keys', () => {
    expect(
      sanitizeProps({
        long: 'x'.repeat(65),
        obj: { nested: 1 },
        nan: Number.NaN,
        many: Array.from({ length: 21 }, () => 'a'),
        mixed: ['a', 1],
        fn: () => 1,
        $current_url: 'https://example.com/?q=1',
        'Bad-Key': 1,
      }),
    ).toEqual({});
  });
});

describe('errorCode', () => {
  it('sends the constructor name only, never the message', () => {
    expect(errorCode(new TypeError('secret path /Users/me'))).toBe('TypeError');
    expect(errorCode('a string reason')).toBe('string');
    expect(errorCode(undefined)).toBe('none');
  });
});
