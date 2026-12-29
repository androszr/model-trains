/**
 * The DOM adapter for sound: the Whistle button in the throttle panel, the
 * mute button, the H and M keys, the first-gesture unlock and the hidden-tab
 * pause. It holds no rule — the key map is `keys.ts`, the audio is `player.ts`.
 * Mobile and desktop share it: a mouse and a finger both arrive as `pointer*`
 * on the Whistle button (held while the press lasts); a keyboard activation of
 * the button arrives as a `click` with no detail; H is the desktop-only key.
 * Every way a hold can end (release, cancel, leave, blur, hidden tab) is sent
 * as an event for `hold.ts` to settle; this file holds no timing rule.
 */
import type { WhistleHoldEvent } from './hold';
import { isWhistleKey, soundActionForKey } from './keys';

export interface SoundControls {
  render(muted: boolean): void;
  dispose(): void;
}

export interface SoundHandlers {
  onAction(action: 'mute'): void;
  /** A press, release or release-all of the held whistle; the timing is `hold.ts`'s. */
  onWhistle(event: WhistleHoldEvent): void;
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
  const whistleButton = throttlePanel?.querySelector<HTMLElement>('[data-sound="whistle"]') ?? null;
  const pressPointer = (): void => {
    // The button's own listener runs before the window's, so unlock first, as a key press does.
    onGesture();
    handlers.onWhistle({ type: 'press', source: 'pointer' });
  };
  // Focus moves in mousedown's default action, so stop it there (the drive panel's idiom)
  // and drop focus a Tab left on any panel button, or the next Space would press it.
  const onWhistleMouseDown = (event: MouseEvent): void => {
    event.preventDefault();
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && throttlePanel?.contains(focused)) focused.blur();
  };
  const releasePointer = (): void => handlers.onWhistle({ type: 'release', source: 'pointer' });
  const noMenu = (event: Event): void => event.preventDefault();
  // A mouse press was already handled as pointerdown/up: its click is ignored.
  // Only a keyboard activation (Space or Enter on the focused button) has no detail.
  const onPanelClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLElement>('[data-sound]');
    if (!button || !throttlePanel?.contains(button)) return;
    if (button.dataset.sound !== 'whistle' || event.detail > 0) return;
    handlers.onWhistle({ type: 'press', source: 'key' });
    handlers.onWhistle({ type: 'release', source: 'key' });
  };
  const onMuteClick = (event: MouseEvent): void => {
    handlers.onAction('mute');
    release(event);
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    const action = soundActionForKey(event);
    if (action === 'whistle') handlers.onWhistle({ type: 'press', source: 'key' });
    else if (action) handlers.onAction(action);
  };
  // A release must always release, whatever else is held down, or the whistle sticks.
  const onKeyUp = (event: KeyboardEvent): void => {
    if (isWhistleKey(event)) handlers.onWhistle({ type: 'release', source: 'key' });
  };
  const onBlur = (): void => handlers.onWhistle({ type: 'release-all' });
  const onVisibility = (): void => {
    if (document.hidden) {
      handlers.onWhistle({ type: 'release-all' });
      handlers.onHidden();
    }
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
  // No pointer capture: it would suppress `pointerleave`, which ends the whistle
  // when the pointer slides off the button.
  whistleButton?.addEventListener('mousedown', onWhistleMouseDown);
  whistleButton?.addEventListener('pointerdown', pressPointer);
  whistleButton?.addEventListener('pointerup', releasePointer);
  whistleButton?.addEventListener('pointercancel', releasePointer);
  whistleButton?.addEventListener('pointerleave', releasePointer);
  whistleButton?.addEventListener('contextmenu', noMenu);
  // The unlock listeners go first so the first key press unlocks the sound
  // before its own action (a first H still whistles).
  for (const type of GESTURES) window.addEventListener(type, onGesture);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVisibility);

  let lastMuted: boolean | undefined;
  return {
    render(muted) {
      if (muted === lastMuted) return;
      lastMuted = muted;
      // The label says how the sound is now; no aria-pressed, which would read "Sound off, pressed".
      if (muteButton) {
        // The tile keeps its one word; the crossed-out picture and the name say how the sound is.
        const label = muteButton.querySelector?.('.label') ?? muteButton;
        label.textContent = 'Sound';
        muteButton.setAttribute('aria-label', muted ? 'Sound off' : 'Sound on');
        muteButton.setAttribute('data-muted', String(muted));
      }
    },
    dispose() {
      throttlePanel?.removeEventListener('click', onPanelClick);
      muteButton?.removeEventListener('click', onMuteClick);
      whistleButton?.removeEventListener('mousedown', onWhistleMouseDown);
      whistleButton?.removeEventListener('pointerdown', pressPointer);
      whistleButton?.removeEventListener('pointerup', releasePointer);
      whistleButton?.removeEventListener('pointercancel', releasePointer);
      whistleButton?.removeEventListener('pointerleave', releasePointer);
      whistleButton?.removeEventListener('contextmenu', noMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      for (const type of GESTURES) window.removeEventListener(type, onGesture);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
