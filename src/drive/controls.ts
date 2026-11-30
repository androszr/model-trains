/**
 * The one DOM adapter for the throttle: a delegated click on the panel's
 * buttons, a keydown on the window, and painting the readout. It holds no
 * rule — the key mapping is `keys.ts`, the driving is `throttle.ts`.
 * Mobile and desktop share it: a finger tap and a mouse click both arrive as
 * `click`.
 */
import { asWagonChange, describeWagons, type WagonChange } from './consist';
import { formatFraction, gaugeReading } from './gauge';
import { throttleActionForKey } from './keys';
import { asTrainKind, type TrainKind } from './train';
import { MAX_WAGON_COUNT } from '../track/wagons';
import { describeThrottle, type ThrottleAction, throttlePhase, type ThrottleState } from './throttle';

export interface ThrottleControls {
  render(state: ThrottleState): void;
  dispose(): void;
}

const ACTIONS: readonly ThrottleAction[] = ['notch-up', 'notch-down', 'stop', 'reverse'];

function asAction(value: string | undefined): ThrottleAction | null {
  return ACTIONS.find((action) => action === value) ?? null;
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
 * `panel`, `readout` and `gauge` may be missing: the keyboard still drives,
 * and nothing is painted. The gauge shows the chosen notch and the actual
 * speed (see `gauge.ts`), written as data attributes and custom properties.
 */
export function attachThrottleControls(
  panel: HTMLElement | null,
  readout: HTMLElement | null,
  onAction: (action: ThrottleAction) => void,
  gauge: HTMLElement | null = null,
): ThrottleControls {
  const onClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLElement>('[data-action]');
    if (!button || !panel?.contains(button)) return;
    const action = asAction(button.dataset.action);
    if (action) onAction(action);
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
    onAction(action);
  };

  panel?.addEventListener('click', onClick);
  panel?.addEventListener('mousedown', onMouseDown);
  window.addEventListener('keydown', onKeyDown);

  let lastText: string | undefined;
  let lastPhase: string | undefined;
  let lastDirection: string | undefined;
  let lastNotch: string | undefined;
  let lastSpeed: string | undefined;
  let lastTarget: string | undefined;
  let lastLagging: string | undefined;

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
      if (gauge) {
        const g = gaugeReading(state);
        const notch = String(g.notch);
        if (notch !== lastNotch) gauge.dataset.notch = notch;
        lastNotch = notch;
        const speed = formatFraction(g.speedFraction);
        if (speed !== lastSpeed) gauge.style.setProperty('--speed', speed);
        lastSpeed = speed;
        const target = formatFraction(g.targetFraction);
        if (target !== lastTarget) gauge.style.setProperty('--target', target);
        lastTarget = target;
        const lagging = String(g.lagging);
        if (lagging !== lastLagging) gauge.dataset.lagging = lagging;
        lastLagging = lagging;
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
