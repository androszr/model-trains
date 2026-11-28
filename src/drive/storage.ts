/**
 * The one browser-storage adapter. Every read and write the game makes goes
 * through a store built here, so a browser with storage switched off, full or
 * in a private window behaves exactly like one with nothing saved.
 */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Wraps a candidate store so a missing method, a throw or a non-string result never escapes. */
export function safeStore(candidate: Partial<KeyValueStore> | null | undefined): KeyValueStore {
  return {
    getItem(key) {
      try {
        const value = candidate?.getItem?.(key);
        return typeof value === 'string' ? value : null;
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        candidate?.setItem?.(key, value);
      } catch {
        // Quota or blocked storage: the same as nothing saved.
      }
    },
  };
}

/** The page's own storage. Reading the property can itself throw when storage is blocked. */
export function browserStore(host: { localStorage?: unknown } = globalThis as never): KeyValueStore {
  try {
    return safeStore(host.localStorage as Partial<KeyValueStore> | null | undefined);
  } catch {
    return safeStore(null);
  }
}
