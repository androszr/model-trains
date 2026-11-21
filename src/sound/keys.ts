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
