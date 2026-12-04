/**
 * Which throttle action a key press means. Pure: a real `KeyboardEvent` is
 * accepted structurally, and the tests hand in plain objects.
 */
import type { ThrottleAction } from './throttle';

export interface TargetLike {
  readonly tagName?: string;
  readonly isContentEditable?: boolean;
  readonly type?: string;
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

function isRangeTarget(target: KeyLike['target']): boolean {
  return target !== null && typeof target === 'object' && tagNameOf(target) === 'INPUT' && 'type' in target && target.type === 'range';
}

/** True for a text field, a select or anything content-editable — keys typed there are not driving. */
export function isTypingTarget(target: KeyLike['target']): boolean {
  if (target === null || typeof target !== 'object') return false;
  const tag = tagNameOf(target);
  // A range slider takes no text: keys pressed while it has focus still mean what they mean elsewhere.
  if (isRangeTarget(target)) return false;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return 'isContentEditable' in target && target.isContentEditable === true;
}

export interface ThrottleShortcut {
  /** Values of `KeyboardEvent.key` that drive this action, in `aria-keyshortcuts` spelling. */
  readonly keys: readonly string[];
  /** What the key caps show, one entry per cap. */
  readonly caps: readonly string[];
  /** The exact `aria-keyshortcuts` attribute value: `keys` joined by spaces. */
  readonly ariaKeyshortcuts: string;
}

function shortcut(keys: readonly string[], caps: readonly string[]): ThrottleShortcut {
  return { keys, caps, ariaKeyshortcuts: keys.join(' ') };
}

/**
 * The one table of throttle keys. The key handler reads it; the caps and
 * `aria-keyshortcuts` in `index.html` are written by hand and
 * `src/drive/shortcuts.test.ts` fails if they drift from it.
 */
export const THROTTLE_SHORTCUTS: Readonly<Record<ThrottleAction, ThrottleShortcut>> = {
  'notch-up': shortcut(['W', 'ArrowUp'], ['W', '↑']),
  'notch-down': shortcut(['S', 'ArrowDown'], ['S', '↓']),
  stop: shortcut(['Space'], ['Space']),
  reverse: shortcut(['R'], ['R']),
};

const THROTTLE_ACTIONS = Object.keys(THROTTLE_SHORTCUTS) as ThrottleAction[];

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
  // A focused slider keeps its own arrow keys.
  if (event.key.startsWith('Arrow') && isRangeTarget(event.target)) return null;
  const isSpace = event.key === ' ' || event.code === 'Space';
  if ((isSpace || event.key === 'Enter') && tagNameOf(event.target) === 'BUTTON') return null;
  if (isSpace) return 'stop';
  const pressed = event.key.toUpperCase();
  for (const action of THROTTLE_ACTIONS) {
    if (THROTTLE_SHORTCUTS[action].keys.some((key) => key !== 'Space' && key.toUpperCase() === pressed)) return action;
  }
  return null;
}
