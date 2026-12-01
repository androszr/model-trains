/** Which sound action a key press means. Pure, like the throttle's key map. */
import { isTypingTarget, type KeyLike } from '../drive/keys';

export type SoundAction = 'whistle' | 'mute';

export function soundActionForKey(event: KeyLike): SoundAction | null {
  if (event.repeat) return null;
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  if (isTypingTarget(event.target)) return null;
  switch (event.key) {
    case 'h':
    case 'H':
      return 'whistle';
    case 'm':
    case 'M':
      return 'mute';
  }
  return null;
}

/**
 * Whether a key is the whistle key, for `keyup`. It deliberately ignores
 * `repeat`, modifiers and the typing target: a release must always release, or
 * the whistle sticks when Shift or Command is pressed mid-hold.
 */
export function isWhistleKey(event: Pick<KeyLike, 'key' | 'code'>): boolean {
  return event.key === 'h' || event.key === 'H' || event.code === 'KeyH';
}
