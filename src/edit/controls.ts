/**
 * The one DOM adapter for the editor: the Edit layout toggle, the tool strip,
 * the problems output and the window's key press. It holds no rule — the tool
 * rules are `edit.ts`, the key mapping `keys.ts`. A finger tap and a mouse
 * click both arrive as `click`. Every text write is `textContent`.
 */
import { type Layer, LAYERS, type Tool, TOOLS } from './edit';
import { editActionForKey } from './keys';
import { type HistoryAction, historyActionForKey } from './historyKeys';

export interface EditElements {
  panel: HTMLElement | null;
  toggle: HTMLElement | null;
  tools: HTMLElement | null;
  problems: HTMLElement | null;
}

export interface EditHandlers {
  onToggle(): void;
  onTool(tool: Tool): void;
  onLayer(layer: Layer): void;
  onHistory(action: HistoryAction): void;
}

export interface EditView {
  editing: boolean;
  tool: Tool;
  layer: Layer;
  problems: string;
  note: string | null;
  canUndo: boolean;
  canRedo: boolean;
}

export interface EditControls {
  render(view: EditView): void;
  dispose(): void;
}

function asHistory(value: string | undefined): HistoryAction | null {
  return value === 'undo' || value === 'redo' ? value : null;
}

function asTool(value: string | undefined): Tool | null {
  return TOOLS.find((tool) => tool === value) ?? null;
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
  const { panel = null, toggle = null, tools = null, problems = null } = elements ?? {};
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
  const onToolsMouseDown = keepFocusOff(tools);
  const onToggleMouseDown = keepFocusOff(toggle);
  let lastView: EditView | undefined;
  const onKeyDown = (event: KeyboardEvent): void => {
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
    else if (action.type === 'layer') {
      if (lastView?.editing) handlers.onLayer(lastView.layer === 'track' ? 'road' : 'track');
    } else handlers.onTool(action.tool);
  };

  toggle?.addEventListener('click', onToggleClick);
  toggle?.addEventListener('mousedown', onToggleMouseDown);
  tools?.addEventListener('click', onToolClick);
  tools?.addEventListener('mousedown', onToolsMouseDown);
  window.addEventListener('keydown', onKeyDown);

  let lastEditing: boolean | undefined;
  let lastTool: Tool | undefined;
  let lastLayer: Layer | undefined;
  let lastText: string | undefined;
  let lastCanUndo: boolean | undefined;
  let lastCanRedo: boolean | undefined;
  return {
    render(view) {
      lastView = view;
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
    },
  };
}
