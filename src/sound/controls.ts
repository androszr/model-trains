/**
 * The DOM adapter for sound: the Whistle button in the throttle panel, the
 * mute button, the H and M keys, the first-gesture unlock and the hidden-tab
 * pause. It holds no rule — the key map is `keys.ts`, the audio is `player.ts`.
 * Mobile and desktop share it: a tap and a click both arrive as `click`, and
 * `pointerdown` covers both for the unlock.
 */
import { type SoundAction, soundActionForKey } from './keys';

export interface SoundControls {
  render(muted: boolean): void;
  dispose(): void;
}

export interface SoundHandlers {
  onAction(action: SoundAction): void;
  /** Called on every gesture until `isRunning` says the sound can play. */
  onUnlock(): void;
  isRunning(): boolean;
  onHidden(): void;
  onVisible(): void;
}

/**
 * `throttlePanel` and `muteButton` may be missing: the keys still work.
 */
export function attachSoundControls(
  throttlePanel: HTMLElement | null,
  muteButton: HTMLElement | null,
  handlers: SoundHandlers,
): SoundControls {
  // A mouse click (detail > 0) must not leave the button focused, or the next
  // Space would press it instead of stopping the engine.
  const release = (event: MouseEvent): void => {
    if (event.detail > 0 && event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
  };
  const onPanelClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLElement>('[data-sound]');
    if (!button || !throttlePanel?.contains(button)) return;
    if (button.dataset.sound !== 'whistle') return;
    handlers.onAction('whistle');
    if (event.detail > 0) button.blur();
  };
  const onMuteClick = (event: MouseEvent): void => {
    handlers.onAction('mute');
    release(event);
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    const action = soundActionForKey(event);
    if (action) handlers.onAction(action);
  };
  const onVisibility = (): void => {
    if (document.hidden) handlers.onHidden();
    else handlers.onVisible();
  };

  // Unlock on gestures that count as a user activation: touch activates on
  // pointerup / touchend / click, not on pointerdown, and some keys (Escape)
  // never activate. So the listeners stay until the context is running; each
  // gesture retries, and the first one that finds it running disarms them.
  const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
  let unlockArmed = true;
  const disarm = (): void => {
    unlockArmed = false;
    for (const type of GESTURES) window.removeEventListener(type, onGesture);
  };
  function onGesture(): void {
    if (!unlockArmed) return;
    handlers.onUnlock();
    if (handlers.isRunning()) disarm();
  }

  throttlePanel?.addEventListener('click', onPanelClick);
  muteButton?.addEventListener('click', onMuteClick);
  // The unlock listeners go first so the first key press unlocks the sound
  // before its own action (a first H still whistles).
  for (const type of GESTURES) window.addEventListener(type, onGesture);
  window.addEventListener('keydown', onKeyDown);
  document.addEventListener('visibilitychange', onVisibility);

  let lastMuted: boolean | undefined;
  return {
    render(muted) {
      if (muted === lastMuted) return;
      lastMuted = muted;
      // The label says what a press does; no aria-pressed, which would read "Unmute, pressed".
      if (muteButton) {
        // The word goes into the `.label` child so the icon survives; older markup gets the button's own text.
        const label = muteButton.querySelector?.('.label') ?? muteButton;
        label.textContent = muted ? 'Unmute' : 'Mute';
        muteButton.setAttribute('data-muted', String(muted));
      }
    },
    dispose() {
      throttlePanel?.removeEventListener('click', onPanelClick);
      muteButton?.removeEventListener('click', onMuteClick);
      window.removeEventListener('keydown', onKeyDown);
      for (const type of GESTURES) window.removeEventListener(type, onGesture);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
