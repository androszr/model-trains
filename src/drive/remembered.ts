import { rawBrowserStorage } from './storage';

/**
 * Guarded reads, writes and deletes over the browser's storage, each reporting whether it worked.
 * The `localStorage` property itself is read in `./storage` (the one file that names it); here a
 * missing store, a throw or a refusal is the same as nothing saved.
 */
export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function browserStorage(): StorageLike | null {
  return rawBrowserStorage();
}

export function readRemembered(storage: StorageLike | null, key: string): string | null {
  if (!storage) return null;
  try {
    const value = storage.getItem(key);
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

export function writeRemembered(storage: StorageLike | null, key: string, value: string): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeRemembered(storage: StorageLike | null, key: string): boolean {
  if (!storage) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
