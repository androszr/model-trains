/**
 * The editor's undo history: a pure past / present / future of `Layout`
 * references. `applyTool` never mutates a layout, so holding the object is
 * holding the snapshot. Every function returns the very same history when
 * there is nothing to do, mirroring `applyTool`. In memory only.
 */
import type { Layout } from '../track/types';

/** How many steps back are kept. */
export const HISTORY_LIMIT = 100;

export interface EditHistory {
  /** Oldest first. */
  readonly past: readonly Layout[];
  readonly present: Layout;
  /** Nearest first. */
  readonly future: readonly Layout[];
}

/** A fresh app on `layout` keeps the history handed over only when it ends on that very layout. */
export function resumeHistory(layout: Layout, carried?: EditHistory): EditHistory {
  return carried && carried.present === layout ? carried : createHistory(layout);
}

export function createHistory(layout: Layout): EditHistory {
  return { past: [], present: layout, future: [] };
}

/** A changed layout is a new step and discards the redo steps; the same object records nothing. */
export function pushEdit(history: EditHistory, layout: Layout): EditHistory {
  if (layout === history.present) return history;
  return { past: [...history.past, history.present].slice(-HISTORY_LIMIT), present: layout, future: [] };
}

export function undo(history: EditHistory): EditHistory {
  const previous = history.past[history.past.length - 1];
  if (previous === undefined) return history;
  return { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future] };
}

export function redo(history: EditHistory): EditHistory {
  const next = history.future[0];
  if (next === undefined) return history;
  return { past: [...history.past, history.present], present: next, future: history.future.slice(1) };
}

export function canUndo(history: EditHistory): boolean {
  return history.past.length > 0;
}

export function canRedo(history: EditHistory): boolean {
  return history.future.length > 0;
}
