/**
 * The one DOM adapter for the editor: the Edit layout toggle, the tool strip,
 * the problems output and the window's key press. It holds no rule — the tool
 * rules are `edit.ts`, the key mapping `keys.ts`. A finger tap and a mouse
 * click both arrive as `click`. Every text write is `textContent`.
 */
import { MAX_HILL_HEIGHT, MIN_HILL_HEIGHT } from '../track/constants';
import { type BoardAxis, type BoardSize, sameBoardSize, stepBoardSize } from './boardSize';
import { type Layer, LAYERS, STROKE_TOOLS, type Tool, TOOLS } from './edit';
import { HILL_HEIGHT_STEP } from './hill';
import { editActionForKey } from './keys';
import { type HistoryAction, historyActionForKey } from './historyKeys';
import { isNoTrim, type Side, SIDES, sameTrim, stepTrim, type Trim } from './resize';

export interface EditElements {
  panel: HTMLElement | null;
  toggle: HTMLElement | null;
  tools: HTMLElement | null;
  problems: HTMLElement | null;
  /** The `.edit-hill` row: the height slider, its readout and the hint; hidden unless the layout has a hill. */
  hill?: HTMLElement | null;
  hillHeight?: HTMLInputElement | null;
  hillValue?: HTMLElement | null;
  /** The Clear board button. */
  clear?: HTMLElement | null;
  /** The in-page Yes / No question; its buttons carry `data-confirm="yes"` and `"no"`. */
  confirm?: HTMLElement | null;
  /** The Wide and Deep readouts inside the question; numbers only. */
  sizeCols?: HTMLElement | null;
  sizeRows?: HTMLElement | null;
  /** The Resize table button. */
  resize?: HTMLElement | null;
  /** The in-page resize question: `[data-edge]` steppers, `[data-edge-value]` readouts, `data-resize="yes"` and `"no"`. */
  resizeConfirm?: HTMLElement | null;
  /** The size line and the removal sentence inside the resize question. */
  resizeSize?: HTMLElement | null;
  resizeRemoval?: HTMLElement | null;
}

export interface EditHandlers {
  onToggle(): void;
  onTool(tool: Tool): void;
  onLayer(layer: Layer): void;
  onHistory(action: HistoryAction): void;
  onHillHeight(height: number): void;
  onHillStep(delta: -1 | 1): void;
  onClear(): void;
  onConfirmClear(): void;
  onCancelClear(): void;
  /** A − or + under Wide or Deep inside the question. */
  onSizeStep(axis: BoardAxis, delta: -1 | 1): void;
  onResize(): void;
  /** A − or + on one side inside the resize question. */
  onResizeStep(side: Side, delta: -1 | 1): void;
  onConfirmResize(): void;
  onCancelResize(): void;
}

/** What the open resize question shows: the trim so far, the current table, the table it gives, and what it removes. */
export interface ResizeView {
  trim: Trim;
  board: BoardSize;
  size: BoardSize;
  removal: string;
}

export interface EditView {
  editing: boolean;
  tool: Tool;
  layer: Layer;
  problems: string;
  note: string | null;
  canUndo: boolean;
  canRedo: boolean;
  /** The hill's height, or `null` for no hill (or not editing): the row is hidden. */
  hillHeight: number | null;
  /** The Clear board question is open: everything else in the editor waits for the answer. */
  confirming: boolean;
  /** The size shown in the question while it is open, `null` otherwise. */
  boardSize: BoardSize | null;
  /** The Resize table question is open: everything else in the editor waits for the answer, as it does for Clear board. */
  resizing: boolean;
  /** What the resize question shows while it is open, `null` otherwise. */
  resize: ResizeView | null;
}

export interface EditControls {
  render(view: EditView): void;
  dispose(): void;
}

function asHistory(value: string | undefined): HistoryAction | null {
  return value === 'undo' || value === 'redo' ? value : null;
}

function asTool(value: string | undefined): Tool | null {
  return [...TOOLS, ...STROKE_TOOLS].find((tool) => tool === value) ?? null;
}

function asAxis(value: string | undefined): BoardAxis | null {
  return value === 'cols' || value === 'rows' ? value : null;
}

function asDelta(value: string | undefined): -1 | 1 | null {
  return value === '-1' ? -1 : value === '1' ? 1 : null;
}

function asSide(value: string | undefined): Side | null {
  return SIDES.find((side) => side === value) ?? null;
}

/** A side's count as shown: `+2`, `0`, `−3` (a true minus sign). */
function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `\u2212${-n}` : '0';
}

