/**
 * The one DOM adapter for the throttle: a delegated click on the panel's
 * buttons, a keydown on the window, and painting the readout. It holds no
 * rule — the key mapping is `keys.ts`, the driving is `throttle.ts`.
 * Mobile and desktop share it: a finger tap and a mouse click both arrive as
 * `click`.
 */
import { throttleActionForKey } from './keys';
import { asTrainKind, type TrainKind } from './train';
import { describeThrottle, type ThrottleAction, throttlePhase, type ThrottleState } from './throttle';

export interface ThrottleControls {
  render(state: ThrottleState): void;
  dispose(): void;
}

/**
 * A mouse click must not leave the button focused: the next Space would
 * then target the button, be left to it, and press it again instead of
 * stopping. Tab-ing through the panel is untouched; but focus left on a
 * panel button by an earlier Tab is dropped when the mouse takes over, or
 * the next Space would press that button rather than stop.
 */
function blurPanelButtons(panel: HTMLElement | null, event: MouseEvent, selector: string): void {
  // Focus may sit anywhere in the whole driving panel, not only in this row.
  const scope = panel?.closest<HTMLElement>('#throttle') ?? panel;
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest(selector);
  if (!button || !panel?.contains(button)) return;
  event.preventDefault();
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && scope?.contains(focused)) focused.blur();
}

const ACTIONS: readonly ThrottleAction[] = ['notch-up', 'notch-down', 'stop', 'reverse'];

function asAction(value: string | undefined): ThrottleAction | null {
  return ACTIONS.find((action) => action === value) ?? null;
}

/**
 * `panel` and `readout` may be missing: the keyboard still drives, and
 * nothing is painted.
 */
export function attachThrottleControls(
  panel: HTMLElement | null,
  readout: HTMLElement | null,
  onAction: (action: ThrottleAction) => void,
): ThrottleControls {
  const onClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLElement>('[data-action]');
    if (!button || !panel?.contains(button)) return;
    const action = asAction(button.dataset.action);
    if (action) onAction(action);
  };
  const onMouseDown = (event: MouseEvent): void => blurPanelButtons(panel, event, '[data-action]');
  const onKeyDown = (event: KeyboardEvent): void => {
    const action = throttleActionForKey(event);
    if (!action) return;
    // Space and the arrows would otherwise scroll; mapped keys are ours.
    event.preventDefault();
    onAction(action);
  };

  panel?.addEventListener('click', onClick);
  panel?.addEventListener('mousedown', onMouseDown);
  window.addEventListener('keydown', onKeyDown);

  let lastText: string | undefined;
  let lastPhase: string | undefined;
  let lastDirection: string | undefined;

  return {
    render(state) {
      // Written only on change: painting every frame would force layout.
      const text = describeThrottle(state);
      if (readout && text !== lastText) readout.textContent = text;
      lastText = text;
      const phase = throttlePhase(state);
      if (panel && phase !== lastPhase) panel.dataset.phase = phase;
      lastPhase = phase;
      if (panel && state.direction !== lastDirection) panel.dataset.direction = state.direction;
      lastDirection = state.direction;
    },
    dispose() {
      panel?.removeEventListener('click', onClick);
      panel?.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    },
  };
}

export interface TrainControls {
  render(kind: TrainKind): void;
  dispose(): void;
}

/**
 * The Freight / Passenger row: a delegated click on `[data-train]` buttons
 * reports the chosen kind. No key is bound; `panel` may be missing.
 */
export function attachTrainControls(panel: HTMLElement | null, onChoose: (kind: TrainKind) => void): TrainControls {
  const onClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLElement>('button[data-train]');
    if (!button || !panel?.contains(button)) return;
    onChoose(asTrainKind(button.dataset.train));
  };
  const onMouseDown = (event: MouseEvent): void => blurPanelButtons(panel, event, 'button[data-train]');

  panel?.addEventListener('click', onClick);
  panel?.addEventListener('mousedown', onMouseDown);

  let lastKind: TrainKind | undefined;
  return {
    render(kind) {
      // Written only on change, like the throttle's paint.
      if (!panel || kind === lastKind) return;
      lastKind = kind;
      panel.dataset.train = kind;
      for (const button of panel.querySelectorAll<HTMLElement>('button[data-train]')) {
        button.setAttribute('aria-pressed', button.dataset.train === kind ? 'true' : 'false');
      }
    },
    dispose() {
      panel?.removeEventListener('click', onClick);
      panel?.removeEventListener('mousedown', onMouseDown);
    },
  };
}
