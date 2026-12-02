import { decodeSavedLayout, encodeSavedLayout } from '../track/savedLayout';
import { formatIssues } from '../track/issues';
import type { Layout } from '../track/types';
import { validateLayout } from '../track/validate';
import { readRemembered, removeRemembered, writeRemembered, type StorageLike } from './remembered';

export const SAVED_LAYOUT_KEY = 'model-trains.saved-layout';

export type LoadedLayout =
  | { kind: 'saved'; layout: Layout; base: string | undefined }
  | { kind: 'none' }
  | { kind: 'ignored'; reason: 'unreadable' | 'newer' | 'invalid'; detail: string };

/**
 * Reads the saved layout. It only reads: a copy that cannot be used (damaged, from a newer game,
 * or rejected by the checker) stays in storage until the person saves again or throws it away.
 */
export function loadSavedLayout(storage: StorageLike | null): LoadedLayout {
  const decoded = decodeSavedLayout(readRemembered(storage, SAVED_LAYOUT_KEY));
  switch (decoded.kind) {
    case 'none':
      return { kind: 'none' };
    case 'unreadable':
      return { kind: 'ignored', reason: 'unreadable', detail: decoded.reason };
    case 'newer':
      return { kind: 'ignored', reason: 'newer', detail: `format ${decoded.format}` };
    case 'layout': {
      const issues = validateLayout(decoded.layout);
      if (issues.length > 0) return { kind: 'ignored', reason: 'invalid', detail: formatIssues(issues) };
      return { kind: 'saved', layout: decoded.layout, base: decoded.base };
    }
  }
}

/** Saves a layout the checker accepts; a refused layout or a failed write returns false. */
export function saveLayout(storage: StorageLike | null, layout: Layout, base?: string): boolean {
  if (validateLayout(layout).length > 0) return false;
  return writeRemembered(storage, SAVED_LAYOUT_KEY, encodeSavedLayout(layout, base));
}

/** Throws the saved copy away. */
export function clearSavedLayout(storage: StorageLike | null): boolean {
  return removeRemembered(storage, SAVED_LAYOUT_KEY);
}