function sameResize(a: ResizeView | null | undefined, b: ResizeView | null): boolean {
  if (!a || !b) return a === b;
  return sameTrim(a.trim, b.trim) && sameBoardSize(a.board, b.board) && a.removal === b.removal;
}

function asLayer(value: string | undefined): Layer | null {
  return LAYERS.find((layer) => layer === value) ?? null;
}

/** A mouse press on a button inside `target` is kept from focusing it, so a later Space cannot press it again. */
function keepFocusOff(target: HTMLElement | null): (event: MouseEvent) => void {
  return (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest('button');
    if (!button || !target?.contains(button)) return;
    event.preventDefault();
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && target.contains(focused)) focused.blur();
  };
}

/** Every element may be `null`: the keyboard still works and nothing is painted. */
export function attachEditControls(elements: EditElements | undefined, handlers: EditHandlers): EditControls {
  const { panel = null, toggle = null, tools = null, problems = null, hill = null, hillHeight = null, hillValue = null, clear = null, confirm = null, sizeCols = null, sizeRows = null, resize = null, resizeConfirm = null, resizeSize = null, resizeRemoval = null } = elements ?? {};
  if (hillHeight) {
    // The page carries no number of its own: the range is the checker's.
    hillHeight.min = String(MIN_HILL_HEIGHT);
    hillHeight.max = String(MAX_HILL_HEIGHT);
    hillHeight.step = String(HILL_HEIGHT_STEP);
  }
  const onHillInput = (): void => handlers.onHillHeight(hillHeight?.valueAsNumber ?? Number.NaN);
  const onToggleClick = (): void => handlers.onToggle();
  const onToolClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const layerButton = event.target.closest<HTMLElement>('[data-layer]');
    if (layerButton && tools?.contains(layerButton)) {
      const layer = asLayer(layerButton.dataset.layer);
      if (layer) handlers.onLayer(layer);
      return;
    }
    const stepButton = event.target.closest<HTMLElement>('[data-history]');
    if (stepButton && tools?.contains(stepButton)) {
      const action = asHistory(stepButton.dataset.history);
      if (action) handlers.onHistory(action);
      return;
    }
    const button = event.target.closest<HTMLElement>('[data-tool]');
    if (!button || !tools?.contains(button)) return;
    const tool = asTool(button.dataset.tool);
    if (tool) handlers.onTool(tool);
  };
  let lastView: EditView | undefined;
  // One question at a time: neither button opens its question while either is open.
  const prompting = (): boolean => lastView?.confirming === true || lastView?.resizing === true;
  const onClearClick = (): void => {
    if (prompting()) return;
    handlers.onClear();
  };
  const onResizeButtonClick = (): void => {
    if (prompting()) return;
    handlers.onResize();
  };
  const onResizeClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const stepper = event.target.closest<HTMLElement>('[data-edge]');
    if (stepper && resizeConfirm?.contains(stepper)) {
      const side = asSide(stepper.dataset.edge);
      const delta = asDelta(stepper.dataset.step);
      if (side && delta) handlers.onResizeStep(side, delta);
      return;
    }
    const button = event.target.closest<HTMLElement>('[data-resize]');
    if (!button || !resizeConfirm?.contains(button)) return;
    if (button.dataset.resize === 'yes') handlers.onConfirmResize();
    else if (button.dataset.resize === 'no') handlers.onCancelResize();
  };
  const onConfirmClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const stepper = event.target.closest<HTMLElement>('[data-size]');
    if (stepper && confirm?.contains(stepper)) {
      const axis = asAxis(stepper.dataset.size);
      const delta = asDelta(stepper.dataset.step);
      if (axis && delta) handlers.onSizeStep(axis, delta);
      return;
    }
    const button = event.target.closest<HTMLElement>('[data-confirm]');
    if (!button || !confirm?.contains(button)) return;
    if (button.dataset.confirm === 'yes') handlers.onConfirmClear();
    else if (button.dataset.confirm === 'no') handlers.onCancelClear();
  };
  const onToolsMouseDown = keepFocusOff(tools);
  const onClearMouseDown = keepFocusOff(clear);
  const onConfirmMouseDown = keepFocusOff(confirm);
  const onToggleMouseDown = keepFocusOff(toggle);
  const onResizeMouseDown = keepFocusOff(resize);
  const onResizeConfirmMouseDown = keepFocusOff(resizeConfirm);
  const onKeyDown = (event: KeyboardEvent): void => {
    if (prompting()) {
      // A question is open: Escape answers No and nothing else reaches the editor until it is answered.
      if (event.key === 'Escape') {
        event.preventDefault();
        if (lastView?.confirming) handlers.onCancelClear();
        else handlers.onCancelResize();
      }
      return;
    }
    const step = historyActionForKey(event);
    if (step) {
      // Left to the browser unless the editor is open, so its own undo keeps working elsewhere.
      if (lastView?.editing) {
        event.preventDefault();
        handlers.onHistory(step);
      }
      return;
    }
    const action = editActionForKey(event);
    if (!action) return;
    event.preventDefault();
    if (action.type === 'toggle') handlers.onToggle();
    else if (action.type === 'hill-height') handlers.onHillStep(action.delta);
    else if (action.type === 'layer') {
      if (lastView?.editing) handlers.onLayer(lastView.layer === 'track' ? 'road' : 'track');
    } else handlers.onTool(action.tool);
  };

  toggle?.addEventListener('click', onToggleClick);
  toggle?.addEventListener('mousedown', onToggleMouseDown);
  tools?.addEventListener('click', onToolClick);
  tools?.addEventListener('mousedown', onToolsMouseDown);
  window.addEventListener('keydown', onKeyDown);
  hillHeight?.addEventListener('input', onHillInput);
  clear?.addEventListener('click', onClearClick);
  clear?.addEventListener('mousedown', onClearMouseDown);
  confirm?.addEventListener('click', onConfirmClick);
  confirm?.addEventListener('mousedown', onConfirmMouseDown);
  resize?.addEventListener('click', onResizeButtonClick);
  resize?.addEventListener('mousedown', onResizeMouseDown);
  resizeConfirm?.addEventListener('click', onResizeClick);
  resizeConfirm?.addEventListener('mousedown', onResizeConfirmMouseDown);

  let lastEditing: boolean | undefined;
  let lastTool: Tool | undefined;
  let lastLayer: Layer | undefined;
  let lastText: string | undefined;
  let lastCanUndo: boolean | undefined;
  let lastCanRedo: boolean | undefined;
  let lastHill: number | null | undefined;
  let lastConfirming = false;
  let lastResizing = false;
  let lastPrompting = false;
  let lastSize: BoardSize | null | undefined;
  let lastResize: ResizeView | null | undefined;
  return {
    render(view) {
      lastView = view;
      if (view.confirming !== lastConfirming) {
        if (confirm) {
          confirm.hidden = !view.confirming;
          if (view.confirming) confirm.querySelector<HTMLElement>('[data-confirm="yes"]')?.focus?.();
          else clear?.focus?.();
        }
      }
      lastConfirming = view.confirming;
      if (view.resizing !== lastResizing) {
        if (resizeConfirm) {
          resizeConfirm.hidden = !view.resizing;
          // Yes is greyed while nothing has changed, so the first + takes the focus.
          if (view.resizing) resizeConfirm.querySelector<HTMLElement>('[data-edge][data-step="1"]')?.focus?.();
          else resize?.focus?.();
        }
      }
      lastResizing = view.resizing;
      const promptOpen = view.confirming || view.resizing;
      if (promptOpen !== lastPrompting) {
        clear?.setAttribute('aria-disabled', String(promptOpen));
        resize?.setAttribute('aria-disabled', String(promptOpen));
        // The height slider waits for the answer too, like every other editor control.
        if (hillHeight) hillHeight.disabled = promptOpen;
      }
      lastPrompting = promptOpen;
      const shown = view.resize;
      if (shown !== null && !sameResize(lastResize, shown)) {
        for (const output of resizeConfirm?.querySelectorAll<HTMLElement>('[data-edge-value]') ?? []) {
          const side = asSide(output.dataset.edgeValue);
          if (side) output.textContent = signed(shown.trim[side]);
        }
        if (resizeSize) resizeSize.textContent = `${shown.size.cols} × ${shown.size.rows} squares`;
        if (resizeRemoval) resizeRemoval.textContent = shown.removal;
        const steppers = [...(resizeConfirm?.querySelectorAll<HTMLButtonElement>('[data-edge]') ?? [])];
        const yes = resizeConfirm?.querySelector<HTMLButtonElement>('[data-resize="yes"]') ?? null;
        for (const button of steppers) {
          const side = asSide(button.dataset.edge);
          const delta = asDelta(button.dataset.step);
          if (!side || !delta) continue;
          const atLimit = stepTrim(shown.board, shown.trim, side, delta) === shown.trim;
          if (atLimit && document.activeElement === button) {
            // A button about to grey out must not take the keyboard's place with it: hand focus to its partner on the row.
            steppers.find((other) => other.dataset.edge === side && other.dataset.step !== button.dataset.step)?.focus?.();
          }
          button.disabled = atLimit;
        }
        if (yes) yes.disabled = isNoTrim(shown.trim);
      }
      lastResize = shown;
      const size = view.boardSize;
      if (size !== null && (lastSize === undefined || lastSize === null || !sameBoardSize(size, lastSize))) {
        if (sizeCols) sizeCols.textContent = String(size.cols);
        if (sizeRows) sizeRows.textContent = String(size.rows);
        const steppers = [...(confirm?.querySelectorAll<HTMLButtonElement>('[data-size]') ?? [])];
        for (const button of steppers) {
          const axis = asAxis(button.dataset.size);
          const delta = asDelta(button.dataset.step);
          if (!axis || !delta) continue;
          const atLimit = stepBoardSize(size, axis, delta) === size;
          if (atLimit && document.activeElement === button) {
            // A button about to grey out must not take the keyboard's place with it: hand focus to its partner on the row, or to Yes.
            const partner = steppers.find((other) => other.dataset.size === axis && other.dataset.step !== button.dataset.step);
            (partner ?? confirm?.querySelector<HTMLElement>('[data-confirm="yes"]'))?.focus?.();
          }
          button.disabled = atLimit;
        }
      }
      lastSize = size;
      // Written only on change: nothing here is worth a layout pass it does not need.
      if (view.editing !== lastEditing) {
        if (toggle) {
          // The word goes into the `.label` child, so the button's icon and key cap survive.
          const word = toggle.querySelector<HTMLElement>('.label') ?? toggle;
          word.textContent = view.editing ? 'Done editing' : 'Edit layout';
          toggle.setAttribute('aria-pressed', view.editing ? 'true' : 'false');
        }
        if (panel) panel.hidden = !view.editing;
      }
      lastEditing = view.editing;
      if (view.tool !== lastTool) {
        for (const button of tools?.querySelectorAll<HTMLElement>('[data-tool]') ?? []) {
          button.setAttribute('aria-pressed', button.dataset.tool === view.tool ? 'true' : 'false');
        }
      }
      lastTool = view.tool;
      if (view.layer !== lastLayer) {
        for (const button of tools?.querySelectorAll<HTMLElement>('[data-layer]') ?? []) {
          button.setAttribute('aria-pressed', button.dataset.layer === view.layer ? 'true' : 'false');
        }
      }
      lastLayer = view.layer;
      if (view.canUndo !== lastCanUndo || view.canRedo !== lastCanRedo) {
        for (const button of tools?.querySelectorAll<HTMLButtonElement>('[data-history]') ?? []) {
          button.disabled = button.dataset.history === 'undo' ? !view.canUndo : !view.canRedo;
        }
      }
      lastCanUndo = view.canUndo;
      lastCanRedo = view.canRedo;
      if (view.hillHeight !== lastHill) {
        if (hill) hill.hidden = view.hillHeight === null;
        if (view.hillHeight !== null) {
          if (hillHeight) hillHeight.value = String(view.hillHeight);
          if (hillValue) hillValue.textContent = view.hillHeight.toFixed(1);
        }
      }
      lastHill = view.hillHeight;
      const text = view.note ? (view.problems ? `${view.note}\n${view.problems}` : view.note) : view.problems;
      if (text !== lastText && problems) {
        problems.textContent = text;
        problems.hidden = text === '';
      }
      lastText = text;
    },
    dispose() {
      toggle?.removeEventListener('click', onToggleClick);
      toggle?.removeEventListener('mousedown', onToggleMouseDown);
      tools?.removeEventListener('click', onToolClick);
      tools?.removeEventListener('mousedown', onToolsMouseDown);
      window.removeEventListener('keydown', onKeyDown);
      hillHeight?.removeEventListener('input', onHillInput);
      clear?.removeEventListener('click', onClearClick);
      clear?.removeEventListener('mousedown', onClearMouseDown);
      confirm?.removeEventListener('click', onConfirmClick);
      confirm?.removeEventListener('mousedown', onConfirmMouseDown);
      resize?.removeEventListener('click', onResizeButtonClick);
      resize?.removeEventListener('mousedown', onResizeMouseDown);
      resizeConfirm?.removeEventListener('click', onResizeClick);
      resizeConfirm?.removeEventListener('mousedown', onResizeConfirmMouseDown);
    },
  };
}
