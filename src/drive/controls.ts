/**
 * The one DOM adapter for the driving bar: a delegated click on its buttons, a
 * keydown on the window, and painting the big button and the speed bar. It
 * holds no rule — the key mapping is `keys.ts`, a press is `driveBar.ts`.
 * Mobile and desktop share it: a finger tap and a mouse click both arrive as
 * `click`.
 */
import { asWagonChange, describeWagons, type WagonChange } from './consist';
import type { DriveButton, DriveFace } from './driveBar';
import { formatFraction, gaugeReading } from './gauge';
import { throttleActionForKey } from './keys';
import { asTrainKind, type TrainKind } from './train';
import { MAX_WAGON_COUNT } from '../track/wagons';
import type { ThrottleAction, ThrottleState } from './throttle';

export interface ThrottleControls {
  render(state: ThrottleState, face: DriveFace): void;
  dispose(): void;
}

/** What each button's `data-action` presses; the big one carries `stop`, the key it shows. */
const CLICKED: Readonly<Record<ThrottleAction, DriveButton>> = { 'notch-up': 'faster', 'notch-down': 'slower', stop: 'go-stop', reverse: 'back' };
/** The same by key, except that Space only ever stops. */
const KEYED: Readonly<Record<ThrottleAction, DriveButton>> = { ...CLICKED, stop: 'stop' };
const FACE_WORD: Readonly<Record<DriveFace, string>> = { go: 'GO', stop: 'STOP' };

function asAction(value: string | undefined): ThrottleAction | null {
  return value !== undefined && Object.hasOwn(CLICKED, value) ? (value as ThrottleAction) : null;
}

/**
 * A mousedown handler for `panel`: a press on a button matching `selector`
 * is kept from focusing it, and drops focus a Tab left on any button inside
 * `focusScope` (the whole driving panel, so the next Space still stops).
 */
function blurPanelButtons(
  panel: HTMLElement | null,
  selector: string,
  focusScope: HTMLElement | null = panel,
): (event: MouseEvent) => void {
  return (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest(selector);
    if (!button || !panel?.contains(button)) return;
    event.preventDefault();
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focusScope?.contains(focused)) focused.blur();
  };
}

/**
 * `panel` and `gauge` may be missing: the keyboard still drives, and nothing
 * is painted. The big button's `data-face` and word say what a press does; the
 * gauge's `--speed` is the train's speed as a share of the top speed.
 */
export function attachThrottleControls(
  panel: HTMLElement | null,
  onPress: (button: DriveButton) => void,
  gauge: HTMLElement | null = null,
): ThrottleControls {
  const onClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLElement>('[data-action]');
    if (!button || !panel?.contains(button)) return;
    const action = asAction(button.dataset.action);
    if (action) onPress(CLICKED[action]);
  };
  // A mouse click must not leave the button focused: the next Space would
  // then target the button, be left to it, and press it again instead of
  // stopping. Tab-ing through the panel is untouched; but focus left on a
  // panel button by an earlier Tab is dropped when the mouse takes over, or
  // the next Space would press that button rather than stop.
  const onMouseDown = blurPanelButtons(panel, '[data-action]');
  const onKeyDown = (event: KeyboardEvent): void => {
    const action = throttleActionForKey(event);
    if (!action) return;
    // Space and the arrows would otherwise scroll; mapped keys are ours.
    event.preventDefault();
    onPress(KEYED[action]);
  };

  panel?.addEventListener('click', onClick);
  panel?.addEventListener('mousedown', onMouseDown);
  window.addEventListener('keydown', onKeyDown);

  const big = panel?.querySelector?.<HTMLElement>('[data-action="stop"]') ?? null;
  let lastFace: DriveFace | undefined;
  let lastSpeed: string | undefined;

  return {
    render(state, face) {
      // Written only on change: painting every frame would force layout.
      if (big && face !== lastFace) {
        big.dataset.face = face;
        const label = big.querySelector?.('.label') ?? big;
        label.textContent = FACE_WORD[face];
        lastFace = face;
      }
      if (gauge) {
        const speed = formatFraction(gaugeReading(state).speedFraction);
        if (speed !== lastSpeed) gauge.style.setProperty('--speed', speed);
        lastSpeed = speed;
      }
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

export interface WagonControls {
  render(count: number, enabled: boolean, kind?: TrainKind): void;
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
  // Focus may sit anywhere in the whole driving panel, not only in this row.
  // Looked up on each press: the row may be moved into the panel after it is attached.
  const onMouseDown = (event: MouseEvent): void =>
    blurPanelButtons(panel, 'button[data-train]', panel?.closest<HTMLElement>('#throttle') ?? panel)(event);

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

/**
 * The wagon row: a delegated click on its `[data-wagons]` buttons, painting
 * the count and greying the buttons out. It holds no rule — that is
 * `consist.ts`. Tap and click both arrive as `click`.
 */
export function attachWagonControls(
  panel: HTMLElement | null,
  readout: HTMLElement | null,
  onChange: (change: WagonChange) => void,
  focusScope: HTMLElement | null = panel,
): WagonControls {
  const onClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLElement>('[data-wagons]');
    if (!button || !panel?.contains(button)) return;
    const change = asWagonChange(button.dataset.wagons);
    if (change) onChange(change);
  };
  const onMouseDown = blurPanelButtons(panel, '[data-wagons]', focusScope);
  panel?.addEventListener('click', onClick);
  panel?.addEventListener('mousedown', onMouseDown);

  let lastCount: number | undefined;
  let lastKind: TrainKind | undefined;
  return {
    render(count, enabled, kind = 'freight') {
      if (count !== lastCount || kind !== lastKind) {
        if (readout) readout.textContent = describeWagons(count, kind);
        if (panel) panel.dataset.count = String(count);
        lastCount = count;
        lastKind = kind;
      }
      if (!panel) return;
      for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-wagons]')) {
        const change = asWagonChange(button.dataset.wagons);
        const disabled =
          !enabled || (change === 'add-wagon' && count >= MAX_WAGON_COUNT) || (change === 'remove-wagon' && count <= 0);
        if (button.disabled !== disabled) button.disabled = disabled;
        const title = disabled ? (enabled ? (change === 'add-wagon' ? 'At most eight wagons' : 'No wagons left to take off') : 'Stop the train to change its length') : '';
        if (button.title !== title) button.title = title;
      }
    },
    dispose() {
      panel?.removeEventListener('click', onClick);
      panel?.removeEventListener('mousedown', onMouseDown);
    },
  };
}
