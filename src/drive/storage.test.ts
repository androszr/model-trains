import { describe, expect, it } from 'vitest';
import { browserStore, rawBrowserStorage, safeStore, type KeyValueStore } from './storage';

function mapStore(): KeyValueStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
}

describe('safeStore', () => {
  it('round-trips over a Map-backed fake', () => {
    const store = safeStore(mapStore());
    store.setItem('a', '1');
    expect(store.getItem('a')).toBe('1');
    expect(store.getItem('b')).toBeNull();
  });

  it('turns a getItem that throws into null', () => {
    const store = safeStore({ getItem: () => { throw new Error('blocked'); } });
    expect(store.getItem('a')).toBeNull();
  });

  it('swallows a setItem that throws and stores nothing', () => {
    const fake = mapStore();
    const store = safeStore({ getItem: fake.getItem, setItem: () => { throw new Error('quota'); } });
    expect(() => store.setItem('a', '1')).not.toThrow();
    expect(fake.map.size).toBe(0);
  });

  it('reads a non-string getItem result as null', () => {
    const store = safeStore({ getItem: () => 5 as never });
    expect(store.getItem('a')).toBeNull();
  });

  it('treats a missing candidate or missing methods as empty', () => {
    for (const store of [safeStore(null), safeStore(undefined), safeStore({})]) {
      expect(store.getItem('a')).toBeNull();
      expect(() => store.setItem('a', '1')).not.toThrow();
    }
  });
});

describe('browserStore', () => {
  it('is an empty store that accepts writes when the localStorage getter throws', () => {
    const host = {
      get localStorage(): unknown {
        throw new Error('SecurityError');
      },
    };
    const store = browserStore(host);
    expect(store.getItem('a')).toBeNull();
    expect(() => store.setItem('a', '1')).not.toThrow();
    expect(store.getItem('a')).toBeNull();
  });

  it('is an empty store over a host without localStorage', () => {
    const store = browserStore({});
    expect(store.getItem('a')).toBeNull();
    expect(() => store.setItem('a', '1')).not.toThrow();
  });

  it('round-trips over a host with a Map-backed fake', () => {
    const store = browserStore({ localStorage: mapStore() });
    store.setItem('a', '1');
    expect(store.getItem('a')).toBe('1');
  });
});

describe('rawBrowserStorage', () => {
  it('is null when the localStorage getter throws or there is none', () => {
    expect(rawBrowserStorage({})).toBeNull();
    expect(
      rawBrowserStorage({
        get localStorage(): unknown {
          throw new Error('blocked');
        },
      }),
    ).toBeNull();
  });

  it('is the host storage when present', () => {
    const fake = mapStore();
    expect(rawBrowserStorage({ localStorage: fake })).toBe(fake);
  });
});
