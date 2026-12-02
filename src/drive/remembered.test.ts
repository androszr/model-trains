import { describe, expect, it } from 'vitest';
import { rawBrowserStorage } from './storage';
import { readRemembered, removeRemembered, writeRemembered, type StorageLike } from './remembered';

function mapStorage(): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

const refuse = (): never => {
  throw new Error('blocked');
};
const broken: StorageLike = { getItem: refuse, setItem: refuse, removeItem: refuse };

describe('remembered storage', () => {
  it('writes then reads a value', () => {
    const storage = mapStorage();
    expect(writeRemembered(storage, 'k', 'v')).toBe(true);
    expect(readRemembered(storage, 'k')).toBe('v');
  });

  it('reads a missing key as null', () => {
    expect(readRemembered(mapStorage(), 'k')).toBeNull();
  });

  it('reads null from a storage that throws', () => {
    expect(readRemembered(broken, 'k')).toBeNull();
  });

  it('reads a non-string result as null', () => {
    expect(readRemembered({ ...mapStorage(), getItem: () => 5 as never }, 'k')).toBeNull();
  });

  it('reports false when a write throws', () => {
    expect(writeRemembered(broken, 'k', 'v')).toBe(false);
  });

  it('does nothing without storage', () => {
    expect(readRemembered(null, 'k')).toBeNull();
    expect(writeRemembered(null, 'k', 'v')).toBe(false);
  });

  it('remove deletes a key from a Map-backed fake', () => {
    const storage = mapStorage();
    writeRemembered(storage, 'k', 'v');
    expect(removeRemembered(storage, 'k')).toBe(true);
    expect(storage.map.has('k')).toBe(false);
  });

  it('remove reports false on a storage that throws or on null', () => {
    expect(removeRemembered(broken, 'k')).toBe(false);
    expect(removeRemembered(null, 'k')).toBe(false);
  });

  it('finds no storage when the host has none or its getter throws', () => {
    expect(rawBrowserStorage({})).toBeNull();
    const blocked = {
      get localStorage(): unknown {
        throw new Error('blocked');
      },
    };
    expect(rawBrowserStorage(blocked)).toBeNull();
  });
});
