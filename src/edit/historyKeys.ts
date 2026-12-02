/**
 * Which history action a key chord means. Pure. Only modifier chords: every
 * plain-key rule (the editor's, the throttle's) returns `null` on Ctrl and
 * Command, so the two can never collide. Cmd+Y is left to the browser.
 */
import { isTypingTarget, type KeyLike } from '../drive/keys';

export type HistoryAction = 'undo' | 'redo';

export interface HistoryKeyLike extends KeyLike {
  readonly shiftKey: boolean;
}

export function historyActionForKey(event: HistoryKeyLike): HistoryAction | null {
  if (event.repeat || event.altKey || isTypingTarget(event.target)) return null;
  if (!event.ctrlKey && !event.metaKey) return null;
  const isZ = event.key === 'z' || event.key === 'Z' || event.code === 'KeyZ';
  const isY = event.key === 'y' || event.key === 'Y' || event.code === 'KeyY';
  if (isZ) return event.shiftKey ? 'redo' : 'undo';
  if (isY && event.ctrlKey && !event.shiftKey) return 'redo';
  return null;
}
