/**
 * Which throttle action a key press means. Pure: a real `KeyboardEvent` is
 * accepted structurally, and the tests hand in plain objects.
 */
import type { ThrottleAction } from './throttle';

export interface TargetLike {
  readonly tagName?: string;
  readonly isContentEditable?: boolean;
}

export interface KeyLike {
  readonly key: string;
  readonly code: string;
  readonly repeat: boolean;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly target: EventTarget | TargetLike | null;
}

function tagNameOf(target: KeyLike['target']): string {
  if (target === null || typeof target !== 'object' || !('tagName' in target)) return '';
  return typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
}

/** True for a text field, a select or anything content-editable — keys typed there are not driving. */
export function isTypingTarget(target: KeyLike['target']): boolean {
  if (target === null || typeof target !== 'object') return false;
  const tag = tagNameOf(target);
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return 'isContentEditable' in target && target.isContentEditable === true;
}

/**
 * Up arrow / W: a notch faster; down arrow / S: a notch slower; Space: stop;
 * R: reverse. `null` for anything else, for a held-down repeat, for any
 * press with Alt, Control or Command (left to the browser, so Command-R still
 * reloads), for keys typed into a field, and for Space or Enter on a focused
 * button — that button's own click fires, and one press must not be two.
 */
export function throttleActionForKey(event: KeyLike): ThrottleAction | null {
  if (event.repeat) return null;
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  if (isTypingTarget(event.target)) return null;
  const isSpace = event.key === ' ' || event.code === 'Space';
  if ((isSpace || event.key === 'Enter') && tagNameOf(event.target) === 'BUTTON') return null;
  switch (event.key) {
    case 'ArrowUp':
    case 'w':
    case 'W':
      return 'notch-up';
    case 'ArrowDown':
    case 's':
    case 'S':
      return 'notch-down';
    case 'r':
    case 'R':
      return 'reverse';
  }
  return isSpace ? 'stop' : null;
}
